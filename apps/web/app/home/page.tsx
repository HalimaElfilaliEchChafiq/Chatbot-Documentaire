'use client';

import { PageBody, PageHeader } from '@kit/ui/page';
import { useState, useRef, useEffect } from 'react';
import { useUser } from '@kit/supabase/hooks/use-user';
import { Mic, X, Pause, Play, Check, Loader2, Plus, Send, FileText, Image as ImageIcon, Music, Film, FileArchive, Lock, Users, Building2, MessageSquare, Trash2, Volume2, VolumeX } from 'lucide-react';

interface Message {
  id: number;
  role: 'user' | 'bot';
  text: string;
  sources?: any[];
  files?: { name: string; size: number; type: string }[]; // Fichiers attachés au message
}

export default function HomePage() {
  const [messages, setMessages] = useState<Message[]>([
    { id: 1, role: 'bot', text: 'Bonjour ! Je suis prêt à analyser vos documents.' }
  ]);
  const [question, setQuestion] = useState("");
  const [isThinking, setIsThinking] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  
  // --- NOUVEAU : ETAT POUR LE POP-UP (MODAL) ---
  // Si cette variable contient un document, le pop-up s'affiche. Si null, il est caché.
  const [viewingDoc, setViewingDoc] = useState<any>(null);

  // --- DICTÉE VOCALE : États intégrés ---
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [audioData, setAudioData] = useState<Uint8Array>(new Uint8Array(0));
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  
  // --- PERSISTANCE DES CONVERSATIONS ---
  const [currentChatId, setCurrentChatId] = useState<string | null>(null);
  const [chatList, setChatList] = useState<any[]>([]);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [loadingChats, setLoadingChats] = useState(false);
  
  // --- TTS (Text-To-Speech) ---
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speakingMessageId, setSpeakingMessageId] = useState<number | null>(null);
  const speechSynthRef = useRef<SpeechSynthesisUtterance | null>(null);
  
  const user = useUser();
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const uploadFileInputRef = useRef<HTMLInputElement>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationFrameRef = useRef<number | null>(null);

  const chatEndRef = useRef<HTMLDivElement>(null); 

  // --- FONCTIONS ---
  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, isThinking]);
  
  // --- TTS : Fonction pour lire un message à voix haute ---
  const speakMessage = (messageId: number, text: string) => {
    // Si déjà en train de parler ce message, on arrête
    if (isSpeaking && speakingMessageId === messageId) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      setSpeakingMessageId(null);
      return;
    }
    
    // Arrêter toute lecture en cours
    window.speechSynthesis.cancel();
    
    // Créer une nouvelle utterance
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'fr-FR';
    utterance.rate = 1.0;
    utterance.pitch = 1.0;
    
    // Essayer de trouver une voix française
    const voices = window.speechSynthesis.getVoices();
    const frenchVoice = voices.find(voice => voice.lang.startsWith('fr'));
    if (frenchVoice) {
      utterance.voice = frenchVoice;
    }
    
    utterance.onstart = () => {
      setIsSpeaking(true);
      setSpeakingMessageId(messageId);
    };
    
    utterance.onend = () => {
      setIsSpeaking(false);
      setSpeakingMessageId(null);
    };
    
    utterance.onerror = () => {
      setIsSpeaking(false);
      setSpeakingMessageId(null);
    };
    
    speechSynthRef.current = utterance;
    window.speechSynthesis.speak(utterance);
  };
  
  // Arrêter TTS au démontage du composant
  useEffect(() => {
    return () => {
      window.speechSynthesis.cancel();
    };
  }, []);
  
  // --- CHARGEMENT DE LA LISTE DES CONVERSATIONS ---
  const loadChatList = async () => {
    if (!user.data?.id) return;
    
    try {
      setLoadingChats(true);
      const response = await fetch(`/api/chats/${user.data.id}`);
      const data = await response.json();
      
      if (response.ok && data.chats) {
        setChatList(data.chats);
        console.log(`📋 ${data.chats.length} conversation(s) chargée(s)`);
      }
    } catch (error) {
      console.error('Erreur chargement conversations:', error);
    } finally {
      setLoadingChats(false);
    }
  };
  
  // Charger la liste au montage du composant
  useEffect(() => {
    if (user.data?.id) {
      loadChatList();
    }
  }, [user.data?.id]);
  
  // --- CHARGER UNE CONVERSATION SPÉCIFIQUE ---
  const loadChat = async (chatId: string) => {
    try {
      const response = await fetch(`/api/chat-history/${chatId}`);
      const data = await response.json();
      
      if (response.ok && data.messages) {
        // Convertir les messages du format BDD vers le format UI
        const formattedMessages = data.messages.map((msg: any, index: number) => ({
          id: Date.now() + index,
          role: msg.role === 'assistant' ? 'bot' : 'user',
          text: msg.content || msg.text || ''
        }));
        
        setMessages(formattedMessages);
        setCurrentChatId(chatId);
        console.log(`💬 Conversation ${chatId} chargée`);
      }
    } catch (error) {
      console.error('Erreur chargement conversation:', error);
    }
  };
  
  // --- NOUVELLE CONVERSATION ---
  const startNewChat = () => {
    setMessages([{ id: 1, role: 'bot', text: 'Bonjour ! Je suis prêt à analyser vos documents.' }]);
    setCurrentChatId(null);
    setQuestion('');
    setSelectedFiles([]);
    console.log('🆕 Nouvelle conversation');
  };
  
  // --- SUPPRIMER UNE CONVERSATION ---
  const deleteChat = async (chatId: string, e: React.MouseEvent) => {
    e.stopPropagation(); // Empêcher le clic sur l'item
    
    if (!confirm('Supprimer cette conversation ?')) return;
    
    try {
      const response = await fetch(`/api/chat-history/${chatId}`, {
        method: 'DELETE'
      });
      
      if (response.ok) {
        // Recharger la liste
        loadChatList();
        
        // Si c'est la conversation actuelle, en commencer une nouvelle
        if (currentChatId === chatId) {
          startNewChat();
        }
        
        console.log(`🗑️ Conversation ${chatId} supprimée`);
      }
    } catch (error) {
      console.error('Erreur suppression conversation:', error);
    }
  };

  // --- DICTÉE VOCALE : Démarrage ---
  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      // Setup AudioContext pour visualisation waveform
      const audioContext = new AudioContext();
      audioContextRef.current = audioContext;
      const source = audioContext.createMediaStreamSource(stream);
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      analyserRef.current = analyser;

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        stream.getTracks().forEach(track => track.stop());
        if (animationFrameRef.current) {
          cancelAnimationFrame(animationFrameRef.current);
        }
        if (audioContextRef.current) {
          audioContextRef.current.close();
        }
      };

      mediaRecorder.start();
      setIsRecording(true);
      setIsPaused(false);
      drawWaveform();
    } catch (error) {
      console.error('Erreur microphone:', error);
      alert('Impossible d\'accéder au microphone');
    }
  };

  const pauseRecording = () => {
    if (mediaRecorderRef.current && isRecording && !isPaused) {
      mediaRecorderRef.current.pause();
      setIsPaused(true);
    }
  };

  const resumeRecording = () => {
    if (mediaRecorderRef.current && isRecording && isPaused) {
      mediaRecorderRef.current.resume();
      setIsPaused(false);
    }
  };

  const cancelRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      setIsPaused(false);
      audioChunksRef.current = [];
      setAudioData(new Uint8Array(0));
    }
  };

  const validateRecording = async () => {
    if (!mediaRecorderRef.current || !isRecording) return;
    
    setIsTranscribing(true);
    
    // Arrêt du MediaRecorder
    mediaRecorderRef.current.stop();
    
    // Attendre que le blob soit créé
    await new Promise(resolve => setTimeout(resolve, 200));
    
    try {
      const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
      const formData = new FormData();
      formData.append('file', audioBlob, 'recording.webm');

      const response = await fetch('/api/transcribe', {
        method: 'POST',
        body: formData
      });

      if (response.ok) {
        const data = await response.json();
        const transcription = data.text || '';
        // Ajouter la transcription à l'input existant
        setQuestion(prev => (prev ? prev + ' ' + transcription : transcription));
      } else {
        alert('Erreur lors de la transcription');
      }
    } catch (error) {
      console.error('Erreur transcription:', error);
      alert('Erreur de connexion');
    } finally {
      setIsTranscribing(false);
      setIsRecording(false);
      setIsPaused(false);
      audioChunksRef.current = [];
      setAudioData(new Uint8Array(0));
    }
  };

  const drawWaveform = () => {
    if (!canvasRef.current || !analyserRef.current) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bufferLength = analyserRef.current.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);

    const draw = () => {
      if (!isRecording) return;
      
      animationFrameRef.current = requestAnimationFrame(draw);
      
      // Récupération des données audio en temps réel
      if (!isPaused) {
        analyserRef.current?.getByteFrequencyData(dataArray);
      }

      // Fond transparent
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const barCount = 50;
      const barWidth = canvas.width / barCount;
      const step = Math.floor(bufferLength / barCount);

      for (let i = 0; i < barCount; i++) {
        // Utiliser dataArray directement (pas audioData state qui a du délai)
        const value = dataArray[i * step] || 0;
        const barHeight = Math.max((value / 255) * canvas.height * 0.7, 3); // Min 3px
        const x = i * barWidth;
        const y = (canvas.height - barHeight) / 2;

        // Barres noires (grises si en pause)
        ctx.fillStyle = isPaused ? '#999999' : '#000000';
        ctx.fillRect(x, y, barWidth - 2, barHeight);
      }
    };

    draw();
  };

  // --- UPLOAD : Sélection de fichiers ---
  const handleUploadClick = () => {
    uploadFileInputRef.current?.click();
  };

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (files && files.length > 0) {
      const newFiles = Array.from(files);
      setSelectedFiles(prev => {
        const combined = [...prev, ...newFiles];
        // Limite à 10 fichiers
        return combined.slice(0, 10);
      });
    }
  };

  const removeFile = (index: number) => {
    setSelectedFiles(prev => prev.filter((_, i) => i !== index));
  };

  const removeAllFiles = () => {
    setSelectedFiles([]);
    if (uploadFileInputRef.current) {
      uploadFileInputRef.current.value = '';
    }
  };

  const getFileIcon = (file: File) => {
    const type = file.type;
    if (type.startsWith('image/')) return <ImageIcon className="w-8 h-8 text-blue-500" />;
    if (type.startsWith('audio/')) return <Music className="w-8 h-8 text-green-500" />;
    if (type.startsWith('video/')) return <Film className="w-8 h-8 text-purple-500" />;
    if (type === 'application/pdf') return <FileText className="w-8 h-8 text-red-500" />;
    return <FileArchive className="w-8 h-8 text-gray-500" />;
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() && selectedFiles.length === 0) return;

    // IMPORTANT : Sauvegarder les fichiers AVANT de réinitialiser l'état
    const filesToSend = [...selectedFiles];
    const filesInfo = filesToSend.map(f => ({ name: f.name, size: f.size, type: f.type }));
    
    const userMessage: Message = { 
      id: Date.now(), 
      role: 'user', 
      text: question || `[${filesToSend.length} fichier(s) envoyé(s)]`,
      files: filesInfo.length > 0 ? filesInfo : undefined
    };
    setMessages(prev => [...prev, userMessage]);
    const currentQuestion = question;
    setQuestion("");
    setIsThinking(true);

    try {
      // Construction du FormData pour supporter texte seul ET fichiers multiples
      const formData = new FormData();
      formData.append("action", "chat");
      // Ajout sécurisé de la question (toujours présente)
      formData.append("question", currentQuestion || "Transcription audio");
      
      // Ajout du userId pour le filtrage hiérarchique
      if (user.data?.id) {
        formData.append("user_id", user.data.id);
      }
      
      // ⚡ Ajout du chat_id pour la persistance
      if (currentChatId) {
        formData.append("chat_id", currentChatId);
      }
      
      // Historique au format JSON
      const historyJson = JSON.stringify(messages.map(msg => ({ 
        role: msg.role === 'bot' ? 'assistant' : 'user', 
        content: msg.text 
      })));
      formData.append("history", historyJson);

      // Fichiers Multiples (Boucle) - Utiliser filesToSend au lieu de selectedFiles
      if (filesToSend && filesToSend.length > 0) {
        console.log(`📤 Envoi de ${filesToSend.length} fichier(s)...`);
        filesToSend.forEach((file) => {
          console.log(`  - ${file.name} (${file.type}, ${file.size} bytes)`);
          formData.append("files", file); // Clé 'files' (pluriel) pour le backend
        });
      }
      // Si pas de fichiers, on n'ajoute rien (le backend gère la liste vide)

      const response = await fetch('/api/chat', {
        method: 'POST',
        body: formData
      });
      const data = await response.json();
      if (response.ok) {
        const botMessage: Message = { id: Date.now() + 1, role: 'bot', text: data.answer, sources: data.documents };
        setMessages(prev => [...prev, botMessage]);
        
        // ⚡ Si nouvelle conversation créée, sauvegarder l'ID et rafraîchir la liste
        if (data.chatId && !currentChatId) {
          setCurrentChatId(data.chatId);
          loadChatList(); // Rafraîchir la sidebar
          console.log(`💬 Nouvelle conversation créée: ${data.chatId} - "${data.title}"`);
        }
      } else {
        setMessages(prev => [...prev, { id: Date.now(), role: 'bot', text: "Erreur : " + data.error }]);
      }
      
      // Réinitialisation des fichiers après envoi
      removeAllFiles();
    } catch (error) { setMessages(prev => [...prev, { id: Date.now(), role: 'bot', text: "Erreur connexion." }]); } 
    finally { setIsThinking(false); }
  };

  const handleExport = async (format: 'pdf' | 'excel') => {
    const lastBotMessage = [...messages].reverse().find(m => m.role === 'bot' && m.sources);
    if (!lastBotMessage) return alert("Rien à exporter.");
    setIsExporting(true);
    try {
        const lastUserMessage = messages[messages.indexOf(lastBotMessage) - 1];
        // Utilisation de la bonne route d'export
        const response = await fetch(`/api/export/${format}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
                question: lastUserMessage ? lastUserMessage.text : "Question",
                answer: lastBotMessage.text,
                sources: lastBotMessage.sources || []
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

  const handleOpenOriginal = async (doc: any) => {
    try {
      if (doc?.storage_url) {
        window.open(doc.storage_url, '_blank');
        return;
      }

      if (!doc?.document_id) return;

      const isShared = doc.scope && doc.scope !== 'personal';
      const url = isShared
        ? `/api/shared-documents/${doc.document_id}/content?user_id=${user.data?.id}`
        : `/api/user-documents/${doc.document_id}/content`;

      const response = await fetch(url);
      const data = await response.json();

      if (data?.storage_url) {
        window.open(data.storage_url, '_blank');
      } else if (data?.content) {
        setViewingDoc({
          ...doc,
          content: data.content,
          filename: data.filename || doc.filename,
          storage_url: data.storage_url || doc.storage_url,
        });
      }
    } catch (error) {
      console.error('Erreur ouverture document:', error);
    }
  };

  return (
    <PageBody>
      <PageHeader title="Mon Chatbot Documentaire" description="Projet Métier - Halima" />

      <div style={{ display: 'flex', gap: '0', height: '70vh', position: 'relative' }}>
        
        {/* === SIDEBAR GAUCHE : HISTORIQUE DES CONVERSATIONS === */}
        <div 
          style={{ 
            width: sidebarOpen ? '280px' : '0px',
            transition: 'width 0.3s',
            borderRight: sidebarOpen ? '1px solid #e5e7eb' : 'none',
            overflow: 'hidden',
            backgroundColor: '#f9fafb',
            display: 'flex',
            flexDirection: 'column',
            padding: sidebarOpen ? '1rem' : '0'
          }}
        >
          {/* Header avec bouton toggle */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 600 }}>💬 Conversations</h3>
            <button 
              onClick={() => setSidebarOpen(!sidebarOpen)}
              style={{ 
                background: 'none', 
                border: 'none', 
                cursor: 'pointer', 
                fontSize: '1.2rem',
                padding: '0.25rem'
              }}
              title="Fermer"
            >
              ❌
            </button>
          </div>

          {/* Bouton Nouvelle Conversation */}
          <button
            onClick={startNewChat}
            style={{
              width: '100%',
              padding: '0.75rem',
              backgroundColor: '#3b82f6',
              color: 'white',
              border: 'none',
              borderRadius: '8px',
              cursor: 'pointer',
              fontWeight: 500,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.5rem',
              marginBottom: '1rem',
              transition: 'background-color 0.2s'
            }}
            onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#2563eb'}
            onMouseLeave={(e) => e.currentTarget.style.backgroundColor = '#3b82f6'}
          >
            <Plus className="w-4 h-4" /> Nouvelle conversation
          </button>

          {/* Liste des conversations */}
          <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {loadingChats ? (
              <div style={{ display: 'flex', justifyContent: 'center', padding: '2rem' }}>
                <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
              </div>
            ) : chatList.length === 0 ? (
              <p style={{ textAlign: 'center', color: '#9ca3af', fontSize: '0.875rem', marginTop: '2rem' }}>
                Aucune conversation
              </p>
            ) : (
              chatList.map((chat) => (
                <div
                  key={chat.id}
                  onClick={() => loadChat(chat.id)}
                  style={{
                    padding: '0.75rem',
                    backgroundColor: currentChatId === chat.id ? '#dbeafe' : 'white',
                    border: currentChatId === chat.id ? '2px solid #3b82f6' : '1px solid #e5e7eb',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    transition: 'all 0.2s',
                    position: 'relative',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'start',
                    gap: '0.5rem'
                  }}
                  onMouseEnter={(e) => {
                    if (currentChatId !== chat.id) {
                      e.currentTarget.style.backgroundColor = '#f3f4f6';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (currentChatId !== chat.id) {
                      e.currentTarget.style.backgroundColor = 'white';
                    }
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ 
                      margin: 0, 
                      fontSize: '0.875rem', 
                      fontWeight: currentChatId === chat.id ? 600 : 400,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap'
                    }}>
                      {chat.title || 'Sans titre'}
                    </p>
                    <p style={{ 
                      margin: 0, 
                      fontSize: '0.75rem', 
                      color: '#6b7280',
                      marginTop: '0.25rem'
                    }}>
                      {new Date(chat.last_message_at || chat.created_at).toLocaleDateString('fr-FR')}
                    </p>
                  </div>
                  
                  {/* Bouton Supprimer */}
                  <button
                    onClick={(e) => deleteChat(chat.id, e)}
                    style={{
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      padding: '0.25rem',
                      color: '#ef4444',
                      opacity: 0.6,
                      transition: 'opacity 0.2s'
                    }}
                    onMouseEnter={(e) => e.currentTarget.style.opacity = '1'}
                    onMouseLeave={(e) => e.currentTarget.style.opacity = '0.6'}
                    title="Supprimer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Bouton pour rouvrir la sidebar si fermée */}
        {!sidebarOpen && (
          <button
            onClick={() => setSidebarOpen(true)}
            style={{
              position: 'absolute',
              left: '0.5rem',
              top: '0.5rem',
              backgroundColor: '#3b82f6',
              color: 'white',
              border: 'none',
              borderRadius: '8px',
              padding: '0.5rem',
              cursor: 'pointer',
              zIndex: 10,
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem'
            }}
            title="Ouvrir l'historique"
          >
            <MessageSquare className="w-4 h-4" />
          </button>
        )}
        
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
                    onClick={() => handleOpenOriginal(viewingDoc)}
                    style={{padding: '8px 15px', background: '#eee', border: '1px solid #ccc', borderRadius: '4px', cursor: 'pointer'}}
                >
                    Voir le document complet ↗️
                </button>
              </div>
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
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                      <div style={{ flex: 1 }}>
                        <strong>{msg.role === 'bot' ? '🤖' : '👤'}</strong> {msg.text}
                      </div>
                      
                      {/* Bouton TTS pour les messages du bot */}
                      {msg.role === 'bot' && msg.text && (
                        <button
                          onClick={() => speakMessage(msg.id, msg.text)}
                          style={{
                            background: 'none',
                            border: 'none',
                            cursor: 'pointer',
                            padding: '4px',
                            color: isSpeaking && speakingMessageId === msg.id ? '#007bff' : '#666',
                            transition: 'color 0.2s',
                            flexShrink: 0
                          }}
                          title={isSpeaking && speakingMessageId === msg.id ? 'Arrêter la lecture' : 'Lire à voix haute'}
                        >
                          {isSpeaking && speakingMessageId === msg.id ? (
                            <VolumeX className="w-5 h-5" />
                          ) : (
                            <Volume2 className="w-5 h-5" />
                          )}
                        </button>
                      )}
                    </div>
                    
                    {/* Fichiers attachés (pour les messages utilisateur) */}
                    {msg.files && msg.files.length > 0 && (
                        <div style={{ marginTop: '8px', fontSize: '0.8rem', borderTop: '1px solid rgba(255,255,255,0.3)', paddingTop: '8px' }}>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                            {msg.files.map((file, idx) => (
                                <div key={idx} style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    padding: '4px 8px',
                                    backgroundColor: 'rgba(255,255,255,0.2)',
                                    borderRadius: '8px',
                                    fontSize: '0.75rem'
                                }}>
                                    <span>📎</span>
                                    <span style={{ fontWeight: '500' }}>{file.name}</span>
                                    <span style={{ opacity: 0.7 }}>({(file.size / 1024).toFixed(0)} KB)</span>
                                </div>
                            ))}
                            </div>
                        </div>
                    )}
                    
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

          {/* Aperçu des fichiers en cartes */}
          {selectedFiles.length > 0 && !isRecording && (
            <div className="flex gap-2 flex-wrap p-3 bg-gray-50 border-t border-gray-200">
              {selectedFiles.map((file, index) => (
                <div
                  key={index}
                  className="group relative w-24 h-24 bg-gray-100 rounded-lg border border-gray-300 flex flex-col items-center justify-center hover:bg-gray-200 transition-all"
                >
                  {/* Icône du fichier */}
                  <div className="flex flex-col items-center justify-center gap-1">
                    {getFileIcon(file)}
                    <span className="text-xs text-gray-600 truncate max-w-[80px] px-1" title={file.name}>
                      {file.name.length > 12 ? file.name.substring(0, 12) + '...' : file.name}
                    </span>
                  </div>
                  
                  {/* Bouton Supprimer (visible au hover) */}
                  <button
                    type="button"
                    onClick={() => removeFile(index)}
                    className="absolute -top-2 -right-2 w-6 h-6 bg-red-500 text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-600"
                    title="Supprimer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))}
              
              {/* Compteur et bouton tout supprimer */}
              {selectedFiles.length > 1 && (
                <div className="flex items-center gap-2 ml-2">
                  <span className="text-sm text-gray-600">{selectedFiles.length}/10</span>
                  <button
                    type="button"
                    onClick={removeAllFiles}
                    className="text-xs text-red-500 hover:text-red-700 underline"
                  >
                    Tout supprimer
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Sélecteur de portée (Scope) - SUPPRIMÉ car fichiers temporaires */}
          {selectedFiles.length > 0 && (
            <div className="px-4 py-2 border-t border-gray-200 bg-blue-50">
              <div className="flex items-center gap-2 text-sm text-blue-700">
                <MessageSquare className="w-4 h-4" />
                <span>
                  📎 Fichiers temporaires pour cette conversation uniquement
                </span>
              </div>
              <div className="text-xs text-blue-600 mt-1 ml-6">
                Pour des documents permanents, utilisez <strong>/home/documents</strong> (privés) ou <strong>/home/shared-documents</strong> (partagés)
              </div>
            </div>
          )}

          {/* Barre de saisie avec mode dictée intégré */}
          <form onSubmit={handleSearch} className="flex p-4 border-t border-gray-300 bg-white gap-2 items-center">
            {/* Input file caché */}
            <input 
              ref={uploadFileInputRef} 
              type="file" 
              onChange={handleFileUpload} 
              className="hidden"
              accept="audio/*,video/*,image/*,application/pdf"
              multiple
            />
            
            {/* Bouton Upload (grisé pendant enregistrement) */}
            <button 
              type="button" 
              onClick={handleUploadClick}
              disabled={isThinking || isRecording}
              title="Joindre un fichier"
              className="w-10 h-10 flex items-center justify-center rounded-full text-black bg-transparent hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
            >
              <Plus className="w-5 h-5" />
            </button>
            
            {/* Zone centrale : Input texte OU Canvas waveform */}
            {isRecording ? (
              <canvas 
                ref={canvasRef} 
                width="800" 
                height="40" 
                className="flex-1 h-10 bg-transparent"
              />
            ) : (
              <textarea 
                value={question} 
                onChange={(e) => setQuestion(e.target.value)} 
                placeholder="Tapez votre message ou utilisez le micro..." 
                disabled={isThinking}
                rows={1}
                className="flex-1 px-4 py-3 border border-gray-300 rounded-3xl text-sm outline-none resize-none font-sans focus:border-gray-400 disabled:bg-gray-100"
              />
            )}
            
            {/* Contrôles à droite */}
            {isRecording ? (
              <div className="flex gap-2 items-center">
                {/* Annuler */}
                <button
                  type="button"
                  onClick={cancelRecording}
                  disabled={isTranscribing}
                  className="w-8 h-8 flex items-center justify-center rounded-full text-black bg-transparent hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                  title="Annuler"
                >
                  <X className="w-5 h-5" />
                </button>
                
                {/* Pause/Reprise */}
                <button
                  type="button"
                  onClick={isPaused ? resumeRecording : pauseRecording}
                  disabled={isTranscribing}
                  className="w-8 h-8 flex items-center justify-center rounded-full text-black bg-transparent hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                  title={isPaused ? "Reprendre" : "Pause"}
                >
                  {isPaused ? <Play className="w-5 h-5" /> : <Pause className="w-5 h-5" />}
                </button>
                
                {/* Valider (avec loader) */}
                <button
                  type="button"
                  onClick={validateRecording}
                  disabled={isTranscribing}
                  className="w-8 h-8 flex items-center justify-center rounded-full text-black bg-transparent hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                  title="Valider et transcrire"
                >
                  {isTranscribing ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <Check className="w-5 h-5" />
                  )}
                </button>
              </div>
            ) : (
              /* Mode normal : Micro ou Envoyer */
              question.trim() ? (
                <button 
                  type="submit" 
                  disabled={isThinking} 
                  className="w-10 h-10 flex items-center justify-center rounded-full bg-blue-600 text-white hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed transition-all"
                >
                  <Send className="w-5 h-5" />
                </button>
              ) : (
                <button 
                  type="button" 
                  onClick={startRecording}
                  disabled={isThinking}
                  title="Dicter avec la voix"
                  className="w-10 h-10 flex items-center justify-center rounded-full text-black bg-transparent hover:bg-gray-100 disabled:opacity-50 transition-all"
                >
                  <Mic className="w-6 h-6" />
                </button>
              )
            )}
          </form>
        </div>

      </div>
    </PageBody>
  );
}