'use client';

import { useEffect, useState } from 'react';
import { getSupabaseBrowserClient } from '@kit/supabase/browser-client';
import { Button } from '@kit/ui/button';
import { Heading } from '@kit/ui/heading';
import { Alert, AlertDescription } from '@kit/ui/alert';
import { If } from '@kit/ui/if';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';

interface TeamMember {
  id: string;
  email: string;
  full_name: string;
  poste: string;
  department: string;
  is_validated: boolean;
  created_at: string;
  role: string;
}

interface PendingRegistration {
  request_id: string;
  registration_id: string;
  full_name: string;
  email: string;
  requested_position_code: string;
  new_position_name: string | null;
  created_at: string;
  validation_order: number;
}

export default function TeamManagementPage() {
  const [pendingMembers, setPendingMembers] = useState<PendingRegistration[]>([]);
  const [validatedMembers, setValidatedMembers] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  
  const supabase = getSupabaseBrowserClient<any>();

  const loadTeamMembers = async () => {
    try {
      setError(null);
      
      // Récupérer l'utilisateur actuel
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Non authentifié');

      // Charger les demandes en attente pour ce validateur
      const { data: pendingRequests, error: pendingError } = await supabase
        .from('validation_requests')
        .select(`
          id,
          registration_id,
          validation_order,
          pending_registrations (
            full_name,
            email,
            requested_position_code,
            new_position_name,
            created_at
          )
        `)
        .eq('validator_user_id', user.id)
        .eq('status', 'pending')
        .order('created_at', { ascending: false });

      if (pendingError) throw pendingError;

      const { data: descendantProfiles, error: fetchError } = await supabase
        .rpc('get_descendant_profiles', { p_user_id: user.id });

      if (fetchError) throw fetchError;

      const formattedPending = (pendingRequests || []).map((req: any) => ({
        request_id: req.id,
        registration_id: req.registration_id,
        full_name: req.pending_registrations?.full_name || 'N/A',
        email: req.pending_registrations?.email || 'N/A',
        requested_position_code: req.pending_registrations?.requested_position_code || 'N/A',
        new_position_name: req.pending_registrations?.new_position_name || null,
        created_at: req.pending_registrations?.created_at || req.created_at,
        validation_order: req.validation_order,
      }));

      const validated = (descendantProfiles || []).filter((m: any) => m.is_validated && m.id !== user.id);

      setPendingMembers(formattedPending);
      setValidatedMembers(validated);
    } catch (err: any) {
      console.error('Erreur chargement équipe:', err);
      setError(err.message || 'Erreur lors du chargement');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTeamMembers();
  }, []);

  const handleValidate = async (requestId: string, memberName: string) => {
    try {
      setActionLoading(requestId);
      setError(null);
      setSuccess(null);

      const response = await fetch('/api/admin/validations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestId,
          decision: 'approve',
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Erreur lors de la validation');
      }

      setSuccess(`✅ ${memberName} a été validé(e) avec succès !`);
      
      // Recharger la liste
      await loadTeamMembers();
      
      // Effacer le message après 3 secondes
      setTimeout(() => setSuccess(null), 3000);
    } catch (err: any) {
      console.error('Erreur validation:', err);
      setError(err.message || 'Erreur lors de la validation');
    } finally {
      setActionLoading(null);
    }
  };

  const handleReject = async (requestId: string, memberName: string) => {
    if (!confirm(`Êtes-vous sûr de vouloir refuser ${memberName} ?`)) {
      return;
    }

    try {
      setActionLoading(requestId);
      setError(null);
      setSuccess(null);

      const comment = prompt('Motif du rejet (optionnel) :') || null;

      const response = await fetch('/api/admin/validations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestId,
          decision: 'reject',
          comment,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Erreur lors du rejet');
      }

      setSuccess(`🗑️ ${memberName} a été supprimé(e)`);
      
      // Recharger la liste
      await loadTeamMembers();
      
      setTimeout(() => setSuccess(null), 3000);
    } catch (err: any) {
      console.error('Erreur suppression:', err);
      setError(err.message || 'Erreur lors de la suppression');
    } finally {
      setActionLoading(null);
    }
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center space-y-4">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto"></div>
          <p className="text-muted-foreground">Chargement de votre équipe...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto py-8 space-y-8">
      {/* En-tête */}
      <div>
        <Heading level={2}>Gestion de l'équipe</Heading>
        <p className="text-muted-foreground mt-2">
          Validez les demandes d'inscription et gérez votre équipe
        </p>
      </div>

      {/* Messages d'alerte */}
      <If condition={!!error}>
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      </If>

      <If condition={!!success}>
        <Alert variant="default" className="bg-green-50 border-green-200">
          <AlertDescription>{success}</AlertDescription>
        </Alert>
      </If>

      {/* Section: Demandes en attente */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Demandes en attente</CardTitle>
              <CardDescription>
                Ces utilisateurs attendent votre validation pour accéder au système
              </CardDescription>
            </div>
            <Badge variant="secondary" className="text-lg">
              {pendingMembers.length}
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          <If condition={pendingMembers.length === 0}>
            <div className="text-center py-8 text-muted-foreground">
              <p>🎉 Aucune demande en attente</p>
            </div>
          </If>

          <If condition={pendingMembers.length > 0}>
            <div className="border rounded-lg overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nom</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Poste</TableHead>
                    <TableHead>Département</TableHead>
                    <TableHead>Date d'inscription</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pendingMembers.map((member) => (
                    <TableRow key={member.request_id}>
                      <TableCell className="font-medium">
                        {member.full_name || 'N/A'}
                      </TableCell>
                      <TableCell>{member.email}</TableCell>
                      <TableCell>{member.new_position_name || member.requested_position_code}</TableCell>
                      <TableCell>{member.requested_position_code || 'N/A'}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {formatDate(member.created_at)}
                      </TableCell>
                      <TableCell className="text-right space-x-2">
                        <Button
                          size="sm"
                          onClick={() => handleValidate(member.request_id, member.full_name)}
                          disabled={actionLoading === member.request_id}
                        >
                          {actionLoading === member.request_id ? 'En cours...' : '✓ Valider'}
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => handleReject(member.request_id, member.full_name)}
                          disabled={actionLoading === member.request_id}
                        >
                          ✕ Refuser
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </If>
        </CardContent>
      </Card>

      {/* Section: Membres validés */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Membres de l'équipe</CardTitle>
              <CardDescription>
                Utilisateurs validés sous votre responsabilité
              </CardDescription>
            </div>
            <Badge variant="default" className="text-lg">
              {validatedMembers.length}
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          <If condition={validatedMembers.length === 0}>
            <div className="text-center py-8 text-muted-foreground">
              <p>Aucun membre validé pour le moment</p>
              <p className="text-sm mt-2">
                Les nouveaux membres apparaîtront ici après validation
              </p>
            </div>
          </If>

          <If condition={validatedMembers.length > 0}>
            <div className="border rounded-lg overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nom</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Poste</TableHead>
                    <TableHead>Département</TableHead>
                    <TableHead>Rôle</TableHead>
                    <TableHead>Membre depuis</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {validatedMembers.map((member) => (
                    <TableRow key={member.id}>
                      <TableCell className="font-medium">
                        {member.full_name || 'N/A'}
                      </TableCell>
                      <TableCell>{member.email}</TableCell>
                      <TableCell>{member.poste || 'N/A'}</TableCell>
                      <TableCell>{member.department || 'N/A'}</TableCell>
                      <TableCell>
                        <Badge variant="outline">
                          {member.role || 'employee'}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {formatDate(member.created_at)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </If>
        </CardContent>
      </Card>

      {/* Statistiques rapides */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="pb-3">
            <CardDescription>Total équipe</CardDescription>
            <CardTitle className="text-3xl">
              {pendingMembers.length + validatedMembers.length}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-3">
            <CardDescription>Membres actifs</CardDescription>
            <CardTitle className="text-3xl text-green-600">
              {validatedMembers.length}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-3">
            <CardDescription>En attente</CardDescription>
            <CardTitle className="text-3xl text-orange-600">
              {pendingMembers.length}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>
    </div>
  );
}
