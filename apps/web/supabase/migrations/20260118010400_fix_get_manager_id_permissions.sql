-- Fix: allow app roles to execute get_manager_id
-- Date: 2026-01-18

GRANT EXECUTE ON FUNCTION public.get_manager_id(UUID) TO anon, authenticated;
