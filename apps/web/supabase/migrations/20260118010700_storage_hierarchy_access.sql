-- Secure documents storage with hierarchy-aware access
-- Date: 2026-01-18

UPDATE storage.buckets
SET public = false
WHERE id = 'documents';

DROP POLICY IF EXISTS "Public upload" ON storage.objects;
DROP POLICY IF EXISTS "Public read" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete own files" ON storage.objects;
DROP POLICY IF EXISTS "Public Access to documents" ON storage.objects;
DROP POLICY IF EXISTS "Public Upload to documents" ON storage.objects;
DROP POLICY IF EXISTS "Public Update documents" ON storage.objects;
DROP POLICY IF EXISTS "Public Delete documents" ON storage.objects;

CREATE POLICY "Users can upload own document files"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'documents'
    AND auth.uid() IS NOT NULL
    AND name LIKE auth.uid()::text || '/%'
  );

CREATE POLICY "Users can read allowed document files"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'documents'
    AND EXISTS (
      SELECT 1
      FROM public.documents d
      WHERE d.storage_path = storage.objects.name
        AND (
          (d.scope = 'personal' AND d.owner_id = auth.uid())
          OR (
            d.scope = 'team'
            AND public.get_profile_path(auth.uid()) IS NOT NULL
            AND public.get_profile_path(d.owner_id) IS NOT NULL
            AND public.get_profile_path(d.owner_id) <@ public.get_profile_path(auth.uid())
          )
          OR (
            d.scope = 'corporate'
            AND public.get_profile_path(auth.uid()) IS NOT NULL
            AND public.get_profile_path(d.owner_id) IS NOT NULL
            AND public.get_profile_path(d.owner_id) @> public.get_profile_path(auth.uid())
          )
        )
    )
  );

CREATE POLICY "Users can delete allowed document files"
  ON storage.objects FOR DELETE
  USING (
    bucket_id = 'documents'
    AND EXISTS (
      SELECT 1
      FROM public.documents d
      WHERE d.storage_path = storage.objects.name
        AND (
          d.owner_id = auth.uid()
          OR (
            public.get_profile_path(auth.uid()) IS NOT NULL
            AND public.get_profile_path(d.owner_id) IS NOT NULL
            AND public.get_profile_path(d.owner_id) <@ public.get_profile_path(auth.uid())
          )
        )
    )
  );
