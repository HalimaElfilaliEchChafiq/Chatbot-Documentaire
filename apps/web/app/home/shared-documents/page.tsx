'use client';

import { PageBody, PageHeader } from '@kit/ui/page';
import { useEffect, useRef, useState } from 'react';
import { useUser } from '@kit/supabase/hooks/use-user';
import { getSupabaseBrowserClient } from '@kit/supabase/browser-client';
import { Upload, FileText, Trash2, Eye, Loader2, Download, Users, Building2 } from 'lucide-react';

interface SharedDocument {
  id: string;
  filename: string;
  size: number;
  created_at: string;
  file_type?: string;
  owner_id: string;
  owner_name?: string | null;
  owner_email?: string | null;
  storage_url?: string | null;
}

export default function SharedDocumentsPage() {
  const [teamDocs, setTeamDocs] = useState<SharedDocument[]>([]);
  const [parentDocs, setParentDocs] = useState<SharedDocument[]>([]);
  const [isLoadingTeam, setIsLoadingTeam] = useState(true);
  const [isLoadingParents, setIsLoadingParents] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [selectedDoc, setSelectedDoc] = useState<SharedDocument | null>(null);
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [isBoss, setIsBoss] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const user = useUser();
  const supabase = getSupabaseBrowserClient();

  const showNotification = (type: 'success' | 'error', message: string) => {
    setNotification({ type, message });
    setTimeout(() => setNotification(null), 3000);
  };

  const loadProfile = async () => {
    if (!user.data?.id) return;

    const { data: profile } = await supabase
      .from('profiles')
      .select('path, role')
      .eq('id', user.data.id)
      .single();

    const isRoot = profile?.role === 'root';
    const isDirector = String(profile?.path || '') === '1';
    setIsBoss(isRoot || isDirector);
  };

  const loadTeamDocuments = async () => {
    if (!user.data?.id) return;

    setIsLoadingTeam(true);
    try {
      const timestamp = new Date().getTime();
      const response = await fetch(`/api/shared-documents/team/${user.data.id}?t=${timestamp}`, {
        cache: 'no-store',
      });
      const data = await response.json();
      if (response.ok) {
        setTeamDocs(data.documents || []);
      } else {
        throw new Error(data.error || 'Erreur chargement documents partagés');
      }
    } catch (error) {
      console.error('Erreur chargement documents partagés (team):', error);
      showNotification('error', 'Erreur lors du chargement des documents partagés');
    } finally {
      setIsLoadingTeam(false);
    }
  };

  const loadParentDocuments = async () => {
    if (!user.data?.id) return;

    setIsLoadingParents(true);
    try {
      const timestamp = new Date().getTime();
      const response = await fetch(`/api/shared-documents/superiors/${user.data.id}?t=${timestamp}`, {
        cache: 'no-store',
      });
      const data = await response.json();
      if (response.ok) {
        setParentDocs(data.documents || []);
      } else {
        throw new Error(data.error || 'Erreur chargement documents supérieurs');
      }
    } catch (error) {
      console.error('Erreur chargement documents supérieurs:', error);
      showNotification('error', 'Erreur lors du chargement des documents des supérieurs');
    } finally {
      setIsLoadingParents(false);
    }
  };

  useEffect(() => {
    loadProfile();
  }, [user.data?.id]);

  useEffect(() => {
    loadTeamDocuments();
  }, [user.data?.id]);

  useEffect(() => {
    if (!isBoss) {
      loadParentDocuments();
    }
  }, [user.data?.id, isBoss]);

  const handleUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0 || !user.data?.id) return;

    setIsUploading(true);
    setUploadProgress(0);

    try {
      let successCount = 0;
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (!file) continue;

        const formData = new FormData();
        formData.append('file', file);
        formData.append('user_id', user.data.id);

        const response = await fetch('/api/shared-documents/upload', {
          method: 'POST',
          body: formData,
        });

        if (!response.ok) {
          const errorData = await response.json();
          throw new Error(errorData.error || `Erreur upload ${file.name}`);
        }

        successCount++;
        setUploadProgress(((i + 1) / files.length) * 100);
      }

      showNotification('success', `${successCount} document(s) partagé(s) ajouté(s)`);
      setTimeout(() => loadTeamDocuments(), 500);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    } catch (error) {
      console.error('Erreur upload documents partagés:', error);
      showNotification('error', 'Erreur lors de l\'upload');
    } finally {
      setIsUploading(false);
      setUploadProgress(0);
    }
  };

  const handleDelete = async (doc: SharedDocument) => {
    if (!user.data?.id) return;
    if (!confirm(`Supprimer le document "${doc.filename}" ?`)) return;

    try {
      const response = await fetch(`/api/shared-documents/${doc.id}?user_id=${user.data.id}`, {
        method: 'DELETE',
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Erreur suppression');
      }

      showNotification('success', 'Document supprimé');
      loadTeamDocuments();
      if (selectedDoc?.id === doc.id) {
        setSelectedDoc(null);
      }
    } catch (error) {
      console.error('Erreur suppression document partagé:', error);
      showNotification('error', 'Erreur lors de la suppression');
    }
  };

  const handleView = async (doc: SharedDocument) => {
    if (!user.data?.id) return;

    try {
      const response = await fetch(`/api/shared-documents/${doc.id}/content?user_id=${user.data.id}`);
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Erreur lecture document');
      }

      setSelectedDoc({
        ...doc,
        storage_url: data.storage_url || doc.storage_url,
      });
    } catch (error) {
      console.error('Erreur lecture document:', error);
      showNotification('error', 'Erreur lors de la lecture du document');
    }
  };

  const handleDownload = async (doc: SharedDocument) => {
    if (!user.data?.id) return;

    try {
      const response = await fetch(`/api/shared-documents/${doc.id}/content?user_id=${user.data.id}`);
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Erreur téléchargement');
      }

      if (data?.storage_url) {
        window.open(data.storage_url, '_blank');
      } else {
        showNotification('error', 'Fichier non disponible');
      }
    } catch (error) {
      console.error('Erreur téléchargement document partagé:', error);
      showNotification('error', 'Erreur lors du téléchargement');
    }
  };

  const formatSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const canDelete = (doc: SharedDocument) => doc.owner_id === user.data?.id;

  return (
    <PageBody>
      <PageHeader
        title="📂 Documents Partagés"
        description="Partagez des documents avec votre équipe et consultez ceux de vos supérieurs"
      />

      {notification && (
        <div
          style={{
            position: 'fixed',
            top: '20px',
            right: '20px',
            zIndex: 1000,
            padding: '1rem 1.5rem',
            borderRadius: '8px',
            backgroundColor: notification.type === 'success' ? '#10b981' : '#ef4444',
            color: 'white',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            boxShadow: '0 4px 6px rgba(0,0,0,0.1)'
          }}
        >
          {notification.message}
        </div>
      )}

      <div style={{ display: 'grid', gap: '2rem', marginTop: '2rem' }}>
        {/* Interface 1: Partagés par moi et mon équipe */}
        <section>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
            <Users className="w-5 h-5" />
            <h2 style={{ fontSize: '1.1rem', fontWeight: 600 }}>Documents partagés par moi & mon équipe</h2>
          </div>

          {/* Upload */}
          <div
            onClick={() => fileInputRef.current?.click()}
            style={{
              border: '2px dashed #cbd5e1',
              borderRadius: '12px',
              padding: '2rem',
              textAlign: 'center',
              backgroundColor: isUploading ? '#f1f5f9' : '#ffffff',
              cursor: isUploading ? 'not-allowed' : 'pointer',
              transition: 'all 0.3s'
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              onChange={handleUpload}
              style={{ display: 'none' }}
              accept=".pdf,.txt,.doc,.docx,.png,.jpg,.jpeg"
              multiple
              disabled={isUploading}
            />

            {isUploading ? (
              <>
                <Loader2 className="w-8 h-8 mx-auto mb-2 animate-spin text-blue-500" />
                <p style={{ fontSize: '0.95rem', fontWeight: 600, color: '#3b82f6' }}>
                  Upload en cours... {uploadProgress.toFixed(0)}%
                </p>
              </>
            ) : (
              <>
                <Upload className="w-8 h-8 mx-auto mb-2 text-gray-500" />
                <p style={{ fontSize: '0.95rem', fontWeight: 600 }}>Ajouter des documents partagés</p>
                <p style={{ fontSize: '0.8rem', color: '#64748b' }}>Visibles par vous et votre équipe</p>
              </>
            )}
          </div>

          <div style={{ marginTop: '1rem' }}>
            {isLoadingTeam ? (
              <div style={{ textAlign: 'center', padding: '1rem' }}>
                <Loader2 className="w-6 h-6 mx-auto animate-spin text-gray-400" />
              </div>
            ) : teamDocs.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '1rem', color: '#64748b' }}>
                Aucun document partagé pour l'équipe
              </div>
            ) : (
              <div style={{ display: 'grid', gap: '0.75rem' }}>
                {teamDocs.map((doc) => (
                  <div
                    key={doc.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      border: '1px solid #e2e8f0',
                      borderRadius: '10px',
                      padding: '0.75rem 1rem'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                      <FileText className="w-5 h-5 text-blue-500" />
                      <div>
                        <div style={{ fontWeight: 600 }}>{doc.filename}</div>
                        <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                          {formatSize(doc.size)} • {new Date(doc.created_at).toLocaleDateString('fr-FR')}
                        </div>
                        {doc.owner_name && doc.owner_email && (
                          <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                            Par {doc.owner_name} ({doc.owner_email})
                          </div>
                        )}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      <button
                        onClick={() => handleView(doc)}
                        style={{ padding: '0.4rem 0.6rem', borderRadius: '6px', border: '1px solid #e2e8f0' }}
                        title="Voir"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDownload(doc)}
                        style={{ padding: '0.4rem 0.6rem', borderRadius: '6px', border: '1px solid #e2e8f0' }}
                        title="Télécharger"
                      >
                        <Download className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(doc)}
                        disabled={!canDelete(doc)}
                        style={{
                          padding: '0.4rem 0.6rem',
                          borderRadius: '6px',
                          border: '1px solid #e2e8f0',
                          color: canDelete(doc) ? '#ef4444' : '#cbd5e1',
                          cursor: canDelete(doc) ? 'pointer' : 'not-allowed'
                        }}
                        title={canDelete(doc) ? 'Supprimer' : 'Suppression réservée au propriétaire'}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Interface 2: Documents des supererieurs (lecture seule) */}
        {!isBoss && (
          <section>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
              <Building2 className="w-5 h-5" />
              <h2 style={{ fontSize: '1.1rem', fontWeight: 600 }}>Documents partagés par mes supererieurs</h2>
            </div>

            <div style={{ marginTop: '0.5rem' }}>
              {isLoadingParents ? (
                <div style={{ textAlign: 'center', padding: '1rem' }}>
                  <Loader2 className="w-6 h-6 mx-auto animate-spin text-gray-400" />
                </div>
              ) : parentDocs.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '1rem', color: '#64748b' }}>
                  Aucun document partagé par vos supérieurs
                </div>
              ) : (
                <div style={{ display: 'grid', gap: '0.75rem' }}>
                  {parentDocs.map((doc) => (
                    <div
                      key={doc.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        border: '1px solid #e2e8f0',
                        borderRadius: '10px',
                        padding: '0.75rem 1rem'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                        <FileText className="w-5 h-5 text-emerald-500" />
                        <div>
                          <div style={{ fontWeight: 600 }}>{doc.filename}</div>
                          <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                            {formatSize(doc.size)} • {new Date(doc.created_at).toLocaleDateString('fr-FR')}
                          </div>
                          {doc.owner_name && doc.owner_email && (
                            <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                              Par {doc.owner_name} ({doc.owner_email})
                            </div>
                          )}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: '0.5rem' }}>
                        <button
                          onClick={() => handleView(doc)}
                          style={{ padding: '0.4rem 0.6rem', borderRadius: '6px', border: '1px solid #e2e8f0' }}
                          title="Voir"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDownload(doc)}
                          style={{ padding: '0.4rem 0.6rem', borderRadius: '6px', border: '1px solid #e2e8f0' }}
                          title="Télécharger"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}
      </div>
    </PageBody>
  );
}
