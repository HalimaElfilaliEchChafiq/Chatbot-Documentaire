from fastapi import FastAPI, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
import os
import io
import pandas as pd
import mlflow # <--- NOUVEAU : L'outil de traçabilité
from dotenv import load_dotenv
from supabase import create_client, Client
from sentence_transformers import SentenceTransformer
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas

# 1. Initialisation
app = FastAPI()
load_dotenv()

# --- CONFIGURATION MLFLOW (NOUVEAU) ---
# On dit à MLflow de créer un dossier "mlruns" localement pour stocker les preuves
mlflow.set_tracking_uri("file:./mlruns")
mlflow.set_experiment("Chatbot_Experience_1")

# 2. Connexion Supabase
url = os.environ.get("SUPABASE_URL")
key = os.environ.get("SUPABASE_KEY")
supabase: Client = create_client(url, key)

# 3. Chargement IA
print("🧠 Chargement du modèle IA...")
model = SentenceTransformer('paraphrase-multilingual-MiniLM-L12-v2')
print("✅ Modèle chargé !")

class Query(BaseModel):
    question: str

class ExportRequest(BaseModel):
    question: str
    answer: str
    sources: list

# --- ROUTE CHAT (AVEC TRAÇABILITÉ) ---
@app.post("/chat")
async def chat(query: Query):
    print(f"📩 Question : {query.question}")
    
    # On démarre l'enregistrement MLflow pour cette question précise
    with mlflow.start_run(run_name="Question_Utilisateur"):
        try:
            # On note la question dans le journal
            mlflow.log_param("question", query.question)
            
            query_vector = model.encode(query.question).tolist()
            
            response = supabase.rpc("hybrid_search", {
                "query_text": query.question,
                "query_embedding": query_vector,
                "match_threshold": 0.0,
                "match_count": 3
            }).execute()
            
            documents = response.data
            
            if documents:
                reponse_texte = f"J'ai trouvé {len(documents)} documents pertinents."
            else:
                reponse_texte = "Aucun document trouvé."

            # On note la réponse et le nombre de sources dans le journal
            mlflow.log_param("reponse", reponse_texte)
            mlflow.log_metric("nb_sources", len(documents) if documents else 0)

            return {"answer": reponse_texte, "documents": documents}

        except Exception as e:
            print(f"❌ Erreur : {e}")
            mlflow.log_param("erreur", str(e)) # On note même l'erreur !
            raise HTTPException(status_code=500, detail=str(e))

# --- ROUTE EXPORT PDF ---
@app.post("/export/pdf")
async def export_pdf(req: ExportRequest):
    buffer = io.BytesIO()
    c = canvas.Canvas(buffer, pagesize=letter)
    width, height = letter
    c.setFont("Helvetica-Bold", 16)
    c.drawString(50, height - 50, "Rapport de Recherche")
    c.setFont("Helvetica", 12)
    c.drawString(50, height - 80, f"Question : {req.question}")
    c.drawString(50, height - 100, f"Réponse : {req.answer}")
    c.drawString(50, height - 140, "Sources :")
    y = height - 160
    for doc in req.sources:
        c.drawString(60, y, f"- {doc['filename']} ({round(doc['similarity']*100, 1)}%)")
        y -= 20
    c.save()
    buffer.seek(0)
    return StreamingResponse(buffer, media_type="application/pdf", headers={"Content-Disposition": "attachment; filename=rapport.pdf"})

# --- ROUTE EXPORT EXCEL ---
@app.post("/export/excel")
async def export_excel(req: ExportRequest):
    data = []
    for doc in req.sources:
        data.append({
            "Question": req.question,
            "Réponse Robot": req.answer,
            "Fichier Source": doc['filename'],
            "Pertinence (%)": round(doc['similarity'] * 100, 1),
            "Extrait": doc['content'][:200]
        })
    df = pd.DataFrame(data)
    buffer = io.BytesIO()
    df.to_excel(buffer, index=False)
    buffer.seek(0)
    return StreamingResponse(buffer, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", headers={"Content-Disposition": "attachment; filename=rapport.xlsx"})