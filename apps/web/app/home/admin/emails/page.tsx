'use client';

import { useEffect, useState } from 'react';
import { getSupabaseBrowserClient } from '@kit/supabase/browser-client';
import { Heading } from '@kit/ui/heading';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@kit/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import { Badge } from '@kit/ui/badge';
import { Mail, CheckCircle, XCircle, Clock } from 'lucide-react';

interface EmailNotification {
  id: string;
  recipient_email: string;
  recipient_name: string | null;
  email_type: string;
  subject: string;
  body: string;
  status: 'sent' | 'failed' | 'pending';
  sent_at: string | null;
  created_at: string;
}

type EmailStatus = 'sent' | 'failed' | 'pending';

const normalizeEmailStatus = (status: unknown): EmailStatus => {
  if (status === 'sent' || status === 'failed' || status === 'pending') {
    return status;
  }

  return 'pending';
};

export default function EmailNotificationsPage() {
  const [emails, setEmails] = useState<EmailNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedEmail, setSelectedEmail] = useState<EmailNotification | null>(null);
  
  const supabase = getSupabaseBrowserClient();

  const loadEmails = async () => {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('email_notifications')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100);

      if (error) throw error;

      const normalized = (data || []).map((email) => ({
        ...email,
        status: normalizeEmailStatus(email.status),
        created_at: email.created_at ?? new Date().toISOString(),
        sent_at: email.sent_at ?? null,
      }));

      setEmails(normalized);
    } catch (error) {
      console.error('Error loading emails:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadEmails();

    // Rafraîchir toutes les 10 secondes
    const interval = setInterval(loadEmails, 10000);
    return () => clearInterval(interval);
  }, []);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'sent':
        return <Badge variant="default" className="bg-green-500"><CheckCircle className="h-3 w-3 mr-1" />Envoyé</Badge>;
      case 'pending':
        return <Badge variant="secondary"><Clock className="h-3 w-3 mr-1" />En attente</Badge>;
      case 'failed':
        return <Badge variant="destructive"><XCircle className="h-3 w-3 mr-1" />Échec</Badge>;
      default:
        return <Badge>{status}</Badge>;
    }
  };

  const getTypeLabel = (type: string) => {
    switch (type) {
      case 'registration_request':
        return '📝 Demande de validation';
      case 'registration_approved':
        return '✅ Inscription approuvée';
      case 'registration_rejected':
        return '❌ Inscription refusée';
      default:
        return type;
    }
  };

  const toSafeDate = (value: string | null) => new Date(value ?? Date.now());

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center space-y-4">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto"></div>
          <p className="text-muted-foreground">Chargement des emails...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto py-8 space-y-6">
      <div>
        <Heading level={2}>
          <Mail className="inline mr-2 h-8 w-8" />
          Notifications par Email
        </Heading>
        <p className="text-muted-foreground mt-2">
          Historique de tous les emails générés par le système
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-3">
            <CardDescription>Total emails</CardDescription>
            <CardTitle className="text-3xl">{emails.length}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-3">
            <CardDescription>Envoyés</CardDescription>
            <CardTitle className="text-3xl text-green-600">
              {emails.filter(e => e.status === 'sent').length}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-3">
            <CardDescription>En attente</CardDescription>
            <CardTitle className="text-3xl text-yellow-600">
              {emails.filter(e => e.status === 'pending').length}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-3">
            <CardDescription>Échecs</CardDescription>
            <CardTitle className="text-3xl text-red-600">
              {emails.filter(e => e.status === 'failed').length}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Historique des emails ({emails.length})</CardTitle>
          <CardDescription>
            Cliquez sur un email pour voir son contenu complet
          </CardDescription>
        </CardHeader>
        <CardContent>
          {emails.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <Mail className="h-12 w-12 mx-auto mb-2 opacity-50" />
              <p>Aucun email généré pour le moment</p>
            </div>
          ) : (
            <div className="border rounded-lg overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Destinataire</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Sujet</TableHead>
                    <TableHead>Statut</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {emails.map((email) => (
                    <TableRow
                      key={email.id}
                      className="cursor-pointer hover:bg-muted"
                      onClick={() => setSelectedEmail(email)}
                    >
                      <TableCell className="text-sm">
                        {toSafeDate(email.created_at).toLocaleDateString('fr-FR', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </TableCell>
                      <TableCell>
                        <div>
                          <p className="font-medium">{email.recipient_name || 'Inconnu'}</p>
                          <p className="text-xs text-muted-foreground">{email.recipient_email}</p>
                        </div>
                      </TableCell>
                      <TableCell>{getTypeLabel(email.email_type)}</TableCell>
                      <TableCell className="max-w-xs truncate">{email.subject}</TableCell>
                      <TableCell>{getStatusBadge(email.status)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Modal pour afficher le contenu de l'email */}
      {selectedEmail && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50"
          onClick={() => setSelectedEmail(null)}
        >
          <Card
            className="max-w-2xl w-full max-h-[80vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Détails de l'email</CardTitle>
                {getStatusBadge(selectedEmail.status)}
              </div>
              <CardDescription>
                Envoyé le {toSafeDate(selectedEmail.created_at).toLocaleDateString('fr-FR', {
                  day: '2-digit',
                  month: 'long',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <p className="text-sm font-medium text-muted-foreground">Destinataire</p>
                <p className="font-medium">{selectedEmail.recipient_name}</p>
                <p className="text-sm text-muted-foreground">{selectedEmail.recipient_email}</p>
              </div>

              <div>
                <p className="text-sm font-medium text-muted-foreground">Type</p>
                <p>{getTypeLabel(selectedEmail.email_type)}</p>
              </div>

              <div>
                <p className="text-sm font-medium text-muted-foreground">Sujet</p>
                <p className="font-medium">{selectedEmail.subject}</p>
              </div>

              <div>
                <p className="text-sm font-medium text-muted-foreground mb-2">Contenu</p>
                <div className="bg-muted p-4 rounded-lg whitespace-pre-wrap text-sm">
                  {selectedEmail.body}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
