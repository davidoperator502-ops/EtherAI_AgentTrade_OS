import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, 
  Tooltip as RechartsTooltip, ResponsiveContainer, Cell, AreaChart, Area
} from 'recharts';
import { 
  Filter, ChevronDown, Download, Lock, Play, Pause,
  Activity, Zap, ShieldAlert, Cpu, Check, X, Calendar,
  ChevronLeft, ChevronRight, BrainCircuit, Target, TrendingUp,
  FileText, Sparkles, Mic, FileOutput, Share2, 
  UploadCloud, Radio, CheckCircle2, Headphones, MessageSquare, Video, Globe,
  Volume2, Loader2
} from 'lucide-react';
import { useElevenLabs } from '@/hooks/useElevenLabs';
import { useDeviationData, DeviationRecord } from '@/hooks/useDeviationData';
import useCortexTheme from '@/hooks/useCortexTheme';
import { Sun, Moon } from 'lucide-react';

const COLORS = {
  green: '#30d158',
  red: '#ff3b30',
  orange: '#ff9f0a',
  yellow: '#ffd60a',
  blue: '#0a84ff', 
  bg: '#000000',
  card: 'rgba(28,28,30,0.8)',
};

const iosSpring = { type: "spring" as const, damping: 28, stiffness: 180, duration: 0.4 };

const vibrate = (pattern: number | number[] = 50) => {
  if (typeof navigator !== 'undefined' && navigator.vibrate) {
    navigator.vibrate(pattern);
  }
};

const formatCurrency = (val: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(val);

const getDynamicDateText = (tf: string, offset: number) => {
  const today = new Date(2026, 3, 5); 
  let start = new Date(today);
  let end = new Date(today);

  if (tf === '1D') {
    start.setDate(today.getDate() - offset);
    end = new Date(start);
  } else if (tf === '1W') {
    end.setDate(today.getDate() - (offset * 7));
    start.setDate(end.getDate() - 6);
  } else if (tf === '1M') {
    end.setMonth(today.getMonth() - offset);
    start = new Date(end);
    start.setMonth(start.getMonth() - 1);
  } else if (tf === 'YTD') {
    end.setFullYear(today.getFullYear() - offset);
    start = new Date(end.getFullYear(), 0, 1);
  } else if (tf === '1Y') {
    end.setFullYear(today.getFullYear() - offset);
    start = new Date(end);
    start.setFullYear(start.getFullYear() - 1);
  }

  const format = (d: Date) => {
    const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
  };

  if (tf === '1D') return format(start);
  return `${format(start)} - ${format(end)}`;
};

type MarketClass = 'Crypto' | 'Forex' | 'Indices' | 'Commodities';

interface FeatureAttribution {
  feature: string;
  weight: number; 
}

interface XAIExplanation {
  confidence: number;
  reasoningChain: string[];
  attributions: FeatureAttribution[];
  counterfactual: string;
}

const createMockRecord = (
  id: string, asset: string, marketClass: MarketClass, delta: number, 
  rootCause: DeviationRecord['rootCause'], confidence: number, features: FeatureAttribution[], counterfactual: string
): DeviationRecord => ({
  id, asset, marketClass, 
  plannedPnl: Math.abs(delta) * 5, actualPnl: (Math.abs(delta) * 5) + delta, delta,
  timestamp: new Date().toISOString(), rootCause,
  recurrenceRisk: Math.abs(delta) > 20000 ? 'High' : 'Medium',
  historicalRecurrence: Math.floor(Math.random() * 50) + 10,
  timeToExecution: Math.floor(Math.random() * 200) + 20,
  xai: {
    confidence,
    reasoningChain: [
      `Anomalía detectada en el flujo de ${marketClass} para el activo ${asset}.`,
      `El análisis del orderbook confirma un impacto primario por ${rootCause}.`,
      `El modelo predictivo no logró absorber el shock de micro-estructura a tiempo.`
    ],
    attributions: features,
    counterfactual
  }
});

const INITIAL_DB_SEED: DeviationRecord[] = [
  createMockRecord('DEV-001', 'ETH/USDT', 'Crypto', -24000, 'Slippage', 92, [
    { feature: 'Orderbook Depth Drop', weight: -65 }, { feature: 'Execution Latency', weight: -20 }, { feature: 'Signal Decay', weight: -15 }
  ], "Si la ejecución hubiera ocurrido 50ms antes, el delta negativo se habría reducido en un 88%."),
  createMockRecord('DEV-002', 'BTC/USDT', 'Crypto', -15000, 'Latency', 88, [
    { feature: 'Exchange API Timeout', weight: -80 }, { feature: 'Routing Protocol', weight: -20 }
  ], "Activar el failover a API REST inmediatamente habría salvado el 100% del P&L planeado."),
  createMockRecord('DEV-003', 'EUR/USD', 'Forex', -32000, 'Macro Event', 95, [
    { feature: 'ECB Rate Decision', weight: -75 }, { feature: 'Spread Widening', weight: -25 }
  ], "El motor debió pausar el trading algorítmico 5 minutos antes del anuncio del BCE."),
  createMockRecord('DEV-004', 'GBP/JPY', 'Forex', -8500, 'Spread', 82, [
    { feature: 'Asian Session Illiquidity', weight: -60 }, { feature: 'Broker Spread Markup', weight: -40 }
  ], "Enrutar la orden hacia un Dark Pool alternativo habría reducido el spread en 1.5 pips."),
  createMockRecord('DEV-005', 'NQ100', 'Indices', -45000, 'Slippage', 94, [
    { feature: 'Tech Sector Selloff', weight: -50 }, { feature: 'HFT Front-running', weight: -30 }, { feature: 'Latency', weight: -20 }
  ], "Aumentar la agresividad de la orden límite (Fill-or-Kill) habría evitado el front-running."),
  createMockRecord('DEV-006', 'XAU/USD', 'Commodities', -12000, 'Alpha Decay', 86, [
    { feature: 'Momentum Factor Exhaustion', weight: -70 }, { feature: 'Yield Curve Shift', weight: -30 }
  ], "El modelo de momentum requiere una calibración de decaimiento más rápida para oro físico.")
];

const CircularConfidence = ({ value, size = 48, color = COLORS.green }: { value: number; size?: number, color?: string }) => {
  const radius = size * 0.4;
  const circumference = radius * 2 * Math.PI;
  const offset = circumference - (value / 100) * circumference;
  return (
    <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
      <svg className="transform -rotate-90 w-full h-full">
        <circle cx={size/2} cy={size/2} r={radius} stroke="rgba(255,255,255,0.1)" strokeWidth="4" fill="transparent" />
        <circle cx={size/2} cy={size/2} r={radius} stroke={color} strokeWidth="4" fill="transparent" strokeDasharray={circumference} strokeDashoffset={offset} className="transition-all duration-1000 ease-out" />
      </svg>
      <span className="absolute text-[10px] font-medium text-white/90">{value}%</span>
    </div>
  );
};

const ShapBar = ({ attributions, isPredictive = false }: { attributions: FeatureAttribution[], isPredictive?: boolean }) => (
  <div className="space-y-3 w-full">
    {attributions.map((attr, idx) => (
      <div key={idx} className="flex flex-col gap-1">
        <div className="flex justify-between text-[11px] uppercase tracking-wider">
          <span className="text-white/60">{attr.feature}</span>
          <span className="text-white/90 font-medium">{attr.weight > 0 ? '+' : ''}{attr.weight}%</span>
        </div>
        <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden flex">
          <motion.div initial={{ width: 0 }} animate={{ width: `${Math.abs(attr.weight)}%` }} transition={iosSpring}
            className={`h-full rounded-full ${isPredictive ? (attr.weight < 0 ? 'bg-[#ff9f0a]' : 'bg-[#0a84ff]') : (attr.weight < 0 ? 'bg-[#ff3b30]' : 'bg-[#30d158]')}`} 
          />
        </div>
      </div>
    ))}
  </div>
);

const Badge = ({ children, colorClass }: { children: React.ReactNode, colorClass: string }) => (
  <span className={`px-2.5 py-1 rounded-full text-[10px] font-medium uppercase tracking-widest ${colorClass} bg-opacity-20 border border-current/20 backdrop-blur-md whitespace-nowrap`}>
    {children}
  </span>
);

const ExecutiveIntelligence = ({ topRecord }: { topRecord: DeviationRecord }) => (
  <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={iosSpring}
    className="bg-[#1c1c1e]/80 backdrop-blur-3xl backdrop-saturate-200 rounded-[32px] border border-white/10 p-8 flex flex-col md:flex-row gap-8 items-start relative overflow-hidden"
  >
    <div className="absolute top-0 right-0 w-[500px] h-[500px] bg-[#30d158]/5 blur-[120px] rounded-full pointer-events-none -translate-y-1/2 translate-x-1/3" />
    <div className="flex-1 space-y-4 relative z-10">
      <div className="flex items-center gap-3">
        <Cpu className="w-5 h-5 text-[#30d158]" />
        <h2 className="text-sm font-medium text-white/60 uppercase tracking-widest">Executive AI Synthesis</h2>
      </div>
      <p className="text-xl md:text-2xl font-light text-white/90 leading-relaxed">
        El rendimiento en <span className="text-white font-medium">{topRecord.marketClass}</span> difirió fuertemente.
        La causa principal fue <span className="text-[#ff3b30] font-medium">{topRecord.rootCause} estructural en {topRecord.asset}</span> causando un arrastre de {formatCurrency(topRecord.delta)}. 
        Calibrar el modelo predictivo podría recuperar este alpha de forma inmediata.
      </p>
      <div className="flex items-center gap-4 pt-2">
        <Badge colorClass="text-[#ff9f0a]">Vs Inst. Median: -4.2%</Badge>
        <span className="text-xs text-white/40">Benchmark Sectorial</span>
      </div>
    </div>
    <div className="w-full md:w-80 bg-black/40 backdrop-blur-md rounded-[24px] p-5 border border-white/5 space-y-5 relative z-10 shadow-2xl">
      <div className="flex justify-between items-center">
        <span className="text-xs text-white/60 uppercase tracking-wider">XAI Confidence</span>
        <CircularConfidence value={topRecord.xai.confidence} />
      </div>
      <div className="space-y-2">
        <span className="text-xs text-white/60 uppercase tracking-wider">Root Cause Attributions</span>
        <ShapBar attributions={topRecord.xai.attributions} />
      </div>
    </div>
  </motion.div>
);

const DeltaDashboard = ({ records }: { records: DeviationRecord[] }) => {
  const totalDelta = records.reduce((acc, r) => acc + r.delta, 0);
  const avgSlippage = records.length > 0 ? "4.2 bps" : "0.0 bps"; 
  const WATERFALL_DATA = [
    { name: 'Plan', value: Math.abs(totalDelta)*4, type: 'base' },
    { name: records[0]?.rootCause || 'Anomaly', value: totalDelta * 0.7, type: 'negative' },
    { name: 'Other', value: totalDelta * 0.3, type: 'negative' },
    { name: 'Actual', value: Math.abs(totalDelta)*3, type: 'base' }
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {[
          { title: 'Gross P&L Delta', value: formatCurrency(totalDelta), sub: 'Impacto Acumulado', color: 'text-[#ff3b30]' },
          { title: 'Avg Slippage', value: avgSlippage, sub: 'Historical: 1.8 bps', color: 'text-[#ff9f0a]' },
          { title: 'Anomalías Totales', value: records.length.toString(), sub: 'Eventos críticos', color: 'text-[#ffd60a]' }
        ].map((metric, i) => (
          <motion.div key={i} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ ...iosSpring, delay: i * 0.1 }}
            className="bg-[#1c1c1e]/80 backdrop-blur-3xl backdrop-saturate-200 rounded-[32px] border border-white/10 p-6 flex flex-col justify-between"
          >
            <span className="text-xs text-white/60 uppercase tracking-wider mb-2">{metric.title}</span>
            <span className={`text-3xl font-light ${metric.color} mb-1`}>{metric.value}</span>
            <span className="text-xs text-white/40">{metric.sub}</span>
          </motion.div>
        ))}
      </div>

      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ ...iosSpring, delay: 0.3 }}
        className="bg-[#1c1c1e]/80 backdrop-blur-3xl backdrop-saturate-200 rounded-[32px] border border-white/10 p-6"
      >
        <div className="flex justify-between items-center mb-6">
          <h3 className="text-sm font-medium text-white/60 uppercase tracking-widest">Deviation Waterfall (XAI Annotated)</h3>
        </div>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={WATERFALL_DATA} margin={{ top: 20, right: 0, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
              <XAxis dataKey="name" stroke="rgba(255,255,255,0.4)" fontSize={12} tickLine={false} axisLine={false} />
              <YAxis stroke="rgba(255,255,255,0.4)" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(val) => `$${val/1000}k`} />
              <RechartsTooltip cursor={{ fill: 'rgba(255,255,255,0.02)' }}
                content={({ active, payload }) => {
                  if (active && payload && payload.length) {
                    const rawValue = payload[0]?.value;
                        const numValue = typeof rawValue === 'number' ? rawValue : parseFloat(String(rawValue)) || 0;
                        return (
                          <div className="bg-[#1c1c1e]/90 backdrop-blur-xl border border-white/10 p-3 rounded-2xl shadow-2xl">
                            <p className="text-white/90 text-sm font-medium">{payload[0].payload.name}</p>
                            <p className={`text-xs ${numValue < 0 ? 'text-[#ff3b30]' : 'text-[#30d158]'} mt-1`}>{formatCurrency(numValue)}</p>
                          </div>
                        );
                  }
                  return null;
                }}
              />
              <Bar dataKey="value" radius={[4, 4, 4, 4]}>
                {WATERFALL_DATA.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={entry.type === 'base' ? 'rgba(255,255,255,0.2)' : entry.value < 0 ? COLORS.red : COLORS.green} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </motion.div>
    </div>
  );
};

const OmniXAIModule = ({ topRecord }: { topRecord: DeviationRecord }) => {
  const { speak, isSpeaking, isLoading } = useElevenLabs();
  const [audioProgress, setAudioProgress] = useState(0);
  
  const generateAudioScript = () => {
    return `Al analizar la desviación de ${formatCurrency(Math.abs(topRecord.delta))} en ${topRecord.asset}, el modelo determinó con un ${topRecord.xai.confidence}% de confianza que la causa raíz fue un evento de ${topRecord.rootCause}. El factor dominante fue ${topRecord.xai.attributions[0]?.feature}, forzando ineficiencias en la ejecución. ${topRecord.xai.counterfactual}`;
  };

  const handlePlayAudio = () => {
    if (isSpeaking) return;
    setAudioProgress(0);
    speak(generateAudioScript());
  };

  return (
  <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{...iosSpring, delay: 0.4}}
    className="relative bg-gradient-to-br from-[#1c1c1e] to-black rounded-[32px] border border-white/10 overflow-hidden"
  >
    <div className="absolute -top-32 -right-32 w-96 h-96 bg-[#ff9f0a]/10 blur-[120px] rounded-full pointer-events-none" />
    <div className="p-8 md:p-10 relative z-10 grid md:grid-cols-2 gap-10 items-center">
      <div className="space-y-6">
        <div className="flex items-center gap-2">
          <BrainCircuit className="w-5 h-5 text-[#ff9f0a]" />
          <Badge colorClass="text-[#ff9f0a] bg-black">Premium Deep Analysis</Badge>
        </div>
        <h2 className="text-3xl font-light text-white tracking-tight">XAI Audio Synthesis</h2>
        <p className="text-sm text-white/60 leading-relaxed">
          Nuestra IA explicable desglosa la micro-estructura del mercado {topRecord.marketClass}. Comprende la dinámica que provocó la desviación en {topRecord.asset}, directamente explicada en formato de audio.
        </p>
        <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-full p-2.5 flex items-center gap-4 max-w-sm shadow-xl">
          <button 
            className="w-12 h-12 bg-white text-black rounded-full flex items-center justify-center hover:scale-105 transition-transform disabled:opacity-50"
            onClick={handlePlayAudio}
            disabled={isSpeaking || isLoading}
          >
            {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : isSpeaking ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-1" fill="currentColor" />}
          </button>
          <div className="flex-1 space-y-1.5 pr-4">
            <div className="h-1.5 bg-white/10 rounded-full overflow-hidden flex">
              <motion.div 
                animate={{ width: isSpeaking ? '100%' : '0%' }} 
                transition={{ duration: 180, ease: "linear" }} 
                className="h-full bg-white/80 rounded-full" 
              />
            </div>
            <div className="flex justify-between text-[10px] text-white/40 font-medium uppercase tracking-widest">
              <span>{isSpeaking ? 'Reproduciendo' : isLoading ? 'Generando...' : 'Listo'}</span>
              <span>{isSpeaking ? '-03:12' : '03:12'}</span>
            </div>
          </div>
        </div>
      </div>
      <div className="relative bg-black/40 rounded-[24px] border border-white/5 p-6 h-72 overflow-hidden shadow-inner">
        <div className="space-y-4">
          <p className="text-sm text-white/80 leading-relaxed">
            "Al analizar la desviación de {formatCurrency(Math.abs(topRecord.delta))} en {topRecord.asset}, el modelo determinó con un {topRecord.xai.confidence}% de confianza que la causa raíz fue un evento de {topRecord.rootCause}."
          </p>
          <p className="text-sm text-white/80 leading-relaxed blur-[2px]">
            "El factor dominante fue {topRecord.xai.attributions[0]?.feature}, forzando ineficiencias en la ejecución. Para mitigar futuros eventos, recomendamos..."
          </p>
          <p className="text-sm text-white/80 leading-relaxed blur-sm">
            "...ajustar los parámetros de tolerancia dinámica de forma transversal en el asset class de {topRecord.marketClass}."
          </p>
        </div>
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[#1c1c1e]/90 to-[#1c1c1e] flex flex-col items-center justify-end pb-8">
          <div className="bg-black/80 backdrop-blur-xl border border-[#ff9f0a]/30 rounded-[24px] p-6 text-center max-w-[85%] mx-auto shadow-2xl">
            <Lock className="w-6 h-6 text-[#ff9f0a] mx-auto mb-3" />
            <h4 className="text-sm font-medium text-white/90 mb-1">Desbloquea el Insight Institucional</h4>
            <p className="text-xs text-white/40 mb-4">Accede a la transcripción completa, backtests y simulador de contingencia.</p>
            <button className="w-full bg-[#ff9f0a] text-black text-xs font-medium py-3 rounded-full hover:bg-[#ff9f0a]/90 transition-colors" onClick={() => vibrate(100)}>
              Upgrade (2 Análisis/Mes)
            </button>
          </div>
        </div>
      </div>
    </div>
  </motion.div>
  );
};

const DetectiveModal = ({ record, onClose }: { record: DeviationRecord, onClose: () => void }) => {
  const [cfValue, setCfValue] = useState(50); 
  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => { vibrate(); onClose(); }} />
        <motion.div initial={{ scale: 0.95, opacity: 0, y: 20 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.95, opacity: 0, y: 20 }} transition={iosSpring}
          className="relative w-full max-w-2xl bg-[#1c1c1e] backdrop-blur-3xl backdrop-saturate-200 rounded-[32px] border border-white/10 overflow-hidden shadow-2xl flex flex-col max-h-[90vh]"
        >
          <div className="p-6 border-b border-white/5 flex justify-between items-center bg-white/[0.02]">
            <div>
              <h3 className="text-lg font-medium text-white/90">XAI Trace: {record.asset}</h3>
              <p className="text-xs text-white/40 mt-1">{record.marketClass} • ID: {record.id}</p>
            </div>
            <button onClick={() => { vibrate(); onClose(); }} className="p-2 rounded-full bg-white/5 hover:bg-white/10 transition-colors">
              <X className="w-5 h-5 text-white/60" />
            </button>
          </div>
          <div className="p-6 overflow-y-auto space-y-8 flex-1">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[10px] uppercase tracking-widest text-[#ff3b30]">Delta Negativo</span>
                <p className="text-3xl font-light text-white">{formatCurrency(record.delta)}</p>
              </div>
              <div className="flex flex-col items-end">
                <CircularConfidence value={record.xai.confidence} size={40} />
                <span className="text-[10px] text-white/40 mt-2 uppercase tracking-widest">AI Confidence</span>
              </div>
            </div>
            <div>
              <h4 className="text-xs font-medium text-white/60 uppercase tracking-widest mb-4">Chain of Reasoning</h4>
              <div className="space-y-4">
                {record.xai.reasoningChain.map((step, idx) => (
                  <div key={idx} className="flex gap-4 items-start">
                    <div className="w-5 h-5 rounded-full bg-white/5 border border-white/10 flex items-center justify-center shrink-0 mt-0.5">
                      <span className="text-[10px] text-white/60">{idx + 1}</span>
                    </div>
                    <p className="text-sm text-white/80 leading-relaxed">{step}</p>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <h4 className="text-xs font-medium text-white/60 uppercase tracking-widest mb-4">Feature Attributions</h4>
              <div className="bg-black/30 p-5 rounded-[24px] border border-white/5">
                <ShapBar attributions={record.xai.attributions} />
              </div>
            </div>
            <div>
              <h4 className="text-xs font-medium text-[#ff9f0a] uppercase tracking-widest mb-4 flex items-center gap-2">
                <Activity className="w-4 h-4" /> What-If Simulation
              </h4>
              <div className="bg-[#ff9f0a]/10 p-5 rounded-[24px] border border-[#ff9f0a]/20">
                <p className="text-sm text-[#ff9f0a]/90 italic mb-4">"{record.xai.counterfactual}"</p>
                <div className="space-y-2">
                  <div className="flex justify-between text-xs text-white/60">
                    <span>Ajuste Paramétrico</span><span>{cfValue}%</span>
                  </div>
                  <input type="range" min="0" max="100" value={cfValue} onChange={(e) => setCfValue(Number(e.target.value))} className="w-full accent-[#ff9f0a] bg-white/10 h-1 rounded-lg appearance-none cursor-pointer" />
                  <div className="flex justify-between text-[10px] text-white/40 mt-1">
                    <span>Realidad (0)</span><span>Ideal (100)</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

const DeviationLedger = ({ records }: { records: DeviationRecord[] }) => {
  const [selectedRecord, setSelectedRecord] = useState<DeviationRecord | null>(null);
  return (
    <div className="space-y-4">
      <div className="flex justify-between items-end mb-6">
        <div>
          <h2 className="text-lg font-medium text-white/90">Forensic Ledger</h2>
          <p className="text-sm text-white/40">Análisis forense de todas las clases de activos.</p>
        </div>
      </div>
      <div className="space-y-3">
        {records.length === 0 ? (
          <div className="text-center py-10 text-white/40 text-sm">No hay registros para este mercado.</div>
        ) : records.map((record) => (
          <motion.div key={record.id} whileHover={{ scale: 1.01 }} whileTap={{ scale: 0.99 }} onClick={() => { vibrate(); setSelectedRecord(record); }}
            className="bg-[#1c1c1e]/60 hover:bg-[#1c1c1e]/90 backdrop-blur-2xl rounded-[24px] border border-white/5 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 cursor-pointer transition-colors"
          >
            <div className="flex items-center gap-4">
              <div className={`w-2 h-12 rounded-full ${record.delta < 0 ? 'bg-[#ff3b30]' : 'bg-[#30d158]'} opacity-80`} />
              <div>
                <h4 className="text-white/90 font-medium">{record.asset} <Badge colorClass="text-white/60 ml-2">{record.marketClass}</Badge></h4>
                <p className="text-xs text-white/40 mt-1">{new Date(record.timestamp).toLocaleTimeString()}</p>
              </div>
            </div>
            <div className="flex items-center gap-6 md:gap-12">
              <div>
                <span className="block text-[10px] text-white/40 uppercase mb-1">Delta</span>
                <span className={`text-sm font-medium ${record.delta < 0 ? 'text-[#ff3b30]' : 'text-[#30d158]'}`}>{formatCurrency(record.delta)}</span>
              </div>
              <div className="hidden md:block">
                <span className="block text-[10px] text-white/40 uppercase mb-1">Root Cause</span>
                <Badge colorClass="text-[#ff9f0a]">{record.rootCause}</Badge>
              </div>
              <ChevronDown className="w-5 h-5 text-white/20 -rotate-90" />
            </div>
          </motion.div>
        ))}
      </div>
      {selectedRecord && <DetectiveModal record={selectedRecord} onClose={() => setSelectedRecord(null)} />}
    </div>
  );
};

const PredictiveIntelligence = ({ topRecord }: { topRecord: DeviationRecord }) => (
  <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={iosSpring}
    className="bg-gradient-to-br from-[#1c1c1e] to-[#0a192f]/40 backdrop-blur-3xl backdrop-saturate-200 rounded-[32px] border border-[#0a84ff]/20 p-8 flex flex-col md:flex-row gap-8 items-start relative overflow-hidden"
  >
    <div className="absolute top-0 right-0 w-[500px] h-[500px] bg-[#0a84ff]/10 blur-[120px] rounded-full pointer-events-none -translate-y-1/2 translate-x-1/3" />
    <div className="flex-1 space-y-4 relative z-10">
      <div className="flex items-center gap-3">
        <Target className="w-5 h-5 text-[#0a84ff]" />
        <h2 className="text-sm font-medium text-[#0a84ff]/80 uppercase tracking-widest">Predictive AI Synthesis</h2>
        <Badge colorClass="text-black bg-[#0a84ff]">SIMULACIÓN FUTURA</Badge>
      </div>
      <p className="text-xl md:text-2xl font-light text-white/90 leading-relaxed">
        El modelo anticipa alta volatilidad en <span className="text-white font-medium">{topRecord.marketClass} ({topRecord.asset})</span>. Sugerimos pre-ajustar algoritmos para mitigar un posible impacto proyectado de <span className="text-[#ff9f0a] font-medium">{formatCurrency(topRecord.delta * 0.4)}</span>.
      </p>
      <div className="flex items-center gap-4 pt-2">
        <Badge colorClass="text-[#30d158]">Prob. de Éxito: 88.4%</Badge>
        <span className="text-xs text-white/40">Monte-Carlo (10k iteraciones)</span>
      </div>
    </div>
    <div className="w-full md:w-80 bg-black/40 backdrop-blur-md rounded-[24px] p-5 border border-[#0a84ff]/20 space-y-5 relative z-10 shadow-2xl">
      <div className="flex justify-between items-center">
        <span className="text-xs text-white/60 uppercase tracking-wider">Forecast Confidence</span>
        <CircularConfidence value={85} color={COLORS.blue} />
      </div>
      <div className="space-y-2">
        <span className="text-xs text-white/60 uppercase tracking-wider">Expected Risk Factors</span>
        <ShapBar isPredictive attributions={[
          { feature: `Macro Event Impact`, weight: -55 },
          { feature: 'Liquidity Gap', weight: -30 },
          { feature: 'Alpha Decay Smoothing', weight: +15 }
        ]} />
      </div>
    </div>
  </motion.div>
);

const PredictiveDashboard = () => {
  const PREDICTIVE_WATERFALL_DATA = [
    { name: 'Target Plan', value: 180000, type: 'base' },
    { name: 'Est. Slippage', value: -8500, type: 'negative_pred' },
    { name: 'Est. Spread', value: -3200, type: 'negative_pred' },
    { name: 'Expected Close', value: 168300, type: 'base_pred' }
  ];
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {[
          { title: 'Planeación P&L', value: '$180,000', sub: 'Target Institucional', color: 'text-white' },
          { title: 'Cierre Esperado (P90)', value: '$168,300', sub: 'Proyección Base: -6.5%', color: 'text-[#0a84ff]' },
          { title: 'Slippage Expuesto', value: '1.2 bps', sub: 'Sugerencia Pre-Ajuste', color: 'text-[#ff9f0a]' }
        ].map((metric, i) => (
          <motion.div key={i} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ ...iosSpring, delay: i * 0.1 }}
            className="bg-[#1c1c1e]/80 backdrop-blur-3xl backdrop-saturate-200 rounded-[32px] border border-white/10 p-6 flex flex-col justify-between"
          >
            <span className="text-xs text-white/60 uppercase tracking-wider mb-2">{metric.title}</span>
            <span className={`text-3xl font-light ${metric.color} mb-1`}>{metric.value}</span>
            <span className="text-xs text-white/40">{metric.sub}</span>
          </motion.div>
        ))}
      </div>
      <div className="grid md:grid-cols-2 gap-6">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ ...iosSpring, delay: 0.3 }}
          className="bg-[#1c1c1e]/80 backdrop-blur-3xl backdrop-saturate-200 rounded-[32px] border border-white/10 p-6"
        >
          <div className="flex justify-between items-center mb-6">
            <h3 className="text-sm font-medium text-white/60 uppercase tracking-widest">Expected Deviation (XAI)</h3>
          </div>
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={PREDICTIVE_WATERFALL_DATA} margin={{ top: 20, right: 0, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                <XAxis dataKey="name" stroke="rgba(255,255,255,0.4)" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke="rgba(255,255,255,0.4)" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(val) => `$${val/1000}k`} />
                <Bar dataKey="value" radius={[4, 4, 4, 4]}>
                  {PREDICTIVE_WATERFALL_DATA.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.type === 'base' ? 'rgba(255,255,255,0.2)' : entry.type === 'base_pred' ? COLORS.blue : COLORS.orange} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </motion.div>
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ ...iosSpring, delay: 0.4 }}
          className="bg-[#1c1c1e]/80 backdrop-blur-3xl backdrop-saturate-200 rounded-[32px] border border-white/10 p-6"
        >
          <div className="flex justify-between items-center mb-6">
            <h3 className="text-sm font-medium text-white/60 uppercase tracking-widest">Probability Distribution</h3>
            <Badge colorClass="text-[#0a84ff]">Monte-Carlo</Badge>
          </div>
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={[
                { name: 'P10', prob: 5 }, { name: 'P25', prob: 15 }, { name: 'P50', prob: 35 },
                { name: 'P75', prob: 25 }, { name: 'P90', prob: 15 }, { name: 'P95', prob: 5 }
              ]} margin={{ top: 10, right: 0, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorProb" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={COLORS.blue} stopOpacity={0.3}/>
                    <stop offset="95%" stopColor={COLORS.blue} stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                <XAxis dataKey="name" stroke="rgba(255,255,255,0.4)" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke="rgba(255,255,255,0.4)" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(val) => `${val}%`} />
                <Area type="monotone" dataKey="prob" stroke={COLORS.blue} fillOpacity={1} fill="url(#colorProb)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </motion.div>
      </div>
    </div>
  );
};

const PredictiveOmniXAIModule = ({ topRecord }: { topRecord: DeviationRecord }) => {
  const { speak, isSpeaking, isLoading } = useElevenLabs();
  
  const generatePredictiveScript = () => {
    return `Proyección para ${topRecord.asset}. El modelo anticipa alta volatilidad en ${topRecord.marketClass}. Sugerimos pre-ajustar algoritmos para mitigar un posible impacto proyectado de ${formatCurrency(topRecord.delta * 0.4)}. Probabilidad de éxito estimada en 88.4%.`;
  };

  const handlePlayAudio = () => {
    if (isSpeaking) return;
    speak(generatePredictiveScript());
  };

  return (
  <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{...iosSpring, delay: 0.5}}
    className="relative bg-gradient-to-br from-[#1c1c1e] to-[#0a192f]/40 backdrop-blur-3xl rounded-[32px] border border-[#0a84ff]/20 overflow-hidden"
  >
    <div className="absolute -top-32 -right-32 w-96 h-96 bg-[#0a84ff]/10 blur-[120px] rounded-full pointer-events-none" />
    <div className="p-8 md:p-10 relative z-10 grid md:grid-cols-2 gap-10 items-center">
      <div className="space-y-6">
        <div className="flex items-center gap-2">
          <BrainCircuit className="w-5 h-5 text-[#0a84ff]" />
          <Badge colorClass="text-black bg-[#0a84ff]">Future Briefing</Badge>
        </div>
        <h2 className="text-3xl font-light text-white tracking-tight">Predictive Audio Synthesis</h2>
        <p className="text-sm text-white/60 leading-relaxed">
          Escucha el briefing estratégico de nuestra IA explicable sobre las condiciones del mercado {topRecord.marketClass} para la próxima semana.
        </p>
        <div className="bg-white/5 backdrop-blur-xl border border-[#0a84ff]/20 rounded-full p-2.5 flex items-center gap-4 max-w-sm shadow-xl">
          <button 
            className="w-12 h-12 bg-[#0a84ff] text-white rounded-full flex items-center justify-center hover:scale-105 transition-transform disabled:opacity-50"
            onClick={handlePlayAudio}
            disabled={isSpeaking || isLoading}
          >
            {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : isSpeaking ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-1" fill="currentColor" />}
          </button>
          <div className="flex-1 space-y-1.5 pr-4">
            <div className="h-1.5 bg-white/10 rounded-full overflow-hidden flex">
              <motion.div 
                animate={{ width: isSpeaking ? '100%' : '0%' }} 
                transition={{ duration: 165, ease: "linear" }} 
                className="h-full bg-[#0a84ff]/80 rounded-full" 
              />
            </div>
            <div className="flex justify-between text-[10px] text-white/40 font-medium uppercase tracking-widest">
              <span>{isSpeaking ? 'Simulando' : isLoading ? 'Generando...' : 'Listo'}</span>
              <span>{isSpeaking ? '-02:45' : '02:45'}</span>
            </div>
          </div>
        </div>
      </div>
      <div className="relative bg-black/40 rounded-[24px] border border-[#0a84ff]/20 p-6 h-72 overflow-hidden shadow-inner">
        <div className="space-y-4">
          <p className="text-sm text-white/80 leading-relaxed">
            "Al simular el activo {topRecord.asset}, el modelo proyecta una desviación potencial con un 85% de confianza predictiva."
          </p>
          <p className="text-sm text-white/80 leading-relaxed blur-[2px]">
            "El riesgo principal recae en eventos macro y spreads. Como plan de contingencia..."
          </p>
          <p className="text-sm text-white/80 leading-relaxed blur-sm">
            "...recomendamos aplicar el pre-ajuste de tolerancia de slippage dinámico."
          </p>
        </div>
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[#0a192f]/90 to-[#0a192f] flex flex-col items-center justify-end pb-8">
          <div className="bg-black/80 backdrop-blur-xl border border-[#0a84ff]/30 rounded-[24px] p-6 text-center max-w-[85%] mx-auto shadow-2xl">
            <Lock className="w-6 h-6 text-[#0a84ff] mx-auto mb-3" />
            <h4 className="text-sm font-medium text-white/90 mb-1">Desbloquea el Briefing Futuro</h4>
            <p className="text-xs text-white/40 mb-4">Accede a la simulación completa.</p>
            <button className="w-full bg-[#0a84ff] text-white text-xs font-medium py-3 rounded-full hover:bg-[#0a84ff]/90 transition-colors" onClick={() => vibrate(100)}>
              Upgrade (2 Simulaciones/Mes)
            </button>
          </div>
        </div>
      </div>
    </div>
  </motion.div>
  );
};

const DeepResearchStudio = ({ isPredictive, timeframeText, topRecord }: { isPredictive: boolean, timeframeText: string, topRecord: DeviationRecord }) => {
  const [isGenerating, setIsGenerating] = useState(false);
  const [researchData, setResearchData] = useState<any>(null);
  const colorBase = isPredictive ? 'text-[#0a84ff]' : 'text-[#30d158]';
  const bgBase = isPredictive ? 'bg-[#0a84ff]/10' : 'bg-[#30d158]/10';
  const borderBase = isPredictive ? 'border-[#0a84ff]/20' : 'border-[#30d158]/20';
  const glowClass = isPredictive ? 'bg-[#0a84ff]/5' : 'bg-[#30d158]/5';

  const API_BASE = import.meta.env.VITE_API_URL || 'http://158.180.47.254:3001';

  const handleGenerate = async () => { 
    vibrate(30); 
    setIsGenerating(true);
    
    try {
      const endpoint = isPredictive 
        ? `${API_BASE}/api/xai/generate-forecast`
        : `${API_BASE}/api/xai/analyze-deviation`;
      
      const payload = isPredictive
        ? { asset: topRecord.asset, marketClass: topRecord.marketClass, timeframe: timeframeText }
        : { 
            asset: topRecord.asset, 
            marketClass: topRecord.marketClass, 
            delta: topRecord.delta,
            rootCause: topRecord.rootCause,
            timeToExecution: topRecord.timeToExecution,
            historicalRecurrence: topRecord.historicalRecurrence
          };
      
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      
      const data = await response.json();
      
      if (data.success && data.analysis) {
        setResearchData(data.analysis);
        console.log('[XAI RESEARCH] ✓ Análisis de Groq recibido');
      } else if (data.success && data.forecast) {
        setResearchData(data.forecast);
        console.log('[XAI FORECAST] ✓ Pronóstico de Groq recibido');
      }
    } catch (error) {
      console.error('[XAI RESEARCH ERROR]', error);
    } finally {
      setIsGenerating(false); 
      vibrate([30, 50, 30]);
    }
  };

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={iosSpring} className="space-y-6">
      <div className="bg-[#1c1c1e]/80 backdrop-blur-3xl rounded-[32px] border border-white/10 p-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <FileText className={`w-5 h-5 ${colorBase}`} />
              <h2 className="text-xl font-medium text-white/90">Deep Research Studio ({topRecord.marketClass})</h2>
              {isPredictive && <Badge colorClass="text-black bg-[#0a84ff]">Predicción</Badge>}
            </div>
            <p className="text-sm text-white/40">Motor de síntesis documental neuronal para el activo <span className="text-white/80">{topRecord.asset}</span>.</p>
          </div>
          <button onClick={handleGenerate} disabled={isGenerating} className={`flex items-center justify-center gap-2 px-6 py-3 rounded-full border transition-all duration-300 font-medium text-sm ${isGenerating ? 'bg-white/5 border-white/10 text-white/40 cursor-not-allowed' : `${bgBase} ${colorBase} ${borderBase} hover:bg-opacity-20`}`}>
            {isGenerating ? <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1, ease: "linear" }}><Activity className="w-4 h-4" /></motion.div> : <Sparkles className="w-4 h-4" />}
            {isGenerating ? 'Sintetizando...' : 'Regenerar Script'}
          </button>
        </div>
      </div>
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 bg-[#1c1c1e]/60 backdrop-blur-xl rounded-[32px] border border-white/5 p-6 space-y-6 h-fit">
           <div>
             <h3 className="text-xs font-medium text-white/60 uppercase tracking-widest mb-4 flex items-center gap-2"><Cpu className="w-4 h-4" /> Raw Data Ingestion</h3>
             <ul className="space-y-3 text-sm">
               <li className="flex justify-between border-b border-white/5 pb-2"><span className="text-white/40">Activo Analizado</span><span className="text-white/80 font-medium">{topRecord.asset}</span></li>
               <li className="flex justify-between border-b border-white/5 pb-2"><span className="text-white/40">Causa Raíz</span><span className="text-white/80">{topRecord.rootCause}</span></li>
               <li className="flex justify-between border-b border-white/5 pb-2"><span className="text-white/40">Confianza del Modelo</span><span className={`${colorBase} font-medium`}>{topRecord.xai.confidence}%</span></li>
               <li className="flex justify-between border-b border-white/5 pb-2"><span className="text-white/40">Puntos Analizados</span><span className="text-white/80">14,204</span></li>
               <li className="flex justify-between border-b border-white/5 pb-2"><span className="text-white/40">Simulaciones (MC)</span><span className="text-white/80">10,000 iter.</span></li>
               <li className="flex justify-between pb-2"><span className="text-white/40">Latencia Promedio</span><span className="text-white/80">{topRecord.timeToExecution} ms</span></li>
             </ul>
           </div>
           <div className="bg-black/30 rounded-[20px] p-4 border border-white/5">
             <h4 className="text-xs font-medium text-white/40 mb-2">Podcast Output Config</h4>
             <div className="flex items-center gap-3">
               <div className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center">
                 <Mic className="w-4 h-4 text-white/60" />
               </div>
               <div>
                 <p className="text-sm text-white/80">Voz: Nova (Ejecutiva Institucional)</p>
                 <p className="text-[10px] text-white/40">Duración Est: ~3 min • Auto-Sync a CMS</p>
               </div>
             </div>
           </div>
        </div>
        <div className={`lg:col-span-8 bg-[#1c1c1e] backdrop-blur-3xl rounded-[32px] border ${borderBase} p-8 md:p-12 relative overflow-hidden transition-all duration-500`}>
          <div className={`absolute -top-32 -right-32 w-96 h-96 ${glowClass} blur-[120px] rounded-full pointer-events-none`} />
          <div className="flex justify-between items-start mb-8 border-b border-white/10 pb-6 relative z-10">
            <div>
              <h1 className="text-2xl font-light text-white tracking-tight">{isPredictive ? 'Forecast & Contingency Plan' : 'Forensic Root-Cause Analysis'}</h1>
              <p className="text-sm text-white/40 mt-1">Generado automáticamente por XAI Cortex • {timeframeText}</p>
            </div>
            <div className="flex gap-2"><button className="p-2 rounded-full bg-white/5 hover:bg-white/10 transition-colors"><FileOutput className="w-4 h-4 text-white/60" /></button></div>
          </div>
          <motion.div animate={{ opacity: isGenerating ? 0.3 : 1, filter: isGenerating ? 'blur(4px)' : 'blur(0px)' }} className="space-y-8 relative z-10 font-serif text-white/80 leading-relaxed text-sm md:text-base">
            
            <div>
              <p className={`text-lg font-sans font-medium ${colorBase} mb-3 flex items-center gap-2`}>
                <span className="w-6 h-6 rounded-full bg-current/10 flex items-center justify-center text-xs">1</span> 
                {isPredictive ? 'Proyección Estocástica y Varianza' : 'Resumen Ejecutivo y Contexto'}
              </p>
              <p>
                {isPredictive 
                  ? `Evaluando el entorno futuro para el activo ${topRecord.asset} (${topRecord.marketClass}) durante el periodo ${timeframeText}, el modelo de riesgo proyecta una ineficiencia latente categorizada como ${topRecord.rootCause}. La simulación de Monte-Carlo (10,000 iteraciones) sugiere un impacto probabilístico que podría afectar el P&L en aproximadamente ${formatCurrency(Math.abs(topRecord.delta) * 0.45)} si no se toman medidas preventivas.`
                  : `El motor de inteligencia ha procesado el dataset histórico completo para el activo ${topRecord.asset} (${topRecord.marketClass}) durante el periodo ${timeframeText}. Se ha detectado una desviación bruta de ${formatCurrency(topRecord.delta)} frente a la curva de P&L planificada. Esta anomalía ha sido atribuida primariamente a ineficiencias críticas de tipo ${topRecord.rootCause}.`
                }
              </p>
            </div>

            <div>
              <p className={`text-lg font-sans font-medium ${colorBase} mb-3 flex items-center gap-2`}>
                <span className="w-6 h-6 rounded-full bg-current/10 flex items-center justify-center text-xs">2</span> 
                Análisis de Micro-Estructura (Reasoning Chain)
              </p>
              <p className="mb-3">El trazado neuronal auditable revela la siguiente secuencia de eventos en el mercado:</p>
              <ul className="space-y-2 pl-4 font-sans text-sm">
                {topRecord.xai.reasoningChain.map((step, i) => (
                  <li key={i} className="flex gap-3 items-start">
                    <div className="w-1.5 h-1.5 rounded-full bg-white/40 mt-2 shrink-0" />
                    <span className="text-white/70">{step}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <p className={`text-lg font-sans font-medium ${colorBase} mb-3 flex items-center gap-2`}>
                <span className="w-6 h-6 rounded-full bg-current/10 flex items-center justify-center text-xs">3</span> 
                Desglose de Atribución de Riesgo (SHAP Values)
              </p>
              <p className="mb-4">La descomposición matemática del error algorítmico asigna los siguientes pesos a cada vector de riesgo detectado:</p>
              <div className="grid gap-3 font-sans">
                {topRecord.xai.attributions.map((attr, i) => (
                  <div key={i} className="flex items-center justify-between bg-white/5 border border-white/5 rounded-xl p-3">
                    <span className="text-white/80 font-medium text-sm">{attr.feature}</span>
                    <Badge colorClass={attr.weight < 0 ? (isPredictive ? 'text-[#ff9f0a]' : 'text-[#ff3b30]') : 'text-[#30d158]'}>
                      Impacto: {attr.weight}%
                    </Badge>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <p className={`text-lg font-sans font-medium ${colorBase} mb-3 flex items-center gap-2`}>
                <span className="w-6 h-6 rounded-full bg-current/10 flex items-center justify-center text-xs">4</span> 
                {isPredictive ? 'Directiva de Mitigación Algorítmica' : 'Contrafactual (What-If Analysis)'}
              </p>
              <div className={`bg-${isPredictive ? '[#0a84ff]' : '[#30d158]'}/10 border-l-4 border-${isPredictive ? '[#0a84ff]' : '[#30d158]'} p-5 rounded-r-2xl text-sm font-sans italic text-white/90 shadow-inner`}>
                "{topRecord.xai.counterfactual}"
              </div>
            </div>

          </motion.div>
        </div>
      </div>
    </motion.div>
  );
}

const PodcastCMSModule = ({ isPredictive, timeframeText, topRecord }: { isPredictive: boolean, timeframeText: string, topRecord: DeviationRecord }) => {
  const [isPublishing, setIsPublishing] = useState(false);
  const [published, setPublished] = useState(false);
  const [platforms, setPlatforms] = useState({ spotify: true, apple: true, tiktok: false, reddit: false });

  const colorBase = isPredictive ? 'text-[#0a84ff]' : 'text-[#30d158]';
  const bgBase = isPredictive ? 'bg-[#0a84ff]' : 'bg-[#30d158]';
  const gradientBase = isPredictive ? 'from-[#0a84ff]/40 to-[#1c1c1e]' : 'from-[#30d158]/40 to-[#1c1c1e]';

  const defaultTitle = isPredictive ? `Proyección Quant ${topRecord.marketClass}: Riesgo en ${topRecord.asset}` : `Análisis Forense ${topRecord.marketClass}: Anomalía en ${topRecord.asset}`;
   
  const API_BASE = import.meta.env.VITE_API_URL || 'http://158.180.47.254:3001';

  const handlePublish = async () => {
    vibrate(40); 
    setIsPublishing(true); 
    
    try {
      const response = await fetch(`${API_BASE}/api/xai/generate-podcast-script`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          analysis: {
            asset: topRecord.asset,
            marketClass: topRecord.marketClass,
            delta: topRecord.delta,
            rootCause: topRecord.rootCause,
            confidence: topRecord.xai.confidence,
            counterfactual: topRecord.xai.counterfactual
          },
          isPredictive
        })
      });
      
      const data = await response.json();
      
      if (data.success && data.script) {
        console.log('[XAI PODCAST] ✓ Script de podcast generado por Groq');
        setPublished(true); 
        vibrate([30, 50, 30, 50]); 
        setTimeout(() => setPublished(false), 4000);
      }
    } catch (error) {
      console.error('[XAI PODCAST ERROR]', error);
    } finally {
      setIsPublishing(false);
    }
  };
  const togglePlatform = (key: keyof typeof platforms) => { vibrate(20); setPlatforms(prev => ({ ...prev, [key]: !prev[key] })); };

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={iosSpring} className="space-y-6">
      <div className="bg-[#1c1c1e]/80 backdrop-blur-3xl rounded-[32px] border border-white/10 p-8 flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
        <div>
          <div className="flex items-center gap-2 mb-2">
            <Share2 className={`w-5 h-5 ${colorBase}`} />
            <h2 className="text-xl font-medium text-white/90">XAI Media Engine (CMS)</h2>
          </div>
          <p className="text-sm text-white/40">Empaqueta y distribuye el Deep Research de {topRecord.marketClass} en formato Podcast para stakeholders y redes.</p>
        </div>
      </div>
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-[#1c1c1e]/60 backdrop-blur-xl rounded-[32px] border border-white/5 p-6 md:p-8 flex flex-col items-center justify-center space-y-6">
          <div className={`w-full aspect-square max-w-sm rounded-[32px] bg-gradient-to-br ${gradientBase} border border-white/10 p-6 flex flex-col justify-between relative overflow-hidden shadow-2xl`}>
            <div className="absolute inset-0 opacity-20 mix-blend-overlay" style={{ backgroundImage: 'url("data:image/svg+xml,%3Csvg viewBox=%220 0 200 200%22 xmlns=%22http://www.w3.org/2000/svg%22%3E%3Cfilter id=%22noiseFilter%22%3E%3CfeTurbulence type=%22fractalNoise%22 baseFrequency=%220.65%22 numOctaves=%223%22 stitchTiles=%22stitch%22/%3E%3C/filter%3E%3Crect width=%22100%25%22 height=%22100%25%22 filter=%22url(%23noiseFilter)%22/%3E%3C/svg%3E")' }}></div>
            <div className="relative z-10 flex justify-between items-start w-full">
              <Badge colorClass="bg-black/50 text-white backdrop-blur-md">EtherAI Quant</Badge>
              <Radio className="w-6 h-6 text-white/80" />
            </div>
            <div className="relative z-10 text-center space-y-2 mt-auto">
              <h3 className="text-2xl font-light text-white leading-tight shadow-black drop-shadow-md">{defaultTitle}</h3>
              <p className="text-xs text-white/80 font-medium tracking-widest uppercase shadow-black drop-shadow-md">{timeframeText}</p>
            </div>
          </div>
        </div>
        <div className="lg:col-span-7 bg-[#1c1c1e]/60 backdrop-blur-xl rounded-[32px] border border-white/5 p-6 md:p-8 space-y-8">
          <div className="space-y-4">
            <h3 className="text-xs font-medium text-white/60 uppercase tracking-widest">Metadata de Episodio</h3>
            <div className="space-y-3">
              <div>
                <label className="text-[10px] text-white/40 uppercase pl-3 mb-1 block">Título del Episodio</label>
                <input type="text" defaultValue={defaultTitle} className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 text-sm text-white/90 focus:outline-none focus:border-white/30 transition-colors" />
              </div>
              <div>
                <label className="text-[10px] text-white/40 uppercase pl-3 mb-1 block">Descripción (Auto-generada desde Research Studio)</label>
                <textarea rows={4} defaultValue={`Análisis detallado sobre ineficiencias causadas por ${topRecord.rootCause} en el activo ${topRecord.asset}.`} className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 text-sm text-white/90 focus:outline-none focus:border-white/30 transition-colors resize-none" />
              </div>
            </div>
          </div>
          <div className="space-y-4">
            <h3 className="text-xs font-medium text-white/60 uppercase tracking-widest">Canales de Distribución</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { id: 'spotify', name: 'Spotify / Apple', icon: Headphones, active: platforms.spotify },
                { id: 'apple', name: 'Internal RSS', icon: Radio, active: platforms.apple },
                { id: 'tiktok', name: 'TikTok (Clips)', icon: Video, active: platforms.tiktok },
                { id: 'reddit', name: 'Reddit (Quant)', icon: MessageSquare, active: platforms.reddit },
              ].map((plat) => (
                <button key={plat.id} onClick={() => togglePlatform(plat.id as keyof typeof platforms)}
                  className={`flex flex-col items-center justify-center gap-2 p-4 rounded-[24px] border transition-all duration-300 ${plat.active ? `bg-${bgBase}/10 border-${bgBase}/30 ${colorBase}` : 'bg-white/5 border-white/10 text-white/40 hover:bg-white/10'}`}
                >
                  <plat.icon className="w-6 h-6" />
                  <span className="text-[10px] font-medium">{plat.name}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="pt-4 border-t border-white/10">
            <button onClick={handlePublish} disabled={isPublishing || published}
              className={`w-full relative overflow-hidden flex items-center justify-center gap-2 py-4 rounded-full font-medium text-sm transition-all duration-500 ${published ? 'bg-[#30d158] text-black' : isPublishing ? 'bg-white/10 text-white/60 cursor-wait' : `${bgBase} text-black hover:opacity-90 shadow-[0_0_20px_rgba(255,255,255,0.1)]`}`}
            >
              <AnimatePresence mode="wait">
                {published ? (
                  <motion.div key="success" initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="flex items-center gap-2"><CheckCircle2 className="w-5 h-5" /> Distribuido Exitosamente</motion.div>
                ) : isPublishing ? (
                  <motion.div key="publishing" className="flex items-center gap-2"><motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1, ease: "linear" }}><Activity className="w-5 h-5" /></motion.div>Procesando Transcodificación...</motion.div>
                ) : (
                  <motion.div key="idle" className="flex items-center gap-2"><Share2 className="w-5 h-5" /> Publicar Podcast</motion.div>
                )}
              </AnimatePresence>
            </button>
          </div>
        </div>
      </div>
    </motion.div>
  );
};

const SimulatorModal = ({ onClose }: { onClose: () => void }) => {
  const [slippageParam, setSlippageParam] = useState(0.8);
  const [isApplying, setIsApplying] = useState(false);
  const [applied, setApplied] = useState(false);
  const projectedRecovery = 24000 * (slippageParam / 1.0); 
   
  const API_BASE = import.meta.env.VITE_API_URL || 'http://158.180.47.254:3001';

  const handleApplyChanges = async () => {
    setIsApplying(true);
    try {
      const response = await fetch(`${API_BASE}/api/system/update-risk`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          dynamicSlippageTolerance: slippageParam,
          timestamp: new Date().toISOString()
        })
      });
      
      const data = await response.json();
      
      if (data.success) {
        console.log('[XAI RISK ENGINE] ✓ Parámetros actualizados');
        setApplied(true);
        setTimeout(() => {
          setApplied(false);
          onClose();
        }, 1500);
      }
    } catch (error) {
      console.error('[XAI RISK ENGINE ERROR]', error);
      onClose();
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-black/80 backdrop-blur-md" onClick={() => { vibrate(); onClose(); }} />
        <motion.div initial={{ scale: 0.95, opacity: 0, y: 20 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.95, opacity: 0, y: 20 }} transition={iosSpring}
          className="relative w-full max-w-3xl bg-[#1c1c1e] backdrop-blur-3xl backdrop-saturate-200 rounded-[32px] border border-white/10 overflow-hidden shadow-2xl flex flex-col max-h-[90vh]"
        >
          <div className="p-6 border-b border-white/5 flex justify-between items-center">
            <div>
              <h3 className="text-lg font-medium text-white/90">Autonomous Risk Engine Sync</h3>
              <p className="text-xs text-[#30d158] mt-1 flex items-center gap-1"><Check className="w-3 h-3"/> Probabilistic XAI Simulator Active</p>
            </div>
            <button onClick={() => { vibrate(); onClose(); }} className="p-2 rounded-full bg-white/5 hover:bg-white/10"><X className="w-5 h-5 text-white/60" /></button>
          </div>
          <div className="p-6 overflow-y-auto space-y-8">
            <div className="grid md:grid-cols-2 gap-8">
              <div className="space-y-6">
                <h4 className="text-xs font-medium text-white/60 uppercase tracking-widest">Parámetros de Corrección IA</h4>
                <div className="space-y-4 bg-white/5 p-5 rounded-[24px] border border-white/5">
                  <div>
                    <div className="flex justify-between text-sm mb-2"><span className="text-white/80">Dynamic Tolerance</span><span className="text-[#30d158] font-medium">{slippageParam.toFixed(2)} bps</span></div>
                    <input type="range" min="0.1" max="2.0" step="0.1" value={slippageParam} onChange={(e) => setSlippageParam(Number(e.target.value))} className="w-full accent-[#30d158] bg-white/10 h-1.5 rounded-lg appearance-none cursor-pointer" />
                  </div>
                </div>
              </div>
              <div className="space-y-6">
                <h4 className="text-xs font-medium text-white/60 uppercase tracking-widest">Impacto Proyectado</h4>
                <div className="grid grid-cols-2 gap-4">
                  <div className="bg-black/40 p-4 rounded-[20px] border border-white/5">
                    <span className="text-[10px] text-white/40 uppercase block mb-1">Alpha Recovery</span>
                    <span className="text-xl text-[#30d158] font-light">+{formatCurrency(projectedRecovery)}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div className="p-6 border-t border-white/5 bg-black/20 flex justify-end gap-3">
            <button onClick={() => onClose()} className="px-6 py-3 rounded-full text-sm font-medium text-white/60 hover:bg-white/5">Cancelar</button>
            <button 
              onClick={handleApplyChanges} 
              disabled={isApplying || applied}
              className={`px-6 py-3 rounded-full text-sm font-medium transition-all ${applied ? 'bg-[#30d158] text-black' : 'bg-[#30d158] text-black hover:bg-[#30d158]/90'}`}
            >
              {applied ? '✓ Aplicado' : isApplying ? 'Aplicando...' : 'Aplicar Cambios al Motor'}
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

export default function CortexXAIView() {
  const [activeTab, setActiveTab] = useState<'overview' | 'ledger' | 'research' | 'cms'>('overview');
  const [timeframe, setTimeframe] = useState<'1D' | '1W' | '1M' | 'YTD' | '1Y'>('1W');
  const [timeOffset, setTimeOffset] = useState(0); 
  const [activeMarket, setActiveMarket] = useState<MarketClass | 'Todos'>('Todos');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showSimulator, setShowSimulator] = useState(false);
  
  const { records, loading, error, refetch } = useDeviationData({ autoRefresh: true, useWebSocket: true });
  const { theme, toggleTheme, isDark } = useCortexTheme();

  const isPredictive = timeOffset < 0;
  const currentDatesText = getDynamicDateText(timeframe, timeOffset);

  const filteredRecords = useMemo(() => {
    const sanitized = (records || []).map((r: any) => ({
      ...r,
      xai: r.xai || {
        confidence: r.xai?.confidence || 0,
        reasoningChain: r.xai?.reasoningChain || ['Sin análisis'],
        attributions: r.xai?.attributions || [],
        counterfactual: r.xai?.counterfactual || 'Sin análisis contrafactual'
      }
    }));
    if (activeMarket === 'Todos') return sanitized;
    return sanitized.filter((r: any) => r.marketClass === activeMarket);
  }, [records, activeMarket]);

  const defaultRecord: DeviationRecord = {
    id: 'EMPTY',
    asset: 'N/A',
    marketClass: 'Crypto',
    plannedPnl: 0,
    actualPnl: 0,
    delta: 0,
    timestamp: new Date().toISOString(),
    rootCause: 'Slippage',
    recurrenceRisk: 'Low',
    historicalRecurrence: 0,
    timeToExecution: 0,
    xai: {
      confidence: 0,
      reasoningChain: ['Sin datos disponibles'],
      attributions: [],
      counterfactual: 'No hay datos de desviaciones.'
    }
  };

  const sanitizeRecord = (record: any): DeviationRecord => {
    if (!record) return defaultRecord;
    return {
      ...record,
      xai: record.xai || {
        confidence: record.xai?.confidence || 0,
        reasoningChain: record.xai?.reasoningChain || ['Sin análisis disponible'],
        attributions: record.xai?.attributions || [],
        counterfactual: record.xai?.counterfactual || 'No hay análisis contrafactual.'
      }
    };
  };

  const topRecord = useMemo(() => {
    if (!filteredRecords || filteredRecords.length === 0) {
      return defaultRecord;
    }
    const record = filteredRecords.reduce((prev, current) => 
      (prev.delta < current.delta) ? prev : current, filteredRecords[0]);
    return sanitizeRecord(record);
  }, [filteredRecords]);

  const simulateDataLoad = () => {
    setIsRefreshing(true);
    setTimeout(() => setIsRefreshing(false), 400);
  };

  const handleTimeframeChange = (tf: any) => { if (tf === timeframe) return; vibrate(30); setTimeframe(tf); setTimeOffset(0); simulateDataLoad(); };
  const handleOffsetChange = (direction: 1 | -1) => { if (timeOffset === -1 && direction === -1) return; vibrate(20); setTimeOffset(prev => prev + direction); simulateDataLoad(); };
  const handleMarketChange = (market: any) => { if (market === activeMarket) return; vibrate(30); setActiveMarket(market); simulateDataLoad(); };

  return (
    <div className="min-h-screen bg-black font-sans antialiased text-white/90 pb-24 md:pb-12 selection:bg-[#30d158]/30 overflow-x-hidden">
      <header className="sticky top-0 z-40 bg-black/60 backdrop-blur-2xl border-b border-white/10 px-6 py-4 flex justify-between items-center transition-colors duration-500">
        <div>
          <h1 className="text-xl font-medium tracking-tight text-white flex items-center gap-2">
            Post-Mortem <span className="text-white/40 font-light">| Cortex XAI</span>
            {isPredictive && <Badge colorClass="text-[#0a84ff] border-[#0a84ff]">MODE: PREDICTIVE</Badge>}
          </h1>
        </div>
        <div className="flex gap-3 items-center">
          <button 
            onClick={toggleTheme} 
            className="p-2 rounded-full bg-white/5 border border-white/10 hover:bg-white/10 transition-colors"
            title={isDark ? 'Modo claro' : 'Modo oscuro'}
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button onClick={() => vibrate()} className="hidden md:flex items-center gap-2 px-4 py-2 rounded-full bg-white/5 border border-white/10 hover:bg-white/10 transition-colors text-xs font-medium">
            <Download className="w-4 h-4" /> Exportar
          </button>
          <button onClick={() => { vibrate([50, 50]); setShowSimulator(true); }} className={`flex items-center gap-2 px-5 py-2 rounded-full border transition-colors text-xs font-medium ${isPredictive ? 'bg-[#0a84ff]/10 text-[#0a84ff] border-[#0a84ff]/20 hover:bg-[#0a84ff]/20' : 'bg-[#30d158]/10 text-[#30d158] border-[#30d158]/20 hover:bg-[#30d158]/20'}`}>
            {isPredictive ? <TrendingUp className="w-4 h-4" /> : <Zap className="w-4 h-4" />}
            {isPredictive ? 'Aplicar Contingencia' : 'Risk Engine Sync'}
          </button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto p-6 space-y-8">
        <div className="flex bg-[#1c1c1e]/60 p-1.5 rounded-2xl border border-white/5 w-full overflow-x-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
          <div className="flex items-center gap-2 px-4 border-r border-white/10 mr-2 shrink-0">
            <Globe className="w-4 h-4 text-white/40" />
            <span className="text-[10px] uppercase tracking-widest text-white/40">Markets</span>
          </div>
          {(['Todos', 'Crypto', 'Forex', 'Indices', 'Commodities'] as const).map((market) => (
            <button key={market} onClick={() => handleMarketChange(market)}
              className={`px-6 py-2 text-xs font-medium rounded-xl capitalize transition-all relative shrink-0 ${activeMarket === market ? 'text-white' : 'text-white/40 hover:text-white/80'}`}
            >
              {activeMarket === market && <motion.div layoutId="activeMarket" className="absolute inset-0 bg-white/10 rounded-xl border border-white/20 z-0" transition={iosSpring} />}
              <span className="relative z-10">{market}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6">
          <div className="flex bg-[#1c1c1e] p-1 rounded-full border border-white/5 w-full lg:max-w-xl shrink-0 overflow-x-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
            {(['overview', 'ledger', 'research', 'cms'] as const).map((tab) => (
              <button key={tab} onClick={() => { vibrate(); setActiveTab(tab); }} className={`flex-1 min-w-[80px] py-1.5 px-3 text-xs font-medium rounded-full capitalize transition-colors relative ${activeTab === tab ? 'text-black' : 'text-white/60 hover:text-white'}`}>
                {activeTab === tab && <motion.div layoutId="activeTab" className="absolute inset-0 bg-white rounded-full z-0" transition={iosSpring} />}
                <span className="relative z-10 whitespace-nowrap">{tab === 'research' ? 'Deep Research' : tab === 'cms' ? 'Media CMS' : tab}</span>
              </button>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 w-full lg:w-auto">
            <div className={`flex items-center gap-1 bg-[#1c1c1e] border ${isPredictive ? 'border-[#0a84ff]/50 shadow-[0_0_15px_rgba(10,132,255,0.15)]' : 'border-white/5'} rounded-full px-2 py-1 shadow-inner shrink-0 transition-all duration-300`}>
              <button onClick={() => handleOffsetChange(1)} className="p-1 hover:bg-white/10 rounded-full text-white/40 hover:text-white transition-colors" title="Periodo Anterior"><ChevronLeft className="w-4 h-4" /></button>
              <div className="flex items-center justify-center gap-2 px-1 w-[170px]">
                <Calendar className={`w-3 h-3 shrink-0 ${isPredictive ? 'text-[#0a84ff]' : 'text-white/40'}`} />
                <span className={`text-[10px] font-medium tracking-wide truncate ${isPredictive ? 'text-[#0a84ff]' : 'text-white/80'}`}>{isPredictive ? 'PREDICCIÓN: ' : ''}{currentDatesText}</span>
              </div>
              <button onClick={() => handleOffsetChange(-1)} disabled={timeOffset === -1} className={`p-1 rounded-full transition-colors ${timeOffset === -1 ? 'text-white/10 cursor-not-allowed' : 'text-white/40 hover:bg-white/10 hover:text-white'}`} title="Siguiente Periodo (Futuro)"><ChevronRight className="w-4 h-4" /></button>
            </div>
            
            <div className="flex bg-[#1c1c1e] p-1 rounded-full border border-white/5 w-full sm:w-auto overflow-x-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
              {(['1D', '1W', '1M', 'YTD', '1Y'] as const).map((tf) => (
                <button key={tf} onClick={() => handleTimeframeChange(tf)} className={`flex-1 sm:flex-none px-4 py-1.5 text-[10px] font-medium rounded-full transition-colors relative ${timeframe === tf ? 'text-black' : 'text-white/60 hover:text-white'}`}>
                  {timeframe === tf && <motion.div layoutId="activeTimeframe" className="absolute inset-0 bg-white/90 rounded-full z-0 shadow-sm" transition={iosSpring} />}
                  <span className="relative z-10">{tf}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <motion.div animate={{ opacity: isRefreshing ? 0.5 : 1, filter: isRefreshing ? 'blur(8px)' : 'blur(0px)', scale: isRefreshing ? 0.98 : 1 }} transition={{ duration: 0.3, ease: "easeInOut" }}>
          <AnimatePresence mode="wait">
            {activeTab === 'overview' && (
              <motion.div key={`overview-${timeframe}-${timeOffset}-${activeMarket}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={iosSpring} className="space-y-10">
                {isPredictive ? (
                  <><PredictiveIntelligence topRecord={topRecord} /><PredictiveDashboard /><PredictiveOmniXAIModule topRecord={topRecord} /></>
                ) : (
                  <><ExecutiveIntelligence topRecord={topRecord} /><DeltaDashboard records={filteredRecords} /><OmniXAIModule topRecord={topRecord} /></>
                )}
              </motion.div>
            )}
            
            {activeTab === 'ledger' && (
              <motion.div key={`ledger-${timeframe}-${timeOffset}-${activeMarket}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={iosSpring}>
                {isPredictive ? (
                  <div className="flex flex-col items-center justify-center py-20 text-center space-y-4">
                    <ShieldAlert className="w-12 h-12 text-[#0a84ff]/40" />
                    <h3 className="text-xl text-white/90">Simulated Ledger Empty</h3>
                    <p className="text-sm text-white/40 max-w-md">En modo predictivo, las transacciones individuales aún no han ocurrido.</p>
                  </div>
                ) : (
                  <DeviationLedger records={filteredRecords} />
                )}
              </motion.div>
            )}

            {activeTab === 'research' && (
              <motion.div key={`research-${timeframe}-${timeOffset}-${activeMarket}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={iosSpring}>
                 <DeepResearchStudio isPredictive={isPredictive} timeframeText={currentDatesText} topRecord={topRecord} />
              </motion.div>
            )}

            {activeTab === 'cms' && (
              <motion.div key={`cms-${timeframe}-${timeOffset}-${activeMarket}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={iosSpring}>
                 <PodcastCMSModule isPredictive={isPredictive} timeframeText={currentDatesText} topRecord={topRecord} />
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>

      </main>

      <div className="md:hidden fixed bottom-0 left-0 right-0 bg-[#1c1c1e]/80 backdrop-blur-3xl border-t border-white/10 pb-safe pt-2 px-2 flex justify-between items-center z-40">
        {[{ id: 'overview', icon: Activity, label: 'Overview' }, { id: 'ledger', icon: ShieldAlert, label: 'Ledger' }, { id: 'research', icon: FileText, label: 'Research' }, { id: 'cms', icon: Share2, label: 'Distribución' }].map((item) => (
          <button key={item.id} onClick={() => { vibrate(); setActiveTab(item.id as any); }} className={`flex flex-col items-center gap-1 p-2 flex-1 ${activeTab === item.id ? 'text-white' : 'text-white/40'}`}>
            <item.icon className="w-5 h-5" />
            <span className="text-[10px] font-medium truncate max-w-full">{item.label}</span>
          </button>
        ))}
      </div>

      {showSimulator && <SimulatorModal onClose={() => setShowSimulator(false)} />}
    </div>
  );
}
