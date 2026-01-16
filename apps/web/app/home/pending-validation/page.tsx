'use client';

import { useEffect, useState } from 'react';
import { getSupabaseBrowserClient } from '@kit/supabase/browser-client';
import { useUser } from '@kit/supabase/hooks/use-user';
import { Button } from '@kit/ui/button';
import { Heading } from '@kit/ui/heading';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Clock, CheckCircle, XCircle, AlertCircle, LogOut } from 'lucide-react';
import { useRouter } from 'next/navigation';

interface ValidationRequest {
  id: string;
  validator_user_id: string;
  validator_name: string;
  validator_email: string;
  validator_position: string;
  status: 'pending' | 'approved' | 'rejected';
  decided_at: string | null;
  validation_order: number;
}

interface RegistrationStatus {
  id: string;
  full_name: string;
  email: string;
  requested_position_code: string;
  status: 'pending' | 'approved' | 'rejected';
  rejection_reason: string | null;
  created_at: string;
  validation_requests: ValidationRequest[];
}

type ValidationStatus = 'pending' | 'approved' | 'rejected';

const normalizeValidationStatus = (status: unknown): ValidationStatus => {
  if (status === 'approved' || status === 'rejected' || status === 'pending') {
    return status;
  }

  return 'pending';
};

export default function PendingValidationPage() {
  const [registrationStatus, setRegistrationStatus] = useState<RegistrationStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  const user = useUser();
  const router = useRouter();
  const supabase = getSupabaseBrowserClient();

  const loadRegistrationStatus = async () => {
    if (!user.data?.email) return;

    try {
      setLoading(true);
      setError(null);

      // Récupérer l'inscription en attente
      const { data: registration, error: regError } = await supabase
        .from('pending_registrations')
        .select('*')
        .eq('email', user.data.email)
        .single();

      if (regError) {
        console.error('Error fetching registration:', regError);
        setError('Impossible de récupérer le statut de votre inscription');
        return;
      }

      if (!registration) {
        setError('Aucune inscription en attente trouvée');
        return;
      }

      // Récupérer les demandes de validation
      const { data: validationRequests, error: valError } = await supabase
        .from('validation_requests')
        .select(`
          id,
          validator_user_id,
          status,
          decided_at,
          validation_order,
          validator:profiles!validation_requests_validator_user_id_fkey(
            full_name,
            email,
            path
          )
        `)
        .eq('registration_id', registration.id)
        .order('validation_order');

      if (valError) {
        console.error('Error fetching validation requests:', valError);
      }

      // Formater les données
      const formattedRequests: ValidationRequest[] = validationRequests?.map((req: any) => ({
        id: req.id,
        validator_user_id: req.validator_user_id,
        validator_name: req.validator?.full_name || 'Inconnu',
        validator_email: req.validator?.email || '',
        validator_position: req.validator?.path || '',
        status: normalizeValidationStatus(req.status),
        decided_at: req.decided_at,
        validation_order: req.validation_order,
      })) || [];

      setRegistrationStatus({
        ...registration,
        status: normalizeValidationStatus(registration.status),
        created_at: registration.created_at ?? new Date().toISOString(),
        validation_requests: formattedRequests,
      });

    } catch (err: any) {
      console.error('Error loading registration status:', err);
      setError(err.message || 'Erreur lors du chargement');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRegistrationStatus();

    // Rafraîchir toutes les 30 secondes
    const interval = setInterval(loadRegistrationStatus, 30000);
    return () => clearInterval(interval);
  }, [user.data?.email]);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    router.push('/auth/sign-in');
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center space-y-4">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto"></div>
          <p className="text-muted-foreground">Chargement du statut de votre inscription...</p>
        </div>
      </div>
    );
  }

  if (error || !registrationStatus) {
    return (
      <div className="container mx-auto py-8">
        <Card className="max-w-2xl mx-auto">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-red-600">
              <XCircle className="h-6 w-6" />
              Erreur
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-muted-foreground mb-4">
              {error || 'Impossible de charger votre statut d\'inscription'}
            </p>
            <Button onClick={handleSignOut} variant="outline">
              <LogOut className="mr-2 h-4 w-4" />
              Se déconnecter
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const pendingCount = registrationStatus.validation_requests.filter(r => r.status === 'pending').length;
  const approvedCount = registrationStatus.validation_requests.filter(r => r.status === 'approved').length;
  const rejectedCount = registrationStatus.validation_requests.filter(r => r.status === 'rejected').length;
  const totalValidators = registrationStatus.validation_requests.length;

  const isRejected = registrationStatus.status === 'rejected';
  const isApproved = registrationStatus.status === 'approved';

  return (
    <div className="container mx-auto py-8 space-y-6">
      {/* En-tête */}
      <div className="max-w-4xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <Heading level={2}>Inscription en attente de validation</Heading>
          <Button onClick={handleSignOut} variant="outline" size="sm">
            <LogOut className="mr-2 h-4 w-4" />
            Se déconnecter
          </Button>
        </div>

        {/* Carte de statut principal */}
        <Card className={isRejected ? 'border-red-500' : isApproved ? 'border-green-500' : 'border-yellow-500'}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              {isRejected ? (
                <>
                  <XCircle className="h-6 w-6 text-red-500" />
                  Inscription refusée
                </>
              ) : isApproved ? (
                <>
                  <CheckCircle className="h-6 w-6 text-green-500" />
                  Inscription approuvée
                </>
              ) : (
                <>
                  <Clock className="h-6 w-6 text-yellow-500" />
                  En attente de validation
                </>
              )}
            </CardTitle>
            <CardDescription>
              Demande d'inscription créée le {new Date(registrationStatus.created_at).toLocaleDateString('fr-FR', {
                day: '2-digit',
                month: 'long',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Informations de l'inscription */}
            <div className="grid grid-cols-2 gap-4 p-4 bg-muted rounded-lg">
              <div>
                <p className="text-sm text-muted-foreground">Nom complet</p>
                <p className="font-medium">{registrationStatus.full_name}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Email</p>
                <p className="font-medium">{registrationStatus.email}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Poste demandé</p>
                <p className="font-medium">{registrationStatus.requested_position_code}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Statut</p>
                <Badge variant={isRejected ? 'destructive' : isApproved ? 'default' : 'secondary'}>
                  {isRejected ? 'Refusée' : isApproved ? 'Approuvée' : 'En attente'}
                </Badge>
              </div>
            </div>

            {/* Message si rejetée */}
            {isRejected && registrationStatus.rejection_reason && (
              <div className="p-4 bg-red-50 border border-red-200 rounded-lg">
                <p className="text-sm font-medium text-red-900 mb-1">Raison du refus :</p>
                <p className="text-sm text-red-700">{registrationStatus.rejection_reason}</p>
              </div>
            )}

            {/* Message si approuvée */}
            {isApproved && (
              <div className="p-4 bg-green-50 border border-green-200 rounded-lg">
                <p className="text-sm text-green-900">
                  🎉 Votre inscription a été approuvée par tous les validateurs !
                  <br />
                  📧 Vous recevrez prochainement un email avec les instructions pour activer votre compte.
                </p>
              </div>
            )}

            {/* Progression */}
            {!isRejected && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Progression de la validation</span>
                  <span className="font-medium">{approvedCount} / {totalValidators}</span>
                </div>
                <div className="w-full bg-muted rounded-full h-2">
                  <div
                    className="bg-primary h-2 rounded-full transition-all"
                    style={{ width: `${(approvedCount / totalValidators) * 100}%` }}
                  />
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Liste des validateurs */}
        <Card className="mt-6">
          <CardHeader>
            <CardTitle>Validateurs hiérarchiques ({approvedCount}/{totalValidators})</CardTitle>
            <CardDescription>
              Votre inscription doit être approuvée par tous les validateurs de votre chaîne hiérarchique
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {registrationStatus.validation_requests.map((request, index) => (
                <div
                  key={request.id}
                  className="flex items-center justify-between p-4 border rounded-lg"
                >
                  <div className="flex items-center gap-4">
                    <div className="flex items-center justify-center w-8 h-8 rounded-full bg-muted font-medium">
                      {request.validation_order}
                    </div>
                    <div>
                      <p className="font-medium">{request.validator_name}</p>
                      <p className="text-sm text-muted-foreground">{request.validator_position}</p>
                      <p className="text-xs text-muted-foreground">{request.validator_email}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    {request.status === 'approved' ? (
                      <div className="flex items-center gap-2 text-green-600">
                        <CheckCircle className="h-5 w-5" />
                        <div>
                          <p className="font-medium">Approuvée</p>
                          {request.decided_at && (
                            <p className="text-xs text-muted-foreground">
                              {new Date(request.decided_at).toLocaleDateString('fr-FR')}
                            </p>
                          )}
                        </div>
                      </div>
                    ) : request.status === 'rejected' ? (
                      <div className="flex items-center gap-2 text-red-600">
                        <XCircle className="h-5 w-5" />
                        <p className="font-medium">Refusée</p>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 text-yellow-600">
                        <AlertCircle className="h-5 w-5" />
                        <p className="font-medium">En attente</p>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Message d'attente */}
            {!isRejected && !isApproved && (
              <div className="mt-6 p-4 bg-blue-50 border border-blue-200 rounded-lg">
                <p className="text-sm text-blue-900">
                  ⏳ Votre demande d'inscription est en cours de validation.
                  <br />
                  📧 Les validateurs ont reçu un email avec votre demande.
                  <br />
                  🔄 Cette page se rafraîchit automatiquement toutes les 30 secondes.
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
