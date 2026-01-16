'use client';

import { useEffect, useState } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { CheckCircle, XCircle, Loader2, LogIn } from 'lucide-react';

export default function ActivateAccountPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get('token');

  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const activate = async () => {
      if (!token) {
        setStatus('error');
        setMessage('Lien de validation invalide.');
        return;
      }

      try {
        const response = await fetch('/api/auth/activate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token }),
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || 'Activation échouée');
        }

        setStatus('success');
        setMessage('Votre compte a été activé avec succès. Vous pouvez maintenant vous connecter.');
      } catch (error: any) {
        setStatus('error');
        setMessage(error.message || 'Erreur lors de l\'activation');
      }
    };

    activate();
  }, [token]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
      <Card className="max-w-md w-full">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            {status === 'loading' && <Loader2 className="h-5 w-5 animate-spin" />}
            {status === 'success' && <CheckCircle className="h-5 w-5 text-green-600" />}
            {status === 'error' && <XCircle className="h-5 w-5 text-red-600" />}
            Activation du compte
          </CardTitle>
          <CardDescription>
            Vérification de votre lien de validation...
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">{message || 'Veuillez patienter...'}</p>

          {status === 'success' && (
            <Button className="w-full" onClick={() => router.push('/auth/sign-in')}>
              <LogIn className="mr-2 h-4 w-4" />
              Se connecter
            </Button>
          )}

          {status === 'error' && (
            <Button variant="outline" className="w-full" onClick={() => router.push('/auth/register')}>
              Retour à l'inscription
            </Button>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
