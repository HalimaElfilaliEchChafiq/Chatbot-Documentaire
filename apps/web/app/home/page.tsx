'use client';

import { PageBody, PageHeader } from '@kit/ui/page';
import { useState, useRef, useEffect } from 'react';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

interface Message {
  id: number;
  role: 'user' | 'bot';
  text: string;
  sources?: any[];
}

export default function HomePage() {
  const [isUploading, setIsUploading] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [documents, setDocuments] = useState<any[]>([]);
  
  const [messages, setMessages] = useState<Message[]>([
    { id: 1, role: 'bot', text: 'Bonjour ! Je suis prêt à analyser vos documents.' }
  ]);
  const [question, setQuestion] = useState("");
  const [isThinking, setIsThinking] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  
  // --- NOUVEAU : ETAT POUR LE POP-UP (MODAL) ---
  // Si cette variable contient un document, le pop-up s'affiche. Si null, il est caché.
  const [viewingDoc, setViewingDoc] = useState<any>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  
  const isAdmin = true; 

  // --- FONCTIONS ---
  const fetchDocuments = async () => {
    const { data } = await supabase.storage.from('documents').list();
    if (data) setDocuments(data);
  };

  useEffect(() => { fetchDocuments(); }, []);
  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, isThinking]);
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

  // Ouvrir le PDF original (Optionnel, depuis le pop-up)
  const handleOpenOriginal = async (fileName: string) => {
    try {
      const { data, error } = await supabase.storage.from('documents').createSignedUrl(fileName, 60);
      if (error) throw error;
      if (data?.signedUrl) window.open(data.signedUrl, '_blank');
    } catch (error) { alert("Impossible d'ouvrir le fichier."); }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;

    const userMessage: Message = { id: Date.now(), role: 'user', text: question };
    setMessages(prev => [...prev, userMessage]);
    const currentQuestion = question;
    setQuestion("");
    setIsThinking(true);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'chat', question: currentQuestion })
      });
      const data = await response.json();
      if (response.ok) {
        const botMessage: Message = { id: Date.now() + 1, role: 'bot', text: data.answer, sources: data.documents };
        setMessages(prev => [...prev, botMessage]);
      } else {
        setMessages(prev => [...prev, { id: Date.now(), role: 'bot', text: "Erreur : " + data.error }]);
      }
    } catch (error) { setMessages(prev => [...prev, { id: Date.now(), role: 'bot', text: "Erreur connexion." }]); } 
    finally { setIsThinking(false); }
  };

  const handleExport = async (format: 'pdf' | 'excel') => {
    const lastBotMessage = [...messages].reverse().find(m => m.role === 'bot' && m.sources);
    if (!lastBotMessage) return alert("Rien à exporter.");
    setIsExporting(true);
    try {
        const lastUserMessage = messages[messages.indexOf(lastBotMessage) - 1];
        const response = await fetch('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
                action: format, 
                question: lastUserMessage ? lastUserMessage.text : "Question",
                answer: lastBotMessage.text,
                sources: lastBotMessage.sources
            })
        });
        if (!response.ok) throw new Error("Erreur export");
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `rapport.${format === 'excel' ? 'xlsx' : 'pdf'}`;
        document.body.appendChild(a); a.click(); window.URL.revokeObjectURL(url); document.body.removeChild(a);
    } catch (error) { alert("Erreur export."); } 
    finally { setIsExporting(false); }
  };

  return (
    <PageBody>
      <PageHeader title="Mon Chatbot Documentaire" description="Projet Métier - Halima" />

      <div style={{ display: 'flex', gap: '2rem', height: '70vh', position: 'relative' }}>
        
        {/* --- MODAL / POP-UP (Le Zoom sur le Chunk) --- */}
        {viewingDoc && (
          <div style={{
            position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
            backgroundColor: 'rgba(0,0,0,0.5)', // Fond gris transparent
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            zIndex: 1000 // Au dessus de tout
          }}>
            <div style={{
              backgroundColor: 'white', padding: '20px', borderRadius: '10px',
              width: '80%', maxWidth: '600px', maxHeight: '80%', overflowY: 'auto',
              boxShadow: '0 4px 10px rgba(0,0,0,0.2)'
            }}>
              <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px', borderBottom: '1px solid #eee', paddingBottom: '10px'}}>
                <h3 style={{margin: 0, color: '#007bff'}}>🔍 Extrait Pertinent</h3>
                <button onClick={() => setViewingDoc(null)} style={{background: 'none', border: 'none', fontSize: '1.5rem', cursor: 'pointer'}}>×</button>
              </div>
              
              {/* LE TEXTE DU CHUNK EXACT */}
              <div style={{background: '#f9f9f9', padding: '15px', borderRadius: '5px', fontStyle: 'italic', lineHeight: '1.6', color: '#333'}}>
                "{viewingDoc.content}"
              </div>

              <div style={{marginTop: '20px', fontSize: '0.9rem', color: '#666'}}>
                <p><strong>Source :</strong> {viewingDoc.filename}</p>
                <p><strong>Pertinence :</strong> {(viewingDoc.similarity * 100).toFixed(1)}%</p>
              </div>

              <div style={{marginTop: '20px', textAlign: 'right'}}>
                <button 
                    onClick={() => handleOpenOriginal(viewingDoc.filename)}
                    style={{padding: '8px 15px', background: '#eee', border: '1px solid #ccc', borderRadius: '4px', cursor: 'pointer'}}
                >
                    Voir le document complet ↗️
                </button>
              </div>
            </div>
          </div>
        )}

        {/* --- ZONE ADMIN --- */}
        {isAdmin && (
          <div style={{ width: '300px', borderRight: '1px solid #eee', paddingRight: '1rem' }}>
            <h3>👑 Espace Administrateur</h3>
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
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', border: '1px solid #ccc', borderRadius: '8px', backgroundColor: '#f5f5f5' }}>
          <div style={{ flex: 1, padding: '1rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            
            {messages.map((msg) => (
                <div key={msg.id} style={{ 
                    alignSelf: msg.role === 'user' ? 'flex-end' : 'flex-start',
                    maxWidth: '80%',
                    backgroundColor: msg.role === 'user' ? '#007bff' : '#ffffff',
                    color: msg.role === 'user' ? 'white' : 'black',
                    padding: '10px 15px', borderRadius: '15px', boxShadow: '0 1px 2px rgba(0,0,0,0.1)'
                }}>
                    <strong>{msg.role === 'bot' ? '🤖' : '👤'}</strong> {msg.text}
                    
                    {/* Sources Cliquables */}
                    {msg.sources && msg.sources.length > 0 && (
                        <div style={{ marginTop: '10px', fontSize: '0.85rem', borderTop: '1px solid #eee', paddingTop: '5px', color: '#555' }}>
                            <strong>📚 Sources (Cliquez pour voir le passage) :</strong>
                            <ul style={{ paddingLeft: '1rem', margin: '5px 0' }}>
                            {msg.sources.map((doc: any, idx: number) => (
                                <li key={idx}>
                                    {/* ICI : On change le clic pour ouvrir le Pop-up */}
                                    <span 
                                        onClick={() => setViewingDoc(doc)} // <--- CA OUVRE LE MODAL
                                        style={{ color: '#007bff', textDecoration: 'underline', cursor: 'pointer' }}
                                        title="Voir l'extrait exact utilisé par l'IA"
                                    >
                                        📄 {doc.filename}
                                    </span> 
                                    &nbsp;({(doc.similarity * 100).toFixed(1)}%)
                                </li>
                            ))}
                            </ul>
                            <div style={{ display: 'flex', gap: '5px', marginTop: '5px' }}>
                                <button onClick={() => handleExport('pdf')} disabled={isExporting} style={{ fontSize: '0.7rem', padding: '3px 8px', cursor: 'pointer' }}>📄 PDF</button>
                                <button onClick={() => handleExport('excel')} disabled={isExporting} style={{ fontSize: '0.7rem', padding: '3px 8px', cursor: 'pointer' }}>📊 Excel</button>
                            </div>
                        </div>
                    )}
                </div>
            ))}
            {isThinking && <div style={{ alignSelf: 'flex-start', backgroundColor: '#e0f7fa', padding: '10px', borderRadius: '15px' }}>🤖 <em>Le robot réfléchit...</em></div>}
            <div ref={chatEndRef} />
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