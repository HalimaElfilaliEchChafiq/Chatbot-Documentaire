'use client';

import { useState, useEffect } from 'react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { Alert, AlertDescription } from '@kit/ui/alert';
import { Loader2, CheckCircle2, XCircle, Clock, User, Briefcase } from 'lucide-react';
import { useUser } from '@kit/supabase/hooks/use-user';
import { getSupabaseBrowserClient } from '@kit/supabase/browser-client';

interface ValidationRequest {
  id: string;
  registration_id: string;
  validator_user_id: string;
  validator_position_code: string;
  status: string;
  validation_order: number;
  created_at: string;
  registration: {
    full_name: string;
    email: string;
    requested_position_code: string;
    is_new_position: boolean;
    new_position_name: string | null;
    created_at: string;
  };
}

export default function AdminValidationsPage() {
  const { data: user } = useUser();
  const [requests, setRequests] = useState<ValidationRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [processingId, setProcessingId] = useState<string | null>(null);

  useEffect(() => {
    if (user?.id) {
      loadValidationRequests();
    }
  }, [user]);

  const loadValidationRequests = async () => {
    try {
      setLoading(true);
      const supabase = getSupabaseBrowserClient();

      // Récupérer les demandes de validation en attente pour cet admin
      const { data, error: fetchError } = await supabase
        .from('validation_requests')
        .select(`
          id,
          registration_id,
          validator_user_id,
          validator_position_code,
          status,
          validation_order,
          created_at,
          pending_registrations (
            full_name,
            email,
            requested_position_code,
            is_new_position,
            new_position_name,
            created_at
          )
        `)
        .eq('validator_user_id', user?.id)
        .eq('status', 'pending')
        .order('created_at', { ascending: false });

      if (fetchError) {
        console.error('Error fetching validation requests:', fetchError);
        setError('Erreur lors du chargement des demandes');
        return;
      }

      // Reformater les données
      const formattedRequests = data?.map((req: any) => ({
        id: req.id,
        registration_id: req.registration_id,
        validator_user_id: req.validator_user_id,
        validator_position_code: req.validator_position_code,
        status: req.status,
        validation_order: req.validation_order,
        created_at: req.created_at,
        registration: req.pending_registrations,
      })) || [];

      setRequests(formattedRequests);
    } catch (err: any) {
      console.error('Error loading validation requests:', err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleDecision = async (requestId: string, decision: 'approve' | 'reject', comment?: string) => {
    try {
      setProcessingId(requestId);
      setError('');

      const response = await fetch('/api/admin/validations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestId,
          decision,
          comment,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Erreur lors du traitement de la demande');
      }

      // Recharger les demandes
      await loadValidationRequests();

      alert(decision === 'approve' 
        ? '✅ Demande approuvée avec succès' 
        : '❌ Demande rejetée'
      );
    } catch (err: any) {
      console.error('Error processing validation:', err);
      setError(err.message);
    } finally {
      setProcessingId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
      </div>
    );
  }

  return (
    <div className="container mx-auto py-8 px-4">
      <div className="mb-8">
        <h1 className="text-3xl font-bold mb-2">Validations des inscriptions</h1>
        <p className="text-gray-600">
          Approuvez ou rejetez les demandes d'inscription de vos futurs subordonnés
        </p>
      </div>

      {error && (
        <Alert variant="destructive" className="mb-6">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {requests.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <Clock className="h-12 w-12 text-gray-400 mx-auto mb-4" />
            <p className="text-gray-600">Aucune demande en attente de validation</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          {requests.map((request) => (
            <Card key={request.id}>
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-full bg-blue-100 flex items-center justify-center">
                      <User className="h-6 w-6 text-blue-600" />
                    </div>
                    <div>
                      <CardTitle className="text-xl">
                        {request.registration.full_name}
                      </CardTitle>
                      <CardDescription className="flex items-center gap-2 mt-1">
                        <span>{request.registration.email}</span>
                      </CardDescription>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm text-gray-500">
                      {new Date(request.registration.created_at).toLocaleDateString('fr-FR', {
                        day: 'numeric',
                        month: 'long',
                        year: 'numeric',
                      })}
                    </div>
                    <div className="text-xs text-gray-400 mt-1">
                      Ordre de validation : {request.validation_order}
                    </div>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {/* Poste demandé */}
                  <div className="bg-gray-50 rounded-lg p-4">
                    <div className="flex items-center gap-2 mb-2">
                      <Briefcase className="h-5 w-5 text-gray-600" />
                      <span className="font-semibold">Poste demandé :</span>
                    </div>
                    <div className="ml-7">
                      {request.registration.is_new_position ? (
                        <div>
                          <div className="text-lg font-medium text-blue-600">
                            ➕ Nouveau département : {request.registration.new_position_name}
                          </div>
                          <div className="text-sm text-gray-500 mt-1">
                            Code généré : {request.registration.requested_position_code}
                          </div>
                          <Alert className="mt-3 bg-yellow-50 border-yellow-200">
                            <AlertDescription className="text-sm text-yellow-800">
                              ⚠️ Cette demande créera un nouveau département dans la hiérarchie.
                              Tous les admins de la chaîne hiérarchique devront approuver.
                            </AlertDescription>
                          </Alert>
                        </div>
                      ) : (
                        <div>
                          <div className="text-lg">
                            Code : {request.registration.requested_position_code}
                          </div>
                          <div className="text-sm text-gray-500 mt-1">
                            Poste existant dans l'organisation
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex gap-3 pt-4">
                    <Button
                      onClick={() => handleDecision(request.id, 'approve')}
                      disabled={processingId === request.id}
                      className="flex-1 bg-green-600 hover:bg-green-700"
                    >
                      {processingId === request.id ? (
                        <Loader2 className="h-4 w-4 animate-spin mr-2" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4 mr-2" />
                      )}
                      Approuver
                    </Button>
                    <Button
                      onClick={() => {
                        const reason = prompt('Raison du rejet (optionnelle) :');
                        if (reason !== null) {
                          handleDecision(request.id, 'reject', reason || 'Aucune raison fournie');
                        }
                      }}
                      disabled={processingId === request.id}
                      variant="destructive"
                      className="flex-1"
                    >
                      <XCircle className="h-4 w-4 mr-2" />
                      Rejeter
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
