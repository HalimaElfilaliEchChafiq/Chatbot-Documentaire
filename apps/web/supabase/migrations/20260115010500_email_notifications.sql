-- Migration: Système de notification par email pour validations
-- Date: 2026-01-15
-- Description: Ajoute l'envoi automatique d'emails lors des inscriptions et validations

-- 1. Table pour historique des emails envoyés
CREATE TABLE IF NOT EXISTS public.email_notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    recipient_email TEXT NOT NULL,
    recipient_name TEXT,
    email_type TEXT NOT NULL, -- 'registration_request', 'registration_approved', 'registration_rejected'
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    metadata JSONB DEFAULT '{}'::jsonb,
    sent_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    status TEXT DEFAULT 'sent' CHECK (status IN ('sent', 'failed', 'pending')),
    error_message TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX idx_email_notifications_recipient ON public.email_notifications(recipient_email);
CREATE INDEX idx_email_notifications_type ON public.email_notifications(email_type);
CREATE INDEX idx_email_notifications_status ON public.email_notifications(status);

COMMENT ON TABLE public.email_notifications IS 'Historique des emails envoyés pour traçabilité';

-- 2. Fonction pour enregistrer un email à envoyer
CREATE OR REPLACE FUNCTION public.queue_email_notification(
    p_recipient_email TEXT,
    p_recipient_name TEXT,
    p_email_type TEXT,
    p_subject TEXT,
    p_body TEXT,
    p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    email_id UUID;
BEGIN
    INSERT INTO public.email_notifications (
        recipient_email,
        recipient_name,
        email_type,
        subject,
        body,
        metadata,
        status
    ) VALUES (
        p_recipient_email,
        p_recipient_name,
        p_email_type,
        p_subject,
        p_body,
        p_metadata,
        'pending'
    )
    RETURNING id INTO email_id;
    
    -- Notifier via pg_notify pour traitement asynchrone
    PERFORM pg_notify('email_queue', json_build_object(
        'email_id', email_id,
        'recipient', p_recipient_email,
        'type', p_email_type
    )::text);
    
    RETURN email_id;
END;
$$;

-- 3. Modifier create_pending_registration pour envoyer des emails aux validateurs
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
    validator_info RECORD;
    order_index INTEGER := 1;
    validation_request_id UUID;
    app_url TEXT := 'http://localhost:3000'; -- TODO: Utiliser variable d'environnement
BEGIN
    -- Vérifier si email existe déjà
    IF EXISTS (SELECT 1 FROM auth.users WHERE email = p_email) THEN
        RAISE EXCEPTION 'Email already registered';
    END IF;
    
    -- Si nouveau poste, calculer le code automatiquement
    IF p_is_new_position THEN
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
    
    -- Créer les demandes de validation ET envoyer les emails
    FOREACH validator_id IN ARRAY validator_chain
    LOOP
        -- Créer la demande de validation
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
        )
        RETURNING id INTO validation_request_id;
        
        -- Récupérer les infos du validateur
        SELECT full_name, email INTO validator_info
        FROM public.profiles
        WHERE id = validator_id;
        
        -- Envoyer email au validateur
        PERFORM public.queue_email_notification(
            validator_info.email,
            validator_info.full_name,
            'registration_request',
            format('Nouvelle demande d''inscription - %s', p_full_name),
            format(E'Bonjour %s,\n\nUne nouvelle demande d''inscription nécessite votre validation:\n\n' ||
                   'Candidat: %s\n' ||
                   'Email: %s\n' ||
                   'Poste demandé: %s\n' ||
                   'Ordre de validation: %s/%s\n\n' ||
                   'Pour valider ou refuser cette demande, veuillez vous rendre sur:\n' ||
                   '%s/home/admin/validations\n\n' ||
                   'Cordialement,\n' ||
                   'Le système de gestion Industry 4.0',
                validator_info.full_name,
                p_full_name,
                p_email,
                p_position_code,
                order_index,
                array_length(validator_chain, 1),
                app_url
            ),
            json_build_object(
                'registration_id', registration_id,
                'validation_request_id', validation_request_id,
                'candidate_email', p_email,
                'candidate_name', p_full_name
            )::jsonb
        );
        
        order_index := order_index + 1;
    END LOOP;
    
    RAISE NOTICE '✉️ % emails envoyés aux validateurs', array_length(validator_chain, 1);
    
    RETURN registration_id;
END;
$$;

-- 4. Modifier process_validation_request pour envoyer des emails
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
    reg_id UUID;
    current_status TEXT;
    next_validator_exists BOOLEAN;
    candidate_info RECORD;
    validator_name TEXT;
    app_url TEXT := 'http://localhost:3000';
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
    
    -- Récupérer l'ID de l'inscription et le nom du validateur
    SELECT vr.registration_id, p.full_name
    INTO reg_id, validator_name
    FROM public.validation_requests vr
    JOIN public.profiles p ON p.id = vr.validator_user_id
    WHERE vr.id = p_request_id;
    
    -- Récupérer les infos du candidat
    SELECT full_name, email INTO candidate_info
    FROM public.pending_registrations
    WHERE id = reg_id;
    
    -- Mettre à jour la demande de validation
    UPDATE public.validation_requests
    SET status = CASE WHEN p_decision = 'approve' THEN 'approved' ELSE 'rejected' END,
        decision_comment = p_comment,
        decided_at = now()
    WHERE id = p_request_id;
    
    -- Si rejet, rejeter toute l'inscription ET envoyer email au candidat
    IF p_decision = 'reject' THEN
        UPDATE public.pending_registrations
        SET status = 'rejected',
            rejection_reason = p_comment,
            updated_at = now()
        WHERE id = reg_id;
        
        -- Envoyer email de rejet au candidat
        PERFORM public.queue_email_notification(
            candidate_info.email,
            candidate_info.full_name,
            'registration_rejected',
            'Votre demande d''inscription a été refusée',
            format(E'Bonjour %s,\n\n' ||
                   'Nous sommes désolés de vous informer que votre demande d''inscription a été refusée par %s.\n\n' ||
                   'Raison du refus:\n%s\n\n' ||
                   'Si vous pensez qu''il s''agit d''une erreur, veuillez contacter votre supérieur hiérarchique.\n\n' ||
                   'Cordialement,\n' ||
                   'L''équipe Industry 4.0',
                candidate_info.full_name,
                validator_name,
                COALESCE(p_comment, 'Aucune raison spécifiée')
            ),
            json_build_object(
                'registration_id', reg_id,
                'rejected_by', validator_name
            )::jsonb
        );
        
        RETURN true;
    END IF;
    
    -- Si approbation, vérifier s'il reste des validateurs
        SELECT EXISTS (
                SELECT 1 FROM public.validation_requests vr
                WHERE vr.registration_id = reg_id
                    AND vr.status = 'pending'
        ) INTO next_validator_exists;
    
    -- Si plus de validateurs en attente, approuver l'inscription complète
    IF NOT next_validator_exists THEN
        DECLARE
            new_user_id UUID;
            reg_data RECORD;
        BEGIN
            -- Récupérer les données d'inscription
            SELECT * INTO reg_data
            FROM public.pending_registrations
            WHERE id = reg_id;
            
            -- Marquer comme approuvé
            UPDATE public.pending_registrations
            SET status = 'approved',
                updated_at = now()
            WHERE id = reg_id;
            
            -- Envoyer email de confirmation au candidat
            PERFORM public.queue_email_notification(
                candidate_info.email,
                candidate_info.full_name,
                'registration_approved',
                '🎉 Votre inscription a été approuvée !',
                format(E'Bonjour %s,\n\n' ||
                       'Excellente nouvelle ! Votre demande d''inscription a été approuvée par tous les validateurs de votre chaîne hiérarchique.\n\n' ||
                       'Pour activer votre compte, veuillez cliquer sur le lien suivant:\n' ||
                       '%s/activate-account?token=%s\n\n' ||
                       'Ce lien est valide pendant 48 heures.\n\n' ||
                       'Bienvenue dans l''équipe Industry 4.0 !\n\n' ||
                       'Cordialement,\n' ||
                       'L''équipe Industry 4.0',
                    candidate_info.full_name,
                    app_url,
                    reg_id -- Utiliser l'ID comme token temporaire
                ),
                json_build_object(
                    'registration_id', reg_id,
                    'activation_token', reg_id
                )::jsonb
            );
            
            -- Si nouveau poste, le créer (code existant conservé)
            IF reg_data.is_new_position THEN
                INSERT INTO public.positions (
                    name,
                    code,
                    level,
                    parent_code,
                    status,
                    description,
                    created_by
                ) VALUES (
                    reg_data.new_position_name,
                    reg_data.requested_position_code,
                    (SELECT level + 1 FROM public.positions 
                     WHERE code = regexp_replace(reg_data.requested_position_code, '\\.\\d+$', '') LIMIT 1),
                    regexp_replace(reg_data.requested_position_code, '\\.\\d+$', ''),
                    'active',
                    'Poste créé automatiquement lors d''une inscription',
                    p_validator_user_id
                );
            END IF;
        END;
    END IF;
    
    RETURN true;
END;
$$;

-- 5. Permissions
GRANT SELECT ON public.email_notifications TO authenticated;
GRANT EXECUTE ON FUNCTION public.queue_email_notification TO authenticated, anon;

-- 6. Commentaires
COMMENT ON FUNCTION public.queue_email_notification IS 'Enregistre un email à envoyer et notifie via pg_notify';
COMMENT ON FUNCTION public.create_pending_registration IS 'Crée une inscription et envoie des emails aux validateurs';
COMMENT ON FUNCTION public.process_validation_request IS 'Traite une validation et envoie des emails (approbation/rejet)';

-- 7. Note importante
DO $$
BEGIN
    RAISE NOTICE '========================================';
    RAISE NOTICE '✅ SYSTÈME D''EMAILS CONFIGURÉ';
    RAISE NOTICE '========================================';
    RAISE NOTICE '';
    RAISE NOTICE '📧 Les emails sont maintenant envoyés automatiquement:';
    RAISE NOTICE '   1️⃣  Lors d''une inscription → tous les validateurs';
    RAISE NOTICE '   2️⃣  Quand tous approuvent → candidat (email de confirmation)';
    RAISE NOTICE '   3️⃣  Quand un rejette → candidat (email de rejet)';
    RAISE NOTICE '';
    RAISE NOTICE '⚠️  IMPORTANT: Configurer un service SMTP pour envoyer réellement les emails';
    RAISE NOTICE '   Les emails sont enregistrés dans email_notifications';
    RAISE NOTICE '   Utiliser pg_notify(''email_queue'') pour traitement asynchrone';
    RAISE NOTICE '';
    RAISE NOTICE '🔧 Pour production:';
    RAISE NOTICE '   - Configurer Supabase Edge Functions pour traiter pg_notify';
    RAISE NOTICE '   - Configurer SMTP (SendGrid, AWS SES, etc.)';
    RAISE NOTICE '   - Mettre à jour app_url dans les fonctions SQL';
    RAISE NOTICE '========================================';
END $$;
