'use client';

import { PageBody, PageHeader } from '@kit/ui/page';
import { useState, useRef, useEffect } from 'react';
import { useUser } from '@kit/supabase/hooks/use-user';
import { Upload, FileText, Trash2, Eye, Loader2, X, CheckCircle, AlertCircle } from 'lucide-react';

interface Document {
  id: string;
  filename: string;
  size: number;
  created_at: string;
  content_preview?: string;
  storage_url?: string;
  file_type?: string;
}

export default function DocumentsPage() {
  const [documents, setDocuments] = useState<Document[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [selectedDoc, setSelectedDoc] = useState<Document | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [notification, setNotification] = useState<{ type: 'success' | 'error', message: string } | null>(null);
  
  const fileInputRef = useRef<HTMLInputElement>(null);
  const user = useUser();

  // Charger les documents de l'utilisateur
  const loadDocuments = async () => {
    if (!user.data?.id) return;
    
    setIsLoading(true);
    try {
      // Ajouter un timestamp pour éviter le cache
      const timestamp = new Date().getTime();
      const response = await fetch(`/api/user-documents/${user.data.id}?t=${timestamp}`, {
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache',
        },
      });
      const data = await response.json();
      
      if (response.ok) {
        setDocuments(data.documents || []);
        console.log('Documents chargés:', data.documents?.length || 0);
      } else {
        console.error('Erreur chargement:', data);
      }
    } catch (error) {
      console.error('Erreur chargement documents:', error);
      showNotification('error', 'Erreur lors du chargement des documents');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadDocuments();
  }, [user.data?.id]);

  // Notification temporaire
  const showNotification = (type: 'success' | 'error', message: string) => {
    setNotification({ type, message });
    setTimeout(() => setNotification(null), 3000);
  };

  // Upload de document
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

        const response = await fetch('/api/user-documents/upload', {
          method: 'POST',
          body: formData,
        });

        if (!response.ok) {
          const errorData = await response.json();
          console.error(`Erreur upload ${file.name}:`, errorData);
          throw new Error(`Erreur upload ${file.name}`);
        }

        successCount++;
        setUploadProgress(((i + 1) / files.length) * 100);
      }

      showNotification('success', `${successCount} document(s) ajouté(s) avec succès`);
      
      // Attendre un peu avant de recharger pour être sûr que la base est à jour
      setTimeout(() => {
        loadDocuments();
      }, 500);
      
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    } catch (error) {
      console.error('Erreur upload:', error);
      showNotification('error', 'Erreur lors de l\'upload');
    } finally {
      setIsUploading(false);
      setUploadProgress(0);
    }
  };

  // Supprimer un document
  const handleDelete = async (docId: string, filename: string) => {
    if (!confirm(`Supprimer le document "${filename}" ?`)) return;

    try {
      const response = await fetch(`/api/user-documents/${docId}`, {
        method: 'DELETE',
      });

      if (response.ok) {
        showNotification('success', 'Document supprimé');
        loadDocuments();
        if (selectedDoc?.id === docId) {
          setSelectedDoc(null);
        }
      } else {
        throw new Error('Erreur suppression');
      }
    } catch (error) {
      console.error('Erreur suppression:', error);
      showNotification('error', 'Erreur lors de la suppression');
    }
  };

  // Voir le contenu d'un document
  const handleView = async (doc: Document) => {
    try {
      const response = await fetch(`/api/user-documents/${doc.id}/content`);
      const data = await response.json();
      
      if (response.ok) {
        setSelectedDoc({ 
          ...doc, 
          content_preview: data.content,
          storage_url: data.storage_url,
          file_type: data.file_type
        });
      }
    } catch (error) {
      console.error('Erreur lecture document:', error);
      showNotification('error', 'Erreur lors de la lecture du document');
    }
  };

  // Formater la taille
  const formatSize = (bytes: number) => {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  };

  return (
    <PageBody>
      <PageHeader 
        title="📚 Mes Documents Personnels" 
        description="Gérez vos documents privés utilisés comme sources pour le chatbot"
      />

      {/* Notification */}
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
            boxShadow: '0 4px 6px rgba(0,0,0,0.1)',
            animation: 'slideIn 0.3s ease-out'
          }}
        >
          {notification.type === 'success' ? (
            <CheckCircle className="w-5 h-5" />
          ) : (
            <AlertCircle className="w-5 h-5" />
          )}
          <span>{notification.message}</span>
        </div>
      )}

      <div style={{ display: 'flex', gap: '2rem', marginTop: '2rem' }}>
        {/* Panneau gauche : Liste des documents */}
        <div style={{ flex: 1 }}>
          {/* Zone d'upload */}
          <div
            onClick={() => fileInputRef.current?.click()}
            style={{
              border: '2px dashed #cbd5e1',
              borderRadius: '12px',
              padding: '3rem',
              textAlign: 'center',
              backgroundColor: isUploading ? '#f1f5f9' : '#ffffff',
              cursor: isUploading ? 'not-allowed' : 'pointer',
              transition: 'all 0.3s',
              marginBottom: '2rem'
            }}
            onMouseEnter={(e) => {
              if (!isUploading) {
                e.currentTarget.style.borderColor = '#3b82f6';
                e.currentTarget.style.backgroundColor = '#eff6ff';
              }
            }}
            onMouseLeave={(e) => {
              if (!isUploading) {
                e.currentTarget.style.borderColor = '#cbd5e1';
                e.currentTarget.style.backgroundColor = '#ffffff';
              }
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
                <Loader2 className="w-12 h-12 mx-auto mb-4 animate-spin text-blue-500" />
                <p style={{ fontSize: '1.1rem', fontWeight: '600', color: '#3b82f6' }}>
                  Upload en cours... {uploadProgress.toFixed(0)}%
                </p>
                <div style={{ 
                  width: '100%', 
                  height: '8px', 
                  backgroundColor: '#e5e7eb', 
                  borderRadius: '4px', 
                  marginTop: '1rem',
                  overflow: 'hidden'
                }}>
                  <div style={{ 
                    width: `${uploadProgress}%`, 
                    height: '100%', 
                    backgroundColor: '#3b82f6',
                    transition: 'width 0.3s'
                  }} />
                </div>
              </>
            ) : (
              <>
                <Upload className="w-12 h-12 mx-auto mb-4 text-gray-400" />
                <p style={{ fontSize: '1.1rem', fontWeight: '600', marginBottom: '0.5rem' }}>
                  Cliquez pour ajouter des documents
                </p>
                <p style={{ fontSize: '0.9rem', color: '#6b7280' }}>
                  PDF, TXT, DOC, DOCX, Images (Max 10 MB)
                </p>
              </>
            )}
          </div>

          {/* Liste des documents */}
          <div style={{ 
            backgroundColor: 'white', 
            borderRadius: '12px', 
            border: '1px solid #e5e7eb',
            padding: '1.5rem'
          }}>
            <div style={{ 
              display: 'flex', 
              justifyContent: 'space-between', 
              alignItems: 'center',
              marginBottom: '1.5rem',
              paddingBottom: '1rem',
              borderBottom: '2px solid #e5e7eb'
            }}>
              <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: '600' }}>
                📄 Mes Documents ({documents.length})
              </h3>
            </div>

            {isLoading ? (
              <div style={{ textAlign: 'center', padding: '3rem' }}>
                <Loader2 className="w-8 h-8 mx-auto animate-spin text-gray-400" />
                <p style={{ marginTop: '1rem', color: '#6b7280' }}>Chargement...</p>
              </div>
            ) : documents.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '3rem', color: '#9ca3af' }}>
                <FileText className="w-16 h-16 mx-auto mb-4 opacity-30" />
                <p style={{ fontSize: '1rem' }}>Aucun document pour le moment</p>
                <p style={{ fontSize: '0.875rem', marginTop: '0.5rem' }}>
                  Ajoutez vos premiers documents ci-dessus
                </p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {documents.map((doc) => (
                  <div
                    key={doc.id}
                    style={{
                      padding: '1rem',
                      border: selectedDoc?.id === doc.id ? '2px solid #3b82f6' : '1px solid #e5e7eb',
                      borderRadius: '8px',
                      backgroundColor: selectedDoc?.id === doc.id ? '#eff6ff' : '#f9fafb',
                      cursor: 'pointer',
                      transition: 'all 0.2s'
                    }}
                    onClick={() => handleView(doc)}
                    onMouseEnter={(e) => {
                      if (selectedDoc?.id !== doc.id) {
                        e.currentTarget.style.backgroundColor = '#f3f4f6';
                      }
                    }}
                    onMouseLeave={(e) => {
                      if (selectedDoc?.id !== doc.id) {
                        e.currentTarget.style.backgroundColor = '#f9fafb';
                      }
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start' }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <FileText className="w-5 h-5 text-blue-500 flex-shrink-0" />
                          <p style={{ 
                            margin: 0, 
                            fontWeight: '600',
                            fontSize: '0.95rem',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap'
                          }}>
                            {doc.filename}
                          </p>
                        </div>
                        <div style={{ 
                          display: 'flex', 
                          gap: '1rem', 
                          marginTop: '0.5rem',
                          fontSize: '0.8rem',
                          color: '#6b7280'
                        }}>
                          <span>📦 {formatSize(doc.size)}</span>
                          <span>📅 {new Date(doc.created_at).toLocaleDateString('fr-FR')}</span>
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: '0.5rem' }}>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleView(doc);
                          }}
                          style={{
                            padding: '0.5rem',
                            backgroundColor: 'transparent',
                            border: 'none',
                            borderRadius: '6px',
                            cursor: 'pointer',
                            color: '#3b82f6',
                            transition: 'background-color 0.2s'
                          }}
                          onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#dbeafe'}
                          onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                          title="Voir le contenu"
                        >
                          <Eye className="w-5 h-5" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDelete(doc.id, doc.filename);
                          }}
                          style={{
                            padding: '0.5rem',
                            backgroundColor: 'transparent',
                            border: 'none',
                            borderRadius: '6px',
                            cursor: 'pointer',
                            color: '#ef4444',
                            transition: 'background-color 0.2s'
                          }}
                          onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#fee2e2'}
                          onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                          title="Supprimer"
                        >
                          <Trash2 className="w-5 h-5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Panneau droit : Prévisualisation */}
        <div style={{ width: '400px' }}>
          <div style={{
            backgroundColor: 'white',
            borderRadius: '12px',
            border: '1px solid #e5e7eb',
            padding: '1.5rem',
            position: 'sticky',
            top: '2rem'
          }}>
            {selectedDoc ? (
              <>
                <div style={{ 
                  display: 'flex', 
                  justifyContent: 'space-between', 
                  alignItems: 'start',
                  marginBottom: '1.5rem',
                  paddingBottom: '1rem',
                  borderBottom: '2px solid #e5e7eb'
                }}>
                  <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: '600' }}>
                    📄 Aperçu du document
                  </h3>
                  <button
                    onClick={() => setSelectedDoc(null)}
                    style={{
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      padding: '0.25rem'
                    }}
                  >
                    <X className="w-5 h-5 text-gray-500" />
                  </button>
                </div>

                <div style={{ marginBottom: '1.5rem' }}>
                  <p style={{ 
                    fontWeight: '600',
                    fontSize: '1rem',
                    marginBottom: '0.75rem',
                    wordBreak: 'break-word'
                  }}>
                    {selectedDoc.filename}
                  </p>
                  <div style={{ 
                    display: 'flex', 
                    flexDirection: 'column',
                    gap: '0.5rem',
                    fontSize: '0.875rem',
                    color: '#6b7280'
                  }}>
                    <div>📦 Taille: {formatSize(selectedDoc.size)}</div>
                    <div>📅 Ajouté le: {new Date(selectedDoc.created_at).toLocaleDateString('fr-FR', { 
                      year: 'numeric', 
                      month: 'long', 
                      day: 'numeric' 
                    })}</div>
                  </div>
                </div>

                {selectedDoc.content_preview ? (
                  <div>
                    {/* Afficher le fichier original si disponible */}
                    {selectedDoc.storage_url ? (
                      <div>
                        <h4 style={{ 
                          fontSize: '0.9rem', 
                          fontWeight: '600', 
                          marginBottom: '0.75rem',
                          color: '#374151'
                        }}>
                          📄 Fichier Original:
                        </h4>
                        
                        {/* PDF */}
                        {selectedDoc.file_type === 'PDF' && (
                          <iframe
                            src={selectedDoc.storage_url}
                            style={{
                              width: '100%',
                              height: '500px',
                              border: '1px solid #e5e7eb',
                              borderRadius: '8px'
                            }}
                            title={selectedDoc.filename}
                          />
                        )}
                        
                        {/* Image */}
                        {selectedDoc.file_type === 'image' && (
                          <img
                            src={selectedDoc.storage_url}
                            alt={selectedDoc.filename}
                            style={{
                              width: '100%',
                              maxHeight: '500px',
                              objectFit: 'contain',
                              border: '1px solid #e5e7eb',
                              borderRadius: '8px',
                              backgroundColor: '#f9fafb'
                            }}
                          />
                        )}
                        
                        {/* Autres types de fichiers */}
                        {!['PDF', 'image'].includes(selectedDoc.file_type || '') && (
                          <div>
                            <a
                              href={selectedDoc.storage_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                display: 'inline-block',
                                padding: '0.75rem 1.5rem',
                                backgroundColor: '#3b82f6',
                                color: 'white',
                                borderRadius: '8px',
                                textDecoration: 'none',
                                fontWeight: '500',
                                marginBottom: '1rem'
                              }}
                            >
                              📥 Télécharger le fichier
                            </a>
                            <div style={{
                              backgroundColor: '#f9fafb',
                              border: '1px solid #e5e7eb',
                              borderRadius: '8px',
                              padding: '1rem',
                              maxHeight: '400px',
                              overflowY: 'auto',
                              fontSize: '0.875rem',
                              lineHeight: '1.6',
                              color: '#374151',
                              whiteSpace: 'pre-wrap',
                              wordBreak: 'break-word'
                            }}>
                              {selectedDoc.content_preview}
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      // Fallback: afficher le contenu extrait si pas de fichier original
                      <div>
                        <h4 style={{ 
                          fontSize: '0.9rem', 
                          fontWeight: '600', 
                          marginBottom: '0.75rem',
                          color: '#374151'
                        }}>
                          📖 Contenu extrait:
                        </h4>
                        <div style={{
                          backgroundColor: '#f9fafb',
                          border: '1px solid #e5e7eb',
                          borderRadius: '8px',
                          padding: '1rem',
                          maxHeight: '400px',
                          overflowY: 'auto',
                          fontSize: '0.875rem',
                          lineHeight: '1.6',
                          color: '#374151',
                          whiteSpace: 'pre-wrap',
                          wordBreak: 'break-word'
                        }}>
                          {selectedDoc.content_preview}
                        </div>
                      </div>
                    )}
                    
                    <p style={{ 
                      fontSize: '0.75rem', 
                      color: '#9ca3af',
                      marginTop: '0.75rem',
                      fontStyle: 'italic'
                    }}>
                      ℹ️ Ce contenu sera utilisé comme source pour répondre à vos questions
                    </p>
                  </div>
                ) : (
                  <div style={{ textAlign: 'center', padding: '2rem', color: '#9ca3af' }}>
                    <Loader2 className="w-8 h-8 mx-auto animate-spin mb-2" />
                    <p style={{ fontSize: '0.875rem' }}>Chargement du contenu...</p>
                  </div>
                )}
              </>
            ) : (
              <div style={{ textAlign: 'center', padding: '3rem', color: '#9ca3af' }}>
                <Eye className="w-16 h-16 mx-auto mb-4 opacity-30" />
                <p style={{ fontSize: '1rem' }}>Sélectionnez un document</p>
                <p style={{ fontSize: '0.875rem', marginTop: '0.5rem' }}>
                  Cliquez sur un document pour voir son contenu
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      <style jsx>{`
        @keyframes slideIn {
          from {
            transform: translateX(100%);
            opacity: 0;
          }
          to {
            transform: translateX(0);
            opacity: 1;
          }
        }
      `}</style>
    </PageBody>
  );
}
