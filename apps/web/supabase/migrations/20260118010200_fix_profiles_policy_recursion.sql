-- Fix: avoid recursive RLS on profiles when fetching manager
-- Date: 2026-01-18

-- Helper function to fetch manager_id without triggering RLS recursion
CREATE OR REPLACE FUNCTION public.get_manager_id(p_user_id UUID)
RETURNS UUID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_catalog
SET row_security = off
AS $$
  SELECT manager_id FROM public.profiles WHERE id = p_user_id;
$$;

-- Replace policy to use helper and avoid self-referential RLS
DROP POLICY IF EXISTS "Users can read manager profiles" ON public.profiles;

CREATE POLICY "Users can read manager profiles"
    ON public.profiles FOR SELECT
    USING (id = public.get_manager_id(auth.uid()));
