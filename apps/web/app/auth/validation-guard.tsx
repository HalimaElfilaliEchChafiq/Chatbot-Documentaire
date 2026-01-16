'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { getSupabaseBrowserClient } from '@kit/supabase/browser-client';

/**
 * Composant de protection pour vérifier si l'utilisateur est validé
 * À utiliser dans les layouts des pages protégées
 */
export function ValidationGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const supabase = getSupabaseBrowserClient<any>();

  useEffect(() => {
    async function checkValidation() {
      const { data: { user } } = await supabase.auth.getUser();

      if (user) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('is_validated')
          .eq('id', user.id)
          .single();

        if (profile && !profile.is_validated) {
          router.push('/auth/pending');
        }
      }
    }

    checkValidation();

    // Écouter les changements d'authentification
    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => {
      checkValidation();
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [router, supabase]);

  return <>{children}</>;
}
