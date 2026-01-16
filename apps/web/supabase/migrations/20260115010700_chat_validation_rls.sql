-- Enforce validation for chat access
-- Date: 2026-01-15

-- Drop existing chat policies
DROP POLICY IF EXISTS "Users can view own chats" ON public.chats;
DROP POLICY IF EXISTS "Users can insert own chats" ON public.chats;
DROP POLICY IF EXISTS "Users can update own chats" ON public.chats;
DROP POLICY IF EXISTS "Users can delete own chats" ON public.chats;

-- Recreate with validation requirement
CREATE POLICY "Users can view own chats"
  ON public.chats FOR SELECT
  USING (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_validated = true
    )
  );

CREATE POLICY "Users can insert own chats"
  ON public.chats FOR INSERT
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_validated = true
    )
  );

CREATE POLICY "Users can update own chats"
  ON public.chats FOR UPDATE
  USING (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_validated = true
    )
  )
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_validated = true
    )
  );

CREATE POLICY "Users can delete own chats"
  ON public.chats FOR DELETE
  USING (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_validated = true
    )
  );

COMMENT ON TABLE public.chats IS 'Chats accessibles uniquement si le compte est validé';
