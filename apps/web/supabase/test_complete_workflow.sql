-- Test complet du système de validation et d'emails
-- Ce script simule une inscription et montre tous les emails générés

DO $$
DECLARE
    registration_id UUID;
    test_email TEXT := 'test.complet@industry40.com';
BEGIN
    -- Nettoyer les données de test précédentes
    DELETE FROM auth.users WHERE email = test_email;
    DELETE FROM email_notifications WHERE recipient_email = test_email;
    
    RAISE NOTICE '========================================';
    RAISE NOTICE 'TEST COMPLET DU SYSTÈME DE VALIDATION';
    RAISE NOTICE '========================================';
    RAISE NOTICE '';
    
    -- ÉTAPE 1: Créer une inscription
    RAISE NOTICE '📝 ÉTAPE 1: Création d''une inscription...';
    
    SELECT public.create_pending_registration(
        'Jean Test Complet',
        test_email,
        '$2a$10$abcdefghijklmnopqrstuv', -- hash fictif
        '1.1', -- Poste sous le DG
        false,
        NULL
    ) INTO registration_id;
    
    RAISE NOTICE '   ✅ Inscription créée: %', registration_id;
    RAISE NOTICE '';
    
    -- Afficher les emails générés pour les validateurs
    RAISE NOTICE '📧 EMAILS ENVOYÉS AUX VALIDATEURS:';
    RAISE NOTICE '-----------------------------------';
    
    PERFORM (
        SELECT string_agg(
            format('   To: %s (%s)' || E'\n' || '   Subject: %s' || E'\n',
                recipient_name,
                recipient_email,
                subject
            ),
            E'\n'
        )
        FROM email_notifications
        WHERE email_type = 'registration_request'
          AND metadata->>'candidate_email' = test_email
    );
    
    -- Afficher le statut des validations
    RAISE NOTICE '';
    RAISE NOTICE '📋 STATUT DES VALIDATIONS:';
    RAISE NOTICE '---------------------------';
    
    FOR i IN (
        SELECT 
            vr.validation_order,
            p.full_name,
            p.email,
            vr.status
        FROM validation_requests vr
        JOIN profiles p ON p.id = vr.validator_user_id
        WHERE vr.registration_id = registration_id
        ORDER BY vr.validation_order
    )
    LOOP
        RAISE NOTICE '   %d. % (%) - %', 
            i.validation_order,
            i.full_name,
            i.email,
            i.status;
    END LOOP;
    
    RAISE NOTICE '';
    RAISE NOTICE '========================================';
    RAISE NOTICE 'RÉSUMÉ DES EMAILS GÉNÉRÉS:';
    RAISE NOTICE '========================================';
    
    FOR i IN (
        SELECT 
            email_type,
            COUNT(*) as count
        FROM email_notifications
        GROUP BY email_type
    )
    LOOP
        RAISE NOTICE '   %: % email(s)', i.email_type, i.count;
    END LOOP;
    
    RAISE NOTICE '';
    RAISE NOTICE '✅ TEST TERMINÉ';
    RAISE NOTICE '';
    RAISE NOTICE '🔍 Pour voir les emails:';
    RAISE NOTICE '   SELECT * FROM email_notifications ORDER BY created_at DESC;';
    RAISE NOTICE '';
    RAISE NOTICE '👉 Pour tester la validation:';
    RAISE NOTICE '   1. Aller sur /home/admin/validations';
    RAISE NOTICE '   2. Approuver/Rejeter la demande';
    RAISE NOTICE '   3. Vérifier les nouveaux emails dans email_notifications';
    RAISE NOTICE '';
    
END $$;

-- Afficher les emails générés
SELECT 
    created_at,
    recipient_name,
    recipient_email,
    email_type,
    subject,
    status
FROM email_notifications
ORDER BY created_at DESC
LIMIT 10;
