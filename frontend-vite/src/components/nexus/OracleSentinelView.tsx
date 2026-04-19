import React, { useState, useEffect, useRef } from 'react';
import { Brain, Volume2, VolumeX, Activity, Wifi, WifiOff, Zap, MessageSquare } from 'lucide-react';

interface Thought {
  id: number;
  message: string;
  timestamp: string;
  isCritical: boolean;
}

interface OracleSentinelViewProps {
  voiceEnabled?: boolean;
  setVoiceEnabled?: (v: boolean) => void;
}

const OracleSentinelView: React.FC<OracleSentinelViewProps> = () => {
  const [thoughts, setThoughts] = useState<Thought[]>([]);
  const [isListening, setIsListening] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [socketStatus, setSocketStatus] = useState<'connected' | 'disconnected'>('disconnected');
  const recognitionRef = useRef<SpeechSynthesisUtterance | null>(null);
  const socketRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}`;
    
    let ws: WebSocket;
    try {
      ws = new WebSocket(wsUrl);
      socketRef.current = ws;
      
      ws.onopen = () => {
        setSocketStatus('connected');
        console.log('🔮 [ORACLE SENTINEL] WebSocket conectado');
      };
      
      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.type === 'oracle_thought' || data.message) {
            const newThought: Thought = {
              id: Date.now(),
              message: data.message || data,
              timestamp: new Date().toLocaleTimeString(),
              isCritical: data.isCritical || false
            };
            
            setThoughts(prev => [newThought, ...prev].slice(0, 50));
            
            if (isListening) {
              speakThought(newThought.message);
            }
          }
        } catch (e) {
          console.log('🔮 [ORACLE] Mensaje recibido (no JSON)');
        }
      };
      
      ws.onclose = () => {
        setSocketStatus('disconnected');
        setTimeout(() => {
          if (socketRef.current?.readyState !== WebSocket.OPEN) {
            window.location.reload();
          }
        }, 5000);
      };
      
      ws.onerror = () => {
        setSocketStatus('disconnected');
      };
    } catch (e) {
      console.error('🔮 [ORACLE] Error al conectar WebSocket:', e);
    }

    return () => {
      if (ws) ws.close();
      if (recognitionRef.current) {
        window.speechSynthesis.cancel();
      }
    };
  }, [isListening]);

  const speakThought = (message: string) => {
    if (!('speechSynthesis' in window)) {
      console.log('🔮 [ORACLE] Web Speech API no disponible');
      return;
    }

    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(message);
    utterance.rate = 1.0;
    utterance.pitch = 1.0;
    utterance.volume = 1.0;
    
    const voices = window.speechSynthesis.getVoices();
    const englishVoice = voices.find(v => v.lang.startsWith('en')) || voices[0];
    if (englishVoice) {
      utterance.voice = englishVoice;
    }

    utterance.onstart = () => setIsSpeaking(true);
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);

    window.speechSynthesis.speak(utterance);
    recognitionRef.current = utterance;
  };

  const stopSpeaking = () => {
    window.speechSynthesis.cancel();
    setIsSpeaking(false);
  };

  const clearThoughts = () => {
    setThoughts([]);
  };

  return (
    <div className="h-full overflow-y-auto p-6 space-y-6 pb-[120px]">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-purple-500/20 to-cyan-500/20 border border-purple-500/30 flex items-center justify-center">
            <Brain className="w-6 h-6 text-purple-400" />
          </div>
          <div>
            <h1 className="text-xl font-black text-white">Oracle Sentinel</h1>
            <p className="text-xs text-neutral-500">Neurored entrenada narrando decisiones</p>
          </div>
        </div>
        
        <div className="flex items-center gap-3">
          <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-[10px] font-bold tracking-widest uppercase border ${
            socketStatus === 'connected' 
              ? 'bg-green-500/10 text-green-400 border-green-500/30' 
              : 'bg-red-500/10 text-red-400 border-red-500/30'
          }`}>
            {socketStatus === 'connected' ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
            {socketStatus === 'connected' ? 'ONLINE' : 'OFFLINE'}
          </div>
          
          <button 
            onClick={isListening ? stopSpeaking : () => setIsListening(!isListening)}
            className={`p-3 rounded-full transition-all ${
              isListening 
                ? 'bg-purple-500/20 text-purple-400 border border-purple-500/30' 
                : 'bg-neutral-800 text-neutral-400 border border-neutral-700'
            }`}
          >
            {isListening ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
          </button>
        </div>
      </div>

      <div className="bg-gradient-to-br from-purple-500/10 to-cyan-500/10 border border-purple-500/20 rounded-2xl p-5">
        <div className="flex items-center gap-3 mb-4">
          <Activity className="w-5 h-5 text-purple-400" />
          <span className="text-sm font-bold text-white">Estado del Cerebro Cuántico</span>
          <div className="ml-auto flex items-center gap-2">
            <div className={`w-2 h-2 rounded-full ${isSpeaking ? 'bg-cyan-400 animate-pulse' : 'bg-purple-400'}`} />
            <span className="text-[10px] text-neutral-400">{isSpeaking ? 'HABLANDO...' : 'ESCUCHANDO'}</span>
          </div>
        </div>
        
        <div className="grid grid-cols-2 gap-4">
          <div className="bg-black/40 p-3 rounded-xl border border-white/5">
            <div className="text-[10px] text-neutral-500 uppercase mb-1">Eventos</div>
            <div className="text-xl font-black text-white">{thoughts.length}</div>
          </div>
          <div className="bg-black/40 p-3 rounded-xl border border-white/5">
            <div className="text-[10px] text-neutral-500 uppercase mb-1">Sesión</div>
            <div className="text-xl font-black text-purple-400">V68.0</div>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-cyan-400" />
          <span className="text-sm font-bold text-white">Historial de Sinapsis</span>
        </div>
        <button 
          onClick={clearThoughts}
          className="text-[10px] text-neutral-500 hover:text-white transition-colors"
        >
          Limpiar
        </button>
      </div>

      <div className="space-y-3">
        {thoughts.length === 0 ? (
          <div className="text-center py-12 text-neutral-500">
            <Brain className="w-12 h-12 mx-auto mb-3 opacity-30" />
            <p className="text-sm">Sinapsis esperando...</p>
            <p className="text-[10px] mt-1">Los pensamientos de la IA aparecerán aquí</p>
          </div>
        ) : (
          thoughts.map((thought) => (
            <div 
              key={thought.id} 
              className={`p-4 rounded-xl border backdrop-blur-md transition-all ${
                thought.isCritical 
                  ? 'bg-purple-500/10 border-purple-500/30' 
                  : 'bg-white/5 border-white/10'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1">
                  <p className="text-sm text-neutral-200 leading-relaxed">{thought.message}</p>
                  <div className="flex items-center gap-2 mt-2">
                    <span className="text-[10px] text-neutral-500 font-mono">{thought.timestamp}</span>
                    {thought.isCritical && (
                      <span className="text-[10px] text-purple-400 font-bold uppercase">CRÍTICO</span>
                    )}
                  </div>
                </div>
                <button 
                  onClick={() => speakThought(thought.message)}
                  className="p-2 rounded-lg bg-white/10 text-neutral-400 hover:text-white hover:bg-white/20 transition-all"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="flex items-center justify-center gap-2 text-[10px] text-neutral-600">
        <Zap className="w-3 h-3" />
        <span>Web Speech API • Evento oracle_thought</span>
      </div>
    </div>
  );
};

export default OracleSentinelView;