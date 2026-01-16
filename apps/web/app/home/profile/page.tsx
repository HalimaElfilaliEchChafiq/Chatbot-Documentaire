'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { PageBody, PageHeader } from '@kit/ui/page';
import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import { Alert, AlertDescription } from '@kit/ui/alert';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Heading } from '@kit/ui/heading';
import { If } from '@kit/ui/if';
import { getSupabaseBrowserClient } from '@kit/supabase/browser-client';
import { useUser } from '@kit/supabase/hooks/use-user';
import { ChevronRight, User, Lock, AlertTriangle, Shield, Users } from 'lucide-react';

interface ProfileData {
  id: string;
  email: string;
  full_name: string;
  poste: string;
  department: string;
  manager_id: string | null;
  path: string;
  is_validated: boolean;
  role: string;
  created_at: string;
}

interface ManagerData {
  id: string;
  full_name: string;
  email: string;
  poste: string;
}

export default function ProfilePage() {
  const user = useUser();
  const router = useRouter();
  const supabase = getSupabaseBrowserClient<any>();

  // États pour les infos du profil
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [manager, setManager] = useState<ManagerData | null>(null);
  const [hierarchyPath, setHierarchyPath] = useState<string[]>([]);
  const [teamCount, setTeamCount] = useState(0);
  const [loading, setLoading] = useState(true);

  // États pour le changement de mot de passe
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState('');

  // États pour la suppression de compte
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  // Chargement des données du profil
  useEffect(() => {
    if (user.data?.id) {
      loadProfileData();
    }
  }, [user.data?.id]);

  const loadProfileData = async () => {
    try {
      setLoading(true);

      // Récupérer le profil complet
      const { data: profileData, error: profileError } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.data?.id)
        .single();

      if (profileError) throw profileError;
      setProfile(profileData);

      // Récupérer le manager si existe
      if (profileData.manager_id) {
        const { data: managerData } = await supabase
          .from('profiles')
          .select('id, full_name, email, poste')
          .eq('id', profileData.manager_id)
          .single();

        if (managerData) setManager(managerData);
      }

      // Construire le chemin hiérarchique depuis le path ltree
      if (profileData.path) {
        const pathParts = profileData.path.split('.');
        const pathNames: string[] = [];

        // Récupérer les noms de tous les niveaux
        for (const id of pathParts) {
          if (id === user.data?.id) {
            pathNames.push('Moi');
          } else {
            const { data } = await supabase
              .from('profiles')
              .select('full_name, poste')
              .eq('id', id)
              .single();

            if (data) {
              pathNames.push(`${data.full_name} (${data.poste})`);
            }
          }
        }

        setHierarchyPath(pathNames);
      }

      // Vérifier si l'utilisateur est manager (a une équipe)
      const { data: teamData } = await supabase
        .from('profiles')
        .select('id')
        .eq('manager_id', user.data?.id);

      setTeamCount(teamData?.length || 0);

    } catch (error: any) {
      console.error('Erreur chargement profil:', error);
    } finally {
      setLoading(false);
    }
  };

  // Changer le mot de passe
  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');
    setPasswordSuccess('');

    // Validations
    if (!oldPassword || !newPassword || !confirmPassword) {
      setPasswordError('Tous les champs sont requis');
      return;
    }

    if (newPassword.length < 8) {
      setPasswordError('Le nouveau mot de passe doit contenir au moins 8 caractères');
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError('Les mots de passe ne correspondent pas');
      return;
    }

    try {
      setPasswordLoading(true);

      // Vérifier l'ancien mot de passe en tentant de se reconnecter
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: profile?.email || '',
        password: oldPassword,
      });

      if (signInError) {
        setPasswordError('Mot de passe actuel incorrect');
        return;
      }

      // Mettre à jour le mot de passe
      const { error: updateError } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (updateError) throw updateError;

      setPasswordSuccess('✅ Mot de passe modifié avec succès');
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');

      setTimeout(() => setPasswordSuccess(''), 5000);

    } catch (error: any) {
      setPasswordError(error.message || 'Erreur lors du changement de mot de passe');
    } finally {
      setPasswordLoading(false);
    }
  };

  // Supprimer le compte
  const handleDeleteAccount = async () => {
    if (!showDeleteConfirm) {
      setShowDeleteConfirm(true);
      return;
    }

    try {
      setDeleteLoading(true);
      setDeleteError('');

      // Vérifier si l'utilisateur est manager avec une équipe
      if (teamCount > 0) {
        setDeleteError(
          `❌ Vous ne pouvez pas supprimer votre compte car vous gérez une équipe de ${teamCount} personne(s). Veuillez d'abord transférer ou supprimer votre équipe.`
        );
        setShowDeleteConfirm(false);
        return;
      }

      // Supprimer le profil (cascade supprimera les documents et chats)
      const { error: deleteProfileError } = await supabase
        .from('profiles')
        .delete()
        .eq('id', user.data?.id);

      if (deleteProfileError) throw deleteProfileError;

      // Se déconnecter
      await supabase.auth.signOut();

      // Redirection vers la page d'accueil
      router.push('/');

    } catch (error: any) {
      console.error('Erreur suppression compte:', error);
      setDeleteError(error.message || 'Erreur lors de la suppression du compte');
      setShowDeleteConfirm(false);
    } finally {
      setDeleteLoading(false);
    }
  };

  if (loading) {
    return (
      <PageBody>
        <PageHeader title="Mon Profil" description="Gestion de mes informations personnelles" />
        <div className="flex justify-center items-center h-64">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
        </div>
      </PageBody>
    );
  }

  return (
    <PageBody>
      <PageHeader title="Mon Profil" description="Gérez vos informations personnelles et votre sécurité" />

      <div className="grid gap-6 max-w-4xl">
        {/* CARTE 1 : INFORMATIONS PERSONNELLES */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <User className="w-5 h-5" />
              Informations Personnelles
            </CardTitle>
            <CardDescription>
              Vos informations de base et votre position dans l'organisation
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label className="text-sm font-medium text-gray-600">Nom Complet</Label>
                <p className="text-lg font-semibold">{profile?.full_name}</p>
              </div>
              <div>
                <Label className="text-sm font-medium text-gray-600">Email</Label>
                <p className="text-lg">{profile?.email}</p>
              </div>
              <div>
                <Label className="text-sm font-medium text-gray-600">Poste</Label>
                <p className="text-lg">{profile?.poste}</p>
              </div>
              <div>
                <Label className="text-sm font-medium text-gray-600">Département</Label>
                <p className="text-lg">{profile?.department || 'Non spécifié'}</p>
              </div>
              <div>
                <Label className="text-sm font-medium text-gray-600">Rôle</Label>
                <p className="text-lg capitalize">
                  {profile?.role === 'root' ? '👑 Administrateur' : 
                   profile?.role === 'manager' ? '👔 Manager' : 
                   '👤 Employé'}
                </p>
              </div>
              <div>
                <Label className="text-sm font-medium text-gray-600">Statut</Label>
                <p className="text-lg">
                  {profile?.is_validated ? (
                    <span className="text-green-600 font-semibold">✓ Validé</span>
                  ) : (
                    <span className="text-orange-600 font-semibold">⏳ En attente</span>
                  )}
                </p>
              </div>
            </div>

            {/* Visualisation Hiérarchique */}
            <div className="mt-6 pt-6 border-t">
              <Label className="text-sm font-medium text-gray-600 mb-3 block">
                Position Hiérarchique
              </Label>

              {/* Chemin hiérarchique */}
              <If condition={hierarchyPath.length > 0}>
                <div className="bg-blue-50 p-4 rounded-lg mb-4">
                  <p className="text-xs text-gray-600 mb-2">Mon Chemin :</p>
                  <div className="flex items-center gap-2 flex-wrap">
                    {hierarchyPath.map((level, index) => (
                      <div key={index} className="flex items-center gap-2">
                        <span className={`px-3 py-1 rounded-md text-sm font-medium ${
                          level === 'Moi' 
                            ? 'bg-blue-600 text-white' 
                            : 'bg-white text-gray-700 border border-gray-300'
                        }`}>
                          {level}
                        </span>
                        {index < hierarchyPath.length - 1 && (
                          <ChevronRight className="w-4 h-4 text-gray-400" />
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </If>

              {/* Manager direct */}
              <If condition={!!manager}>
                <div className="bg-gray-50 p-4 rounded-lg">
                  <p className="text-xs text-gray-600 mb-2">Mon Manager :</p>
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-blue-600 text-white rounded-full flex items-center justify-center font-semibold">
                      {manager?.full_name.charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <p className="font-semibold">{manager?.full_name}</p>
                      <p className="text-sm text-gray-600">{manager?.poste} • {manager?.email}</p>
                    </div>
                  </div>
                </div>
              </If>

              {/* Si c'est un manager */}
              <If condition={teamCount > 0}>
                <div className="bg-green-50 p-4 rounded-lg mt-4">
                  <div className="flex items-center gap-2">
                    <Users className="w-5 h-5 text-green-600" />
                    <p className="text-sm font-medium text-green-800">
                      Vous managez {teamCount} personne(s)
                    </p>
                  </div>
                </div>
              </If>
            </div>
          </CardContent>
        </Card>

        {/* CARTE 2 : SÉCURITÉ - CHANGER LE MOT DE PASSE */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Shield className="w-5 h-5" />
              Sécurité
            </CardTitle>
            <CardDescription>
              Modifiez votre mot de passe pour protéger votre compte
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleChangePassword} className="space-y-4">
              <If condition={!!passwordError}>
                <Alert variant="destructive">
                  <AlertDescription>{passwordError}</AlertDescription>
                </Alert>
              </If>

              <If condition={!!passwordSuccess}>
                <Alert variant="default" className="bg-green-50 border-green-200">
                  <AlertDescription className="text-green-800">{passwordSuccess}</AlertDescription>
                </Alert>
              </If>

              <div>
                <Label htmlFor="oldPassword">Mot de passe actuel</Label>
                <Input
                  id="oldPassword"
                  type="password"
                  value={oldPassword}
                  onChange={(e) => setOldPassword(e.target.value)}
                  disabled={passwordLoading}
                  placeholder="••••••••"
                />
              </div>

              <div>
                <Label htmlFor="newPassword">Nouveau mot de passe (min. 8 caractères)</Label>
                <Input
                  id="newPassword"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  disabled={passwordLoading}
                  placeholder="••••••••"
                />
              </div>

              <div>
                <Label htmlFor="confirmPassword">Confirmer le nouveau mot de passe</Label>
                <Input
                  id="confirmPassword"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  disabled={passwordLoading}
                  placeholder="••••••••"
                />
              </div>

              <Button type="submit" disabled={passwordLoading} className="w-full">
                {passwordLoading ? 'Modification en cours...' : 'Changer le mot de passe'}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* CARTE 3 : ZONE DE DANGER - SUPPRIMER LE COMPTE */}
        <Card className="border-red-200">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-red-600">
              <AlertTriangle className="w-5 h-5" />
              Zone de Danger
            </CardTitle>
            <CardDescription>
              Actions irréversibles sur votre compte
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <If condition={!!deleteError}>
              <Alert variant="destructive">
                <AlertDescription>{deleteError}</AlertDescription>
              </Alert>
            </If>

            <div className="bg-red-50 p-4 rounded-lg border border-red-200">
              <h4 className="font-semibold text-red-800 mb-2">Supprimer mon compte</h4>
              <p className="text-sm text-red-700 mb-4">
                Cette action est irréversible. Toutes vos données (documents, conversations) seront définitivement supprimées.
              </p>

              <If condition={teamCount > 0}>
                <Alert variant="destructive" className="mb-4">
                  <AlertDescription>
                    ⚠️ Vous ne pouvez pas supprimer votre compte car vous gérez {teamCount} personne(s). 
                    Transférez d'abord votre équipe à un autre manager.
                  </AlertDescription>
                </Alert>
              </If>

              <If condition={!showDeleteConfirm}>
                <Button
                  variant="destructive"
                  onClick={() => setShowDeleteConfirm(true)}
                  disabled={teamCount > 0}
                  className="w-full"
                >
                  Supprimer mon compte
                </Button>
              </If>

              <If condition={showDeleteConfirm}>
                <div className="space-y-3">
                  <Alert variant="destructive">
                    <AlertDescription className="font-semibold">
                      ⚠️ Êtes-vous absolument sûr(e) ? Cette action est IRRÉVERSIBLE.
                    </AlertDescription>
                  </Alert>
                  <div className="flex gap-2">
                    <Button
                      variant="destructive"
                      onClick={handleDeleteAccount}
                      disabled={deleteLoading}
                      className="flex-1"
                    >
                      {deleteLoading ? 'Suppression...' : 'Oui, supprimer définitivement'}
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => setShowDeleteConfirm(false)}
                      disabled={deleteLoading}
                      className="flex-1"
                    >
                      Annuler
                    </Button>
                  </div>
                </div>
              </If>
            </div>
          </CardContent>
        </Card>
      </div>
    </PageBody>
  );
}
