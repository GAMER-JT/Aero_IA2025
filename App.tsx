import React, { useState, useRef, useEffect, useCallback } from 'react';
import { GoogleGenAI, Modality } from '@google/genai';
import { Message, AspectRatio, ChatSession } from './types';
import { IconPhoto, Menu, User, Sparkle, IconDownload, IconTrash } from './components/Shared';

const fileToBase64 = (file: File): Promise<{ base64: string; mimeType: string }> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => {
      const result = reader.result as string;
      const [header, base64] = result.split(',');
      const mimeTypeMatch = header.match(/:(.*?);/);
      if (base64 && mimeTypeMatch && mimeTypeMatch[1]) {
        resolve({ base64, mimeType: mimeTypeMatch[1] });
      } else {
        reject(new Error("No se pudo procesar el archivo."));
      }
    };
    reader.onerror = (error) => reject(error);
  });
};

const addWatermark = (imageUrl: string): Promise<string> => {
    return new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
            const canvas = document.createElement('canvas');
            canvas.width = img.width;
            canvas.height = img.height;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
                resolve(imageUrl);
                return;
            }

            ctx.drawImage(img, 0, 0);
            const padding = canvas.width * 0.025;
            const fontSize = Math.max(16, Math.round(canvas.width * 0.035));
            ctx.font = `bold ${fontSize}px Inter, sans-serif`;
            ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
            ctx.textAlign = 'right';
            ctx.textBaseline = 'bottom';
            ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
            ctx.shadowBlur = 5;
            ctx.shadowOffsetX = 1;
            ctx.shadowOffsetY = 1;

            ctx.fillText('Aero IA', canvas.width - padding, canvas.height - padding);
            resolve(canvas.toDataURL('image/png'));
        };
        img.onerror = () => resolve(imageUrl);
        img.src = imageUrl;
    });
};

const App: React.FC = () => {
  const [chats, setChats] = useState<Record<string, ChatSession>>({});
  const [currentChatId, setCurrentChatId] = useState<string | null>(null);
  const [prompt, setPrompt] = useState('');
  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const [selectedImageUrl, setSelectedImageUrl] = useState<string | null>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const savedData = localStorage.getItem('aero-ia-chats');
    if (savedData) {
      const { chats: savedChats, currentChatId: savedChatId } = JSON.parse(savedData);
      setChats(savedChats || {});
      setCurrentChatId(savedChatId || null);
    }
  }, []);

  useEffect(() => {
    if (Object.keys(chats).length > 0 || currentChatId) {
        localStorage.setItem('aero-ia-chats', JSON.stringify({ chats, currentChatId }));
    } else {
        localStorage.removeItem('aero-ia-chats');
    }
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chats, currentChatId]);

  const updateChatSession = (chatId: string, updateFn: (session: ChatSession) => ChatSession) => {
    setChats(prev => ({
      ...prev,
      [chatId]: updateFn(prev[chatId]),
    }));
  };

  const handleSendMessage = async () => {
    if (!prompt.trim() && !selectedImage) return;

    const userMessageText = prompt;
    const imageToEdit = selectedImage;
    const imageUrlToPreview = selectedImageUrl;

    let chatId = currentChatId;

    if (!chatId) {
      chatId = Date.now().toString();
      const newChat: ChatSession = {
        id: chatId,
        title: userMessageText.substring(0, 40) + (userMessageText.length > 40 ? '...' : ''),
        messages: [],
      };
      setChats(prev => ({ ...prev, [chatId!]: newChat }));
      setCurrentChatId(chatId);
    }

    const userMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      text: userMessageText,
      imageUrl: imageUrlToPreview || undefined
    };

    updateChatSession(chatId, session => ({
        ...session,
        messages: [...session.messages, userMessage]
    }));

    setPrompt('');
    setSelectedImage(null);
    setSelectedImageUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = '';

    const assistantMessageId = (Date.now() + 1).toString();
    if (imageToEdit) {
        addMessageToChat(chatId, { role: 'assistant', text: `Editando tu imagen...`, isLoading: true, id: assistantMessageId });
        await editImage(chatId, assistantMessageId, userMessageText, imageToEdit);
    } else {
        addMessageToChat(chatId, { role: 'assistant', text: 'Claro, ¿en qué formato prefieres la imagen?', aspectRatioPrompt: true, id: assistantMessageId });
    }
  };
  
  const addMessageToChat = (chatId: string, message: Omit<Message, 'id'> & { id?: string }) => {
    const newMessage = { ...message, id: message.id || Date.now().toString() };
    updateChatSession(chatId, session => ({
      ...session,
      messages: [...session.messages, newMessage]
    }));
  };

  const updateMessageInChat = (chatId: string, messageId: string, updates: Partial<Message>) => {
    updateChatSession(chatId, session => ({
        ...session,
        messages: session.messages.map(msg => msg.id === messageId ? { ...msg, ...updates } : msg)
    }));
  };
  
  const handleAspectRatioSelect = async (chatId: string, messageId: string, aspectRatio: AspectRatio) => {
    const userMessage = chats[chatId]?.messages.slice().reverse().find(m => m.role === 'user');
    if (!userMessage) return;

    updateMessageInChat(chatId, messageId, { aspectRatioPrompt: false, isLoading: true, text: `Generando imagen en formato ${aspectRatio}...` });
    await generateImage(chatId, messageId, userMessage.text, aspectRatio);
  };
  
  const generateImage = async (chatId: string, assistantMessageId: string, text: string, aspectRatio: AspectRatio) => {
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });
      const response = await ai.models.generateImages({
        model: 'imagen-4.0-generate-001', prompt: text,
        config: { numberOfImages: 1, outputMimeType: 'image/jpeg', aspectRatio },
      });

      const image = response.generatedImages[0]?.image?.imageBytes;
      if (image) {
        const imageUrl = `data:image/jpeg;base64,${image}`;
        const watermarkedUrl = await addWatermark(imageUrl);
        updateMessageInChat(chatId, assistantMessageId, { isLoading: false, text: `Aquí tienes tu imagen basada en: "${text}"`, imageUrl: watermarkedUrl });
      } else { 
        throw new Error("La generación falló. La IA no devolvió una imagen. Esto puede ocurrir por políticas de seguridad. Inténtalo de nuevo con un prompt diferente.");
      }
    } catch (e) {
      const error = e instanceof Error ? e.message : "Ocurrió un error desconocido.";
      updateMessageInChat(chatId, assistantMessageId, { isLoading: false, error, text: `Error: ${error}` });
    }
  };

  const editImage = async (chatId: string, assistantMessageId: string, text: string, imageFile: File) => {
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });
      const imagePart = await fileToBase64(imageFile);
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: { parts: [{ inlineData: { data: imagePart.base64, mimeType: imagePart.mimeType } }, { text }] },
        config: { responseModalities: [Modality.IMAGE] },
      });

      const imagePartFound = response.candidates?.[0]?.content?.parts?.find(part => part.inlineData);

      if (imagePartFound && imagePartFound.inlineData) {
        const { data, mimeType } = imagePartFound.inlineData;
        const imageUrl = `data:${mimeType};base64,${data}`;
        const watermarkedUrl = await addWatermark(imageUrl);
        updateMessageInChat(chatId, assistantMessageId, { isLoading: false, text: `Aquí está la imagen editada:`, imageUrl: watermarkedUrl, originalImageUrl: URL.createObjectURL(imageFile) });
      } else {
        const blockReason = response.promptFeedback?.blockReason;
        if (blockReason) {
            throw new Error(`Tu solicitud fue bloqueada por seguridad. Razón: ${blockReason}.`);
        }
        throw new Error("La edición falló. La IA no devolvió una imagen. Inténtalo de nuevo con un prompt diferente.");
      }
    } catch (e) {
      const error = e instanceof Error ? e.message : "Ocurrió un error desconocido.";
      updateMessageInChat(chatId, assistantMessageId, { isLoading: false, error, text: `Error: ${error}` });
    }
  };

  const handleClearAllHistory = () => {
    if (window.confirm("¿Estás seguro de que quieres borrar TODO el historial? Esta acción es irreversible.")) {
      setChats({});
      setCurrentChatId(null);
      localStorage.removeItem('aero-ia-chats');
      setIsMenuOpen(false);
    }
  };
  
  const handleNewChat = () => {
    setCurrentChatId(null);
    setIsMenuOpen(false);
  };
  
  const handleDeleteChat = (e: React.MouseEvent, chatIdToDelete: string) => {
    e.stopPropagation();
    if(window.confirm(`¿Seguro que quieres borrar este chat?`)) {
        const newChats = { ...chats };
        delete newChats[chatIdToDelete];
        setChats(newChats);
        if (currentChatId === chatIdToDelete) {
            setCurrentChatId(null);
        }
    }
  };

  const downloadImage = (imageUrl: string, promptText: string) => {
    const safeFilename = promptText.substring(0, 30).replace(/[^a-z0-9]/gi, '_').toLowerCase();
    const link = document.createElement('a');
    link.href = imageUrl;
    link.download = `Aero_IA_${safeFilename || 'imagen'}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };
  
  const chatMessages = chats[currentChatId || '']?.messages || [];
  const sortedChats = Object.values(chats).sort((a, b) => parseInt(b.id) - parseInt(a.id));

  return (
    <div className="flex flex-col h-screen bg-gemini-dark text-gray-300 font-sans overflow-hidden">
        
      <div className={`fixed inset-0 z-50 transition-opacity duration-300 ${isMenuOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'}`}>
        <div className="absolute inset-0 bg-black/60" onClick={() => setIsMenuOpen(false)}></div>
        <div className={`relative w-72 h-full bg-gemini-grey flex flex-col p-4 transition-transform duration-300 ease-in-out ${isMenuOpen ? 'translate-x-0' : '-translate-x-full'}`}>
            <h2 className="text-2xl font-semibold text-white mb-4">Aero IA</h2>
            <nav className="flex flex-col space-y-2 flex-1 overflow-y-auto">
                <button onClick={handleNewChat} className="text-left p-3 rounded-lg hover:bg-white/10 transition-colors font-semibold">Nuevo Chat</button>
                <hr className="border-white/10 my-2" />
                {sortedChats.map(chat => (
                    <div key={chat.id} onClick={() => { setCurrentChatId(chat.id); setIsMenuOpen(false); }} className={`group flex items-center justify-between p-3 rounded-lg cursor-pointer transition-colors ${currentChatId === chat.id ? 'bg-matte-gold/20' : 'hover:bg-white/10'}`}>
                       <span className="truncate pr-2">{chat.title}</span>
                       <button onClick={(e) => handleDeleteChat(e, chat.id)} className="p-1 rounded-full opacity-0 group-hover:opacity-100 hover:bg-red-500/50 text-gray-400 hover:text-white transition-opacity">
                         <IconTrash className="w-4 h-4" />
                       </button>
                    </div>
                ))}
            </nav>
            <button onClick={handleClearAllHistory} className="text-left p-3 rounded-lg hover:bg-white/10 transition-colors text-red-400 mt-auto">Borrar Historial</button>
        </div>
      </div>

      <header className="flex items-center justify-between p-4 border-b border-gemini-grey/50 flex-shrink-0">
        <button onClick={() => setIsMenuOpen(true)} className="p-2 rounded-full hover:bg-gemini-grey transition-colors"><Menu className="w-6 h-6 text-gray-400" /></button>
        <h1 className="text-xl font-medium text-gray-200">Aero IA</h1>
        <button className="p-2 rounded-full hover:bg-gemini-grey transition-colors"><User className="w-6 h-6 text-gray-400" /></button>
      </header>

      <main className="flex-1 overflow-y-auto p-4 pb-24">
        {chatMessages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full animate-fade-in">
              <h2 className="text-5xl font-bold bg-gradient-to-r from-blue-400 to-emerald-400 bg-clip-text text-transparent animate-subtle-bounce">Hola</h2>
              <p className="mt-2 text-lg text-gray-500">¿Cómo puedo ayudarte a crear hoy?</p>
          </div>
        ) : (
          <div className="space-y-6">
            {chatMessages.map((msg) => (
              <div key={msg.id} className={`flex items-end gap-2.5 animate-slide-in-bottom ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                {msg.role === 'assistant' && <div className="w-8 h-8 rounded-full bg-matte-gold flex-shrink-0 self-start"></div>}
                <div className={`max-w-lg p-3 rounded-2xl transition-all duration-300 ${msg.role === 'user' ? 'bg-bubble-user text-white rounded-br-none' : 'bg-bubble-assistant text-gray-300 rounded-bl-none'}`}>
                  {msg.isLoading && <div className="w-2 h-2 bg-matte-gold rounded-full animate-pulse"></div>}
                  {msg.error && <p className="text-red-400">{msg.error}</p>}
                  {!msg.isLoading && msg.text && <p className="whitespace-pre-wrap">{msg.text}</p>}
                  {msg.imageUrl && (
                    <div className="relative mt-2 group max-w-xs w-full">
                      <img src={msg.imageUrl} alt={msg.text || "imagen"} className="rounded-lg w-full h-auto" />
                      {msg.role === 'assistant' && (
                       <button onClick={() => downloadImage(msg.imageUrl!, msg.text)} className="absolute top-2 right-2 p-1.5 bg-black/50 text-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity focus:opacity-100" aria-label="Descargar imagen">
                         <IconDownload className="w-5 h-5" />
                       </button>
                      )}
                    </div>
                  )}
                  {msg.aspectRatioPrompt && currentChatId && (
                      <div className="flex gap-2 mt-3">
                          <button onClick={() => handleAspectRatioSelect(currentChatId, msg.id, '9:16')} className="px-4 py-1.5 text-sm bg-gemini-grey hover:bg-matte-gold/20 rounded-full transition-colors">Retrato 9:16</button>
                          <button onClick={() => handleAspectRatioSelect(currentChatId, msg.id, '16:9')} className="px-4 py-1.5 text-sm bg-gemini-grey hover:bg-matte-gold/20 rounded-full transition-colors">Paisaje 16:9</button>
                      </div>
                  )}
                </div>
              </div>
            ))}
             <div ref={chatEndRef} />
          </div>
        )}
      </main>

      <footer className="relative bottom-0 left-0 right-0 p-4 bg-gemini-dark border-t border-gemini-grey/50 flex-shrink-0">
        <div className="bg-gemini-grey rounded-3xl p-2 flex items-center gap-2">
            {selectedImageUrl && (
                <div className="relative p-1">
                    <img src={selectedImageUrl} alt="Preview" className="w-12 h-12 rounded-xl object-cover" />
                    <button onClick={() => { setSelectedImage(null); setSelectedImageUrl(null); if(fileInputRef.current) fileInputRef.current.value = ''; }} className="absolute -top-1 -right-1 bg-red-500 text-white rounded-full w-5 h-5 text-xs flex items-center justify-center transition-transform hover:scale-110">&times;</button>
                </div>
            )}
            <button onClick={() => fileInputRef.current?.click()} className="p-3 rounded-full hover:bg-gray-600/50 transition-colors"><IconPhoto className="w-6 h-6 text-gray-400" /></button>
            <input
                type="file"
                ref={fileInputRef}
                className="hidden"
                accept="image/*"
                onChange={(e) => {
                    if (e.target.files?.[0]) {
                        const file = e.target.files[0];
                        setSelectedImage(file);
                        setSelectedImageUrl(URL.createObjectURL(file));
                    }
                }}
            />
            <input 
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), handleSendMessage())}
                placeholder="Pregúntale a Aero IA..."
                className="flex-1 bg-transparent focus:outline-none text-gray-200 placeholder-gray-500"
            />
            <button onClick={handleSendMessage} disabled={!prompt.trim() && !selectedImage} className="p-2 rounded-full bg-matte-gold/20 hover:bg-matte-gold/40 disabled:bg-transparent disabled:cursor-not-allowed transition-colors">
              <Sparkle className={`w-6 h-6 transition-colors ${prompt.trim() || selectedImage ? 'text-matte-gold' : 'text-gray-600'}`} />
            </button>
        </div>
      </footer>
    </div>
  );
};

export default App;
