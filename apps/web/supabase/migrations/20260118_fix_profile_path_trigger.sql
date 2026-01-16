-- Fix profile path trigger to avoid invalid ltree from UUIDs
-- Date: 2026-01-18

CREATE OR REPLACE FUNCTION update_profile_path()
RETURNS TRIGGER
SECURITY DEFINER
SET search_path = public, extensions
LANGUAGE plpgsql
AS $$
BEGIN
    -- If path is explicitly provided, keep it as-is
    IF NEW.path IS NOT NULL THEN
        RETURN NEW;
    END IF;

    -- Do not auto-generate path from UUIDs (invalid ltree labels)
    -- Path should be set explicitly by activation/seed flows
    RETURN NEW;
END;
$$;
