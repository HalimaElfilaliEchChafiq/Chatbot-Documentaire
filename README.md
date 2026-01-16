# 🏢 Plateforme de Gestion Documentaire Hiérarchisée

![Status](https://img.shields.io/badge/Status-Production_Ready-brightgreen)
![Architecture](https://img.shields.io/badge/Architecture-Full_Stack-blue)
![Python](https://img.shields.io/badge/Python-3.11-green)
![Next.js](https://img.shields.io/badge/Frontend-Next.js_15-black)
![Supabase](https://img.shields.io/badge/Database-Supabase-green)
![AI](https://img.shields.io/badge/AI-RAG_+_LLM-purple)

**Auteur :** ELFILALI ECH-CHAFIQ HALIMA  
**Date :** Janvier 2026  
**Type :** Projet Métier - Plateforme ERP avec IA  

---

## 📄 Description du Projet

Cette plateforme est un **système de gestion documentaire intelligent** conçu pour les entreprises avec une structure hiérarchique stricte. Elle combine :

- 🤖 **Chatbot multimodal** (texte, image, audio, vidéo)
- 🏗️ **Gestion hiérarchique** avec validation managériale
- 🔍 **RAG (Retrieval-Augmented Generation)** pour recherche contextuelle
- 🔒 **Cloisonnement des données** selon 3 scopes (Personal, Team, Corporate)
- 💬 **Persistance des conversations** style ChatGPT
- 👤 **Gestion de profil** avec visualisation hiérarchique

Le système utilise une **architecture moderne full-stack** avec Next.js 15, FastAPI et Supabase, intégrant les dernières technologies d'IA (Llama 3.3-70b, Embeddings, OCR, Transcription audio).

---

## 🎯 Fonctionnalités Clés

### 🔐 Authentification Hiérarchique
* **Inscription avec Manager** : Les employés choisissent leur N+1 lors de l'inscription
* **Validation managériale** : Les managers valident ou refusent les demandes de leur branche
* **Structure ltree** : Chemins hiérarchiques automatiques (ex: `/root/manager/employee`)
* **Protection routes** : ValidationGuard empêche l'accès aux utilisateurs non validés

### 🤖 Chatbot Multimodal Avancé
* **Texte** : Questions en langage naturel
* **PDF** : Extraction texte avec PyMuPDF
* **Images** : OCR multilingue avec PaddleOCR v4
* **Audio** : Transcription avec Faster-Whisper (base, CPU)
* **Vidéo** : Extraction audio puis transcription avec MoviePy v2
* **Multi-fichiers** : Support jusqu'à 10 fichiers simultanés

### 📊 RAG Intelligent avec Filtrage Hiérarchique
* **Embeddings** : SentenceTransformer 384D (paraphrase-multilingual-MiniLM-L12-v2)
* **Recherche hybride** : Vectorielle (similarité) + Texte (ILIKE)
* **Filtrage hiérarchique** : Double sécurité (RLS Supabase + Backend Python)
* **3 Scopes documentaires** :
  - **Personal** : Documents privés (visible uniquement par moi)
  - **Team** : Documents partagés avec mes descendants
  - **Corporate** : Documents hérités de mes supérieurs
* **LLM** : Llama 3.3-70b-versatile (Groq API) pour génération réponses

### 💬 Système de Conversations Persistantes
* **Sauvegarde automatique** : Chaque échange est sauvegardé en BDD (JSONB)
* **Génération titres** : Llama 3 génère des titres intelligents (3-5 mots)
* **Sidebar ChatGPT-style** : Liste des conversations avec recherche et filtres
* **Historique complet** : Chargement d'anciennes conversations au clic
* **Actions** : Supprimer, créer nouvelle, reprendre ancienne

### 👤 Gestion de Profil Complète
* **Informations personnelles** : Nom, Email, Poste, Département, Rôle
* **Visualisation hiérarchique** :
  - Fil d'ariane complet (ex: `Admin > Chef RH > Moi`)
  - Manager direct avec infos détaillées
  - Badge si manager d'équipe
* **Sécurité** : Changement mot de passe avec validation ancien
* **Suppression compte** : Avec règle métier (blocage si manager actif)

### 👥 Gestion d'Équipe (Managers)
* **Demandes en attente** : Liste des employés à valider
* **Actions** : Valider (calcul automatique path ltree) / Refuser (suppression)
* **Équipe validée** : Vue complète des membres avec statistiques
* **Permissions** : Seuls les managers voient cette page

---

## 🏗️ Architecture Technique

### Stack Technologique

#### Frontend
- **Framework :** Next.js 15 (App Router, React 19)
- **Language :** TypeScript
- **UI Library :** shadcn/ui + Tailwind CSS
- **Icons :** lucide-react
- **Auth :** Supabase Auth (@supabase/ssr)

#### Backend
- **Framework :** FastAPI (Python 3.11)
- **Server :** Uvicorn (ASGI)
- **API Style :** REST avec proxy routes Next.js

#### Base de Données
- **Provider :** Supabase (PostgreSQL 14+)
- **Extensions :**
  - `ltree` : Chemins hiérarchiques
  - `vector` : Embeddings (384 dimensions)
- **Security :** 19 RLS Policies actives
- **Triggers :** Auto-calcul paths, génération titres, timestamps

#### Intelligence Artificielle
- **LLM :** Groq API - Llama 3.3-70b-versatile
- **Embeddings :** SentenceTransformer (384D)
- **OCR :** PaddleOCR v4 (multilingue)
- **Transcription :** Faster-Whisper base (CPU)
- **Vidéo :** MoviePy v2 (extraction audio)
- **PDF :** PyMuPDF (extraction texte)

### Schéma Architecture

```
┌──────────────────────────────────────────────────┐
│          FRONTEND (Next.js 15)                   │
│  /home • /home/team • /home/profile              │
└──────────────────────────────────────────────────┘
                    ↓
┌──────────────────────────────────────────────────┐
│      PROXY API ROUTES (Next.js Edge)             │
│  /api/chat • /api/chats • /api/transcribe        │
└──────────────────────────────────────────────────┘
                    ↓
┌──────────────────────────────────────────────────┐
│           BACKEND API (FastAPI)                  │
│  RAG • OCR • Transcription • LLM                 │
└──────────────────────────────────────────────────┘
                    ↓
┌──────────────────────────────────────────────────┐
│      SUPABASE (PostgreSQL + Extensions)          │
│  profiles • documents • chats • departments      │
└──────────────────────────────────────────────────┘
```

---

## 🚀 Installation et Démarrage

### Prérequis
- Node.js 18+ et pnpm
- Python 3.11+
- Compte Supabase
- Clé API Groq

### 1. Cloner le Projet
```bash
git clone https://github.com/votre-repo/next-supabase-saas-kit-lite.git
cd next-supabase-saas-kit-lite
```

### 2. Configuration Frontend
```bash
# Installer les dépendances
pnpm install

# Créer .env.local
cp .env.example .env.local
```

Éditer `.env.local` :
```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
```

### 3. Configuration Backend
```bash
cd modules/chatbot_doc/api

# Créer environnement virtuel
python -m venv venv
source venv/bin/activate  # Windows: venv\Scripts\activate

# Installer dépendances
pip install -r requirements.txt
```

Créer `.env` dans `modules/chatbot_doc/api/` :
```env
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_KEY=your-service-role-key
GROQ_API_KEY=gsk_your_groq_key
```

### 4. Migration Base de Données
```bash
# Depuis la racine du projet
npx supabase link --project-ref your-project-ref
npx supabase db push
```

Ou manuellement :
1. Ouvrir Supabase Dashboard → SQL Editor
2. Copier/coller le contenu de `apps/web/supabase/migrations/20260114_hierarchical_system.sql`
3. Exécuter

### 5. Démarrer les Serveurs

**Terminal 1 - Backend Python :**
```bash
cd modules/chatbot_doc/api
python main.py
# → http://127.0.0.1:8000
```

**Terminal 2 - Frontend Next.js :**
```bash
pnpm run dev
# → http://localhost:3000
```

### 6. Première Utilisation
1. Accéder à `http://localhost:3000/auth/hierarchical-sign-up`
2. Créer le premier compte (sera auto-validé en "root")
3. Se connecter et accéder à `/home`
4. Commencer à poser des questions !

---

## 📂 Structure du Projet

```
next-supabase-saas-kit-lite/
├── apps/
│   └── web/
│       ├── app/
│       │   ├── home/
│       │   │   ├── page.tsx              # Chat principal + Sidebar
│       │   │   ├── team/page.tsx         # Gestion équipe
│       │   │   └── profile/page.tsx      # Profil utilisateur
│       │   ├── auth/
│       │   │   ├── hierarchical-sign-up/ # Inscription
│       │   │   └── pending/              # Attente validation
│       │   └── api/                      # Proxy routes
│       ├── config/
│       │   └── navigation.config.tsx     # Menu sidebar
│       └── supabase/
│           └── migrations/
│               └── 20260114_hierarchical_system.sql
│
├── modules/
│   └── chatbot_doc/
│       └── api/
│           ├── api.py                    # Routes FastAPI
│           ├── main.py                   # Lanceur Uvicorn
│           └── requirements.txt
│
├── packages/                             # Librairies internes
├── RAPPORT_PROJET_COMPLET.md            # 📋 Rapport détaillé
└── README.md                            # 📖 Ce fichier
```

---

## 🎯 Cas d'Usage

### Scénario 1 : Employé Recherche Info
1. Employé pose question : "Quelle est la procédure de congés ?"
2. Scope "Team" sélectionné
3. RAG recherche dans docs de sa branche hiérarchique
4. LLM génère réponse avec sources
5. Conversation sauvegardée automatiquement

### Scénario 2 : Manager Valide Recrue
1. Manager accède à `/home/team`
2. Voit demande d'employé en attente
3. Clique "Valider"
4. Path ltree calculé automatiquement : `/root/manager_id/employee_id`
5. Employé peut maintenant accéder au système

### Scénario 3 : Upload Document Corporate
1. Admin (root) upload "Règlement Intérieur.pdf"
2. Sélectionne scope "Corporate"
3. Document extrait, vectorisé, sauvegardé
4. Tous les employés de l'entreprise peuvent le consulter via RAG

### Scénario 4 : Consultation Historique
1. Utilisateur clique sur conversation ancienne dans sidebar
2. Historique complet se charge
3. Peut reprendre la conversation où elle s'était arrêtée

---

## 🔒 Sécurité

### Cloisonnement des Données
- **RLS Supabase** : 19 policies actives
- **Filtrage Backend** : Double vérification des paths ltree
- **Scopes stricts** : Personal/Team/Corporate

### Authentification
- **Supabase Auth** : JWT avec expiration
- **ValidationGuard** : Protection routes client-side
- **Callback vérification** : Vérification server-side `is_validated`

### Règles Métier
- ❌ Suppression compte impossible si manager actif
- ❌ Validation uniquement pour ses descendants directs
- ❌ Accès docs selon hiérarchie stricte

---

## 📊 Performances

| Opération | Temps Moyen |
|-----------|-------------|
| Transcription audio (30s) | ~2s |
| OCR image (1 page) | ~1s |
| Extraction PDF (10 pages) | ~500ms |
| RAG Search | ~300ms |
| LLM Response (Llama 3.3-70b) | ~2-3s |
| **Total Question → Réponse** | **~3-5s** |

---

## 📚 Documentation

- **[RAPPORT_PROJET_COMPLET.md](RAPPORT_PROJET_COMPLET.md)** : Documentation technique complète (50 pages)
  - Architecture détaillée
  - Flux de données
  - Schéma BDD
  - RLS Policies
  - Tests et validation
  - Déploiement production

---

## 🎓 Crédits et Licence

**Développé par :** ELFILALI ECH-CHAFIQ HALIMA  
**Date :** Janvier 2026  
**Contexte :** Projet Métier - Plateforme de Gestion Documentaire Intelligente  

**Technologies utilisées :**
- Next.js 15 (Vercel)
- FastAPI (Python)
- Supabase (PostgreSQL)
- Groq AI (Llama 3.3-70b)
- SentenceTransformers
- PaddleOCR
- Faster-Whisper
- MoviePy

**Licence :** Propriétaire - Tous droits réservés

---

## 📞 Contact et Support

Pour toute question ou suggestion concernant ce projet :

**Email :** elfilali.halima@exemple.com  
**GitHub :** [Votre profil GitHub]

---

## 🔜 Roadmap

### Prochaines Fonctionnalités
- [ ] Interface gestion documents personnels
- [ ] Interface gestion documents partagés
- [ ] Interface lecture documents corporate
- [ ] Recherche globale dans sidebar
- [ ] Notifications temps réel (validations, mentions)
- [ ] Analytics dashboard (stats utilisation)
- [ ] Export conversations en PDF
- [ ] Partage conversations entre collègues
- [ ] Support multilingue (i18n FR/EN/ES/AR)

### Optimisations Prévues
- [ ] Cache embeddings (Redis)
- [ ] Batching uploads parallèle
- [ ] CDN pour assets statiques
- [ ] Pagination conversations
- [ ] Microservices (RAG, OCR, Transcription séparés)

---

**⭐ Star ce projet si vous le trouvez utile !**

**Projet réalisé avec ❤️ par ELFILALI ECH-CHAFIQ HALIMA**#### Intelligence Artificielle
- **LLM :** Groq API - Llama 3.3-70b-versatile
- **Embeddings :** SentenceTransformer (384D)
- **OCR :** PaddleOCR v4 (multilingue)
- **Transcription :** Faster-Whisper base (CPU)
- **Vidéo :** MoviePy v2 (extraction audio)
- **PDF :** PyMuPDF (extraction texte)

---

## 🚀 Installation & Démarrage

### Prérequis
* Docker Desktop (installé et lancé).
* Node.js (v18+).
* Python 3.11 (Version stable requise pour compatibilité des librairies ML).

### 1. Clonage du projet
```bash
git clone [https://github.com/HalimaElfilaliEchChafiq/Chatbot-Documentaire.git](https://github.com/HalimaElfilaliEchChafiq/Chatbot-Documentaire.git)
cd Chatbot-Documentaire
```
### 2. Configuration de l'environnement
* Créer un fichier .env.local dans apps/web/ (Clés Supabase Frontend).
* Créer un fichier .env dans modules/chatbot_doc/api/ (Clés Supabase Service & Groq API).

### 3. Installation des dépendances
#### Frontend (Next.js) :

```bash
pnpm install
```
#### Backend IA (Python) :

```bash
cd modules/chatbot_doc/api
pip install fastapi uvicorn supabase python-dotenv sentence-transformers easyocr pymupdf groq mlflow pandas reportlab openpyxl
```
### ▶️ Lancement de l'Application
L'architecture nécessite de lancer 3 processus simultanément :

#### Terminal 1 : La Base de Données (Supabase)

```bash
pnpm run supabase:web:start
```
#### Terminal 2 : Le Site Web (Frontend)

```bash

pnpm run dev
Accès : http://localhost:3000
```
#### Terminal 3 : Le Cerveau IA (API Python)

```bash

cd modules/chatbot_doc/api
uvicorn api:app --reload --port 8000
```
