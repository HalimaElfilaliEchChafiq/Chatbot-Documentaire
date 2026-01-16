-- Table pour les chunks de documents (RAG hybride)
CREATE TABLE IF NOT EXISTS document_chunks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    chunk_text TEXT NOT NULL,
    chunk_index INTEGER NOT NULL,
    embedding vector(384), -- Même dimension que SentenceTransformer
    page_number INTEGER,
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

-- Index pour recherche vectorielle rapide
CREATE INDEX IF NOT EXISTS idx_chunks_embedding ON document_chunks USING ivfflat (embedding vector_cosine_ops);

-- Index pour retrouver tous les chunks d'un document
CREATE INDEX IF NOT EXISTS idx_chunks_document_id ON document_chunks(document_id);

-- Index pour l'ordre des chunks
CREATE INDEX IF NOT EXISTS idx_chunks_order ON document_chunks(document_id, chunk_index);

-- RLS policies (dev mode - accès public)
ALTER TABLE document_chunks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public can view chunks" ON document_chunks
    FOR SELECT USING (true);

CREATE POLICY "Public can insert chunks" ON document_chunks
    FOR INSERT WITH CHECK (true);

CREATE POLICY "Public can update chunks" ON document_chunks
    FOR UPDATE USING (true);

CREATE POLICY "Public can delete chunks" ON document_chunks
    FOR DELETE USING (true);

-- Trigger pour updated_at
CREATE OR REPLACE FUNCTION update_document_chunks_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_chunks_timestamp
    BEFORE UPDATE ON document_chunks
    FOR EACH ROW
    EXECUTE FUNCTION update_document_chunks_updated_at();

-- Modifier la table documents : retirer embedding (sera dans chunks)
-- Garder documents pour métadonnées + fichier complet
ALTER TABLE documents DROP COLUMN IF EXISTS embedding;

-- Ajouter colonnes utiles pour RAG
ALTER TABLE documents ADD COLUMN IF NOT EXISTS total_chunks INTEGER DEFAULT 0;
ALTER TABLE documents ADD COLUMN IF NOT EXISTS language VARCHAR(10);

COMMENT ON TABLE document_chunks IS 'Chunks de documents pour RAG hybride avec embeddings vectoriels';
COMMENT ON TABLE documents IS 'Métadonnées de documents complets (fichier original dans Storage)';
