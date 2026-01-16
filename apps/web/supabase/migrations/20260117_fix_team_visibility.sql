-- Fix team visibility and activation profile fields
-- Date: 2026-01-17

-- 1. Revert dev-wide profile access and enforce direct-report visibility
DROP POLICY IF EXISTS "Dev: Public access profiles" ON public.profiles;
DROP POLICY IF EXISTS "Users can read own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can read team profiles" ON public.profiles;
DROP POLICY IF EXISTS "Users can read manager profiles" ON public.profiles;

CREATE POLICY "Users can read own profile"
    ON public.profiles FOR SELECT
    USING (auth.uid() = id);

CREATE POLICY "Users can read team profiles"
    ON public.profiles FOR SELECT
    USING (profiles.manager_id = auth.uid());

CREATE POLICY "Users can read manager profiles"
    ON public.profiles FOR SELECT
    USING (
        id = (SELECT manager_id FROM public.profiles WHERE id = auth.uid())
    );

-- 2. Ensure activation fields exist after pending_registrations is created
ALTER TABLE IF EXISTS public.pending_registrations
  ADD COLUMN IF NOT EXISTS activation_token UUID DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS activated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS activation_expires_at TIMESTAMPTZ DEFAULT (now() + INTERVAL '7 days');

-- 3. Ensure activation sets hierarchy path and position metadata
CREATE OR REPLACE FUNCTION public.activate_registration(p_token UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_catalog
AS $$
DECLARE
  reg RECORD;
  new_user_id UUID;
  position_path TEXT;
  parent_path TEXT;
  manager_user_id UUID;
  position_name TEXT;
  parent_position_name TEXT;
BEGIN
  SELECT * INTO reg
  FROM public.pending_registrations
  WHERE activation_token = p_token
  FOR UPDATE;

  IF reg IS NULL THEN
    RAISE EXCEPTION 'Invalid activation token';
  END IF;

  IF reg.status <> 'approved' THEN
    RAISE EXCEPTION 'Registration not approved';
  END IF;

  IF reg.activated_at IS NOT NULL THEN
    RAISE EXCEPTION 'Registration already activated';
  END IF;

  IF reg.activation_expires_at < now() THEN
    RAISE EXCEPTION 'Activation token expired';
  END IF;

  -- If user already exists, just mark activated
  IF EXISTS (SELECT 1 FROM auth.users WHERE email = reg.email) THEN
    UPDATE public.pending_registrations
    SET status = 'activated', activated_at = now(), updated_at = now()
    WHERE id = reg.id;

    RETURN true;
  END IF;

  -- Create auth user with stored hash
  new_user_id := gen_random_uuid();

  INSERT INTO auth.users (
    instance_id,
    id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    raw_user_meta_data,
    created_at,
    updated_at
  ) VALUES (
    '00000000-0000-0000-0000-000000000000',
    new_user_id,
    'authenticated',
    'authenticated',
    reg.email,
    reg.password_hash,
    now(),
    jsonb_build_object('full_name', reg.full_name),
    now(),
    now()
  );

  -- Determine manager and hierarchy path from position
  position_path := public.position_code_to_path(reg.requested_position_code);
  parent_path := regexp_replace(position_path, '\.\d+$', '');

  SELECT p.id INTO manager_user_id
  FROM public.profiles p
  WHERE p.path::TEXT = parent_path
  LIMIT 1;

  SELECT name INTO position_name
  FROM public.positions
  WHERE code = reg.requested_position_code
  LIMIT 1;

  SELECT name INTO parent_position_name
  FROM public.positions
  WHERE code = regexp_replace(reg.requested_position_code, '\\[\\d+\\]$', '')
  LIMIT 1;

  -- Update profile created by trigger
  UPDATE public.profiles
  SET full_name = reg.full_name,
      is_validated = true,
      role = 'employee',
      manager_id = manager_user_id,
      path = position_path::ltree,
      poste = COALESCE(position_name, reg.requested_position_code),
      department = parent_position_name,
      updated_at = now()
  WHERE id = new_user_id;

  -- Mark as activated
  UPDATE public.pending_registrations
  SET status = 'activated', activated_at = now(), updated_at = now()
  WHERE id = reg.id;

  RETURN true;
END;
$$;

COMMENT ON FUNCTION public.activate_registration IS 'Active un compte approuvé via token et crée auth.users + profile';

GRANT EXECUTE ON FUNCTION public.activate_registration TO anon, authenticated;

-- 4. Auto-activate after final approval
CREATE OR REPLACE FUNCTION public.process_validation_request(
    p_request_id UUID,
    p_validator_user_id UUID,
    p_decision TEXT,
    p_comment TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog, extensions
AS $$
DECLARE
    reg_id UUID;
    next_validator_exists BOOLEAN;
    candidate_info RECORD;
    validator_name TEXT;
    app_url TEXT := 'http://localhost:3000';
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.validation_requests
        WHERE id = p_request_id
          AND validator_user_id = p_validator_user_id
          AND status = 'pending'
    ) THEN
        RAISE EXCEPTION 'Validation request not found or already processed';
    END IF;

    SELECT vr.registration_id, p.full_name
    INTO reg_id, validator_name
    FROM public.validation_requests vr
    JOIN public.profiles p ON p.id = vr.validator_user_id
    WHERE vr.id = p_request_id;

    SELECT pr.full_name, pr.email, pr.activation_token INTO candidate_info
    FROM public.pending_registrations pr
    WHERE pr.id = reg_id;

    UPDATE public.validation_requests
    SET status = CASE WHEN p_decision = 'approve' THEN 'approved' ELSE 'rejected' END,
        decision_comment = p_comment,
        decided_at = now()
    WHERE id = p_request_id;

    IF p_decision = 'reject' THEN
        UPDATE public.pending_registrations
        SET status = 'rejected',
            rejection_reason = p_comment,
            updated_at = now()
        WHERE id = reg_id;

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

    SELECT EXISTS (
        SELECT 1 FROM public.validation_requests vr
        WHERE vr.registration_id = reg_id
          AND vr.status = 'pending'
    ) INTO next_validator_exists;

    IF NOT next_validator_exists THEN
        UPDATE public.pending_registrations
        SET status = 'approved',
            updated_at = now()
        WHERE id = reg_id;

        PERFORM public.activate_registration(candidate_info.activation_token);

        PERFORM public.queue_email_notification(
            candidate_info.email,
            candidate_info.full_name,
            'registration_activated',
            '🎉 Votre compte est activé !',
            format(E'Bonjour %s,\n\n' ||
                   'Excellente nouvelle ! Votre demande d''inscription a été approuvée par tous les validateurs de votre chaîne hiérarchique.\n\n' ||
                   'Votre compte est maintenant activé. Vous pouvez vous connecter immédiatement.\n\n' ||
                   'Lien de connexion : %s/auth/sign-in\n\n' ||
                   'Bienvenue dans l''équipe Industry 4.0 !\n\n' ||
                   'Cordialement,\n' ||
                   'L''équipe Industry 4.0',
                candidate_info.full_name,
                app_url
            ),
            json_build_object(
                'registration_id', reg_id,
                'activation_token', candidate_info.activation_token
            )::jsonb
        );
    END IF;

    RETURN true;
END;
$$;

COMMENT ON FUNCTION public.process_validation_request IS 'Traite une validation et active automatiquement le compte à l''issue';
