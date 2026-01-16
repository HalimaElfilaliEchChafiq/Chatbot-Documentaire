-- ============================================================
-- Migration : Système d'inscription hiérarchique avec validation
-- Date : 2026-01-16
-- Description : Gère les inscriptions en attente avec validation multi-niveaux
-- ============================================================

-- 1. Table des postes/départements disponibles dans l'organisation
CREATE TABLE IF NOT EXISTS public.positions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    
    -- Identification du poste
    name TEXT NOT NULL,                    -- Nom du département (ex: "Direction Marketing")
    code TEXT NOT NULL UNIQUE,             -- Code hiérarchique [1][2][3]
    level INTEGER NOT NULL,                -- Niveau dans la hiérarchie (1, 2, 3...)
    
    -- Relations hiérarchiques
    parent_code TEXT,                      -- Code du poste parent [1][2] pour [1][2][3]
    manager_position_id UUID REFERENCES public.positions(id), -- Poste du manager direct
    
    -- Statut et métadonnées
    status TEXT NOT NULL DEFAULT 'active', -- active, pending, inactive
    description TEXT,                      -- Description du poste
    max_subordinates INTEGER DEFAULT 10,   -- Limite de subordonnés directs
    
    -- Qui a créé/validé ce poste
    created_by UUID REFERENCES auth.users(id), -- User qui a demandé la création
    validated_by UUID REFERENCES auth.users(id), -- Admin qui a validé
    validated_at TIMESTAMPTZ,
    
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- Index pour recherche rapide
CREATE INDEX idx_positions_code ON public.positions(code);
CREATE INDEX idx_positions_parent_code ON public.positions(parent_code);
CREATE INDEX idx_positions_level ON public.positions(level);
CREATE INDEX idx_positions_status ON public.positions(status);

-- 2. Table des inscriptions en attente de validation
CREATE TABLE IF NOT EXISTS public.pending_registrations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    
    -- Informations du candidat
    full_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,           -- Hash bcrypt du mot de passe
    
    -- Poste demandé
    requested_position_code TEXT NOT NULL, -- Code [1][2][3] demandé
    requested_position_id UUID REFERENCES public.positions(id), -- NULL si nouveau poste
    is_new_position BOOLEAN DEFAULT false, -- true si création de nouveau département
    new_position_name TEXT,                -- Nom du nouveau département si création
    
    -- Statut de validation
    status TEXT NOT NULL DEFAULT 'pending', -- pending, approved, rejected, partially_approved
    rejection_reason TEXT,                 -- Raison du rejet si applicable
    
    -- Progression de validation (chaîne hiérarchique)
    required_validators JSONB NOT NULL,    -- ["user_id_1", "user_id_2", ...] dans l'ordre
    validated_by_users JSONB DEFAULT '[]', -- ["user_id_1", ...] validateurs ayant approuvé
    current_validator_index INTEGER DEFAULT 0, -- Index du validateur actuel
    
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now(),
    expires_at TIMESTAMPTZ DEFAULT (now() + INTERVAL '30 days') -- Expiration après 30 jours
);

-- Index
CREATE INDEX idx_pending_registrations_email ON public.pending_registrations(email);
CREATE INDEX idx_pending_registrations_status ON public.pending_registrations(status);
CREATE INDEX idx_pending_registrations_position ON public.pending_registrations(requested_position_code);

-- 3. Table des demandes de validation individuelles (pour notifications admin)
CREATE TABLE IF NOT EXISTS public.validation_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    
    -- Lien vers l'inscription
    registration_id UUID NOT NULL REFERENCES public.pending_registrations(id) ON DELETE CASCADE,
    
    -- Validateur concerné
    validator_user_id UUID NOT NULL REFERENCES auth.users(id),
    validator_position_code TEXT NOT NULL, -- Poste du validateur [1] ou [1][2]
    
    -- Statut
    status TEXT NOT NULL DEFAULT 'pending', -- pending, approved, rejected
    decision_comment TEXT,                 -- Commentaire du validateur
    decided_at TIMESTAMPTZ,
    
    -- Ordre de validation
    validation_order INTEGER NOT NULL,     -- 1 = premier validateur, 2 = deuxième...
    
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Index
CREATE INDEX idx_validation_requests_validator ON public.validation_requests(validator_user_id, status);
CREATE INDEX idx_validation_requests_registration ON public.validation_requests(registration_id);

-- 4. Fonction pour calculer le code hiérarchique automatiquement
CREATE OR REPLACE FUNCTION public.calculate_next_position_code(parent_code TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    next_index INTEGER;
    new_code TEXT;
BEGIN
    -- Si parent_code est NULL, c'est un poste racine (ne devrait pas arriver car admin existe)
    IF parent_code IS NULL THEN
        RETURN '[1]';
    END IF;
    
    -- Trouver le dernier index sous ce parent
    SELECT COALESCE(MAX(
        CAST(
            substring(code FROM '\[(\d+)\]$') AS INTEGER
        )
    ), 0) + 1
    INTO next_index
    FROM public.positions
    WHERE code ~ ('^' || regexp_replace(parent_code, '\[', '\\[', 'g') || '\[\d+\]$')
      AND length(code) = length(parent_code) + length('[' || next_index::TEXT || ']');
    
    -- Construire le nouveau code
    new_code := parent_code || '[' || next_index || ']';
    
    RETURN new_code;
END;
$$;

-- 5. Fonction pour obtenir la chaîne de validation (tous les admins remontant jusqu'à la racine)
CREATE OR REPLACE FUNCTION public.get_validation_chain(position_code TEXT)
RETURNS UUID[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    validator_ids UUID[] := ARRAY[]::UUID[];
    current_code TEXT := position_code;
    parent_code TEXT;
    manager_user_id UUID;
BEGIN
    -- Remonter la hiérarchie jusqu'à la racine
    LOOP
        -- Extraire le code parent (enlever le dernier [n])
        parent_code := regexp_replace(current_code, '\[\d+\]$', '');
        
        -- Si plus de parent, on est à la racine
        EXIT WHEN parent_code = '' OR parent_code = current_code;
        
        -- Trouver le user_id du manager de ce niveau
        SELECT p.id INTO manager_user_id
        FROM public.profiles p
        WHERE p.path::TEXT = parent_code
        LIMIT 1;
        
        -- Ajouter à la liste des validateurs
        IF manager_user_id IS NOT NULL THEN
            validator_ids := array_append(validator_ids, manager_user_id);
        END IF;
        
        -- Monter d'un niveau
        current_code := parent_code;
    END LOOP;
    
    RETURN validator_ids;
END;
$$;

-- 6. Fonction pour créer une inscription en attente avec validation chain
CREATE OR REPLACE FUNCTION public.create_pending_registration(
    p_full_name TEXT,
    p_email TEXT,
    p_password_hash TEXT,
    p_position_code TEXT,
    p_is_new_position BOOLEAN DEFAULT false,
    p_new_position_name TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
    registration_id UUID;
    position_id UUID;
    validator_chain UUID[];
    validator_id UUID;
    order_index INTEGER := 1;
BEGIN
    -- Vérifier si email existe déjà
    IF EXISTS (SELECT 1 FROM auth.users WHERE email = p_email) THEN
        RAISE EXCEPTION 'Email already registered';
    END IF;
    
    -- Si nouveau poste, calculer le code automatiquement
    IF p_is_new_position THEN
        -- Extraire le parent code
        DECLARE
            parent_code TEXT := p_position_code;
        BEGIN
            p_position_code := public.calculate_next_position_code(parent_code);
        END;
    ELSE
        -- Vérifier que le poste existe
        SELECT id INTO position_id
        FROM public.positions
        WHERE code = p_position_code AND status = 'active';
        
        IF position_id IS NULL THEN
            RAISE EXCEPTION 'Position % not found', p_position_code;
        END IF;
    END IF;
    
    -- Obtenir la chaîne de validation
    validator_chain := public.get_validation_chain(p_position_code);
    
    IF array_length(validator_chain, 1) = 0 THEN
        RAISE EXCEPTION 'No validators found for position %', p_position_code;
    END IF;
    
    -- Créer l'inscription en attente
    INSERT INTO public.pending_registrations (
        full_name,
        email,
        password_hash,
        requested_position_code,
        requested_position_id,
        is_new_position,
        new_position_name,
        required_validators
    ) VALUES (
        p_full_name,
        p_email,
        p_password_hash,
        p_position_code,
        position_id,
        p_is_new_position,
        p_new_position_name,
        to_jsonb(validator_chain)
    )
    RETURNING id INTO registration_id;
    
    -- Créer les demandes de validation pour chaque admin de la chaîne
    FOREACH validator_id IN ARRAY validator_chain
    LOOP
        INSERT INTO public.validation_requests (
            registration_id,
            validator_user_id,
            validator_position_code,
            validation_order
        ) VALUES (
            registration_id,
            validator_id,
            (SELECT path::TEXT FROM public.profiles WHERE id = validator_id),
            order_index
        );
        
        order_index := order_index + 1;
    END LOOP;
    
    RETURN registration_id;
END;
$$;

-- 7. Fonction pour approuver/rejeter une demande (par un admin)
CREATE OR REPLACE FUNCTION public.process_validation_request(
    p_request_id UUID,
    p_validator_user_id UUID,
    p_decision TEXT, -- 'approve' ou 'reject'
    p_comment TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog, extensions
AS $$
DECLARE
    registration_id UUID;
    current_status TEXT;
    next_validator_exists BOOLEAN;
BEGIN
    -- Vérifier que c'est bien le validateur concerné
    IF NOT EXISTS (
        SELECT 1 FROM public.validation_requests
        WHERE id = p_request_id
          AND validator_user_id = p_validator_user_id
          AND status = 'pending'
    ) THEN
        RAISE EXCEPTION 'Validation request not found or already processed';
    END IF;
    
    -- Récupérer l'ID de l'inscription
    SELECT vr.registration_id INTO registration_id
    FROM public.validation_requests vr
    WHERE vr.id = p_request_id;
    
    -- Mettre à jour la demande de validation
    UPDATE public.validation_requests
    SET status = CASE WHEN p_decision = 'approve' THEN 'approved' ELSE 'rejected' END,
        decision_comment = p_comment,
        decided_at = now()
    WHERE id = p_request_id;
    
    -- Si rejet, rejeter toute l'inscription
    IF p_decision = 'reject' THEN
        UPDATE public.pending_registrations
        SET status = 'rejected',
            rejection_reason = p_comment,
            updated_at = now()
        WHERE id = registration_id;
        
        RETURN true;
    END IF;
    
    -- Si approbation, vérifier s'il reste des validateurs
    SELECT EXISTS (
        SELECT 1 FROM public.validation_requests
        WHERE registration_id = registration_id
          AND status = 'pending'
    ) INTO next_validator_exists;
    
    -- Si plus de validateurs en attente, approuver l'inscription complète
    IF NOT next_validator_exists THEN
        -- Créer le compte utilisateur
        DECLARE
            new_user_id UUID;
            reg_data RECORD;
        BEGIN
            -- Récupérer les données d'inscription
            SELECT * INTO reg_data
            FROM public.pending_registrations
            WHERE id = registration_id;
            
            -- Créer l'utilisateur dans auth.users (via API Supabase)
            -- Note: En production, utiliser l'API Supabase Admin pour créer l'user
            -- Ici on simule en créant directement le profil
            
            -- Pour l'instant, marquer comme approuvé
            UPDATE public.pending_registrations
            SET status = 'approved',
                updated_at = now()
            WHERE id = registration_id;
            
            -- Si nouveau poste, le créer
            IF reg_data.is_new_position THEN
                INSERT INTO public.positions (
                    name,
                    code,
                    level,
                    parent_code,
                    status,
                    created_by,
                    validated_by,
                    validated_at
                ) VALUES (
                    reg_data.new_position_name,
                    reg_data.requested_position_code,
                    array_length(string_to_array(reg_data.requested_position_code, '['), 1) - 1,
                    regexp_replace(reg_data.requested_position_code, '\[\d+\]$', ''),
                    'active',
                    NULL, -- Sera rempli lors de la création du profil
                    p_validator_user_id,
                    now()
                );
            END IF;
        END;
    END IF;
    
    RETURN true;
END;
$$;

-- 8. Créer le poste admin racine [1] si n'existe pas
INSERT INTO public.positions (name, code, level, status, validated_at)
VALUES ('Admin Principal', '[1]', 1, 'active', now())
ON CONFLICT (code) DO NOTHING;

-- 9. RLS Policies (dev - ouvrir tout, à sécuriser en prod)
ALTER TABLE public.positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pending_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.validation_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow all for dev" ON public.positions FOR ALL USING (true);
CREATE POLICY "Allow all for dev" ON public.pending_registrations FOR ALL USING (true);
CREATE POLICY "Allow all for dev" ON public.validation_requests FOR ALL USING (true);

-- 10. Trigger pour updated_at
CREATE OR REPLACE FUNCTION public.update_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$;

CREATE TRIGGER positions_updated_at
    BEFORE UPDATE ON public.positions
    FOR EACH ROW
    EXECUTE FUNCTION public.update_updated_at();

CREATE TRIGGER pending_registrations_updated_at
    BEFORE UPDATE ON public.pending_registrations
    FOR EACH ROW
    EXECUTE FUNCTION public.update_updated_at();

COMMENT ON TABLE public.positions IS 'Postes/départements disponibles dans l''organisation hiérarchique';
COMMENT ON TABLE public.pending_registrations IS 'Inscriptions en attente de validation par la chaîne hiérarchique';
COMMENT ON TABLE public.validation_requests IS 'Demandes de validation individuelles pour chaque admin de la chaîne';

-- ============================================================
-- PERMISSIONS
-- ============================================================

-- Permettre à tous (anon + authenticated) d'appeler les fonctions d'inscription
GRANT EXECUTE ON FUNCTION public.calculate_next_position_code TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_validation_chain TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_pending_registration TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_validation_request TO authenticated;

-- Permettre la lecture des positions pour tous
GRANT SELECT ON public.positions TO anon, authenticated;

-- Permettre aux utilisateurs authentifiés de voir leurs propres inscriptions
GRANT SELECT ON public.pending_registrations TO authenticated;
GRANT SELECT ON public.validation_requests TO authenticated;
