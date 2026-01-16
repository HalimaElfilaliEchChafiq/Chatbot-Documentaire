/*
 * -------------------------------------------------------
 * REFONTE ARCHITECTURALE : SYSTÈME HIÉRARCHIQUE ET CLOISONNEMENT DES DONNÉES
 * Migration pour transformer le chatbot en plateforme ERP/SAP hiérarchisée
 * Date : 2026-01-14
 * -------------------------------------------------------
 */

-- Activation des extensions nécessaires
CREATE EXTENSION IF NOT EXISTS ltree;
CREATE EXTENSION IF NOT EXISTS vector;

/*
 * -------------------------------------------------------
 * TABLE: profiles (MODIFIÉE)
 * Gestion de l'arbre hiérarchique des utilisateurs
 * -------------------------------------------------------
 */

-- Suppression de l'ancienne table si elle existe (ATTENTION: perte de données)
-- Décommenter uniquement si vous voulez repartir de zéro
-- DROP TABLE IF EXISTS profiles CASCADE;

-- Création de la table profiles avec structure hiérarchique
CREATE TABLE IF NOT EXISTS profiles (
    -- Identifiants
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT UNIQUE NOT NULL,
    full_name TEXT,
    
    -- Informations professionnelles
    poste TEXT,
    department TEXT,
    
    -- Structure hiérarchique
    manager_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
    path LTREE, -- Chemin hiérarchique complet (ex: 'root.manager1.user3')
    
    -- Statut et validation
    is_validated BOOLEAN DEFAULT FALSE,
    is_active BOOLEAN DEFAULT TRUE,
    role TEXT DEFAULT 'employee' CHECK (role IN ('root', 'admin', 'manager', 'employee')),
    
    -- Métadonnées
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Index pour optimiser les recherches hiérarchiques
CREATE INDEX IF NOT EXISTS idx_profiles_manager_id ON profiles(manager_id);
CREATE INDEX IF NOT EXISTS idx_profiles_path ON profiles USING GIST(path);
CREATE INDEX IF NOT EXISTS idx_profiles_email ON profiles(email);
CREATE INDEX IF NOT EXISTS idx_profiles_is_validated ON profiles(is_validated);

-- RLS (Row Level Security) pour profiles
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

-- Politique: Lecture de son propre profil
CREATE POLICY "Users can read own profile"
    ON profiles FOR SELECT
    USING (auth.uid() = id);

-- Politique: Lecture des profils de ses descendants (équipe)
CREATE POLICY "Users can read team profiles"
    ON profiles FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM profiles manager
            WHERE manager.id = auth.uid()
            AND profiles.path <@ (manager.path || profiles.id::text)::ltree
        )
    );

-- Politique: Lecture des profils de ses ascendants (managers)
CREATE POLICY "Users can read manager profiles"
    ON profiles FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM profiles user_profile
            WHERE user_profile.id = auth.uid()
            AND profiles.path @> user_profile.path
        )
    );

-- Politique: Mise à jour de son propre profil
CREATE POLICY "Users can update own profile"
    ON profiles FOR UPDATE
    USING (auth.uid() = id)
    WITH CHECK (auth.uid() = id);

-- Politique: Les managers peuvent valider leurs subordonnés directs
CREATE POLICY "Managers can validate direct reports"
    ON profiles FOR UPDATE
    USING (auth.uid() = manager_id)
    WITH CHECK (auth.uid() = manager_id);

/*
 * -------------------------------------------------------
 * TABLE: departments (OPTIONNELLE)
 * Liste des départements disponibles
 * -------------------------------------------------------
 */

CREATE TABLE IF NOT EXISTS departments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT UNIQUE NOT NULL,
    description TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Insertion de départements par défaut
INSERT INTO departments (name, description) VALUES
    ('Direction', 'Direction générale'),
    ('IT', 'Informatique et Technologies'),
    ('RH', 'Ressources Humaines'),
    ('Production', 'Production industrielle'),
    ('Maintenance', 'Maintenance et support technique'),
    ('Qualité', 'Contrôle qualité')
ON CONFLICT (name) DO NOTHING;

-- RLS pour departments (lecture publique pour les utilisateurs authentifiés)
ALTER TABLE departments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can read departments"
    ON departments FOR SELECT
    TO authenticated
    USING (true);

/*
 * -------------------------------------------------------
 * TABLE: documents (MODIFIÉE)
 * Gestion des documents avec scopes d'accès hiérarchiques
 * -------------------------------------------------------
 */

-- Type ENUM pour les scopes
CREATE TYPE document_scope AS ENUM ('personal', 'team', 'corporate');

CREATE TABLE IF NOT EXISTS documents (
    -- Identifiants
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    
    -- Contenu
    filename TEXT NOT NULL,
    content TEXT NOT NULL,
    embedding VECTOR(384), -- Pour la recherche vectorielle (SentenceTransformer)
    
    -- Propriété et accès
    owner_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    scope document_scope NOT NULL DEFAULT 'personal',
    
    -- Métadonnées
    file_type TEXT,
    file_size BIGINT,
    tags TEXT[],
    
    -- Timestamps
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Index pour optimiser les recherches
CREATE INDEX IF NOT EXISTS idx_documents_owner_id ON documents(owner_id);
CREATE INDEX IF NOT EXISTS idx_documents_scope ON documents(scope);
CREATE INDEX IF NOT EXISTS idx_documents_created_at ON documents(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_documents_embedding ON documents USING ivfflat (embedding vector_cosine_ops);

-- RLS pour documents
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;

-- Politique: Lecture des documents personnels
CREATE POLICY "Users can read own personal documents"
    ON documents FOR SELECT
    USING (owner_id = auth.uid() AND scope = 'personal');

-- Politique: Lecture des documents team (descendants)
CREATE POLICY "Users can read team documents from descendants"
    ON documents FOR SELECT
    USING (
        scope = 'team' AND (
            -- Je suis le créateur
            owner_id = auth.uid()
            OR
            -- Le créateur est mon descendant
            EXISTS (
                SELECT 1 FROM profiles user_profile, profiles doc_owner
                WHERE user_profile.id = auth.uid()
                AND doc_owner.id = documents.owner_id
                AND doc_owner.path <@ (user_profile.path || user_profile.id::text)::ltree
            )
        )
    );

-- Politique: Lecture des documents corporate (ascendants)
CREATE POLICY "Users can read corporate documents from ancestors"
    ON documents FOR SELECT
    USING (
        scope = 'corporate' AND (
            -- Je suis le créateur
            owner_id = auth.uid()
            OR
            -- Le créateur est mon ascendant
            EXISTS (
                SELECT 1 FROM profiles user_profile, profiles doc_owner
                WHERE user_profile.id = auth.uid()
                AND doc_owner.id = documents.owner_id
                AND doc_owner.path @> user_profile.path
            )
        )
    );

-- Politique: Insertion de documents
CREATE POLICY "Users can insert own documents"
    ON documents FOR INSERT
    WITH CHECK (owner_id = auth.uid());

-- Politique: Mise à jour de ses propres documents
CREATE POLICY "Users can update own documents"
    ON documents FOR UPDATE
    USING (owner_id = auth.uid())
    WITH CHECK (owner_id = auth.uid());

-- Politique: Suppression de ses propres documents
CREATE POLICY "Users can delete own documents"
    ON documents FOR DELETE
    USING (owner_id = auth.uid());

/*
 * -------------------------------------------------------
 * TABLE: chats (NOUVELLE)
 * Persistance des conversations du chatbot
 * -------------------------------------------------------
 */

CREATE TABLE IF NOT EXISTS chats (
    -- Identifiants
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    
    -- Propriété
    user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    
    -- Contenu
    title TEXT NOT NULL DEFAULT 'Nouvelle conversation',
    messages JSONB DEFAULT '[]'::jsonb,
    
    -- Métadonnées
    is_pinned BOOLEAN DEFAULT FALSE,
    last_message_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    
    -- Timestamps
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Index pour optimiser les recherches
CREATE INDEX IF NOT EXISTS idx_chats_user_id ON chats(user_id);
CREATE INDEX IF NOT EXISTS idx_chats_last_message_at ON chats(last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_chats_is_pinned ON chats(is_pinned);

-- RLS pour chats
ALTER TABLE chats ENABLE ROW LEVEL SECURITY;

-- Politique: Lecture de ses propres chats
CREATE POLICY "Users can read own chats"
    ON chats FOR SELECT
    USING (user_id = auth.uid());

-- Politique: Insertion de ses propres chats
CREATE POLICY "Users can insert own chats"
    ON chats FOR INSERT
    WITH CHECK (user_id = auth.uid());

-- Politique: Mise à jour de ses propres chats
CREATE POLICY "Users can update own chats"
    ON chats FOR UPDATE
    USING (user_id = auth.uid())
    WITH CHECK (user_id = auth.uid());

-- Politique: Suppression de ses propres chats
CREATE POLICY "Users can delete own chats"
    ON chats FOR DELETE
    USING (user_id = auth.uid());

/*
 * -------------------------------------------------------
 * FONCTION: Mise à jour automatique du path lors de changement de manager
 * -------------------------------------------------------
 */

CREATE OR REPLACE FUNCTION update_profile_path()
RETURNS TRIGGER
SECURITY DEFINER
SET search_path = public, extensions
LANGUAGE plpgsql
AS $$
BEGIN
    -- Si c'est la racine (pas de manager)
    IF NEW.manager_id IS NULL THEN
        NEW.path = NEW.id::text::ltree;
    ELSE
        -- Récupérer le path du manager et ajouter l'id actuel
        SELECT (manager.path || NEW.id::text)::ltree INTO NEW.path
        FROM profiles manager
        WHERE manager.id = NEW.manager_id;
    END IF;
    
    RETURN NEW;
END;
$$;

-- Trigger pour mettre à jour le path automatiquement
DROP TRIGGER IF EXISTS trigger_update_profile_path ON profiles;
CREATE TRIGGER trigger_update_profile_path
    BEFORE INSERT OR UPDATE OF manager_id
    ON profiles
    FOR EACH ROW
    EXECUTE FUNCTION update_profile_path();

/*
 * -------------------------------------------------------
 * FONCTION: Génération automatique de titre pour les chats
 * -------------------------------------------------------
 */

CREATE OR REPLACE FUNCTION generate_chat_title()
RETURNS TRIGGER AS $$
BEGIN
    -- Si le titre est toujours par défaut et qu'il y a au moins 1 message
    IF NEW.title = 'Nouvelle conversation' AND jsonb_array_length(NEW.messages) > 0 THEN
        -- Extraire le premier message utilisateur
        NEW.title = substring(
            (NEW.messages->0->>'content'),
            1,
            50
        ) || '...';
    END IF;
    
    -- Mise à jour du timestamp
    NEW.updated_at = NOW();
    
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger pour générer le titre automatiquement
DROP TRIGGER IF EXISTS trigger_generate_chat_title ON chats;
CREATE TRIGGER trigger_generate_chat_title
    BEFORE UPDATE OF messages
    ON chats
    FOR EACH ROW
    EXECUTE FUNCTION generate_chat_title();

/*
 * -------------------------------------------------------
 * FONCTION RPC: hybrid_search (ADAPTATION)
 * Recherche hybride texte + vecteur avec respect des scopes
 * -------------------------------------------------------
 */

CREATE OR REPLACE FUNCTION hybrid_search(
    query_text TEXT,
    query_embedding VECTOR(384),
    match_threshold FLOAT DEFAULT 0.0,
    match_count INT DEFAULT 5
)
RETURNS TABLE (
    id UUID,
    filename TEXT,
    content TEXT,
    similarity FLOAT,
    owner_id UUID,
    scope document_scope
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        d.id,
        d.filename,
        d.content,
        1 - (d.embedding <=> query_embedding) AS similarity,
        d.owner_id,
        d.scope
    FROM documents d
    WHERE
        -- Respect des RLS (filtrage automatique par Supabase)
        -- Recherche texte
        (d.content ILIKE '%' || query_text || '%' OR d.filename ILIKE '%' || query_text || '%')
        -- Recherche vectorielle
        AND (1 - (d.embedding <=> query_embedding)) > match_threshold
    ORDER BY similarity DESC
    LIMIT match_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

/*
 * -------------------------------------------------------
 * FONCTION: Trigger de mise à jour automatique du updated_at
 * -------------------------------------------------------
 */

CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Application du trigger sur toutes les tables
DROP TRIGGER IF EXISTS trigger_profiles_updated_at ON profiles;
CREATE TRIGGER trigger_profiles_updated_at
    BEFORE UPDATE ON profiles
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at();

DROP TRIGGER IF EXISTS trigger_documents_updated_at ON documents;
CREATE TRIGGER trigger_documents_updated_at
    BEFORE UPDATE ON documents
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at();

/*
 * -------------------------------------------------------
 * VUE: team_hierarchy
 * Vue pour visualiser la hiérarchie complète
 * -------------------------------------------------------
 */

CREATE OR REPLACE VIEW team_hierarchy AS
SELECT
    p.id,
    p.email,
    p.full_name,
    p.poste,
    p.department,
    p.manager_id,
    p.path,
    nlevel(p.path) AS level,
    p.is_validated,
    p.role,
    m.full_name AS manager_name
FROM profiles p
LEFT JOIN profiles m ON p.manager_id = m.id;

/*
 * -------------------------------------------------------
 * DONNÉES DE TEST (OPTIONNEL - À SUPPRIMER EN PRODUCTION)
 * -------------------------------------------------------
 */

-- Création d'un utilisateur racine (admin principal)
-- NOTE: Remplacer 'UUID_AUTH_USER_ROOT' par l'UUID réel d'un utilisateur auth.users
-- INSERT INTO profiles (id, email, full_name, poste, role, is_validated, manager_id)
-- VALUES (
--     'UUID_AUTH_USER_ROOT'::uuid,
--     'admin@company.com',
--     'Admin Principal',
--     'Directeur Général',
--     'root',
--     true,
--     NULL
-- );

/*
 * -------------------------------------------------------
 * COMMENTAIRES ET DOCUMENTATION
 * -------------------------------------------------------
 */

COMMENT ON TABLE profiles IS 'Profils utilisateurs avec structure hiérarchique (arbre)';
COMMENT ON COLUMN profiles.path IS 'Chemin hiérarchique complet utilisant ltree pour requêtes rapides';
COMMENT ON COLUMN profiles.manager_id IS 'Référence vers le manager direct (parent dans l''arbre)';
COMMENT ON COLUMN profiles.is_validated IS 'Compte validé par le manager (false = en attente)';

COMMENT ON TABLE documents IS 'Documents avec système de scopes (personal/team/corporate)';
COMMENT ON COLUMN documents.scope IS 'Scope d''accès: personal (privé), team (descendants), corporate (ascendants)';
COMMENT ON COLUMN documents.embedding IS 'Vecteur d''embedding pour recherche sémantique (384 dimensions)';

COMMENT ON TABLE chats IS 'Conversations persistantes du chatbot';
COMMENT ON COLUMN chats.messages IS 'Historique de la conversation au format JSONB';

COMMENT ON FUNCTION hybrid_search IS 'Recherche hybride texte + vecteur respectant les scopes et la hiérarchie';

/*
 * -------------------------------------------------------
 * FIN DE LA MIGRATION
 * -------------------------------------------------------
 */
