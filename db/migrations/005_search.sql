-- Permission-aware retrieval. The function runs with the caller's rights, so row-level security removes
-- out-of-scope documents before anything is ranked.
set local search_path = app, extensions;
set local role orgrag_owner;

create function app.search_chunks(
  p_query text, p_embedding halfvec(1024), p_model text, p_limit integer default 50, p_mode text default 'hybrid'
)
returns table (
  chunk_id bigint, document_id uuid, title text, scope app.document_scope, media_type text, owner_id uuid,
  content text, section text, page_start integer, page_end integer, t_start real, t_end real, cues jsonb, boxes jsonb,
  dense_rank bigint, lexical_rank bigint, similarity double precision, score double precision
)
language sql stable security invoker set search_path = app, extensions, pg_temp
set hnsw.iterative_scan = strict_order as $$
  with permitted as materialized (
    select d.id from app.accessible_documents d where d.status = 'ready'
  ),
  dense as (
    select c.id, 1 - (c.embedding <=> p_embedding) as similarity,
           row_number() over (order by c.embedding <=> p_embedding, c.id) as position
    from app.chunks c
    where p_mode in ('hybrid', 'dense') and c.embedding_model = p_model
      and c.document_id in (select id from permitted)
    order by c.embedding <=> p_embedding, c.id
    limit least(p_limit, 200)
  ),
  scored as (
    select c.id, c.search_text <@> to_bm25query(p_query, 'app.chunks_bm25_idx') as bm25
    from app.chunks c
    where p_mode in ('hybrid', 'lexical') and c.document_id in (select id from permitted)
  ),
  lexical as (
    select s.id, row_number() over (order by s.bm25, s.id) as position
    from scored s where s.bm25 < 0
    order by s.bm25, s.id
    limit least(p_limit, 200)
  ),
  -- Reciprocal rank fusion with the customary constant of 60.
  fused as (
    select coalesce(d.id, l.id) as id, d.position as dense_position, l.position as lexical_position, d.similarity,
           coalesce(1.0 / (60 + d.position), 0) + coalesce(1.0 / (60 + l.position), 0) as score
    from dense d full join lexical l on l.id = d.id
  )
  select c.id, c.document_id, d.title, d.scope, d.media_type, d.owner_id, c.content, c.section, c.page_start,
         c.page_end, c.t_start, c.t_end, c.cues, c.boxes, f.dense_position, f.lexical_position, f.similarity, f.score::float8
  from fused f join app.chunks c on c.id = f.id join app.accessible_documents d on d.id = c.document_id
  order by f.score desc, c.id
  limit least(p_limit, 200)
$$;
grant execute on function app.search_chunks(text, halfvec, text, integer, text) to authenticated;
