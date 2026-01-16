# Plateforme de Gestion Documentaire Hiérarchisée avec Intelligence Artificielle

![Status](https://img.shields.io/badge/Status-Production_Ready-brightgreen)
![Architecture](https://img.shields.io/badge/Architecture-Full_Stack-blue)
![Python](https://img.shields.io/badge/Python-3.11-green)
![Next.js](https://img.shields.io/badge/Frontend-Next.js_15-black)
![Supabase](https://img.shields.io/badge/Database-Supabase-green)
![AI](https://img.shields.io/badge/AI-RAG_+_LLM-purple)

**Auteur:** ELFILALI ECH-CHAFIQ HALIMA  
**Date:** Janvier 2026  
**Type:** Projet Métier - Plateforme de Gestion Documentaire Intelligente

---

## Description du Projet

Cette plateforme est un système de gestion documentaire intelligent conçu pour les entreprises avec une structure hiérarchique stricte. Le système combine:

- **Chatbot multimodal** supportant texte, images, audio, vidéo et PDF
- **Gestion hiérarchique** avec validation managériale et contrôle d'accès
- **RAG (Retrieval-Augmented Generation)** pour recherche contextuelle dans les documents
- **Cloisonnement des données** selon trois scopes: Personal, Team, Corporate
- **Persistance des conversations** avec historique complet
- **Gestion de profil** avec visualisation de la hiérarchie organisationnelle

L'architecture full-stack repose sur Next.js 15, FastAPI et Supabase, intégrant les technologies d'intelligence artificielle modernes pour le traitement multimodal et la génération de réponses contextuelles.

---

## Fonctionnalités Principales

### Authentification Hiérarchique

- **Inscription avec Manager**: Les employés sélectionnent leur N+1 lors de l'inscription
- **Validation managériale**: Les managers valident ou refusent les demandes de leur branche
- **Structure ltree**: Chemins hiérarchiques automatiques (format: `/root/manager/employee`)
- **Protection des routes**: ValidationGuard empêche l'accès aux utilisateurs non validés

### Chatbot Multimodal

**Formats supportés:**

| Format | Technologie | Fonctionnalité |
|--------|-------------|----------------|
| Texte | Traitement direct | Questions en langage naturel |
| PDF | PyMuPDF | Extraction de texte |
| Images | PaddleOCR v4 | OCR multilingue |
| Audio | Faster-Whisper (base, CPU) | Transcription automatique |
| Vidéo | MoviePy v2 + Faster-Whisper | Extraction audio et transcription |

**Capacités:**
- Support multi-fichiers (jusqu'à 10 fichiers simultanés)
- Traitement parallèle des documents
- Détection automatique du type de contenu

### RAG Intelligent avec Filtrage Hiérarchique

**Composants techniques:**

| Composant | Technologie | Spécifications |
|-----------|-------------|----------------|
| Embeddings | SentenceTransformer | 384D (paraphrase-multilingual-MiniLM-L12-v2) |
| Recherche | Hybride | Vectorielle (similarité cosinus) + Texte (ILIKE) |
| Filtrage | Double sécurité | RLS Supabase + Backend Python |
| LLM | Groq API | Llama 3.3-70b-versatile |

**Scopes documentaires:**

| Scope | Visibilité | Cas d'usage |
|-------|-----------|-------------|
| Personal | Utilisateur uniquement | Documents privés |
| Team | Descendants hiérarchiques | Partage avec l'équipe |
| Corporate | Hérités des supérieurs | Documents d'entreprise |

### Système de Conversations Persistantes

- **Sauvegarde automatique**: Chaque échange stocké en base de données (format JSONB)
- **Génération de titres**: Llama 3 génère des titres intelligents (3-5 mots)
- **Interface de navigation**: Sidebar avec liste des conversations et recherche
- **Historique complet**: Chargement des anciennes conversations
- **Actions disponibles**: Créer, supprimer, reprendre une conversation

### Gestion de Profil

**Informations affichées:**
- Données personnelles (nom, email, poste, département, rôle)
- Visualisation hiérarchique avec fil d'ariane complet
- Manager direct avec informations détaillées
- Badge de manager si applicable

**Fonctionnalités:**
- Modification du mot de passe avec validation
- Suppression de compte (avec règle métier: blocage si manager actif)

### Gestion d'Équipe (Managers uniquement)

- **Demandes en attente**: Liste des employés à valider avec détails complets
- **Actions de validation**: Validation (calcul automatique path ltree) ou refus (suppression)
- **Vue d'équipe**: Liste complète des membres validés avec statistiques
- **Contrôle d'accès**: Page accessible uniquement aux managers

---

## Architecture Technique

### Stack Technologique

**Frontend**

| Composant | Technologie | Version |
|-----------|-------------|---------|
| Framework | Next.js | 15 |
| Language | TypeScript | 5.x |
| UI Library | shadcn/ui + Tailwind CSS | Latest |
| Icons | lucide-react | Latest |
| Authentication | @supabase/ssr | Latest |

**Backend**

| Composant | Technologie | Version |
|-----------|-------------|---------|
| Framework | FastAPI | 0.100+ |
| Language | Python | 3.11 |
| Server | Uvicorn | Latest |
| Architecture | REST API | - |

**Base de Données**

| Composant | Technologie | Spécifications |
|-----------|-------------|----------------|
| Provider | Supabase | PostgreSQL 14+ |
| Extensions | ltree | Chemins hiérarchiques |
| Extensions | vector | Embeddings (384 dimensions) |
| Sécurité | RLS Policies | 19 policies actives |
| Automatisations | Triggers | Calcul paths, génération titres |

**Intelligence Artificielle**

| Composant | Modèle/Bibliothèque | Spécifications |
|-----------|---------------------|----------------|
| LLM | Llama 3.3-70b-versatile (Groq API) | Génération de réponses |
| Embeddings | paraphrase-multilingual-MiniLM-L12-v2 | 384 dimensions |
| OCR | PaddleOCR v4 | Support multilingue |
| Transcription audio | Faster-Whisper base | CPU optimized |
| Traitement vidéo | MoviePy v2 | Extraction audio |
| Extraction PDF | PyMuPDF | Parsing de documents |

### Schéma d'Architecture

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

## Installation et Configuration

### Prérequis

- Node.js 18+ et pnpm
- Python 3.11+
- Compte Supabase
- Clé API Groq

### Étape 1: Cloner le Projet

```bash
git clone https://github.com/HalimaElfilaliEchChafiq/Chatbot-Documentaire.git
cd Chatbot-Documentaire
```

### Étape 2: Configuration Frontend

```bash
# Installation des dépendances
pnpm install

# Création du fichier d'environnement
cp .env.example .env.local
```

Configuration du fichier `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
```

### Étape 3: Configuration Backend

```bash
cd modules/chatbot_doc/api

# Création de l'environnement virtuel
python -m venv venv

# Activation de l'environnement virtuel
# Windows:
venv\Scripts\activate
# Linux/Mac:
source venv/bin/activate

# Installation des dépendances
pip install -r requirements.txt
```

Configuration du fichier `.env` dans `modules/chatbot_doc/api/`:

```env
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_KEY=your-service-role-key
GROQ_API_KEY=gsk_your_groq_key
```

### Étape 4: Migration Base de Données

**Méthode 1: Via Supabase CLI**

```bash
npx supabase link --project-ref your-project-ref
npx supabase db push
```

**Méthode 2: Manuelle**

1. Ouvrir Supabase Dashboard → SQL Editor
2. Copier le contenu de `apps/web/supabase/migrations/20260114_hierarchical_system.sql`
3. Exécuter le script SQL

### Étape 5: Démarrage de l'Application

**Terminal 1 - Backend Python:**

```bash
cd modules/chatbot_doc/api
python main.py
# Serveur disponible sur: http://127.0.0.1:8000
```

**Terminal 2 - Frontend Next.js:**

```bash
pnpm run dev
# Application disponible sur: http://localhost:3000
```

### Étape 6: Première Utilisation

1. Accéder à `http://localhost:3000/auth/hierarchical-sign-up`
2. Créer le premier compte (sera automatiquement validé en tant que "root")
3. Se connecter et accéder à `/home`
4. Commencer à utiliser le chatbot

---

## Structure du Projet

```
next-supabase-saas-kit-lite/
├── apps/
│   └── web/
│       ├── app/
│       │   ├── home/
│       │   │   ├── page.tsx              # Interface chatbot principale
│       │   │   ├── team/page.tsx         # Gestion d'équipe
│       │   │   └── profile/page.tsx      # Profil utilisateur
│       │   ├── auth/
│       │   │   ├── hierarchical-sign-up/ # Inscription hiérarchique
│       │   │   └── pending/              # Page d'attente validation
│       │   └── api/                      # Routes proxy API
│       ├── config/
│       │   └── navigation.config.tsx     # Configuration navigation
│       └── supabase/
│           └── migrations/
│               └── 20260114_hierarchical_system.sql
│
├── modules/
│   └── chatbot_doc/
│       └── api/
│           ├── api.py                    # Routes FastAPI
│           ├── main.py                   # Lanceur Uvicorn
│           └── requirements.txt          # Dépendances Python
│
└── packages/                             # Bibliothèques internes
```

---

## Cas d'Usage

### Scénario 1: Recherche d'Information

1. Employé pose une question: "Quelle est la procédure de congés?"
2. Sélection du scope "Team"
3. RAG effectue la recherche dans les documents de sa branche hiérarchique
4. LLM génère une réponse avec sources citées
5. Conversation sauvegardée automatiquement

### Scénario 2: Validation d'un Nouvel Employé

1. Manager accède à `/home/team`
2. Consultation de la demande d'employé en attente
3. Validation de la demande
4. Calcul automatique du path ltree: `/root/manager_id/employee_id`
5. Activation de l'accès système pour l'employé

### Scénario 3: Upload Document Corporate

1. Administrateur upload "Règlement Intérieur.pdf"
2. Sélection du scope "Corporate"
3. Extraction et vectorisation automatique du document
4. Mise à disposition pour tous les employés via RAG

### Scénario 4: Consultation Historique

1. Sélection d'une conversation ancienne dans la sidebar
2. Chargement complet de l'historique
3. Reprise de la conversation au dernier point

---

## Sécurité et Cloisonnement

### Contrôle d'Accès

| Mécanisme | Implémentation | Fonction |
|-----------|----------------|----------|
| RLS Supabase | 19 policies actives | Filtrage au niveau base de données |
| Filtrage Backend | Vérification paths ltree | Double sécurité côté API |
| Scopes stricts | Personal/Team/Corporate | Cloisonnement documentaire |

### Authentification

- **Supabase Auth**: JWT avec expiration automatique
- **ValidationGuard**: Protection des routes côté client
- **Callback verification**: Vérification server-side du statut `is_validated`

### Règles Métier

| Règle | Description |
|-------|-------------|
| Suppression compte | Impossible si manager avec équipe active |
| Validation hiérarchique | Uniquement pour les descendants directs |
| Accès documents | Strictement selon la hiérarchie |

---

## Performances

| Opération | Temps Moyen |
|-----------|-------------|
| Transcription audio (30 secondes) | ~2 secondes |
| OCR image (1 page) | ~1 seconde |
| Extraction PDF (10 pages) | ~500 millisecondes |
| Recherche RAG | ~300 millisecondes |
| Réponse LLM (Llama 3.3-70b) | ~2-3 secondes |
| **Temps total Question → Réponse** | **~3-5 secondes** |

---

## Licence et Contact

**Développé par:** ELFILALI ECH-CHAFIQ HALIMA  
**Date:** Janvier 2026  
**Contexte:** Projet de Gestion Documentaire Intelligente avec Intelligence Artificielle

**Technologies principales:**
- Next.js 15 (Vercel)
- FastAPI (Python 3.11)
- Supabase (PostgreSQL)
- Groq AI (Llama 3.3-70b)
- SentenceTransformers
- PaddleOCR
- Faster-Whisper
- MoviePy

**Licence:** Propriétaire - Tous droits réservés

**Repository GitHub:** [Chatbot-Documentaire](https://github.com/HalimaElfilaliEchChafiq/Chatbot-Documentaire)
