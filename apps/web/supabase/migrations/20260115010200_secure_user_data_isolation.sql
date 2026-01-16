-- =====================================================
-- MIGRATION: Sécuriser l'isolation des données utilisateur
-- DATE: 2026-01-15
-- DESCRIPTION: 
--   - Supprimer les policies "Dev: Public access" dangereuses
--   - Créer des policies strictes pour isoler les chats par utilisateur
--   - Créer des policies strictes pour isoler les chunks par utilisateur
--   - Garantir la persistance des données (déjà OK avec ON DELETE CASCADE)
-- =====================================================

-- =====================================================
-- PARTIE 1: SÉCURISER LA TABLE CHATS
-- =====================================================

-- Supprimer la policy de développement dangereuse
DROP POLICY IF EXISTS "Dev: Public access chats" ON chats;
DROP POLICY IF EXISTS "Users can view own chats" ON chats;
DROP POLICY IF EXISTS "Users can insert own chats" ON chats;
DROP POLICY IF EXISTS "Users can update own chats" ON chats;
DROP POLICY IF EXISTS "Users can delete own chats" ON chats;

-- Activer RLS si pas déjà activé
ALTER TABLE chats ENABLE ROW LEVEL SECURITY;

-- Policy: L'utilisateur peut voir UNIQUEMENT ses propres chats
CREATE POLICY "Users can view own chats"
  ON chats
  FOR SELECT
  USING (user_id = auth.uid());

-- Policy: L'utilisateur peut créer UNIQUEMENT ses propres chats
CREATE POLICY "Users can insert own chats"
  ON chats
  FOR INSERT
  WITH CHECK (user_id = auth.uid());

-- Policy: L'utilisateur peut modifier UNIQUEMENT ses propres chats
CREATE POLICY "Users can update own chats"
  ON chats
  FOR UPDATE
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- Policy: L'utilisateur peut supprimer UNIQUEMENT ses propres chats
CREATE POLICY "Users can delete own chats"
  ON chats
  FOR DELETE
  USING (user_id = auth.uid());

-- =====================================================
-- PARTIE 2: SÉCURISER LA TABLE DOCUMENT_CHUNKS
-- =====================================================

-- Supprimer les policies publiques dangereuses
DROP POLICY IF EXISTS "Public can view chunks" ON document_chunks;
DROP POLICY IF EXISTS "Public can insert chunks" ON document_chunks;
DROP POLICY IF EXISTS "Public can update chunks" ON document_chunks;
DROP POLICY IF EXISTS "Public can delete chunks" ON document_chunks;

-- Activer RLS si pas déjà activé
ALTER TABLE document_chunks ENABLE ROW LEVEL SECURITY;

-- Policy: L'utilisateur peut voir les chunks de ses documents personnels
CREATE POLICY "Users can view own document chunks"
  ON document_chunks
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM documents
      WHERE documents.id = document_chunks.document_id
        AND documents.owner_id = auth.uid()
        AND documents.scope = 'personal'
    )
  );

-- Policy: L'utilisateur peut voir les chunks des documents "team" de ses descendants
CREATE POLICY "Users can view team document chunks"
  ON document_chunks
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 
      FROM documents
      JOIN profiles user_profile ON user_profile.id = auth.uid()
      JOIN profiles doc_owner ON doc_owner.id = documents.owner_id
      WHERE documents.id = document_chunks.document_id
        AND documents.scope = 'team'
        AND doc_owner.path <@ (user_profile.path || user_profile.id::text)
    )
  );

-- Policy: L'utilisateur peut voir les chunks des documents "corporate" de ses ascendants
CREATE POLICY "Users can view corporate document chunks"
  ON document_chunks
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 
      FROM documents
      JOIN profiles user_profile ON user_profile.id = auth.uid()
      JOIN profiles doc_owner ON doc_owner.id = documents.owner_id
      WHERE documents.id = document_chunks.document_id
        AND documents.scope = 'corporate'
        AND doc_owner.path @> user_profile.path
    )
  );

-- Policy: L'utilisateur peut insérer des chunks dans SES documents
CREATE POLICY "Users can insert chunks in own documents"
  ON document_chunks
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM documents
      WHERE documents.id = document_chunks.document_id
        AND documents.owner_id = auth.uid()
    )
  );

-- Policy: L'utilisateur peut modifier les chunks de SES documents
CREATE POLICY "Users can update own document chunks"
  ON document_chunks
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM documents
      WHERE documents.id = document_chunks.document_id
        AND documents.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM documents
      WHERE documents.id = document_chunks.document_id
        AND documents.owner_id = auth.uid()
    )
  );

-- Policy: L'utilisateur peut supprimer les chunks de SES documents
CREATE POLICY "Users can delete own document chunks"
  ON document_chunks
  FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM documents
      WHERE documents.id = document_chunks.document_id
        AND documents.owner_id = auth.uid()
    )
  );

-- =====================================================
-- PARTIE 3: AMÉLIORER LA TABLE DOCUMENTS
-- =====================================================

-- Supprimer la policy de développement dangereuse
DROP POLICY IF EXISTS "Dev: Public access documents" ON documents;

-- Policy: L'utilisateur peut modifier ses propres documents
DROP POLICY IF EXISTS "Users can update own documents" ON documents;
CREATE POLICY "Users can update own documents"
  ON documents
  FOR UPDATE
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

-- Policy: L'utilisateur peut supprimer ses propres documents
DROP POLICY IF EXISTS "Users can delete own documents" ON documents;
CREATE POLICY "Users can delete own documents"
  ON documents
  FOR DELETE
  USING (owner_id = auth.uid());

-- =====================================================
-- PARTIE 4: VÉRIFICATIONS ET COMMENTAIRES
-- =====================================================

COMMENT ON TABLE chats IS 'Table des conversations - chaque utilisateur a ses propres chats isolés, persistants jusqu''à suppression manuelle';
COMMENT ON TABLE documents IS 'Table des documents - chaque utilisateur possède ses documents (personal/team/corporate), persistants jusqu''à suppression';
COMMENT ON TABLE document_chunks IS 'Table des chunks de documents - isolation automatique basée sur le propriétaire du document parent';

SELECT 
  'SÉCURITÉ APPLIQUÉE' as status,
  'Chats: isolés par user_id' as chats_security,
  'Documents: isolés par owner_id + scope' as documents_security,
  'Chunks: isolés via documents parent' as chunks_security,
  'Persistance: ON DELETE CASCADE configuré' as persistence;
