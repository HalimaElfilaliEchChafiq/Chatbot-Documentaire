import os
import fitz  # PyMuPDF
import easyocr
from dotenv import load_dotenv
from supabase import create_client, Client
from langchain_text_splitters import RecursiveCharacterTextSplitter
from sentence_transformers import SentenceTransformer

# --- CONFIGURATION ---
load_dotenv()
url = os.environ.get("SUPABASE_URL")
key = os.environ.get("SUPABASE_KEY")
supabase: Client = create_client(url, key)

print("⚙️  Chargement du modèle d'intelligence artificielle (Vecteurs)...")
# C'est le cerveau mathématique multilingue (FR/EN/AR)
embedding_model = SentenceTransformer('paraphrase-multilingual-MiniLM-L12-v2')

print("⚙️  Chargement des modèles OCR...")
reader_latin = easyocr.Reader(['fr', 'en'], gpu=False) 
reader_arabic = easyocr.Reader(['ar', 'en'], gpu=False)

# --- FONCTIONS DE LECTURE (YEUX) ---
def extract_text_from_image(filepath):
    print(f"👁️  OCR sur '{filepath}'...")
    result_latin = reader_latin.readtext(filepath, detail=0)
    result_arabic = reader_arabic.readtext(filepath, detail=0)
    return " ".join(result_latin) + " \n " + " ".join(result_arabic)

def extract_text_from_pdf(filepath):
    print(f"📖  Lecture PDF '{filepath}'...")
    doc = fitz.open(filepath)
    text = ""
    for page in doc:
        text += page.get_text() + "\n"
    return text

# --- FONCTION INTELLIGENTE (CERVEAU) ---
def process_and_store(filename, full_text):
    print(f"🧠 Traitement intelligent de '{filename}'...")

    # 1. Sauvegarder le document Parent (Texte Brut)
    # On vérifie d'abord s'il existe
    existing = supabase.table("document_content").select("id").eq("filename", filename).execute()
    if len(existing.data) > 0:
        print(f"⚠️ Le document '{filename}' existe déjà. On le met à jour.")
        # On pourrait supprimer l'ancien ici, mais pour l'instant on récupère juste son ID
        doc_id = existing.data[0]['id']
        # Optionnel : On supprime les vieux chunks pour les recréer proprement
        supabase.table("document_chunks").delete().eq("document_id", doc_id).execute()
    else:
        # Nouveau document
        data, _ = supabase.table("document_content").insert({
            "filename": filename,
            "content": full_text
        }).execute()
        doc_id = data[1][0]['id'] # Récupération de l'ID créé

    # 2. Découpage (Chunking)
    print("🔪 Découpage du texte en morceaux...")
    text_splitter = RecursiveCharacterTextSplitter(
        chunk_size=500,    # Taille de chaque morceau
        chunk_overlap=50   # Petit chevauchement pour ne pas couper une phrase
    )
    chunks = text_splitter.split_text(full_text)
    print(f"   -> {len(chunks)} morceaux créés.")

    # 3. Vectorisation & Sauvegarde
    print("🧮 Calcul des vecteurs et sauvegarde...")
    
    chunks_data = []
    for chunk_content in chunks:
        # Calcul du vecteur (La magie mathématique)
        vector = embedding_model.encode(chunk_content).tolist()
        
        chunks_data.append({
            "document_id": doc_id,
            "content": chunk_content,
            "embedding": vector  # RAG Dense
            # Note : Le 'fts' (Lexical) est géré automatiquement par Supabase en arrière-plan souvent, 
            # ou on peut l'ajouter ici, mais commençons par le Dense.
        })

    # Envoi en masse vers Supabase
    if chunks_data:
        supabase.table("document_chunks").insert(chunks_data).execute()
        print("✅ Tous les morceaux sont mémorisés dans le Cerveau !")

# --- ORCHESTRE PRINCIPAL ---
def main():
    print("\n🚀 Démarrage de l'indexation...")
    
    # 1. Lister les fichiers du placard
    try:
        response = supabase.storage.from_("documents").list()
    except Exception as e:
        print(f"❌ Erreur connexion Supabase : {e}")
        return

    # 2. Traiter chaque fichier
    for file in response:
        filename = file['name']
        if filename.startswith('.'): continue # Ignorer les fichiers cachés

        print(f"\n--- Traitement de : {filename} ---")
        
        # A. Télécharger
        try:
            data = supabase.storage.from_("documents").download(filename)
            with open(filename, "wb") as f:
                f.write(data)
        except Exception as e:
            print(f"❌ Erreur téléchargement : {e}")
            continue

        # B. Extraire le texte
        text = ""
        if filename.lower().endswith(('.png', '.jpg', '.jpeg')):
            text = extract_text_from_image(filename)
        elif filename.lower().endswith('.pdf'):
            text = extract_text_from_pdf(filename)
        
        # C. Si texte trouvé, on lance l'intelligence
        if text:
            process_and_store(filename, text)
        else:
            print("⚠️ Aucun texte trouvé.")

        # D. Nettoyage
        if os.path.exists(filename):
            os.remove(filename)

if __name__ == "__main__":
    main()