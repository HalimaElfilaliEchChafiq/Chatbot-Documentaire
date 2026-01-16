'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { Button } from '@kit/ui/button';
import { Heading } from '@kit/ui/heading';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import { Alert, AlertDescription } from '@kit/ui/alert';
import { If } from '@kit/ui/if';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';

import { getSupabaseBrowserClient } from '@kit/supabase/browser-client';

interface Manager {
  id: string;
  full_name?: string;
  email?: string;
  poste?: string;
}

export default function HierarchicalSignUpPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [poste, setPoste] = useState('');
  const [managerId, setManagerId] = useState<string>('');
  const [managers, setManagers] = useState<Manager[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingManagers, setLoadingManagers] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  
  const router = useRouter();
  const supabase = getSupabaseBrowserClient<any>();

  // Charger la liste des managers potentiels
  useEffect(() => {
    async function loadManagers() {
      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('id, full_name, email, poste')
          .eq('is_validated', true)
          .order('full_name');

        if (error) throw error;

        setManagers(data || []);
      } catch (err: any) {
        console.error('Erreur chargement managers:', err);
        // Si la table n'existe pas encore, c'est le premier utilisateur
        setManagers([]);
      } finally {
        setLoadingManagers(false);
      }
    }

    loadManagers();
  }, [supabase]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      // Validation
      if (!email || !password || !fullName || !poste) {
        throw new Error('Tous les champs sont obligatoires');
      }

      if (managers.length > 0 && !managerId) {
        throw new Error('Veuillez sélectionner votre manager');
      }

      // 1. Créer l'utilisateur dans auth.users
      const { data: authData, error: signUpError } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });

      if (signUpError) throw signUpError;
      if (!authData.user) throw new Error('Erreur lors de la création du compte');

      // 2. Mettre à jour le profil avec les infos hiérarchiques
      const { error: profileError } = await supabase
        .from('profiles')
        .update({
          full_name: fullName,
          poste: poste,
          manager_id: managerId || null,
          is_validated: managers.length === 0, // Auto-validé si premier utilisateur
          role: managers.length === 0 ? 'root' : 'employee',
        })
        .eq('id', authData.user.id);

      if (profileError) throw profileError;

      setSuccess(true);

      // Rediriger après 2 secondes
      setTimeout(() => {
        if (managers.length === 0) {
          // Premier utilisateur -> accès direct
          router.push('/home');
        } else {
          // Nécessite validation -> page d'attente
          router.push('/auth/pending');
        }
      }, 2000);

    } catch (err: any) {
      console.error('Erreur inscription:', err);
      setError(err.message || 'Une erreur est survenue');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-screen p-4">
      <div className="max-w-md w-full space-y-6">
        <div className="text-center">
          <Heading level={3} className="tracking-tight">
            Créer un compte
          </Heading>
          <p className="text-sm text-muted-foreground mt-2">
            Rejoignez votre équipe
          </p>
        </div>

        <If condition={success}>
          <Alert variant="default" className="bg-green-50 border-green-200">
            <AlertDescription>
              ✅ Compte créé avec succès! Redirection en cours...
            </AlertDescription>
          </Alert>
        </If>

        <If condition={!!error}>
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        </If>

        <If condition={!success}>
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Nom complet */}
            <div className="space-y-2">
              <Label htmlFor="fullName">Nom complet *</Label>
              <Input
                id="fullName"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Jean Dupont"
                required
              />
            </div>

            {/* Email */}
            <div className="space-y-2">
              <Label htmlFor="email">Email *</Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="jean.dupont@company.com"
                required
              />
            </div>

            {/* Mot de passe */}
            <div className="space-y-2">
              <Label htmlFor="password">Mot de passe *</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
                minLength={8}
              />
              <p className="text-xs text-muted-foreground">
                Minimum 8 caractères
              </p>
            </div>

            {/* Poste */}
            <div className="space-y-2">
              <Label htmlFor="poste">Poste / Service *</Label>
              <Input
                id="poste"
                type="text"
                value={poste}
                onChange={(e) => setPoste(e.target.value)}
                placeholder="Technicien Maintenance"
                required
              />
            </div>

            {/* Manager */}
            <If condition={!loadingManagers}>
              <If condition={managers.length > 0}>
                <div className="space-y-2">
                  <Label htmlFor="manager">Mon Manager (N+1) *</Label>
                  <Select value={managerId} onValueChange={setManagerId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Sélectionnez votre manager" />
                    </SelectTrigger>
                    <SelectContent>
                      {managers.map((manager) => (
                        <SelectItem key={manager.id} value={manager.id}>
                          {manager.full_name || 'Sans nom'} - {manager.poste || manager.email || 'Sans info'}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </If>

              <If condition={managers.length === 0}>
                <Alert>
                  <AlertDescription>
                    🎉 Vous êtes le premier utilisateur! Votre compte sera
                    automatiquement validé en tant qu'administrateur.
                  </AlertDescription>
                </Alert>
              </If>
            </If>

            {/* Bouton soumettre */}
            <Button type="submit" className="w-full" disabled={loading || loadingManagers}>
              {loading ? 'Création en cours...' : 'Créer mon compte'}
            </Button>
          </form>
        </If>

        {/* Lien connexion */}
        <div className="text-center text-sm">
          <span className="text-muted-foreground">Déjà un compte ? </span>
          <Link href="/auth/sign-in" className="text-primary hover:underline">
            Se connecter
          </Link>
        </div>
      </div>
    </div>
  );
}
