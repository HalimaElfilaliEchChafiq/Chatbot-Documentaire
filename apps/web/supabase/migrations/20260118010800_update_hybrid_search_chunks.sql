-- Update hybrid_search to use document_chunks (lexical + dense)
-- Date: 2026-01-18

DROP FUNCTION IF EXISTS hybrid_search(TEXT, VECTOR(384), FLOAT, INT);

CREATE OR REPLACE FUNCTION hybrid_search(
    query_text TEXT,
    query_embedding VECTOR(384),
    match_threshold FLOAT DEFAULT 0.0,
    match_count INT DEFAULT 5
)
RETURNS TABLE (
    document_id UUID,
    chunk_text TEXT,
    chunk_index INTEGER,
    similarity FLOAT,
    filename TEXT,
    owner_id UUID,
    scope document_scope,
    storage_path TEXT
) AS $$
BEGIN
    RETURN QUERY
    WITH ranked AS (
        SELECT
            dc.document_id,
            dc.chunk_text,
            dc.chunk_index,
            1 - (dc.embedding <=> query_embedding) AS similarity,
            d.filename,
            d.owner_id,
            d.scope,
            d.storage_path,
            CASE
                WHEN query_text IS NULL OR length(trim(query_text)) = 0 THEN 0.0
                WHEN dc.chunk_text ILIKE '%' || query_text || '%' OR d.filename ILIKE '%' || query_text || '%' THEN 1.0
                ELSE 0.0
            END AS lexical_score
        FROM document_chunks dc
        JOIN documents d ON d.id = dc.document_id
        WHERE dc.embedding IS NOT NULL
          AND (
            (1 - (dc.embedding <=> query_embedding)) > match_threshold
            OR (query_text IS NOT NULL AND length(trim(query_text)) > 0 AND (
                dc.chunk_text ILIKE '%' || query_text || '%'
                OR d.filename ILIKE '%' || query_text || '%'
            ))
          )
    )
    SELECT
        ranked.document_id,
        ranked.chunk_text,
        ranked.chunk_index,
        ranked.similarity,
        ranked.filename,
        ranked.owner_id,
        ranked.scope,
        ranked.storage_path
    FROM ranked
    ORDER BY (ranked.similarity + (0.15 * ranked.lexical_score)) DESC
    LIMIT match_count;
END;
$$ LANGUAGE plpgsql SECURITY INVOKER;

COMMENT ON FUNCTION hybrid_search IS 'Recherche hybride texte + vecteur sur document_chunks (top extraits)';
