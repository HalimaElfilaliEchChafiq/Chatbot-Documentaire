from fastapi import FastAPI, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
import os
import io
import pandas as pd # Pour Excel
from dotenv import load_dotenv
from supabase import create_client, Client
from sentence_transformers import SentenceTransformer
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas

# 1. Initialisation
app = FastAPI()
load_dotenv()

# 2. Connexion Supabase
url = os.environ.get("SUPABASE_URL")
key = os.environ.get("SUPABASE_KEY")
supabase: Client = create_client(url, key)

# 3. Chargement IA
print("🧠 Chargement du modèle IA...")
model = SentenceTransformer('paraphrase-multilingual-MiniLM-L12-v2')
print("✅ Modèle chargé !")

# Modèles de données
class Query(BaseModel):
    question: str

class ExportRequest(BaseModel):
    question: str
    answer: str
    sources: list

# --- ROUTE 1 : LE CHAT ---
@app.post("/chat")
async def chat(query: Query):
    print(f"📩 Question : {query.question}")
    try:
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

        return {"answer": reponse_texte, "documents": documents}

    except Exception as e:
        print(f"❌ Erreur : {e}")
        raise HTTPException(status_code=500, detail=str(e))

# --- ROUTE 2 : EXPORT PDF ---
@app.post("/export/pdf")
async def export_pdf(req: ExportRequest):
    print("🖨️ Génération PDF...")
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

# --- ROUTE 3 : EXPORT EXCEL (NOUVEAU) ---
@app.post("/export/excel")
async def export_excel(req: ExportRequest):
    print("📊 Génération Excel...")
    
    # On prépare les données pour le tableau
    data = []
    for doc in req.sources:
        data.append({
            "Question": req.question,
            "Réponse Robot": req.answer,
            "Fichier Source": doc['filename'],
            "Pertinence (%)": round(doc['similarity'] * 100, 1),
            "Extrait du texte": doc['content'][:200] + "..."
        })
    
    # On crée le fichier Excel en mémoire
    df = pd.DataFrame(data)
    buffer = io.BytesIO()
    df.to_excel(buffer, index=False)
    buffer.seek(0)

    return StreamingResponse(
        buffer, 
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", 
        headers={"Content-Disposition": "attachment; filename=rapport.xlsx"}
    )