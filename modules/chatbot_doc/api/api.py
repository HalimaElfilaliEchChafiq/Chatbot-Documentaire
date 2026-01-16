from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.responses import StreamingResponse, JSONResponse
from pydantic import BaseModel
from typing import Optional, List
import os
import io
import json
import tempfile
import shutil
import uuid
import traceback
import pandas as pd
import mlflow
from dotenv import load_dotenv
from supabase import create_client, Client
from sentence_transformers import SentenceTransformer
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas
import ollama

# --- IMPORTS MULTIMODAUX SOTA ---
from faster_whisper import WhisperModel
from paddleocr import PaddleOCR
import moviepy as mp
import fitz  # PyMuPDF
# --------------------------------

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

def _create_signed_url(storage_path: Optional[str], expires_in: int = 3600) -> Optional[str]:
    if not storage_path:
        return None

    try:
        response = supabase.storage.from_("documents").create_signed_url(storage_path, expires_in)
        if isinstance(response, dict):
            return (
                response.get("signedURL")
                or response.get("signedUrl")
                or response.get("data", {}).get("signedURL")
                or response.get("data", {}).get("signedUrl")
            )

        if hasattr(response, "data"):
            data = response.data
            if isinstance(data, dict):
                return data.get("signedURL") or data.get("signedUrl")

        return None
    except Exception as e:
        print(f"⚠️ Erreur génération signed URL: {e}")
        return None

# 3. Chargement Modèle Vectoriel
print("🧠 Chargement du modèle IA (Vecteurs)...")
model = SentenceTransformer('paraphrase-multilingual-MiniLM-L12-v2')
print("✅ Modèle chargé !")

# 4. Chargement des modèles multimodaux
print("🚀 Chargement des modèles multimodaux...")

# Faster-Whisper pour transcription audio (CTranslate2, ultra-rapide)
whisper_model = WhisperModel("base", device="cpu", compute_type="int8")
print("✅ Faster-Whisper chargé")

# PaddleOCR pour extraction de texte d'images (SOTA)
ocr_reader = PaddleOCR(use_angle_cls=True, lang='fr')
print("✅ PaddleOCR chargé (SOTA)")

print("🎉 Tous les modèles sont prêts !")

# --- FONCTIONS DE TRAITEMENT MULTIMODAL ---

def split_text_into_chunks(text: str, chunk_size: int = 500, overlap: int = 50) -> List[str]:
    """
    Découpe le texte en chunks de caractères avec chevauchement pour RAG hybride
    """
    if not text:
        return []

    normalized = " ".join(text.split())
    if len(normalized) <= chunk_size:
        return [normalized]

    chunks = []
    start = 0
    while start < len(normalized):
        end = start + chunk_size
        chunk = normalized[start:end]
        chunks.append(chunk)
        start += max(chunk_size - overlap, 1)

    return chunks

def _store_document_with_chunks(
    *,
    filename: str,
    extracted_text: str,
    file_type: str,
    owner_id: str,
    scope: str,
    file_size: int,
    storage_path: Optional[str],
    storage_url: Optional[str]
) -> dict:
    """Enregistre le document et ses chunks (500 caractères) dans Supabase."""
    chunks = split_text_into_chunks(extracted_text, chunk_size=500, overlap=50)

    insert_response = supabase.from_("documents").insert({
        "filename": filename,
        "content": extracted_text[:5000],
        "owner_id": owner_id,
        "scope": scope,
        "file_type": file_type,
        "file_size": file_size,
        "storage_path": storage_path,
        "storage_url": storage_url,
        "total_chunks": len(chunks)
    }).execute()

    if not insert_response.data:
        raise HTTPException(status_code=500, detail="Erreur lors de la sauvegarde du document")

    document_id = insert_response.data[0]["id"]

    chunks_data = []
    for idx, chunk_text in enumerate(chunks):
        chunk_embedding = model.encode(chunk_text).tolist()
        chunks_data.append({
            "document_id": document_id,
            "chunk_text": chunk_text,
            "chunk_index": idx,
            "embedding": chunk_embedding,
            "metadata": {"file_type": file_type, "filename": filename}
        })

    if chunks_data:
        supabase.from_("document_chunks").insert(chunks_data).execute()

    return {
        "document": insert_response.data[0],
        "chunks_count": len(chunks_data)
    }

def _rebuild_document_chunks(doc: dict) -> bool:
    doc_id = doc.get("id")
    storage_path = doc.get("storage_path")
    filename = doc.get("filename") or "document"

    if not doc_id or not storage_path:
        return False

    try:
        chunks_response = supabase.from_("document_chunks")\
            .select("id")\
            .eq("document_id", doc_id)\
            .limit(1)\
            .execute()

        if chunks_response.data:
            return True

        file_bytes = supabase.storage.from_("documents").download(storage_path)
        if not file_bytes:
            return False

        temp_file_path = None
        try:
            with tempfile.NamedTemporaryFile(delete=False, suffix=f"_{filename}") as temp_file:
                temp_file.write(file_bytes)
                temp_file_path = temp_file.name

            extracted_text, file_type = process_uploaded_file(temp_file_path, filename)
            if not extracted_text or len(extracted_text.strip()) < 5:
                extracted_text = extracted_text or "[Aucun texte extrait du document]"

            chunks = split_text_into_chunks(extracted_text, chunk_size=500, overlap=50)

            supabase.from_("documents").update({
                "content": extracted_text[:5000],
                "file_type": file_type,
                "file_size": len(file_bytes),
                "total_chunks": len(chunks)
            }).eq("id", doc_id).execute()

            supabase.from_("document_chunks").delete().eq("document_id", doc_id).execute()

            chunks_data = []
            for idx, chunk_text in enumerate(chunks):
                chunk_embedding = model.encode(chunk_text).tolist()
                chunks_data.append({
                    "document_id": doc_id,
                    "chunk_text": chunk_text,
                    "chunk_index": idx,
                    "embedding": chunk_embedding,
                    "metadata": {"file_type": file_type, "filename": filename}
                })

            if chunks_data:
                supabase.from_("document_chunks").insert(chunks_data).execute()

            print(f"🔁 Chunks reconstruits: {filename} ({len(chunks_data)} chunks)")
            return True
        finally:
            if temp_file_path and os.path.exists(temp_file_path):
                try:
                    os.remove(temp_file_path)
                except:
                    pass
    except Exception as e:
        print(f"❌ Erreur reconstruction chunks: {e}")
        return False

def _sync_missing_chunks_for_user(user_id: str, limit_per_scope: Optional[int] = None) -> None:
    profile = _get_user_profile(user_id)
    if not profile or not profile.get("path"):
        return

    user_path = str(profile.get("path"))
    descendant_ids = _get_descendant_ids(user_path) or []
    ancestor_ids = _get_ancestor_ids(user_path) or []

    scopes = [
        ("personal", [user_id]),
        ("team", descendant_ids),
        ("corporate", ancestor_ids)
    ]

    for scope, owner_ids in scopes:
        if not owner_ids:
            continue

        query = supabase.from_("documents")\
            .select("id, filename, storage_path, total_chunks")\
            .in_("owner_id", owner_ids)\
            .eq("scope", scope)\
            .or_("total_chunks.is.null,total_chunks.eq.0")

        if limit_per_scope is not None:
            query = query.limit(limit_per_scope)

        response = query.execute()

        for doc in response.data or []:
            _rebuild_document_chunks(doc)

def transcribe_audio(file_path: str) -> str:
    """Transcrit un fichier audio en texte avec Faster-Whisper"""
    if not whisper_model:
        return "[Whisper non disponible - impossible de transcrire l'audio]"
    
    try:
        segments, info = whisper_model.transcribe(file_path, language="fr")
        text = " ".join([segment.text for segment in segments])
        
        return text.strip() if text else "[Aucune parole détectée]"
    except Exception as e:
        print(f"❌ Erreur transcription audio: {e}")
        return f"[Erreur transcription: {str(e)}]"

def extract_audio_from_video(video_path: str, output_audio_path: str) -> bool:
    """Extrait la piste audio d'une vidéo"""
    try:
        video = mp.VideoFileClip(video_path)
        if video.audio:
            video.audio.write_audiofile(output_audio_path, logger=None)
            video.close()
            return True
        else:
            video.close()
            return False
    except Exception as e:
        print(f"❌ Erreur extraction audio vidéo: {e}")
        return False

def extract_text_from_image(image_path: str) -> str:
    """Extrait le texte d'une image avec PaddleOCR (SOTA)"""
    try:
        result = ocr_reader.ocr(image_path, cls=True)
        if not result or not result[0]:
            return "[Aucun texte détecté dans l'image]"
        
        # PaddleOCR retourne: [[[bbox], (text, confidence)]]
        texts = [line[1][0] for line in result[0]]
        text = " ".join(texts)
        return text.strip() if text else "[Aucun texte détecté dans l'image]"
    except Exception as e:
        print(f"❌ Erreur OCR image: {e}")
        return f"[Erreur analyse image: {str(e)}]"

def extract_text_from_pdf(pdf_path: str) -> str:
    """Extrait le texte d'un PDF"""
    try:
        doc = fitz.open(pdf_path)
        text = ""
        for page in doc:
            text += page.get_text()
        doc.close()
        return text.strip() if text else "[PDF vide ou non lisible]"
    except Exception as e:
        print(f"❌ Erreur lecture PDF: {e}")
        return f"[Erreur lecture PDF: {str(e)}]"

def process_uploaded_file(file_path: str, filename: str) -> tuple[str, str]:
    """
    Pipeline de traitement multimodal
    Retourne: (texte_extrait, type_de_fichier)
    """
    extension = filename.lower().split('.')[-1]
    
    # Fichiers audio
    if extension in ['mp3', 'wav', 'webm', 'ogg', 'm4a', 'flac', 'aac']:
        text = transcribe_audio(file_path)
        return text, "audio"
    
    # Fichiers vidéo
    elif extension in ['mp4', 'avi', 'mov', 'mkv', 'webm', 'flv']:
        with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as temp_audio:
            temp_audio_path = temp_audio.name
        
        if extract_audio_from_video(file_path, temp_audio_path):
            text = transcribe_audio(temp_audio_path)
            try:
                os.unlink(temp_audio_path)
            except:
                pass
            return text, "vidéo"
        else:
            return "[Impossible d'extraire l'audio de la vidéo - aucune piste audio détectée]", "vidéo"
    
    # Fichiers image
    elif extension in ['png', 'jpg', 'jpeg', 'bmp', 'tiff', 'webp', 'gif']:
        text = extract_text_from_image(file_path)
        return text, "image"
    
    # Fichiers PDF
    elif extension == 'pdf':
        text = extract_text_from_pdf(file_path)
        return text, "PDF"

    # Fichiers texte
    elif extension in ['txt', 'csv']:
        try:
            with open(file_path, "r", encoding="utf-8", errors="ignore") as f:
                text = f.read()
            return text, "TXT"
        except Exception as e:
            return f"[Erreur lecture TXT: {str(e)}]", "TXT"

    # Fichiers Word (.docx)
    elif extension == 'docx':
        try:
            try:
                import docx  # python-docx
                doc = docx.Document(file_path)
                text = "\n".join([p.text for p in doc.paragraphs])
                return text, "DOCX"
            except Exception:
                import docx2txt
                text = docx2txt.process(file_path)
                return text, "DOCX"
        except Exception as e:
            return f"[Erreur lecture DOCX: {str(e)}]", "DOCX"

    # Fichiers Word anciens (.doc)
    elif extension == 'doc':
        try:
            import textract
            text = textract.process(file_path).decode("utf-8", errors="ignore")
            return text, "DOC"
        except Exception as e:
            return f"[Erreur lecture DOC: {str(e)}]", "DOC"
    
    # Autres fichiers
    else:
        return f"[Type de fichier non supporté: {extension}]", "inconnu"

class Query(BaseModel):
    question: str
    action: str = "chat"
    history: list[dict] = []  # Add history field

class ExportRequest(BaseModel):
    question: str
    answer: str
    sources: list

# --- ROUTE TRANSCRIPTION (PRÉVISUALISATION) ---
@app.post("/transcribe")
async def transcribe(file: UploadFile = File(...)):
    """
    Route de transcription audio pour prévisualisation temps réel
    """
    temp_filename = None
    try:
        # Sauvegarde temporaire
        temp_filename = f"temp_{uuid.uuid4()}_{file.filename}"
        with open(temp_filename, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)
        
        # Transcription SOTA avec Faster-Whisper
        segments, _ = whisper_model.transcribe(temp_filename, language="fr")
        text = "".join([segment.text for segment in segments])
        
        return {"text": text.strip()}
    except Exception as e:
        print(f"❌ Erreur Transcription : {e}")
        print(traceback.format_exc())
        return JSONResponse(status_code=500, content={"error": str(e)})
    finally:
        # Nettoyage
        if temp_filename and os.path.exists(temp_filename):
            try:
                os.remove(temp_filename)
            except:
                pass

# --- ROUTE CHAT INTELLIGENTE MULTIMODALE (BLINDÉE + MULTI-FICHIERS) ---
@app.post("/chat")
async def chat(
    action: str = Form(...),
    question: str = Form(...),
    history: str = Form("[]"),  # Valeur par défaut pour éviter le crash
    files: List[UploadFile] = File(default=[]),  # Support multi-fichiers (0 à 10 fichiers)
    user_id: str = Form(...),  # ID de l'utilisateur pour filtrage hiérarchique
    chat_id: str = Form(None)  # ID de la conversation (None pour nouvelle conversation)
):
    """
    Route principale du chatbot avec support multimodal multi-fichiers (INCASSABLE)
    Accepte 0 à 10 fichiers simultanément (gère aussi le texte seul)
    Support hiérarchique : filtrage des documents selon scope et position dans l'arbre
    Persistance : Sauvegarde des conversations dans la table chats
    
    ⚠️ IMPORTANT : Les fichiers uploadés ici sont TEMPORAIRES et liés à la conversation uniquement.
    Pour des documents permanents, utiliser /home/documents (personal) ou /home/shared-documents (team/corporate)
    """
    temp_files = []  # Liste pour tracker tous les fichiers temporaires
    
    try:
        # Gestion sécurisée du comptage de fichiers
        files_count = len(files) if files is not None else 0
        print(f"📩 Reçu : {question} (Fichiers: {files_count})")
        
        # 1. Parsing sécurisé de l'historique
        try:
            query_history = json.loads(history)
            if not isinstance(query_history, list):
                query_history = []
        except Exception as e:
            print(f"⚠️ Erreur parsing history : {e}")
            query_history = []  # On ignore l'historique s'il est malformé

        print(f"📜 Historique : {len(query_history)} messages")

        # 2. Traitement MULTI-FICHIERS (Multimodal) - ROBUSTE pour texte seul
        all_files_context = ""
        
        # Gestion sécurisée : files peut être None, une liste vide, ou une liste avec fichiers
        if files is not None and len(files) > 0:
            # Vérification qu'il y a au moins un fichier valide (avec un nom)
            valid_files = [f for f in files if f and f.filename]
            
            if valid_files:
                print(f"📎 Traitement de {len(valid_files)} fichier(s)...")
                
                for idx, file in enumerate(valid_files):
                    temp_file_path = None
                    try:
                        # Sauvegarde temp avec UUID unique
                        temp_file_path = f"temp_{uuid.uuid4()}_{file.filename}"
                        temp_files.append(temp_file_path)  # Tracker pour nettoyage
                        
                        with open(temp_file_path, "wb") as f:
                            content = await file.read()
                            f.write(content)
                        
                        # Analyse selon le type
                        extracted_text, file_type = process_uploaded_file(temp_file_path, file.filename)
                        
                        # Construction du contexte par type
                        if file_type == "audio":
                            all_files_context += f"\n\n--- FICHIER {idx+1}: {file.filename} (AUDIO) ---\n[TRANSCRIPTION AUDIO]\n{extracted_text}\n"
                        elif file_type == "vidéo":
                            all_files_context += f"\n\n--- FICHIER {idx+1}: {file.filename} (VIDÉO) ---\n[TRANSCRIPTION AUDIO DE VIDÉO]\n{extracted_text}\n"
                        elif file_type == "image":
                            all_files_context += f"\n\n--- FICHIER {idx+1}: {file.filename} (IMAGE) ---\n[TEXTE EXTRAIT]\n{extracted_text}\n"
                        elif file_type == "PDF":
                            truncated_text = extracted_text[:3000] + "..." if len(extracted_text) > 3000 else extracted_text
                            all_files_context += f"\n\n--- FICHIER {idx+1}: {file.filename} (PDF) ---\n[CONTENU EXTRAIT]\n{truncated_text}\n"
                        else:
                            all_files_context += f"\n\n--- FICHIER {idx+1}: {file.filename} ---\n{extracted_text}\n"
                        
                        print(f"  ✅ {file.filename} ({file_type}) traité")
                        
                        # ⚠️ IMPORTANT : Les fichiers du chat NE SONT PAS sauvegardés en base
                        # Ils sont uniquement utilisés pour le contexte de cette conversation
                        # Pour des documents permanents, utiliser la page /home/documents ou /home/shared-documents
                        print(f"  📎 Fichier temporaire pour cette conversation uniquement : {file.filename}")
                        
                    except Exception as e:
                        print(f"  ⚠️ Erreur fichier {file.filename}: {e}")
                        all_files_context += f"\n\n--- FICHIER {idx+1}: {file.filename} ---\n[Erreur traitement: {str(e)}]\n"
        
        # Nettoyage des fichiers temporaires (première passe)
        for temp_file_path in temp_files:
            if temp_file_path and os.path.exists(temp_file_path):
                try:
                    os.remove(temp_file_path)
                except Exception as e:
                    print(f"⚠️ Erreur nettoyage {temp_file_path}: {e}")

        # 3. Récupération du profil utilisateur pour filtrage hiérarchique
        print(f"👤 Récupération profil utilisateur : {user_id}")
        user_profile_response = supabase.from_("profiles").select("id, path, role").eq("id", user_id).single().execute()
        user_profile = user_profile_response.data if user_profile_response.data else None
        
        if not user_profile:
            print(f"⚠️ Profil utilisateur introuvable pour {user_id}")
            user_path = None
        else:
            user_path = user_profile.get("path")
            print(f"📍 Path utilisateur : {user_path}")

        # Synchroniser les documents sans chunks (si besoin)
        _sync_missing_chunks_for_user(user_id)

        # 4. Recherche RAG hybride (lexical + dense) sur les chunks
        print("🔍 Génération du vecteur de recherche...")
        query_vector = model.encode(question).tolist()

        response = supabase.rpc("hybrid_search", {
            "query_text": question,
            "query_embedding": query_vector,
            "match_threshold": 0.2,
            "match_count": 20
        }).execute()

        raw_chunks = response.data
        
        # 5. Regrouper les chunks par document pour le filtrage hiérarchique
        print("🔐 Filtrage hiérarchique des documents...")
        documents = []
        sources = []
        
        if raw_chunks:
            # Regrouper les chunks par document_id
            docs_by_id = {}
            for chunk in raw_chunks:
                doc_id = chunk.get("document_id")
                if doc_id not in docs_by_id:
                    doc_info = {
                        "id": doc_id,
                        "filename": chunk.get("filename"),
                        "owner_id": chunk.get("owner_id"),
                        "scope": chunk.get("scope"),
                        "storage_path": chunk.get("storage_path")
                    }
                    doc_info["storage_url"] = _create_signed_url(doc_info.get("storage_path"))
                    doc_info['chunks'] = []
                    doc_info['similarity'] = chunk.get('similarity', 0.0)
                    docs_by_id[doc_id] = doc_info
                
                # Ajouter le chunk au document
                if doc_id in docs_by_id:
                    docs_by_id[doc_id]['chunks'].append({
                        'chunk_text': chunk.get('chunk_text'),
                        'chunk_index': chunk.get('chunk_index'),
                        'similarity': chunk.get('similarity', 0.0)
                    })
            
            # Filtrer selon la hiérarchie
            for doc_id, doc in docs_by_id.items():
                doc_owner_id = doc.get("owner_id")
                doc_scope = doc.get("scope")
                
                # Récupérer le path du propriétaire si nécessaire
                owner_path = None
                if user_path and doc_scope in ["team", "corporate"]:
                    owner_profile_response = supabase.from_("profiles").select("path").eq("id", doc_owner_id).single().execute()
                    owner_path = owner_profile_response.data.get("path") if owner_profile_response.data else None
                
                # Règles de filtrage hiérarchique
                keep_doc = False
                
                if doc_scope == "personal":
                    # Personnel : uniquement si je suis le propriétaire
                    keep_doc = (doc_owner_id == user_id)
                
                elif doc_scope == "team":
                    # Team : si je suis le propriétaire OU si le propriétaire est mon descendant
                    if doc_owner_id == user_id:
                        keep_doc = True
                    elif owner_path and user_path:
                        # Le propriétaire est mon descendant si son path commence par mon path
                        keep_doc = owner_path.startswith(user_path + ".")
                
                elif doc_scope == "corporate":
                    # Corporate : si je suis le propriétaire OU si le propriétaire est mon ascendant
                    if doc_owner_id == user_id:
                        keep_doc = True
                    elif owner_path and user_path:
                        # Le propriétaire est mon ascendant si mon path commence par son path
                        keep_doc = user_path.startswith(owner_path + ".")
                
                if keep_doc:
                    # Construire le contenu à partir des chunks
                    doc['content'] = "\n\n".join([
                        f"[Chunk {c['chunk_index']}] {c['chunk_text']}" 
                        for c in doc['chunks']
                    ])
                    documents.append(doc)
                    print(f"  ✅ Doc autorisé : {doc.get('filename')} ({doc_scope}) - {len(doc['chunks'])} chunks")
                else:
                    print(f"  ❌ Doc filtré : {doc.get('filename')} ({doc_scope})")
        
        print(f"📊 Documents après filtrage : {len(documents)}/{len(docs_by_id) if raw_chunks else 0}")
        
        # Normalisation immédiate des documents pour éviter les erreurs
        if documents:
            import math
            for doc in documents:
                # Assurer que similarity existe et est valide
                if 'similarity' not in doc or doc['similarity'] is None:
                    doc['similarity'] = 0.0
                else:
                    sim = doc['similarity']
                    try:
                        if not isinstance(sim, (int, float)):
                            doc['similarity'] = 0.0
                        elif math.isnan(sim) or math.isinf(sim):
                            doc['similarity'] = 0.0
                        else:
                            doc['similarity'] = float(sim)
                    except (ValueError, TypeError):
                        doc['similarity'] = 0.0
        # -----------------------
        
        # 4. Construction des sources (Top 3) et du contexte documentaire
        if documents:
            all_chunks = []
            for doc in documents:
                for chunk in doc.get("chunks", []):
                    all_chunks.append({
                        "filename": doc.get("filename"),
                        "content": chunk.get("chunk_text") or "",
                        "similarity": chunk.get("similarity", 0.0),
                        "document_id": doc.get("id"),
                        "chunk_index": chunk.get("chunk_index"),
                        "storage_url": doc.get("storage_url"),
                        "scope": doc.get("scope")
                    })

            all_chunks.sort(key=lambda c: c["similarity"], reverse=True)
            sources = all_chunks[:3]
        else:
            sources = []

        contexte_doc = ""
        if sources:
            for idx, src in enumerate(sources, start=1):
                contexte_doc += f"\n--- Source {idx}: {src['filename']} ---\n{src['content']}\n"
        else:
            contexte_doc = "Aucun document pertinent trouvé dans la base."

        # Ajout du contenu des fichiers uploadés dans le chat (temporaires)
        if all_files_context:
            contexte_doc += f"\n\n=== FICHIERS AJOUTÉS À CETTE CONVERSATION ===\n{all_files_context}"
            print(f"📎 Ajout du contexte des fichiers temporaires au prompt")

        # 5. Construction de la conversation pour Llama 3 (avec multi-fichiers)
        system_content = f"""Tu es un assistant expert en Industrie 4.0 et maintenance industrielle. 
Tu as accès à une base documentaire complète incluant tes documents personnels, les documents de ton équipe et ceux de tes supérieurs hiérarchiques.

RÈGLES STRICTES :
1. Tu DOIS utiliser TOUS les extraits fournis ci-dessous, qui proviennent de PLUSIEURS documents différents.
2. Combine les informations de TOUTES les sources pour donner une réponse complète et précise.
3. Si la question ne peut PAS être répondue avec le contexte fourni, tu dois dire explicitement : 
   "Je suis désolé, mais je ne trouve aucune information pertinente dans les documents fournis pour répondre à cette question."
4. NE JAMAIS inventer ou utiliser des connaissances externes - utilise UNIQUEMENT les extraits fournis.
5. Si tu trouves des informations partielles, indique clairement ce que tu as trouvé et ce qui manque.
6. L'historique de conversation sert uniquement au contexte d'échange, jamais comme source factuelle.
7. Synthétise les informations des différentes sources pour créer une réponse cohérente.

CONTEXTE DOCUMENTAIRE (extraits des documents les plus pertinents) :
{contexte_doc}"""
        
        messages = [{"role": "system", "content": system_content}]
        
        # Ajout historique (20 derniers messages)
        for msg in query_history[-20:]:
            role = "assistant" if msg.get('role') == 'bot' else "user"
            content = msg.get('content') or msg.get('text') or ""
            messages.append({"role": role, "content": content})
            
        messages.append({"role": "user", "content": question})

        # 6. Appel LLM (Ollama - 100% Local)
        if not sources:
            bot_response = "Je suis désolé, mais je ne trouve aucune information pertinente dans les documents fournis pour répondre à cette question. Les documents disponibles ne couvrent pas ce sujet."
        else:
            print("🤖 Génération avec Llama 3 (Ollama local)...")
            chat_completion = ollama.chat(
                model='llama3.2:1b',
                messages=messages
            )
            bot_response = chat_completion['message']['content']
        
        # 7. PERSISTANCE DE LA CONVERSATION
        print("💾 Sauvegarde de la conversation...")
        conversation_id = chat_id
        conversation_title = None
        
        try:
            if not chat_id or chat_id == "null":
                # NOUVELLE CONVERSATION : Créer un titre et sauvegarder
                print("📝 Création d'une nouvelle conversation...")
                
                # Génération du titre avec Llama 3 (3-5 mots) - Ollama local
                title_prompt = f"Génère un titre court de 3-5 mots maximum pour cette question : '{question}'. Réponds UNIQUEMENT avec le titre, sans guillemets ni ponctuation finale."
                title_completion = ollama.chat(
                    model='llama3.2:1b',
                    messages=[{"role": "user", "content": title_prompt}]
                )
                conversation_title = title_completion['message']['content'].strip()
                
                # Création de l'entrée dans la table chats
                chat_messages = [
                    {"role": "user", "content": question},
                    {"role": "assistant", "content": bot_response}
                ]
                
                insert_response = supabase.from_("chats").insert({
                    "user_id": user_id,
                    "title": conversation_title,
                    "messages": chat_messages,
                    "last_message_at": "now()"
                }).execute()
                
                if insert_response.data and len(insert_response.data) > 0:
                    conversation_id = insert_response.data[0]["id"]
                    print(f"✅ Conversation créée : {conversation_id} - '{conversation_title}'")
                else:
                    print("⚠️ Erreur création conversation")
                    
            else:
                # CONVERSATION EXISTANTE : Mettre à jour
                print(f"📝 Mise à jour conversation existante : {chat_id}")
                
                # Récupérer l'historique actuel
                chat_response = supabase.from_("chats").select("messages, title").eq("id", chat_id).single().execute()
                
                if chat_response.data:
                    existing_messages = chat_response.data.get("messages", [])
                    conversation_title = chat_response.data.get("title")
                    
                    # Ajouter les nouveaux messages
                    existing_messages.append({"role": "user", "content": question})
                    existing_messages.append({"role": "assistant", "content": bot_response})
                    
                    # Mise à jour de la conversation
                    update_response = supabase.from_("chats").update({
                        "messages": existing_messages,
                        "last_message_at": "now()"
                    }).eq("id", chat_id).execute()
                    
                    if update_response.data:
                        print(f"✅ Conversation mise à jour : {chat_id}")
                    else:
                        print("⚠️ Erreur mise à jour conversation")
                else:
                    print(f"⚠️ Conversation {chat_id} introuvable")
                    
        except Exception as save_error:
            print(f"⚠️ Erreur sauvegarde conversation : {save_error}")
        
        # Documents déjà nettoyés après réception Supabase
        response_data = {
            "answer": bot_response, 
            "documents": sources
        }
        
        # Ajouter les infos de conversation si nouvelle
        if conversation_id and conversation_id != chat_id:
            response_data["chatId"] = conversation_id
            response_data["title"] = conversation_title
        
        return response_data

    except Exception as e:
        # GESTION D'ERREUR INCASSABLE : On renvoie toujours du JSON
        print(f"🔥 CRASH SERVEUR : {traceback.format_exc()}")
        return JSONResponse(status_code=500, content={"error": f"Erreur interne : {str(e)}"})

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

# --- ROUTES GESTION DES CONVERSATIONS ---

@app.get("/chats/{user_id}")
async def get_user_chats(user_id: str):
    """
    Récupère la liste des conversations d'un utilisateur pour la sidebar
    """
    try:
        response = supabase.from_("chats")\
            .select("id, title, last_message_at, created_at, is_pinned")\
            .eq("user_id", user_id)\
            .order("last_message_at", desc=True)\
            .execute()
        
        if response.data:
            print(f"✅ {len(response.data)} conversation(s) trouvée(s) pour {user_id}")
            return {"chats": response.data}
        else:
            return {"chats": []}
            
    except Exception as e:
        print(f"❌ Erreur récupération chats: {e}")
        return JSONResponse(status_code=500, content={"error": str(e)})

@app.get("/chat/{chat_id}")
async def get_chat_history(chat_id: str):
    """
    Récupère l'historique complet d'une conversation
    """
    try:
        response = supabase.from_("chats")\
            .select("id, title, messages, created_at")\
            .eq("id", chat_id)\
            .single()\
            .execute()
        
        if response.data:
            print(f"✅ Conversation {chat_id} récupérée")
            return response.data
        else:
            return JSONResponse(status_code=404, content={"error": "Conversation introuvable"})
            
    except Exception as e:
        print(f"❌ Erreur récupération chat: {e}")
        return JSONResponse(status_code=500, content={"error": str(e)})

@app.delete("/chat/{chat_id}")
async def delete_chat(chat_id: str):
    """
    Supprime une conversation
    """
    try:
        response = supabase.from_("chats")\
            .delete()\
            .eq("id", chat_id)\
            .execute()
        
        print(f"🗑️ Conversation {chat_id} supprimée")
        return {"success": True, "message": "Conversation supprimée"}
            
    except Exception as e:
        print(f"❌ Erreur suppression chat: {e}")
        return JSONResponse(status_code=500, content={"error": str(e)})

# --- ROUTES GESTION DES DOCUMENTS PERSONNELS ---

def _get_user_profile(user_id: str):
    """
    Récupère le profil utilisateur (path, role)
    """
    try:
        profile_response = supabase.from_("profiles")\
            .select("id, path, role, full_name, email")\
            .eq("id", user_id)\
            .single()\
            .execute()

        return profile_response.data if profile_response.data else None
    except Exception as e:
        print(f"❌ Erreur récupération profil: {e}")
        return None

def _get_descendant_ids(user_path: str):
    """
    Retourne les IDs des descendants (et self) à partir d'un path ltree
    """
    try:
        profiles_response = supabase.from_("profiles")\
            .select("id, path")\
            .execute()

        ids = []
        if profiles_response.data:
            for p in profiles_response.data:
                p_path = str(p.get("path") or "")
                if p_path == user_path or p_path.startswith(user_path + "."):
                    ids.append(p.get("id"))

        return ids
    except Exception as e:
        print(f"❌ Erreur récupération descendants: {e}")
        return []

def _get_ancestor_ids(user_path: str):
    """
    Retourne les IDs des ascendants (parents) à partir d'un path ltree
    """
    try:
        if not user_path:
            return []

        parts = user_path.split(".")
        prefixes = []
        for i in range(1, len(parts)):
            prefixes.append(".".join(parts[:i]))

        profiles_response = supabase.from_("profiles")\
            .select("id, path")\
            .execute()

        ids = []
        if profiles_response.data:
            for p in profiles_response.data:
                p_path = str(p.get("path") or "")
                if p_path in prefixes:
                    ids.append(p.get("id"))

        return ids
    except Exception as e:
        print(f"❌ Erreur récupération ascendants: {e}")
        return []

@app.get("/user-documents/{user_id}")
async def get_user_documents(user_id: str):
    """
    Récupère tous les documents personnels d'un utilisateur (scope='personal')
    """
    try:
        _sync_missing_chunks_for_user(user_id)
        response = supabase.from_("documents")\
            .select("id, filename, file_size, created_at, file_type, scope")\
            .eq("owner_id", user_id)\
            .eq("scope", "personal")\
            .order("created_at", desc=True)\
            .execute()
        
        if response.data:
            # Convertir pour compatibilité frontend
            documents = []
            for doc in response.data:
                documents.append({
                    "id": doc.get("id"),
                    "filename": doc.get("filename"),
                    "size": doc.get("file_size", 0),  # Convertir file_size en size
                    "created_at": doc.get("created_at"),
                    "file_type": doc.get("file_type")
                })
            print(f"✅ {len(documents)} document(s) personnel(s) trouvé(s) pour {user_id}")
            return {"documents": documents}
        else:
            print(f"ℹ️ Aucun document trouvé pour {user_id}")
            return {"documents": []}
            
    except Exception as e:
        print(f"❌ Erreur récupération documents: {e}")
        return JSONResponse(status_code=500, content={"error": str(e)})
        return JSONResponse(status_code=500, content={"error": str(e)})

# --- ROUTES DOCUMENTS PARTAGÉS ---

@app.get("/shared-documents/team/{user_id}")
async def get_team_shared_documents(user_id: str):
    """
    Récupère les documents partagés par l'utilisateur et ses descendants (scope='team')
    """
    try:
        _sync_missing_chunks_for_user(user_id)
        user_profile = _get_user_profile(user_id)
        if not user_profile or not user_profile.get("path"):
            return {"documents": []}

        user_path = str(user_profile.get("path"))
        descendant_ids = _get_descendant_ids(user_path)

        if not descendant_ids:
            return {"documents": []}

        response = supabase.from_("documents")\
            .select("id, filename, file_size, created_at, file_type, scope, owner_id, storage_path")\
            .in_("owner_id", descendant_ids)\
            .eq("scope", "team")\
            .order("created_at", desc=True)\
            .execute()

        documents = []
        if response.data:
            owner_ids = list({doc.get("owner_id") for doc in response.data if doc.get("owner_id")})
            owners_response = supabase.from_("profiles")\
                .select("id, full_name, email")\
                .in_("id", owner_ids)\
                .execute()

            owners_map = {o["id"]: o for o in (owners_response.data or [])}

            for doc in response.data:
                owner = owners_map.get(doc.get("owner_id"))
                documents.append({
                    "id": doc.get("id"),
                    "filename": doc.get("filename"),
                    "size": doc.get("file_size", 0),
                    "created_at": doc.get("created_at"),
                    "file_type": doc.get("file_type"),
                    "owner_id": doc.get("owner_id"),
                    "owner_name": owner.get("full_name") if owner else None,
                    "owner_email": owner.get("email") if owner else None,
                    "storage_url": _create_signed_url(doc.get("storage_path")),
                })

        return {"documents": documents}

    except Exception as e:
        print(f"❌ Erreur récupération documents partagés (team): {e}")
        return JSONResponse(status_code=500, content={"error": str(e)})


@app.get("/shared-documents/parents/{user_id}")
async def get_parents_shared_documents(user_id: str):
    """
    Récupère les documents partagés par les supérieurs (scope='corporate')
    DEPRECATED: Utiliser /shared-documents/superiors/{user_id} à la place
    """
    try:
        _sync_missing_chunks_for_user(user_id)
        user_profile = _get_user_profile(user_id)
        if not user_profile or not user_profile.get("path"):
            return {"documents": []}

        user_path = str(user_profile.get("path"))
        ancestor_ids = _get_ancestor_ids(user_path)

        if not ancestor_ids:
            return {"documents": []}

        response = supabase.from_("documents")\
            .select("id, filename, file_size, created_at, file_type, scope, owner_id, storage_path")\
            .in_("owner_id", ancestor_ids)\
            .eq("scope", "corporate")\
            .order("created_at", desc=True)\
            .execute()

        documents = []
        if response.data:
            owner_ids = list({doc.get("owner_id") for doc in response.data if doc.get("owner_id")})
            owners_response = supabase.from_("profiles")\
                .select("id, full_name, email")\
                .in_("id", owner_ids)\
                .execute()

            owners_map = {o["id"]: o for o in (owners_response.data or [])}

            for doc in response.data:
                owner = owners_map.get(doc.get("owner_id"))
                documents.append({
                    "id": doc.get("id"),
                    "filename": doc.get("filename"),
                    "size": doc.get("file_size", 0),
                    "created_at": doc.get("created_at"),
                    "file_type": doc.get("file_type"),
                    "owner_id": doc.get("owner_id"),
                    "owner_name": owner.get("full_name") if owner else None,
                    "owner_email": owner.get("email") if owner else None,
                    "storage_url": _create_signed_url(doc.get("storage_path")),
                })

        return {"documents": documents}

    except Exception as e:
        print(f"❌ Erreur récupération documents partagés (supérieurs): {e}")
        return JSONResponse(status_code=500, content={"error": str(e)})


@app.get("/shared-documents/superiors/{user_id}")
async def get_superiors_shared_documents(user_id: str):
    """
    Récupère les documents partagés par les supérieurs hiérarchiques (scope='corporate')
    """
    try:
        _sync_missing_chunks_for_user(user_id)
        user_profile = _get_user_profile(user_id)
        if not user_profile or not user_profile.get("path"):
            return {"documents": []}

        user_path = str(user_profile.get("path"))
        ancestor_ids = _get_ancestor_ids(user_path)

        if not ancestor_ids:
            return {"documents": []}

        response = supabase.from_("documents")\
            .select("id, filename, file_size, created_at, file_type, scope, owner_id, storage_path")\
            .in_("owner_id", ancestor_ids)\
            .eq("scope", "corporate")\
            .order("created_at", desc=True)\
            .execute()

        documents = []
        if response.data:
            owner_ids = list({doc.get("owner_id") for doc in response.data if doc.get("owner_id")})
            owners_response = supabase.from_("profiles")\
                .select("id, full_name, email")\
                .in_("id", owner_ids)\
                .execute()

            owners_map = {o["id"]: o for o in (owners_response.data or [])}

            for doc in response.data:
                owner = owners_map.get(doc.get("owner_id"))
                documents.append({
                    "id": doc.get("id"),
                    "filename": doc.get("filename"),
                    "size": doc.get("file_size", 0),
                    "created_at": doc.get("created_at"),
                    "file_type": doc.get("file_type"),
                    "owner_id": doc.get("owner_id"),
                    "owner_name": owner.get("full_name") if owner else None,
                    "owner_email": owner.get("email") if owner else None,
                    "storage_url": _create_signed_url(doc.get("storage_path")),
                })

        return {"documents": documents}

    except Exception as e:
        print(f"❌ Erreur récupération documents partagés (supérieurs): {e}")
        return JSONResponse(status_code=500, content={"error": str(e)})


@app.post("/shared-documents/upload")
async def upload_shared_document(
    file: UploadFile = File(...),
    user_id: str = Form(...)
):
    """
    Upload un document partagé (scope='team')
    """
    temp_file_path = None
    try:
        temp_file_path = f"temp_{uuid.uuid4()}_{file.filename}"
        file_content = await file.read()
        with open(temp_file_path, "wb") as f:
            f.write(file_content)

        extracted_text, file_type = process_uploaded_file(temp_file_path, file.filename)

        if not extracted_text or len(extracted_text.strip()) < 10:
            raise HTTPException(status_code=400, detail="Aucun texte extrait du document")

        storage_file_path = f"{user_id}/{uuid.uuid4()}_{file.filename}"
        storage_path = None

        try:
            with open(temp_file_path, "rb") as storage_file:
                storage_content = storage_file.read()

            supabase.storage.from_("documents").upload(
                storage_file_path,
                storage_content,
                file_options={"content-type": file.content_type or "application/octet-stream"}
            )
            storage_path = storage_file_path
        except Exception as storage_error:
            print(f"⚠️ Erreur Storage: {storage_error}")

        store_result = _store_document_with_chunks(
            filename=file.filename,
            extracted_text=extracted_text,
            file_type=file_type,
            owner_id=user_id,
            scope="team",
            file_size=os.path.getsize(temp_file_path),
            storage_path=storage_path,
            storage_url=None
        )

        return {
            "success": True,
            "message": "Document partagé sauvegardé",
            "document": store_result["document"],
            "chunks_count": store_result["chunks_count"]
        }

    except Exception as e:
        print(f"❌ Erreur upload document partagé: {e}")
        return JSONResponse(status_code=500, content={"error": str(e)})
    finally:
        if temp_file_path and os.path.exists(temp_file_path):
            try:
                os.remove(temp_file_path)
            except:
                pass


@app.get("/shared-documents/{doc_id}/content")
async def get_shared_document_content(doc_id: str, user_id: str):
    """
    Récupère le contenu d'un document partagé si l'utilisateur y a accès
    """
    try:
        user_profile = _get_user_profile(user_id)
        if not user_profile or not user_profile.get("path"):
            return JSONResponse(status_code=403, content={"error": "Accès refusé"})

        user_path = str(user_profile.get("path"))

        response = supabase.from_("documents")\
            .select("id, content, storage_path, filename, file_type, owner_id, scope")\
            .eq("id", doc_id)\
            .single()\
            .execute()

        if not response.data:
            return JSONResponse(status_code=404, content={"error": "Document introuvable"})

        doc = response.data
        doc_scope = doc.get("scope")
        owner_id = doc.get("owner_id")

        # Autoriser si owner
        if owner_id == user_id:
            allowed = True
        else:
            allowed = False
            if doc_scope == "team":
                owner_profile = _get_user_profile(owner_id)
                owner_path = str(owner_profile.get("path")) if owner_profile else None
                if owner_path and user_path and owner_path.startswith(user_path + "."):
                    allowed = True
            elif doc_scope == "corporate":
                owner_profile = _get_user_profile(owner_id)
                owner_path = str(owner_profile.get("path")) if owner_profile else None
                if owner_path and user_path and user_path.startswith(owner_path + "."):
                    allowed = True

        if not allowed:
            return JSONResponse(status_code=403, content={"error": "Accès refusé"})

        return {
            "content": doc.get("content", ""),
            "storage_url": _create_signed_url(doc.get("storage_path")),
            "storage_path": doc.get("storage_path"),
            "filename": doc.get("filename"),
            "file_type": doc.get("file_type")
        }

    except Exception as e:
        print(f"❌ Erreur récupération contenu partagé: {e}")
        return JSONResponse(status_code=500, content={"error": str(e)})


@app.delete("/shared-documents/{doc_id}")
async def delete_shared_document(doc_id: str, user_id: str):
    """
    Supprime un document partagé si l'utilisateur est le propriétaire
    """
    try:
        response = supabase.from_("documents")\
            .select("owner_id")\
            .eq("id", doc_id)\
            .single()\
            .execute()

        if not response.data:
            return JSONResponse(status_code=404, content={"error": "Document introuvable"})

        if response.data.get("owner_id") != user_id:
            return JSONResponse(status_code=403, content={"error": "Suppression non autorisée"})

        supabase.from_("documents")\
            .delete()\
            .eq("id", doc_id)\
            .execute()

        return {"success": True, "message": "Document supprimé"}

    except Exception as e:
        print(f"❌ Erreur suppression document partagé: {e}")
        return JSONResponse(status_code=500, content={"error": str(e)})

@app.post("/user-documents/upload")
async def upload_user_document(
    file: UploadFile = File(...),
    user_id: str = Form(...)
):
    """
    Upload un document personnel pour un utilisateur
    """
    temp_file_path = None
    try:
        # Sauvegarde temporaire
        temp_file_path = f"temp_{uuid.uuid4()}_{file.filename}"
        
        file_content = await file.read()
        with open(temp_file_path, "wb") as f:
            f.write(file_content)
        
        # Extraction du contenu
        extracted_text, file_type = process_uploaded_file(temp_file_path, file.filename)
        
        if not extracted_text or len(extracted_text.strip()) < 10:
            raise HTTPException(status_code=400, detail="Aucun texte extrait du document")
        
        # Upload du fichier original dans Supabase Storage
        storage_file_path = f"{user_id}/{uuid.uuid4()}_{file.filename}"
        storage_path = None
        
        try:
            # Lire le contenu du fichier temporaire pour l'upload Storage
            with open(temp_file_path, "rb") as storage_file:
                storage_content = storage_file.read()
            
            storage_response = supabase.storage.from_("documents").upload(
                storage_file_path,
                storage_content,
                file_options={"content-type": file.content_type or "application/octet-stream"}
            )
            storage_path = storage_file_path
            print(f"📦 Fichier uploadé dans Storage: {storage_file_path}")
        except Exception as storage_error:
            print(f"⚠️ Erreur Storage: {storage_error}")
            import traceback
            traceback.print_exc()
        
        store_result = _store_document_with_chunks(
            filename=file.filename,
            extracted_text=extracted_text,
            file_type=file_type,
            owner_id=user_id,
            scope="personal",
            file_size=os.path.getsize(temp_file_path),
            storage_path=storage_path,
            storage_url=None
        )
        print(f"💾 Document sauvegardé: {file.filename} (chunks: {store_result['chunks_count']})")
        
        return {
            "success": True,
            "message": "Document et chunks sauvegardés avec succès",
            "document": store_result["document"],
            "chunks_count": store_result["chunks_count"]
        }
            
    except Exception as e:
        print(f"❌ Erreur upload document: {e}")
        return JSONResponse(status_code=500, content={"error": str(e)})
    finally:
        # Nettoyage fichier temporaire
        if temp_file_path and os.path.exists(temp_file_path):
            try:
                os.remove(temp_file_path)
            except:
                pass

@app.get("/user-documents/{doc_id}/content")
async def get_document_content(doc_id: str):
    """
    Récupère le contenu ou l'URL du fichier original
    """
    try:
        response = supabase.from_("documents")\
            .select("content, storage_path, filename, file_type")\
            .eq("id", doc_id)\
            .single()\
            .execute()
        
        if response.data:
            print(f"✅ Contenu document {doc_id} récupéré")
            return {
                "content": response.data.get("content", ""),
                "storage_url": _create_signed_url(response.data.get("storage_path")),
                "storage_path": response.data.get("storage_path"),
                "filename": response.data.get("filename"),
                "file_type": response.data.get("file_type")
            }
        else:
            return JSONResponse(status_code=404, content={"error": "Document introuvable"})
            
    except Exception as e:
        print(f"❌ Erreur récupération contenu: {e}")
        return JSONResponse(status_code=500, content={"error": str(e)})

@app.delete("/user-documents/{doc_id}")
async def delete_user_document(doc_id: str):
    """
    Supprime un document personnel (et ses chunks via CASCADE)
    """
    try:
        response = supabase.from_("documents")\
            .delete()\
            .eq("id", doc_id)\
            .execute()
        
        print(f"🗑️ Document {doc_id} supprimé (avec ses chunks)")
        return {"success": True, "message": "Document supprimé"}
            
    except Exception as e:
        print(f"❌ Erreur suppression document: {e}")
        return JSONResponse(status_code=500, content={"error": str(e)})

@app.post("/rag/search")
async def hybrid_rag_search(
    query: str = Form(...),
    user_id: str = Form(...),
    top_k: int = Form(3)
):
    """
    Recherche RAG hybride : dense (vectorielle) + lexicale
    Retourne les chunks les plus pertinents avec leurs sources
    """
    try:
        # Génération de l'embedding de la requête
        query_embedding = model.encode(query).tolist()
        
        # Recherche hybride (lexicale + dense) dans les chunks
        hybrid_search = supabase.rpc(
            'hybrid_search',
            {
                'query_text': query,
                'query_embedding': query_embedding,
                'match_threshold': 0.2,
                'match_count': max(top_k, 20)
            }
        ).execute()
        
        results = []
        if hybrid_search.data:
            user_profile = _get_user_profile(user_id)
            user_path = str(user_profile.get("path")) if user_profile else None

            docs_by_id = {}
            for chunk in hybrid_search.data:
                doc_id = chunk.get("document_id")
                if doc_id not in docs_by_id:
                    doc_info = {
                        "id": doc_id,
                        "filename": chunk.get("filename"),
                        "owner_id": chunk.get("owner_id"),
                        "scope": chunk.get("scope"),
                        "storage_path": chunk.get("storage_path")
                    }
                    doc_info["storage_url"] = _create_signed_url(doc_info.get("storage_path"))
                    docs_by_id[doc_id] = doc_info

                doc = docs_by_id.get(doc_id)
                if not doc:
                    continue

                doc_scope = doc.get("scope")
                doc_owner_id = doc.get("owner_id")

                keep_doc = False
                if doc_scope == "personal":
                    keep_doc = (doc_owner_id == user_id)
                elif doc_scope == "team":
                    if doc_owner_id == user_id:
                        keep_doc = True
                    else:
                        owner_profile = _get_user_profile(doc_owner_id)
                        owner_path = str(owner_profile.get("path")) if owner_profile else None
                        if owner_path and user_path and owner_path.startswith(user_path + "."):
                            keep_doc = True
                elif doc_scope == "corporate":
                    if doc_owner_id == user_id:
                        keep_doc = True
                    else:
                        owner_profile = _get_user_profile(doc_owner_id)
                        owner_path = str(owner_profile.get("path")) if owner_profile else None
                        if owner_path and user_path and user_path.startswith(owner_path + "."):
                            keep_doc = True

                if keep_doc:
                    results.append({
                        "chunk_text": chunk.get("chunk_text"),
                        "similarity": chunk.get("similarity"),
                        "document_id": doc_id,
                        "filename": doc.get("filename"),
                        "chunk_index": chunk.get("chunk_index"),
                        "storage_url": doc.get("storage_url")
                    })

        results = sorted(results, key=lambda r: r.get("similarity") or 0, reverse=True)[:top_k]
        
        print(f"🔍 RAG Search: {len(results)} chunks trouvés pour '{query[:50]}...'")
        return {
            "success": True,
            "query": query,
            "results": results,
            "count": len(results)
        }
    
    except Exception as e:
        print(f"❌ Erreur RAG search: {e}")
        import traceback
        traceback.print_exc()
        return JSONResponse(status_code=500, content={"error": str(e)})