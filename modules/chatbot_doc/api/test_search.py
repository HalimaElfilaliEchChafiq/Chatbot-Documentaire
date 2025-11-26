import os
from dotenv import load_dotenv
from supabase import create_client, Client
from sentence_transformers import SentenceTransformer

# 1. Configuration
load_dotenv()
url = os.environ.get("SUPABASE_URL")
key = os.environ.get("SUPABASE_KEY")
supabase: Client = create_client(url, key)

# 2. Charger le même cerveau que pour l'apprentissage
print("🧠 Chargement du modèle IA...")
model = SentenceTransformer('paraphrase-multilingual-MiniLM-L12-v2')

# --- LA QUESTION DU PROFESSEUR ---
question = "C'est quoi Leafy ?"  # On pose une question sur ton image
print(f"\n❓ Question : {question}")

# 3. Transformer la question en Vecteur (Nombres)
query_vector = model.encode(question).tolist()

# 4. Appeler le Bibliothécaire (La fonction SQL hybrid_search)
print("🔎 Recherche dans la base de données...")

try:
    response = supabase.rpc("hybrid_search", {
        "query_text": question,
        "query_embedding": query_vector,
        "match_threshold": 0.0, # On veut une similarité d'au moins 30%
        "match_count": 3        # Donne-moi les 3 meilleurs résultats
    }).execute()

    # 5. Afficher les résultats
    print(f"\n✅ Résultats trouvés : {len(response.data)}")
    
    for resultat in response.data:
        score = round(resultat['similarity'] * 100, 1)
        print(f"\n--- Pertinence : {score}% (Fichier: {resultat['filename']}) ---")
        print(f"Extrait : {resultat['content'][:200]}...") # On affiche le début du texte

except Exception as e:
    print(f"❌ Erreur : {e}")