-- Fix: validation chain should map position codes to ltree paths
-- Date: 2026-01-15

-- Helper: convert position code like [1][1][2] -> 1.1.2
CREATE OR REPLACE FUNCTION public.position_code_to_path(position_code TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  parts TEXT[];
BEGIN
  SELECT array_agg(m[1])
  INTO parts
  FROM regexp_matches(position_code, E'\\[(\\d+)\\]', 'g') AS m;

  IF parts IS NULL THEN
    RETURN NULL;
  END IF;

  RETURN array_to_string(parts, '.');
END;
$$;

COMMENT ON FUNCTION public.position_code_to_path IS 'Convertit un code poste [1][1][2] en chemin ltree 1.1.2';

-- Replace validation chain function to use ltree paths
CREATE OR REPLACE FUNCTION public.get_validation_chain(position_code TEXT)
RETURNS UUID[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    validator_ids UUID[] := ARRAY[]::UUID[];
    current_path TEXT := public.position_code_to_path(position_code);
    parent_path TEXT;
    manager_user_id UUID;
BEGIN
    IF current_path IS NULL THEN
        RETURN validator_ids;
    END IF;

    -- Remonter la hiérarchie jusqu'à la racine
    LOOP
        -- Retirer le dernier segment pour obtenir le parent
        parent_path := regexp_replace(current_path, '\\.\\d+$', '');

        -- Si plus de parent, on est à la racine
        EXIT WHEN parent_path = '' OR parent_path = current_path;

        -- Trouver le user_id du manager de ce niveau
        SELECT p.id INTO manager_user_id
        FROM public.profiles p
        WHERE p.path::TEXT = parent_path
        LIMIT 1;

        -- Ajouter à la liste des validateurs
        IF manager_user_id IS NOT NULL THEN
            validator_ids := array_append(validator_ids, manager_user_id);
        END IF;

        -- Monter d'un niveau
        current_path := parent_path;
    END LOOP;

    RETURN validator_ids;
END;
$$;

COMMENT ON FUNCTION public.get_validation_chain IS 'Retourne la chaîne de validation (parents hiérarchiques) pour un poste';
