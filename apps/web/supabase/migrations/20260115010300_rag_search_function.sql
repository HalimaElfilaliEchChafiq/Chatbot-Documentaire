-- Fonction PostgreSQL pour recherche vectorielle hybride
-- Cherche les chunks les plus similaires à une requête avec les métadonnées du document

CREATE OR REPLACE FUNCTION match_document_chunks(
    query_embedding vector(384),
    match_threshold float DEFAULT 0.5,
    match_count int DEFAULT 5,
    filter_user_id uuid DEFAULT NULL
)
RETURNS TABLE (
    chunk_id uuid,
    document_id uuid,
    chunk_text text,
    chunk_index integer,
    similarity float,
    filename text,
    file_type text,
    storage_url text,
    storage_path text
)
LANGUAGE plpgsql
AS $$
BEGIN
    RETURN QUERY
    SELECT
        dc.id AS chunk_id,
        dc.document_id,
        dc.chunk_text,
        dc.chunk_index,
        1 - (dc.embedding <=> query_embedding) AS similarity,
        d.filename,
        d.file_type,
        d.storage_url,
        d.storage_path
    FROM document_chunks dc
    INNER JOIN documents d ON dc.document_id = d.id
    WHERE 
        (filter_user_id IS NULL OR d.owner_id = filter_user_id)
        AND (1 - (dc.embedding <=> query_embedding)) > match_threshold
    ORDER BY dc.embedding <=> query_embedding
    LIMIT match_count;
END;
$$;

COMMENT ON FUNCTION match_document_chunks IS 'Recherche vectorielle dans les chunks avec métadonnées des documents sources';
