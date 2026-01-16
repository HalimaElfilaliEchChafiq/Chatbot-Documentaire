-- Ensure core departments exist (level 1 root + 8 level 2 departments)
-- Date: 2026-01-18

INSERT INTO public.positions (name, code, level, parent_code, status, validated_at)
VALUES
  ('Direction Générale', '[1]', 1, NULL, 'active', now()),
  ('Opérations & Site', '[1][1]', 2, '[1]', 'active', now()),
  ('Industrie 4.0 & Systèmes', '[1][2]', 2, '[1]', 'active', now()),
  ('QHSE & Conformité', '[1][3]', 2, '[1]', 'active', now()),
  ('Supply Chain', '[1][4]', 2, '[1]', 'active', now()),
  ('Achats', '[1][5]', 2, '[1]', 'active', now()),
  ('Finance & Pilotage', '[1][6]', 2, '[1]', 'active', now()),
  ('Ressources Humaines', '[1][7]', 2, '[1]', 'active', now()),
  ('R&D / Industrialisation', '[1][8]', 2, '[1]', 'active', now())
ON CONFLICT (code) DO UPDATE
SET name = EXCLUDED.name,
    level = EXCLUDED.level,
    parent_code = EXCLUDED.parent_code,
    status = EXCLUDED.status,
    validated_at = EXCLUDED.validated_at;
