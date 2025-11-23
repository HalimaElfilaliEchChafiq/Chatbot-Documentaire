'use client';

import { PageBody, PageHeader } from '@kit/ui/page';
import { useState, useRef, useEffect } from 'react';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

export default function HomePage() {
  const [isUploading, setIsUploading] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [documents, setDocuments] = useState<any[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  // Pour simuler l'Admin (plus tard on fera la vraie vérification)
  const isAdmin = true; 

  // --- Fonction Lister ---
  const fetchDocuments = async () => {
    const { data, error } = await supabase.storage.from('documents').list();
    if (data) setDocuments(data);
  };

  useEffect(() => { fetchDocuments(); }, []);

  const handleZoneClick = () => { fileInputRef.current?.click(); };

  // --- Fonction Upload ---
  const handleFileSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      setIsUploading(true);
      const { error } = await supabase.storage.from('documents').upload(file.name, file, { upsert: true });
      if (error) throw error;
      alert('✅ Document ajouté !');
      fetchDocuments();
    } catch (error: any) {
      alert('❌ Erreur : ' + error.message);
    } finally {
      setIsUploading(false);
    }
  };

  // --- Fonction Supprimer ---
  const handleDelete = async (fileName: string) => {
    if (!confirm(`Supprimer "${fileName}" ?`)) return;
    try {
      setIsDeleting(true);
      const { error } = await supabase.storage.from('documents').remove([fileName]);
      if (error) throw error;
      fetchDocuments();
    } catch (error: any) {
      alert('❌ Erreur : ' + error.message);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <PageBody>
      <PageHeader title="Mon Chatbot Documentaire" description="Projet PFE - Halima" />

      <div style={{ display: 'flex', gap: '2rem', height: '70vh' }}>
        
        {/* --- ZONE GAUCHE : ADMIN --- */}
        {isAdmin && (
          <div style={{ width: '300px', borderRight: '1px solid #eee', paddingRight: '1rem' }}>
            <h3>👑 Espace Enseignant</h3>
            <input type="file" ref={fileInputRef} onChange={handleFileSelected} style={{ display: 'none' }} accept=".pdf,.png,.jpg,.jpeg" />
            
            <div onClick={handleZoneClick} style={{ border: '2px dashed #ccc', padding: '2rem', textAlign: 'center', borderRadius: '8px', backgroundColor: isUploading ? '#e0e0e0' : '#fafafa', cursor: 'pointer', marginTop: '1rem' }}>
              <p style={{ fontSize: '2rem', margin: 0 }}>{isUploading ? '⏳' : '📂'}</p>
              <p><strong>{isUploading ? 'Envoi...' : 'Ajouter un document'}</strong></p>
            </div>

            <div style={{ marginTop: '2rem' }}>
              <h4>Documents disponibles ({documents.length}) :</h4>
              <ul style={{ paddingLeft: '0', listStyle: 'none' }}>
                {documents.map((doc) => (
                  <li key={doc.id} style={{ marginBottom: '0.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '5px', borderBottom: '1px solid #eee' }}>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '180px', fontSize: '0.9rem' }} title={doc.name}>📄 {doc.name}</span>
                    <button onClick={() => handleDelete(doc.name)} disabled={isDeleting} style={{ border: 'none', background: 'transparent', cursor: 'pointer' }}>🗑️</button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {/* --- ZONE DROITE : CHATBOT --- */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', border: '1px solid #ccc', borderRadius: '8px' }}>
          
          {/* Zone des messages */}
          <div style={{ flex: 1, padding: '1rem', overflowY: 'auto', backgroundColor: '#fff' }}>
            <div style={{ marginBottom: '1rem', padding: '10px', background: '#f0f0f0', borderRadius: '8px', maxWidth: '80%' }}>
              <strong>Bot:</strong> Bonjour ! Je peux lire les documents de l'enseignant. Posez votre question ou envoyez une photo.
            </div>
          </div>

          {/* Zone de saisie AMÉLIORÉE */}
          <form style={{ display: 'flex', padding: '1rem', borderTop: '1px solid #ccc', background: '#fff', gap: '0.5rem' }}>
            
            {/* Bouton PLUS (Image) */}
            <button type="button" title="Ajouter une image" style={{ padding: '0.5rem', background: '#eee', border: '1px solid #ccc', borderRadius: '4px', cursor: 'pointer' }}>
              ➕
            </button>

            {/* Bouton MICRO (Voix) */}
            <button type="button" title="Parler" style={{ padding: '0.5rem', background: '#eee', border: '1px solid #ccc', borderRadius: '4px', cursor: 'pointer' }}>
              🎤
            </button>

            {/* Champ Texte */}
            <input type="text" placeholder="Posez votre question..." style={{ flex: 1, padding: '0.5rem', border: '1px solid #ddd', borderRadius: '4px' }} />
            
            {/* Bouton Envoyer */}
            <button type="submit" style={{ padding: '0.5rem 1rem', background: 'black', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>
              Envoyer
            </button>
          </form>
        </div>

      </div>
    </PageBody>
  );
}