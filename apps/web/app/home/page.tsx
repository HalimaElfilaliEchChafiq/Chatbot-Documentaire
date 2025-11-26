'use client';

import { PageBody, PageHeader } from '@kit/ui/page';
import { useState, useRef, useEffect } from 'react';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

// On définit à quoi ressemble un message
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
  
  // --- NOUVEAU : LISTE DES MESSAGES ---
  const [messages, setMessages] = useState<Message[]>([
    { id: 1, role: 'bot', text: 'Bonjour ! Je suis prêt à analyser vos documents.' }
  ]);
  const [question, setQuestion] = useState("");
  const [isThinking, setIsThinking] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  // Cette référence servira à scroller automatiquement vers le bas du chat
  const chatEndRef = useRef<HTMLDivElement>(null);
  
  const isAdmin = true; 

  // --- FONCTIONS ADMIN (Inchangées) ---
  const fetchDocuments = async () => {
    const { data } = await supabase.storage.from('documents').list();
    if (data) setDocuments(data);
  };

  useEffect(() => { fetchDocuments(); }, []);
  
  // Scroll automatique vers le bas quand un nouveau message arrive
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isThinking]);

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

  // --- NOUVELLE FONCTION CHAT (Style WhatsApp) ---
  // --- CHAT AVEC HISTORIQUE ---
  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;

    // 1. Ajouter le message utilisateur
    const userMessage: Message = { id: Date.now(), role: 'user', text: question };
    const newHistory = [...messages, userMessage]; // On prépare le nouvel historique
    setMessages(newHistory);
    
    const currentQuestion = question;
    setQuestion("");
    setIsThinking(true);

    try {
      // 2. Envoyer TOUT l'historique au serveur (pas juste la question)
      // On filtre pour n'envoyer que le texte (pas les objets complexes)
      const historyToSend = newHistory.map(m => ({ role: m.role, content: m.text }));

      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
            action: 'chat', 
            question: currentQuestion,
            history: historyToSend // <--- LA CLÉ EST ICI
        })
      });
      
      const data = await response.json();
      
      if (response.ok) {
        const botMessage: Message = { 
            id: Date.now() + 1, 
            role: 'bot', 
            text: data.answer, 
            sources: data.documents 
        };
        setMessages(prev => [...prev, botMessage]);
      } else {
        setMessages(prev => [...prev, { id: Date.now(), role: 'bot', text: "Erreur : " + data.error }]);
      }
    } catch (error) { 
        setMessages(prev => [...prev, { id: Date.now(), role: 'bot', text: "Erreur de connexion." }]);
    } finally { 
        setIsThinking(false); 
    }
  };

  const handleExport = async (format: 'pdf' | 'excel') => {
    // On prend le dernier message du bot pour l'export
    const lastBotMessage = [...messages].reverse().find(m => m.role === 'bot' && m.sources);
    if (!lastBotMessage) return alert("Aucune réponse à exporter.");

    setIsExporting(true);
    try {
        // On récupère la dernière question utilisateur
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
        a.download = `rapport_recherche.${format === 'excel' ? 'xlsx' : 'pdf'}`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
    } catch (error) {
        alert("Erreur export.");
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

        {/* --- ZONE CHATBOT (Style WhatsApp) --- */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', border: '1px solid #ccc', borderRadius: '8px', backgroundColor: '#f5f5f5' }}>
          
          {/* Zone des bulles de messages */}
          <div style={{ flex: 1, padding: '1rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            
            {messages.map((msg) => (
                <div key={msg.id} style={{ 
                    alignSelf: msg.role === 'user' ? 'flex-end' : 'flex-start',
                    maxWidth: '80%',
                    backgroundColor: msg.role === 'user' ? '#007bff' : '#ffffff',
                    color: msg.role === 'user' ? 'white' : 'black',
                    padding: '10px 15px',
                    borderRadius: '15px',
                    boxShadow: '0 1px 2px rgba(0,0,0,0.1)'
                }}>
                    <strong>{msg.role === 'bot' ? '🤖' : '👤'}</strong> {msg.text}
                    
                    {/* Sources (Seulement pour le bot) */}
                    {msg.sources && msg.sources.length > 0 && (
                        <div style={{ marginTop: '10px', fontSize: '0.85rem', borderTop: '1px solid #eee', paddingTop: '5px', color: '#555' }}>
                            <strong>📚 Sources :</strong>
                            <ul style={{ paddingLeft: '1rem', margin: '5px 0' }}>
                            {msg.sources.map((doc: any, idx: number) => (
                                <li key={idx}>📄 {doc.filename} ({(doc.similarity * 100).toFixed(1)}%)</li>
                            ))}
                            </ul>
                            {/* Boutons export */}
                            <div style={{ display: 'flex', gap: '5px', marginTop: '5px' }}>
                                <button onClick={() => handleExport('pdf')} disabled={isExporting} style={{ fontSize: '0.7rem', padding: '3px 8px', cursor: 'pointer' }}>📄 PDF</button>
                                <button onClick={() => handleExport('excel')} disabled={isExporting} style={{ fontSize: '0.7rem', padding: '3px 8px', cursor: 'pointer' }}>📊 Excel</button>
                            </div>
                        </div>
                    )}
                </div>
            ))}

            {isThinking && (
                <div style={{ alignSelf: 'flex-start', backgroundColor: '#e0f7fa', padding: '10px', borderRadius: '15px' }}>
                    🤖 <em>Le robot réfléchit...</em>
                </div>
            )}
            
            {/* Ancre pour le scroll */}
            <div ref={chatEndRef} />
          </div>

          {/* Zone de saisie */}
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