import { useState, useCallback, useRef, useEffect, useMemo } from 'react';

interface ElevenLabsConfig {
  apiKey?: string;
  voiceId?: string;
  modelId?: string;
  stability?: number;
  similarityBoost?: number;
  style?: number;
}

interface UseElevenLabsReturn {
  speak: (text: string) => Promise<void>;
  isSpeaking: boolean;
  isLoading: boolean;
  error: string | null;
  cancel: () => void;
}

const DEFAULT_CONFIG: Required<ElevenLabsConfig> = {
  apiKey: '',
  voiceId: 'pNInz6obpgDQGcFmaJcg',
  modelId: 'eleven_multilingual_v2',
  stability: 0.5,
  similarityBoost: 0.75,
  style: 0.2,
};

export const useElevenLabs = (config: ElevenLabsConfig = {}): UseElevenLabsReturn => {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const mergedConfig = useMemo(() => ({
    apiKey: config.apiKey || import.meta.env.VITE_ELEVENLABS_API_KEY || DEFAULT_CONFIG.apiKey,
    voiceId: config.voiceId || import.meta.env.VITE_ELEVENLABS_VOICE_ID || DEFAULT_CONFIG.voiceId,
    modelId: config.modelId || DEFAULT_CONFIG.modelId,
    stability: config.stability ?? DEFAULT_CONFIG.stability,
    similarityBoost: config.similarityBoost ?? DEFAULT_CONFIG.similarityBoost,
    style: config.style ?? DEFAULT_CONFIG.style,
  }), [config.apiKey, config.voiceId, config.modelId, config.stability, config.similarityBoost, config.style]);

  const cancel = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsSpeaking(false);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    return () => {
      cancel();
    };
  }, [cancel]);

  const speak = useCallback(async (text: string) => {
    if (!text || text.trim().length === 0) {
      console.warn('[ElevenLabs] ⚠️ Texto vacío, ignorando');
      return;
    }

    if (!mergedConfig.apiKey || mergedConfig.apiKey === 'your-api-key-here') {
      console.warn('[ElevenLabs] ⚠️ API Key no configurada. Agrega VITE_ELEVENLABS_API_KEY a tu .env.local');
      console.log('[ElevenLabs] 🎙️ [MOCK] Marcus diría:', text);
      return;
    }

    cancel();
    setError(null);
    setIsLoading(true);

    try {
      console.log(`[ElevenLabs] 🔊 Generando audio para: "${text.substring(0, 50)}..."`);

      abortControllerRef.current = new AbortController();

      const response = await fetch(
        `https://api.elevenlabs.io/v1/text-to-speech/${mergedConfig.voiceId}`,
        {
          method: 'POST',
          headers: {
            'xi-api-key': mergedConfig.apiKey,
            'Content-Type': 'application/json',
            'Accept': 'audio/mpeg',
          },
          body: JSON.stringify({
            text,
            model_id: mergedConfig.modelId,
            voice_settings: {
              stability: mergedConfig.stability,
              similarity_boost: mergedConfig.similarityBoost,
              style: mergedConfig.style,
            },
          }),
          signal: abortControllerRef.current.signal,
        }
      );

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.detail?.message || `Error HTTP: ${response.status}`);
      }

      const blob = await response.blob();
      const audioUrl = URL.createObjectURL(blob);

      audioRef.current = new Audio(audioUrl);
      setIsLoading(false);
      setIsSpeaking(true);

      console.log('[ElevenLabs] ✅ Audio generado, reproduciendo...');

      audioRef.current.onended = () => {
        console.log('[ElevenLabs] 🔇 Reproducción finalizada');
        setIsSpeaking(false);
        URL.revokeObjectURL(audioUrl);
      };

      audioRef.current.onerror = (e) => {
        console.error('[ElevenLabs] ❌ Error en reproducción:', e);
        setError('Error en reproducción de audio');
        setIsSpeaking(false);
        URL.revokeObjectURL(audioUrl);
      };

      await audioRef.current.play();

    } catch (err: any) {
      if (err.name === 'AbortError') {
        console.log('[ElevenLabs] 🛑 Solicitud cancelada');
        return;
      }

      console.error('[ElevenLabs] ❌ Error:', err);
      setError(err.message || 'Error desconocido');
      setIsLoading(false);
      setIsSpeaking(false);
    }
  }, [mergedConfig, cancel]);

  return {
    speak,
    isSpeaking,
    isLoading,
    error,
    cancel,
  };
};

export const ELEVENLABS_VOICES = [
  { id: 'pNInz6obpgDQGcFmaJcg', name: 'Bella (Español/English)', gender: 'Female' },
  { id: 'AZnzlk1XvdvUeBnXmlld', name: 'Domi (Español/English)', gender: 'Female' },
  { id: 'EXAVITQu4vr4xnSDxMaL', name: 'Bella (English)', gender: 'Female' },
  { id: 'VR6AewLTigWG4xSOukaG', name: 'Arnold (English)', gender: 'Male' },
  { id: 'ErXwobaYiN019pkygtE9', name: 'Nicole (English)', gender: 'Female' },
  { id: 'TxGEqnHWrfWFTfGW9XjX', name: 'Josh (English)', gender: 'Male' },
  { id: 'CYw3kZ02Hs0563RTU2Zv', name: 'Pat (English)', gender: 'Male' },
  { id: '2EiwWnXFnvU5JabPzh8I', name: 'Aria (English)', gender: 'Female' },
] as const;

export default useElevenLabs;
