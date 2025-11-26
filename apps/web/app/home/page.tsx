'use client';

import { PageBody, PageHeader } from '@kit/ui/page';
import { useState, useRef, useEffect } from 'react';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

export default function HomePage() {
  // --- ETATS ---
  const [isUploading, setIsUploading] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [documents, setDocuments] = useState<any[]>([]);
  
  // Chat et Export
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [isThinking, setIsThinking] = useState(false);
  const [sources, setSources] = useState<any[]>([]);
  const [isExporting, setIsExporting] = useState(false); // Pour le sablier export

  const fileInputRef = useRef<HTMLInputElement>(null);
  const isAdmin = true; 

  // --- ADMIN ---
  const fetchDocuments = async () => {
    const { data } = await supabase.storage.from('documents').list();
    if (data) setDocuments(data);
  };

  useEffect(() => { fetchDocuments(); }, []);
  const handleZoneClick = () => { fileInputRef.current?.click(); };

  const handleFileSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      setIsUploading(true);
      await supabase.storage.from('documents').upload(file.name, file, { upsert: true });
      alert('✅ Document ajouté !');
      fetchDocuments();
    } catch (error: any) { alert('❌ Erreur : ' + error.message); } 
    finally { setIsUploading(false); }
  };

  const handleDelete = async (fileName: string) => {
    if (!confirm(`Supprimer "${fileName}" ?`)) return;
    try {
      setIsDeleting(true);
      await supabase.storage.from('documents').remove([fileName]);
      fetchDocuments();
    } catch (error: any) { alert('❌ Erreur : ' + error.message); } 
    finally { setIsDeleting(false); }
  };

  // --- CHAT ---
  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;

    setIsThinking(true);
    setAnswer("");
    setSources([]);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'chat', question: question })
      });
      const data = await response.json();
      if (response.ok) {
        setAnswer(data.answer);
        setSources(data.documents);
      } else {
        setAnswer("Erreur : " + data.error);
      }
    } catch (error) { setAnswer("Erreur de connexion."); } 
    finally { setIsThinking(false); }
  };

  // --- EXPORT (NOUVEAU) ---
  const handleExport = async (format: 'pdf' | 'excel') => {
    if (!answer) return;
    setIsExporting(true);
    try {
        const response = await fetch('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
                action: format, 
                question: question,
                answer: answer,
                sources: sources
            })
        });

        if (!response.ok) throw new Error("Erreur export");

        // Téléchargement du fichier
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `rapport_recherche.${format === 'excel' ? 'xlsx' : 'pdf'}`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);

    } catch (error) {
        alert("Erreur lors de l'exportation.");
    } finally {
        setIsExporting(false);
    }
  };

  return (
    <PageBody>
      <PageHeader title="Mon Chatbot Documentaire" description="Projet PFE - Halima" />

      <div style={{ display: 'flex', gap: '2rem', height: '70vh' }}>
        
        {/* --- ZONE ADMIN --- */}
        {isAdmin && (
          <div style={{ width: '300px', borderRight: '1px solid #eee', paddingRight: '1rem' }}>
            <h3>👑 Espace Enseignant</h3>
            <input type="file" ref={fileInputRef} onChange={handleFileSelected} style={{ display: 'none' }} accept=".pdf,.png,.jpg,.jpeg" />
            <div onClick={handleZoneClick} style={{ border: '2px dashed #ccc', padding: '2rem', textAlign: 'center', borderRadius: '8px', backgroundColor: isUploading ? '#e0e0e0' : '#fafafa', cursor: 'pointer', marginTop: '1rem' }}>
              <p style={{ fontSize: '2rem', margin: 0 }}>{isUploading ? '⏳' : '📂'}</p>
              <p><strong>{isUploading ? 'Envoi...' : 'Ajouter un document'}</strong></p>
            </div>
            <div style={{ marginTop: '2rem' }}>
              <h4>Documents ({documents.length}) :</h4>
              <ul style={{ paddingLeft: '0', listStyle: 'none' }}>
                {documents.map((doc) => (
                  <li key={doc.id} style={{ marginBottom: '0.5rem', display: 'flex', justifyContent: 'space-between', padding: '5px', borderBottom: '1px solid #eee' }}>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '180px', fontSize: '0.9rem' }}>📄 {doc.name}</span>
                    <button onClick={() => handleDelete(doc.name)} disabled={isDeleting}>🗑️</button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {/* --- ZONE CHATBOT --- */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', border: '1px solid #ccc', borderRadius: '8px' }}>
          <div style={{ flex: 1, padding: '1rem', overflowY: 'auto', backgroundColor: '#fff' }}>
            
            {!answer && !isThinking && (
               <div style={{ marginBottom: '1rem', padding: '10px', background: '#f0f0f0', borderRadius: '8px' }}>
                 <strong>Bot:</strong> Bonjour ! Posez votre question.
               </div>
            )}

            {isThinking && (
              <div style={{ marginBottom: '1rem', padding: '10px', background: '#e0f7fa', borderRadius: '8px' }}>
                 <strong>Bot:</strong> 🧠 Analyse en cours...
              </div>
            )}

            {answer && (
              <div style={{ marginBottom: '1rem', padding: '10px', background: '#e8f5e9', borderRadius: '8px' }}>
                 <strong>Bot:</strong> {answer}
                 
                 {sources.length > 0 && (
                   <div style={{ marginTop: '10px', fontSize: '0.85rem', borderTop: '1px solid #ccc', paddingTop: '5px' }}>
                     <strong>📚 Sources :</strong>
                     <ul>
                       {sources.map((doc, index) => (
                         <li key={index}>📄 {doc.filename} ({(doc.similarity * 100).toFixed(1)}%)</li>
                       ))}
                     </ul>
                   </div>
                 )}

                 {/* --- BOUTONS D'EXPORT (NOUVEAU) --- */}
                 <div style={{ marginTop: '15px', display: 'flex', gap: '10px' }}>
                    <button onClick={() => handleExport('pdf')} disabled={isExporting} style={{ fontSize: '0.8rem', padding: '5px 10px', border: '1px solid #ccc', borderRadius: '4px', cursor: 'pointer', background: 'white' }}>
                        {isExporting ? '⏳' : '📄 Télécharger PDF'}
                    </button>
                    <button onClick={() => handleExport('excel')} disabled={isExporting} style={{ fontSize: '0.8rem', padding: '5px 10px', border: '1px solid #ccc', borderRadius: '4px', cursor: 'pointer', background: 'white' }}>
                        {isExporting ? '⏳' : '📊 Télécharger Excel'}
                    </button>
                 </div>

              </div>
            )}

          </div>

          <form onSubmit={handleSearch} style={{ display: 'flex', padding: '1rem', borderTop: '1px solid #ccc', background: '#fff', gap: '0.5rem' }}>
            <button type="button" style={{ padding: '0.5rem', background: '#eee', border: '1px solid #ccc', borderRadius: '4px' }}>➕</button>
            <button type="button" style={{ padding: '0.5rem', background: '#eee', border: '1px solid #ccc', borderRadius: '4px' }}>🎤</button>
            <input type="text" value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Posez votre question..." style={{ flex: 1, padding: '0.5rem', border: '1px solid #ddd', borderRadius: '4px' }} />
            <button type="submit" disabled={isThinking} style={{ padding: '0.5rem 1rem', background: 'black', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>Envoyer</button>
          </form>
        </div>

      </div>
    </PageBody>
  );
}