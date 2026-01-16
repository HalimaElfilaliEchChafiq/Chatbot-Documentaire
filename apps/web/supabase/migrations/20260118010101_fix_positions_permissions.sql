-- Fix: grant access to positions for anon/authenticated
-- Date: 2026-01-18

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON TABLE public.positions TO anon, authenticated;
