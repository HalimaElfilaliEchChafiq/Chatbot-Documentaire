# 🤖 Chatbot Documentaire Multimodal 

![Status](https://img.shields.io/badge/Status-Development-yellow)
![Architecture](https://img.shields.io/badge/Architecture-Microservices-blue)
![Python](https://img.shields.io/badge/Python-3.11-green)
![Next.js](https://img.shields.io/badge/Frontend-Next.js-black)

## 📄 Description du Projet

Ce projet est un assistant conversationnel intelligent conçu pour l'industrie 4.0. Il permet aux opérateurs et ingénieurs d'interroger des documents techniques complexes (manuels, procédures FMEA, plans) via une interface multimodale.

Le système repose sur une architecture **Micro-services** et utilise un **RAG Hybride (Retrieval-Augmented Generation)** pour garantir des réponses précises, sourcées et sans hallucinations.

---

### 🎯 Fonctionnalités Clés (Cahier des Charges)

* **RAG Hybride :** Combinaison de recherche vectorielle (Dense - *sens*) et lexicale (Mots-clés - *exactitude*) via Supabase (pgvector).
* **Multimodalité :** Architecture prête pour le support des entrées Texte, Voix (ASR) et Images.
* **Traitement Documentaire (ETL) :**
    * Extraction de texte sur images et schémas complexes via **EasyOCR** (Stratégie Double Passage Latin/Arabe).
    * Lecture de PDF techniques via **PyMuPDF**.
* **Intelligence Générative :** Utilisation de **Llama 3 (via Groq)** pour la synthèse des réponses et le raisonnement contextuel.
* **Sécurité & Administration :** Interface Admin dédiée pour l'upload sécurisé des fichiers (RBAC) et gestion du cycle de vie des documents.
* **Traçabilité & MLOps :** Intégration de **MLflow** pour l'audit et le suivi des expériences (questions/réponses).
* **Exports Normalisés :** Génération de rapports de recherche au format **PDF** et **Excel**.

---

## 🏗️ Architecture Technique

Le projet respecte une séparation stricte des responsabilités (Separation of Concerns) :

### 1. Frontend (Interface Utilisateur)
* **Technologie :** Next.js 15 (React) / TypeScript.
* **Rôle :** Gestion de l'interface, authentification utilisateur, chat interactif.
* **Spécificité :** Utilisation d'un Proxy API (`route.ts`) pour sécuriser les communications avec le backend IA et masquer l'architecture interne.

### 2. Backend IA (Le Cerveau)
* **Technologie :** Python 3.11 / FastAPI.
* **Rôle :** Traitement lourd, OCR, Vectorisation, Orchestration du RAG.
* **Modèles IA :**
    * Embedding : `paraphrase-multilingual-MiniLM-L12-v2` (384 dimensions).
    * LLM : `llama-3.3-70b-versatile` (via API Groq).

### 3. Base de Données (La Mémoire)
* **Technologie :** Supabase (PostgreSQL).
* **Rôle :** * Stockage des utilisateurs (Auth).
    * Stockage des fichiers bruts (Storage Bucket).
    * Stockage des vecteurs et indexation hybride (pgvector).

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
### 📂 Structure du Projet (Conforme au Module Standard)
L'architecture respecte la structure modulaire imposée :

Plaintext

/
├── apps/web/                  # Application Next.js (UI & Proxy)
│   ├── app/home/              # Page Principale (Chat + Admin)
│   └── app/api/chat/          # API Route (Relais vers Python)
│
├── modules/chatbot_doc/       # Module Métier (IA)
│   ├── api/                   # Backend Python (FastAPI)
│   │   ├── api.py             # Serveur & Endpoints (/chat, /export)
│   │   ├── main.py            # Script d'Ingestion & OCR
│   │   └── mlruns/            # Logs MLflow (Traçabilité)
│   ├── ui/                    # Composants UI spécifiques
│   └── module.yaml            # Définition du module (Métadonnées)
│
└── supabase/                  # Migrations SQL & Config

### 🛡️ Justifications Techniques

Pourquoi Python 3.11 ? Pour garantir la stabilité des bibliothèques scientifiques (torch, easyocr) qui ne supportent pas encore les versions expérimentales comme 3.14.

Pourquoi EasyOCR ? Contrairement à Tesseract, il gère nativement le multilingue (Arabe/Français) et la détection de texte non-linéaire (schémas industriels).

Pourquoi FastAPI ? Pour sa rapidité d'exécution asynchrone et sa validation stricte des données via Pydantic, essentielle pour une API IA robuste.

Anti-Hallucination : Implémentée via un System Prompt strict injectant uniquement le contexte retrouvé dans la base vectorielle lors de la génération.

Auteur : Halima Elfilali Ech-Chafiq Projet Chatbot Docummentaire - 2025

