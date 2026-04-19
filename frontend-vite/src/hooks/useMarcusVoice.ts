import { useCallback } from 'react';

const MARCUS_AUDIO_MAP: Record<string, { script: string; duration: number }> = {
  'soberania_init': { 
    script: "Verificando estado de soberanía matemática. Todos los sistemas operando en modo determinístico puro. Sin dependencias de modelos de lenguaje externos.", 
    duration: 5000 
  },
  'soberania_healthy': { 
    script: "Nivel de resonancia cuántica en óptimas condiciones. Los algoritmos SMC están completamente sincronizados con los flujos institucionales.", 
    duration: 4500 
  },
  'soberania_warning': { 
    script: "Advertencia: Se detectaron fluctuaciones en la resonancia del sistema. Recomendamos monitorear los parámetros de riesgo.", 
    duration: 4000 
  },
  'soberania_offline': { 
    script: "Enlace cuántico desactivado. Operando en modo fallback local con datos de respaldo. La telemetría se restaurará automáticamente.", 
    duration: 4500 
  },
  'system_check': { 
    script: "Ejecutando verificación completa del sistema. Todos los subsistemas funcionando dentro de parámetros normales.", 
    duration: 3500 
  },
};

export const useMarcusVoice = () => {
  const playVoice = useCallback((audioId: string) => {
    const audioData = MARCUS_AUDIO_MAP[audioId];
    if (audioData) {
      console.log(`🎙️ [MARCUS]: "${audioData.script}"`);
      
      window.dispatchEvent(new CustomEvent('marcusNarrate', { 
        detail: audioData.script 
      }));

      window.dispatchEvent(new CustomEvent('marcusPlayVoice', { 
        detail: { audioId, ...audioData } 
      }));
    }
  }, []);

  return { playVoice, MARCUS_AUDIO_MAP };
};

export const getMarcusScript = (audioId: string): string => {
  return MARCUS_AUDIO_MAP[audioId]?.script || '';
};