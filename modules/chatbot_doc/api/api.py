from fastapi import FastAPI, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
import os
import io
import pandas as pd
import mlflow
from dotenv import load_dotenv
from supabase import create_client, Client
from sentence_transformers import SentenceTransformer
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas
from groq import Groq # <--- NOUVEAU : Le cerveau qui parle

# 1. Initialisation
app = FastAPI()
load_dotenv()

# Configuration MLflow
mlflow.set_tracking_uri("file:./mlruns")
mlflow.set_experiment("Chatbot_Experience_1")

# 2. Connexions
url = os.environ.get("SUPABASE_URL")
key = os.environ.get("SUPABASE_KEY")
supabase: Client = create_client(url, key)

groq_api_key = os.environ.get("GROQ_API_KEY")
client_groq = Groq(api_key=groq_api_key)

# 3. Chargement Modèle Vectoriel
print("🧠 Chargement du modèle IA (Vecteurs)...")
model = SentenceTransformer('paraphrase-multilingual-MiniLM-L12-v2')
print("✅ Modèle chargé !")

class Query(BaseModel):
    question: str

class ExportRequest(BaseModel):
    question: str
    answer: str
    sources: list

# --- ROUTE CHAT INTELLIGENTE ---
@app.post("/chat")
async def chat(query: Query):
    print(f"📩 Question : {query.question}")
    
    with mlflow.start_run(run_name="Chat_RAG"):
        try:
            # A. Recherche des documents (Retriever)
            query_vector = model.encode(query.question).tolist()
            response = supabase.rpc("hybrid_search", {
                "query_text": query.question,
                "query_embedding": query_vector,
                "match_threshold": 0.0,
                "match_count": 3
            }).execute()
            
            documents = response.data
            
            # B. Préparation du contexte pour l'IA (Generator)
            contexte_texte = ""
            if documents:
                for doc in documents:
                    contexte_texte += f"\n--- Document: {doc['filename']} ---\n{doc['content']}\n"
            else:
                contexte_texte = "Aucun document trouvé."

            # C. Rédaction de la réponse par Llama 3 (Groq)
            print("🤖 Génération de la réponse avec Llama 3...")
            chat_completion = client_groq.chat.completions.create(
                messages=[
                    {
                        "role": "system",
                        "content": f"Tu es un assistant expert pour des documents techniques. Utilise UNIQUEMENT le contexte ci-dessous pour répondre à la question. Si la réponse n'est pas dans le contexte, dis 'Je ne sais pas'. Cite tes sources.\n\nCONTEXTE :\n{contexte_texte}"
                    },
                    {
                        "role": "user",
                        "content": query.question,
                    }
                ],
                model="llama-3.3-70b-versatile", # Modèle très rapide et intelligent
                temperature=0.2, # 0.2 pour être précis et factuel (pas d'hallucination)
            )

            reponse_generee = chat_completion.choices[0].message.content

            # Logging MLflow
            mlflow.log_param("question", query.question)
            mlflow.log_param("reponse", reponse_generee)
            mlflow.log_metric("nb_sources", len(documents) if documents else 0)

            return {"answer": reponse_generee, "documents": documents}

        except Exception as e:
            print(f"❌ Erreur : {e}")
            raise HTTPException(status_code=500, detail=str(e))

# --- ROUTE EXPORT PDF (Inchangée) ---
@app.post("/export/pdf")
async def export_pdf(req: ExportRequest):
    buffer = io.BytesIO()
    c = canvas.Canvas(buffer, pagesize=letter)
    width, height = letter
    c.setFont("Helvetica-Bold", 16)
    c.drawString(50, height - 50, "Rapport de Recherche")
    c.setFont("Helvetica", 12)
    
    # Gestion simple du retour à la ligne pour le texte long
    text_object = c.beginText(50, height - 80)
    text_object.setFont("Helvetica", 12)
    text_object.textLines(f"Question : {req.question}")
    text_object.textLines(f"\nRéponse :")
    
    # Découpage basique du texte réponse
    words = req.answer.split()
    line = ""
    for word in words:
        if len(line) + len(word) < 80:
            line += word + " "
        else:
            text_object.textLine(line)
            line = word + " "
    text_object.textLine(line)
    
    c.drawText(text_object)
    
    c.drawString(50, height - 400, "Sources utilisées :") # On met les sources plus bas
    y = height - 420
    for doc in req.sources:
        c.drawString(60, y, f"- {doc['filename']} ({round(doc['similarity']*100, 1)}%)")
        y -= 20
    c.save()
    buffer.seek(0)
    return StreamingResponse(buffer, media_type="application/pdf", headers={"Content-Disposition": "attachment; filename=rapport.pdf"})

# --- ROUTE EXPORT EXCEL (Inchangée) ---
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