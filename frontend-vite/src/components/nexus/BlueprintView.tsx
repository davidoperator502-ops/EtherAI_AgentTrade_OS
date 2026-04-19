import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Briefcase, ShieldCheck, Zap, Mic, ArrowRight, Loader2 } from 'lucide-react';
import { useElevenLabs } from '@/hooks/useElevenLabs';
import { useBinanceWebSocket } from '@/hooks/useBinanceWebSocket';

interface Tranche {
  id: string;
  name: string;
  pct: number;
  amount: number;
  target: number | string;
  type: 'LIMIT' | 'HEDGE' | 'YIELD';
  color: string;
}

interface RiskTwinProfile {
  capital: number;
  maxDrawdown: number;
  experienceLevel: 'Novato' | 'Intermedio' | 'Avanzado';
  blockedStrategies: string[];
}

export const BlueprintView = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const capital = location.state?.capital || 1250;
  
  const { speak, isSpeaking } = useElevenLabs();
  const { price } = useBinanceWebSocket('btcusdt');

  const [isGenerating, setIsGenerating] = useState(true);
  const [tranches, setTranches] = useState<Tranche[]>([]);
  const [riskTwin, setRiskTwin] = useState<RiskTwinProfile | null>(null);
  const [thesisText, setThesisText] = useState("");

  const simulationRef = useRef(false);
  const speakRef = useRef(speak);
  speakRef.current = speak;

  useEffect(() => {
    if (simulationRef.current) return;
    simulationRef.current = true;
    
    console.log("Calculando Blueprint para capital:", capital);

    const savedProfile = localStorage.getItem('etherai_risk_twin');
    const profile = savedProfile 
      ? JSON.parse(savedProfile) as RiskTwinProfile 
      : { experienceLevel: 'Intermedio' as const, maxDrawdown: 5, capital: 5200, blockedStrategies: [] };
    
    setRiskTwin(profile);

    const timer = setTimeout(() => {
      const activePrice = price > 0 ? price : 62450;
      let newTranches: Tranche[] = [];
      let thesis = "";

      if (profile.experienceLevel === 'Novato' || profile.maxDrawdown <= 2) {
        newTranches = [
          { 
            id: 'T1', 
            name: 'Tramo 1 - Entrada Conservadora', 
            pct: 20, 
            amount: capital * 0.20, 
            target: activePrice * 0.95, 
            type: 'LIMIT', 
            color: 'bg-cyan-500' 
          },
          { 
            id: 'T2', 
            name: 'Tramo 2 - Market Making Yield', 
            pct: 50, 
            amount: capital * 0.50, 
            target: 'Spread Pasivo', 
            type: 'YIELD', 
            color: 'bg-purple-500' 
          },
          { 
            id: 'T3', 
            name: 'Tramo 3 - Reserva de Liquidez', 
            pct: 30, 
            amount: capital * 0.30, 
            target: 'Cash USD', 
            type: 'HEDGE', 
            color: 'bg-neutral-500' 
          }
        ];
        thesis = `Davicho, he procesado tu asignación de ${capital} TKN. Dado que tu Risk Twin es Conservador con un drawdown máximo del ${profile.maxDrawdown} por ciento, he diseñado un despliegue ultra-defensivo. Solo el veinte por ciento buscará una entrada direccional profunda con stop ajustado, mientras el cincuenta por ciento se usará para generar yield pasivo sin exposición direccional. El treinta por ciento permanecerá en liquidez pura como reserva de emergencia.`;
      } else if (profile.experienceLevel === 'Intermedio') {
        newTranches = [
          { 
            id: 'T1', 
            name: 'Tramo 1 - Ataque Límite', 
            pct: 40, 
            amount: capital * 0.40, 
            target: activePrice * 0.98, 
            type: 'LIMIT', 
            color: 'bg-cyan-500' 
          },
          { 
            id: 'T2', 
            name: 'Tramo 2 - DCA de Respaldo', 
            pct: 30, 
            amount: capital * 0.30, 
            target: activePrice * 0.92, 
            type: 'LIMIT', 
            color: 'bg-amber-500' 
          },
          { 
            id: 'T3', 
            name: 'Tramo 3 - Market Making Activo', 
            pct: 30, 
            amount: capital * 0.30, 
            target: 'Spread Agresivo', 
            type: 'YIELD', 
            color: 'bg-purple-500' 
          }
        ];
        thesis = `Davicho, he procesado tu asignación de ${capital} TKN. Con tu Risk Twin ${profile.experienceLevel}, el modelo Monte Carlo sugiere un ataque en tres frentes. Desplegaremos el cuarenta por ciento buscando un retroceso del dos por ciento en el order book, manteniendo un treinta por ciento como reserva táctica para promediar si hay una barrida de liquidez severa. El treinta por ciento restante operará en modo market making activo.`;
      } else {
        newTranches = [
          { 
            id: 'T1', 
            name: 'Tramo 1 - Apalancamiento Controlado', 
            pct: 50, 
            amount: capital * 0.50, 
            target: activePrice * 0.97, 
            type: 'LIMIT', 
            color: 'bg-red-500' 
          },
          { 
            id: 'T2', 
            name: 'Tramo 2 - Scalping Direccional', 
            pct: 30, 
            amount: capital * 0.30, 
            target: activePrice * 1.02, 
            type: 'LIMIT', 
            color: 'bg-amber-500' 
          },
          { 
            id: 'T3', 
            name: 'Tramo 3 - Liquidez Residual', 
            pct: 20, 
            amount: capital * 0.20, 
            target: 'Flex', 
            type: 'HEDGE', 
            color: 'bg-purple-500' 
          }
        ];
        thesis = `Davicho, he procesado tu asignación de ${capital} TKN. Con tu perfil Agresivo y tolerancia de drawdown del ${profile.maxDrawdown} por ciento, el algoritmo ha maximizado la exposición direccional. El cincuenta por ciento buscará una entrada con apalancamiento 3x en la zona de liquidez esperada. El treinta por ciento ejecutará scalping direccional de alta frecuencia. El veinte por ciento permanecerá flexible para reaccionar a la volatilidad extrema.`;
      }

      setTranches(newTranches);
      setThesisText(thesis);
      setIsGenerating(false);
      
      try {
        speakRef.current(thesis);
      } catch (e) {
        console.warn("ElevenLabs error:", e);
      }

    }, 2500); 

    return () => clearTimeout(timer);
  }, [capital]);

  const handleAuthorize = () => {
    window.dispatchEvent(new CustomEvent('blueprintAuthorized', { 
      detail: { tranches, asset: 'BTC/USD', capital, confidence: 92, riskProfile: riskTwin?.experienceLevel } 
    }));
    navigate('/ledger');
  };

  const handleCancel = () => {
    navigate(-1);
  };

  if (isGenerating) {
    return (
      <div className="absolute inset-0 flex flex-col items-center justify-center bg-neutral-950 p-6 z-50">
        <Briefcase className="w-16 h-16 text-cyan-500 mb-8 animate-pulse opacity-50" />
        <h2 className="text-2xl font-black text-white uppercase tracking-widest mb-4">Motor Monte Carlo Activo</h2>
        <div className="text-cyan-400 font-mono text-xs uppercase tracking-widest flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Procesando Tranches...
        </div>
        {riskTwin && (
          <p className="text-xs text-neutral-600 mt-6 font-mono uppercase tracking-widest">
            Risk Twin: <span className="text-cyan-400">{riskTwin.experienceLevel}</span>
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="absolute inset-0 flex flex-col p-6 md:p-10 bg-neutral-950 overflow-y-auto custom-scrollbar pt-safe">
      <div className="flex justify-between items-end border-b border-white/10 pb-6 mb-8">
        <div>
          <h2 className="text-3xl font-black text-white tracking-tight flex items-center gap-3">
            <Zap className="w-8 h-8 text-cyan-500" /> Quantum Blueprint
          </h2>
          <p className="text-xs text-neutral-500 mt-1 uppercase tracking-widest">Plan de Despliegue Cuantitativo</p>
        </div>
        <button 
          onClick={handleCancel}
          className="text-xs text-neutral-500 hover:text-white uppercase tracking-widest font-mono border border-white/10 px-4 py-2 rounded-full hover:bg-white/5 transition-all"
        >
          Cancelar Protocolo
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="bg-gradient-to-br from-cyan-900/10 to-purple-900/10 border border-white/5 rounded-3xl p-8 backdrop-blur-md">
          <h3 className="text-xl font-black text-white mb-6 flex items-center gap-3">
            <ShieldCheck className="w-6 h-6 text-cyan-400" /> Investment Thesis
          </h3>
          
          <div className="bg-black/60 border border-white/5 rounded-2xl p-6 mb-8">
            <div className="text-[10px] font-mono text-cyan-400 uppercase tracking-widest mb-2">Capital Asignado</div>
            <div className="flex items-baseline gap-3">
              <p className="text-4xl font-black text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-white">
                {capital.toLocaleString()}
              </p>
              <span className="text-lg text-neutral-500 font-bold">TKN</span>
            </div>
            {riskTwin && (
              <div className="mt-3 pt-3 border-t border-white/5">
                <span className={`text-xs font-bold px-2 py-1 rounded ${
                  riskTwin.experienceLevel === 'Novato' ? 'bg-cyan-500/20 text-cyan-400' :
                  riskTwin.experienceLevel === 'Intermedio' ? 'bg-amber-500/20 text-amber-400' :
                  'bg-red-500/20 text-red-400'
                }`}>
                  {riskTwin.experienceLevel}
                </span>
              </div>
            )}
          </div>

          <p className="text-neutral-300 leading-relaxed mb-8">{thesisText}</p>
          
          <button 
            onClick={() => speak(thesisText)}
            disabled={isSpeaking}
            className="w-full py-4 rounded-xl bg-purple-500/10 border border-purple-500/30 hover:bg-purple-500/20 text-purple-400 font-bold tracking-widest text-xs uppercase transition-all flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {isSpeaking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mic className="w-4 h-4" />}
            {isSpeaking ? 'Marcus Explicando...' : 'Escuchar Tesis de Nuevo'}
          </button>
        </div>

        <div className="bg-black/60 border border-white/5 rounded-3xl p-8 flex flex-col justify-between">
          <div className="space-y-6">
            <h3 className="text-sm font-bold text-neutral-400 uppercase tracking-widest mb-6">
              Estructura de Despliegue
            </h3>
            {tranches.map((t, index) => (
              <div key={t.id}>
                <div className="flex justify-between items-end mb-2">
                  <div className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${t.color}`} />
                    <span className="text-white font-bold">{t.name}</span>
                  </div>
                  <div className="text-right">
                    <span className="text-xl font-black text-white">{t.amount.toLocaleString()}</span>
                    <span className="text-xs text-neutral-500 ml-2">({t.pct}%)</span>
                  </div>
                </div>
                <div className="w-full bg-white/5 rounded-full h-3">
                  <div className={`${t.color} h-3 rounded-full`} style={{width: `${t.pct}%`}}></div>
                </div>
              </div>
            ))}
          </div>
          
          <button 
            onClick={handleAuthorize}
            className="mt-8 w-full py-5 rounded-2xl bg-gradient-to-r from-cyan-600 to-purple-600 hover:from-cyan-500 hover:to-purple-500 text-white font-black uppercase text-lg hover:scale-105 transition-all shadow-[0_0_40px_rgba(6,182,212,0.3)] flex items-center justify-center gap-3"
          >
            Autorizar Despliegue <ArrowRight className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
};

export default BlueprintView;
