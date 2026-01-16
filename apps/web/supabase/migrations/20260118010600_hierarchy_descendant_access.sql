-- Enable ancestor/descendant access for profiles and documents
-- Date: 2026-01-18

-- Helper: get profile path without RLS recursion
CREATE OR REPLACE FUNCTION public.get_profile_path(p_user_id UUID)
RETURNS ltree
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_catalog
SET row_security = off
AS $$
  SELECT path FROM public.profiles WHERE id = p_user_id;
$$;

GRANT EXECUTE ON FUNCTION public.get_profile_path(UUID) TO anon, authenticated;

-- Helper: return descendant profiles for a given user
CREATE OR REPLACE FUNCTION public.get_descendant_profiles(p_user_id UUID)
RETURNS SETOF public.profiles
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_catalog
SET row_security = off
AS $$
  SELECT p.*
  FROM public.profiles p
  WHERE public.get_profile_path(p_user_id) IS NOT NULL
    AND p.path <@ public.get_profile_path(p_user_id);
$$;

GRANT EXECUTE ON FUNCTION public.get_descendant_profiles(UUID) TO authenticated;

-- Profiles: allow descendants + ancestors visibility (no recursion)
DROP POLICY IF EXISTS "Users can read team profiles" ON public.profiles;
DROP POLICY IF EXISTS "Users can read manager profiles" ON public.profiles;

CREATE POLICY "Users can read descendant profiles"
  ON public.profiles FOR SELECT
  USING (
    public.get_profile_path(auth.uid()) IS NOT NULL
    AND profiles.path <@ public.get_profile_path(auth.uid())
  );

CREATE POLICY "Users can read ancestor profiles"
  ON public.profiles FOR SELECT
  USING (
    public.get_profile_path(auth.uid()) IS NOT NULL
    AND profiles.path @> public.get_profile_path(auth.uid())
  );

-- Documents: update read policies to use hierarchy paths
DROP POLICY IF EXISTS "Users can read own personal documents" ON public.documents;
DROP POLICY IF EXISTS "Users can read team documents from descendants" ON public.documents;
DROP POLICY IF EXISTS "Users can read corporate documents from ancestors" ON public.documents;

CREATE POLICY "Users can read own personal documents"
  ON public.documents FOR SELECT
  USING (owner_id = auth.uid() AND scope = 'personal');

CREATE POLICY "Users can read team documents from descendants"
  ON public.documents FOR SELECT
  USING (
    scope = 'team'
    AND public.get_profile_path(auth.uid()) IS NOT NULL
    AND public.get_profile_path(owner_id) IS NOT NULL
    AND public.get_profile_path(owner_id) <@ public.get_profile_path(auth.uid())
  );

CREATE POLICY "Users can read corporate documents from ancestors"
  ON public.documents FOR SELECT
  USING (
    scope = 'corporate'
    AND public.get_profile_path(auth.uid()) IS NOT NULL
    AND public.get_profile_path(owner_id) IS NOT NULL
    AND public.get_profile_path(owner_id) @> public.get_profile_path(auth.uid())
  );

-- Documents: allow ancestors to update/delete descendants
DROP POLICY IF EXISTS "Users can update own documents" ON public.documents;
DROP POLICY IF EXISTS "Users can delete own documents" ON public.documents;

CREATE POLICY "Users can update own documents"
  ON public.documents FOR UPDATE
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

CREATE POLICY "Users can update descendant documents"
  ON public.documents FOR UPDATE
  USING (
    public.get_profile_path(auth.uid()) IS NOT NULL
    AND public.get_profile_path(owner_id) IS NOT NULL
    AND public.get_profile_path(owner_id) <@ public.get_profile_path(auth.uid())
  )
  WITH CHECK (
    public.get_profile_path(auth.uid()) IS NOT NULL
    AND public.get_profile_path(owner_id) IS NOT NULL
    AND public.get_profile_path(owner_id) <@ public.get_profile_path(auth.uid())
  );

CREATE POLICY "Users can delete own documents"
  ON public.documents FOR DELETE
  USING (owner_id = auth.uid());

CREATE POLICY "Users can delete descendant documents"
  ON public.documents FOR DELETE
  USING (
    public.get_profile_path(auth.uid()) IS NOT NULL
    AND public.get_profile_path(owner_id) IS NOT NULL
    AND public.get_profile_path(owner_id) <@ public.get_profile_path(auth.uid())
  );

-- Document chunks: align hierarchy logic
DROP POLICY IF EXISTS "Users can view team document chunks" ON public.document_chunks;
DROP POLICY IF EXISTS "Users can view corporate document chunks" ON public.document_chunks;

CREATE POLICY "Users can view team document chunks"
  ON public.document_chunks
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.documents
      WHERE documents.id = document_chunks.document_id
        AND documents.scope = 'team'
        AND public.get_profile_path(auth.uid()) IS NOT NULL
        AND public.get_profile_path(documents.owner_id) IS NOT NULL
        AND public.get_profile_path(documents.owner_id) <@ public.get_profile_path(auth.uid())
    )
  );

CREATE POLICY "Users can view corporate document chunks"
  ON public.document_chunks
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.documents
      WHERE documents.id = document_chunks.document_id
        AND documents.scope = 'corporate'
        AND public.get_profile_path(auth.uid()) IS NOT NULL
        AND public.get_profile_path(documents.owner_id) IS NOT NULL
        AND public.get_profile_path(documents.owner_id) @> public.get_profile_path(auth.uid())
    )
  );
