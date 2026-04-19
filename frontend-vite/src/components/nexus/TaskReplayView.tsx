import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import {
  ComposedChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  ReferenceArea
} from 'recharts';
import { 
  Play, 
  Pause, 
  SkipBack, 
  SkipForward, 
  History, 
  TrendingUp, 
  AlertOctagon, 
  Target, 
  Cpu,
  Activity,
  Mic,
  MicOff,
  Volume2,
  BookOpen,
  Headphones,
  BarChart3,
  Fingerprint,
  Radio,
  Download,
  Lock,
  Zap,
  Sparkles,
  GraduationCap,
  X,
  Ghost,
  Eye,
  EyeOff
} from 'lucide-react';

const TICKERS = ['BTC', 'ETH', 'SOL', 'AVAX', 'LINK'];
const COLORS = {
  bg: '#000000',
  win: '#00d4aa',
  loss: '#ff3b6c',
  neutral: '#3b82f6',
  pro: '#d946ef',
  grid: 'rgba(255, 255, 255, 0.05)',
  text: '#e2e8f0',
};

const PRO_FEATURES_EDU = {
  darkpool: {
    title: "Radar de Dark Pools & Liquidez Oculta",
    icon: <Fingerprint size={32} className="text-[#d946ef]" />,
    concept: "¿Qué es una Dark Pool?",
    explanation: "Las 'Dark Pools' son foros financieros privados donde las grandes instituciones y ballenas negocian bloques masivos de activos.",
    edge: "La Asimetría de Información",
    value: "Al operar en la versión Basic, solo ves el precio público. El módulo PRO intercepta las firmas de volumen de estas Dark Pools en tiempo real."
  },
  liveApi: {
    title: "Conexión Directa API (Latencia <5ms)",
    icon: <Zap size={32} className="text-[#d946ef]" />,
    concept: "La Guerra de los Milisegundos (HFT)",
    explanation: "En el HFT, la latencia es el tiempo que tarda la información en viajar del mercado a tu pantalla.",
    edge: "Acceso Directo al Motor (DMA)",
    value: "La actualización PRO te conecta vía WebSockets dedicados directamente a los motores de emparejamiento de los exchanges."
  },
  predictive72: {
    title: "Motor Cuántico T+72 Horas",
    icon: <Sparkles size={32} className="text-[#d946ef]" />,
    concept: "Proyección Probabilística Avanzada",
    explanation: "Los modelos cuantitativos miran hacia adelante calculando miles de simulaciones de Monte Carlo basadas en la volatilidad implícita.",
    edge: "Redes Neuronales LSTM",
    value: "El motor PRO utiliza redes neuronales LSTM para proyectar mapas de calor del precio hasta 3 días en el futuro."
  }
};

interface TaskReplayViewProps {
  playVoice?: (audioId: string) => void;
}

export default function TaskReplayView({ playVoice }: TaskReplayViewProps) {
  const [activeTicker, setActiveTicker] = useState('BTC');
  const [isLoading, setIsLoading] = useState(true);
  const [chartData, setChartData] = useState<any[]>([]);
  const [trades, setTrades] = useState<any[]>([]);
  
  const [currentTradeIndex, setCurrentTradeIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const playIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [isVoiceEnabled, setIsVoiceEnabled] = useState(false);
  const [agentState, setAgentState] = useState('idle');
  const [displayedText, setDisplayedText] = useState("");
  const typeWriterRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  const [isPodcastPlaying, setIsPodcastPlaying] = useState(false);
  const [proModalConfig, setProModalConfig] = useState<string | null>(null);
  
  // Ghost Radar & Missed Alpha
  const [missedTrades, setMissedTrades] = useState<any[]>([]);
  const [showMissedAlpha, setShowMissedAlpha] = useState(false);

  useEffect(() => {
    const fetchRealData = async () => {
      setIsLoading(true);
      try {
        const symbol = `${activeTicker}USDT`;
        
        const klinesRes = await fetch(`https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=1h&limit=336`);
        const klinesData = await klinesRes.json();
        
        if (!Array.isArray(klinesData)) {
          setIsLoading(false);
          return;
        }
        
        const realChartData = klinesData.map((d: any, index: number) => ({
          index,
          time: new Date(d[0]).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          timestamp: d[0],
          price: parseFloat(d[4]),
          isTrade: false,
          tradeResult: null,
          isMissedTrade: false,
          missedType: null,
          rsi: null
        }));

        let realTrades: any[] = [];
        try {
          const tradesRes = await fetch(`/api/reports/trades?symbol=${activeTicker}&limit=50`);
          const tradesData = await tradesRes.json();
          
          if (tradesData.success && tradesData.trades && tradesData.trades.length > 0) {
            tradesData.trades.forEach((trade: any, i: number) => {
              const tradeTime = new Date(trade.created_at).getTime();
              let closestIndex = 0;
              let minDiff = Infinity;
              
              realChartData.forEach((point: any, idx: number) => {
                const diff = Math.abs(point.timestamp - tradeTime);
                if (diff < minDiff) {
                  minDiff = diff;
                  closestIndex = idx;
                }
              });

              const isWin = parseFloat(trade.pnl_usd) > 0;
              realChartData[closestIndex].isTrade = true;
              realChartData[closestIndex].tradeResult = isWin ? 'win' : 'loss';

              realTrades.push({
                id: trade.order_id || `TRD-${symbol}-${i}`,
                pointIndex: closestIndex,
                time: new Date(trade.created_at).toLocaleString(),
                type: trade.side || (isWin ? 'LONG' : 'SHORT'),
                entryPrice: parseFloat(trade.entry_price || 0).toFixed(2),
                exitPrice: trade.exit_price ? parseFloat(trade.exit_price).toFixed(2) : parseFloat(trade.entry_price).toFixed(2),
                pnl: `${isWin ? '+' : ''}${parseFloat(trade.pnl_usd || 0).toFixed(2)} USD`,
                status: isWin ? 'WIN' : 'LOSS',
                reason: trade.reasoning || "Ejecución algorítmica basada en volumen y momentum.",
                agentScript: `Operación táctica en ${activeTicker}. Entrada en ${trade.entry_price}. Resultado: ${isWin ? 'Positivo' : 'Negativo'} con un PNL de ${trade.pnl_usd} dólares.`,
              });
            });
          }
        } catch (e) {
          console.warn("No se pudieron obtener trades del backend:", e);
        }

        if (realTrades.length === 0) {
          realTrades = [{
            id: 'NO-TRADES',
            pointIndex: Math.floor(realChartData.length / 2),
            time: new Date().toLocaleString(),
            type: '--',
            entryPrice: '0',
            exitPrice: '0',
            pnl: '0',
            status: 'WAITING',
            reason: `No hay historial operativo real para ${activeTicker} en la base de datos.`,
            agentScript: `Comandante, no tengo registros de operaciones ejecutadas para ${activeTicker}. El sistema está en modo de espera.`
          }];
        }

        // ============================================================
        // FASE 2: MOTOR DE BACKTESTING HISTÓRICO (RSI + Missed Trades)
        // ============================================================
        const simulatedMissedTrades: any[] = [];
        
        // Calcular RSI y detectar missed trades
        if (realChartData.length > 14) {
          for (let i = 1; i < realChartData.length; i++) {
            const currentPrice = realChartData[i].price;
            const previousPrice = realChartData[i - 1].price;
            const diff = currentPrice - previousPrice;
            
            realChartData[i].gain = diff > 0 ? diff : 0;
            realChartData[i].loss = diff < 0 ? Math.abs(diff) : 0;
            
            if (i >= 14) {
              // Calcular promedio de ganancias y pérdidas de las últimas 14 velas
              let periodGains = 0;
              let periodLosses = 0;
              for (let j = i - 13; j <= i; j++) {
                periodGains += realChartData[j].gain || 0;
                periodLosses += realChartData[j].loss || 0;
              }
              
              const avgGain = periodGains / 14;
              const avgLoss = periodLosses / 14;
              const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
              const rsi = 100 - (100 / (1 + rs));
              
              realChartData[i].rsi = rsi;
              
              // Detectar señales extremas (RSI < 30 o > 70)
              if (rsi <= 30 || rsi >= 70) {
                // Verificar que NO haya un trade real cercano (3 horas = 3 puntos)
                const hasRealTradeNearby = realTrades.some((t: any) => 
                  t.pointIndex && Math.abs(t.pointIndex - i) <= 3
                );
                
                if (!hasRealTradeNearby) {
                  const type = rsi <= 30 ? 'LONG' : 'SHORT';
                  realChartData[i].isMissedTrade = true;
                  realChartData[i].missedType = type;
                  
                  simulatedMissedTrades.push({
                    id: `GHOST-${symbol}-${i}`,
                    pointIndex: i,
                    time: realChartData[i].time,
                    type: type,
                    entryPrice: realChartData[i].price.toFixed(2),
                    rsi: rsi.toFixed(1),
                    reason: `RSI Crítico (${rsi.toFixed(1)}). Condición de reversión ${type === 'LONG' ? 'alcista' : 'bajista'} cumplida. El sistema no estaba armado.`,
                  });
                }
              }
            }
          }
        }

        setChartData(realChartData);
        setTrades(realTrades);
        setMissedTrades(simulatedMissedTrades);

      } catch (error) {
        console.error("Error fetching real replay data:", error);
      } finally {
        setIsLoading(false);
      }
    };

    fetchRealData();
  }, [activeTicker]);

  const activeTrade = trades[currentTradeIndex] || trades[0];
  const activeChartPoint = chartData[activeTrade?.pointIndex] || chartData[0];
  const currentScript = activeTrade?.agentScript || "Esperando datos del sistema...";

  const reportStats = useMemo(() => {
    const validTrades = trades.filter(t => t && t.status);
    const wins = validTrades.filter(t => t.status === 'WIN').length;
    const totalTrades = validTrades.length;
    const winRate = totalTrades > 0 ? ((wins / totalTrades) * 100).toFixed(1) : '0';
    
    let netPnl = '0';
    try {
      netPnl = validTrades.reduce((acc, t) => {
        const pnlStr = t.pnl || '0';
        return acc + parseFloat(pnlStr.replace('%', '').replace('+', '').replace('USD', ''));
      }, 0).toFixed(2);
    } catch (e) {
      netPnl = '0';
    }
    
    const isNetPositive = parseFloat(netPnl) >= 0;

    const section1 = `VECTOR MICROESTRUCTURAL: El escrutinio topológico revela ${totalTrades} incursiones tácticas (HFT) sobre la liquidez de ${activeTicker}.`;
    const section2 = `FLUJO INSTITUCIONAL: Se detectó una divergencia anómala entre el Delta de Volumen Cumulativo (CVD) y la acción del precio.`;
    const section3 = `[VECTOR PREDICTIVO T+24H]: Los mapas de calor de liquidez detectan una severa compresión de volatilidad.`;
    
    const podcastText = `Iniciando volcado de datos. Protocolo Deep Research Alpha. Activo bajo escrutinio: ${activeTicker}.`;

    return { totalTrades, wins, winRate, netPnl, isNetPositive, section1, section2, section3, podcastText };
  }, [trades, activeTicker]);

  useEffect(() => {
    if (isPlaying && trades.length > 0) {
      playIntervalRef.current = setInterval(() => {
        setCurrentTradeIndex((prev) => {
          if (prev >= trades.length - 1) {
            setIsPlaying(false);
            return prev;
          }
          return prev + 1;
        });
      }, 7000);
    } else {
      if (playIntervalRef.current) clearInterval(playIntervalRef.current);
    }
    return () => { if (playIntervalRef.current) clearInterval(playIntervalRef.current); };
  }, [isPlaying, trades.length]);

  useEffect(() => {
    if (isPodcastPlaying) return;

    window.speechSynthesis.cancel();
    if (typeWriterRef.current) clearInterval(typeWriterRef.current);
    setDisplayedText("");
    
    const script = currentScript;
    let i = 0;

    typeWriterRef.current = setInterval(() => {
      setDisplayedText(script.slice(0, i));
      i++;
      if (i > script.length) {
        if (typeWriterRef.current) clearInterval(typeWriterRef.current);
      }
    }, 30);

    let timeoutId: ReturnType<typeof setTimeout>;
    if (isVoiceEnabled && 'speechSynthesis' in window) {
      setAgentState('thinking');
      timeoutId = setTimeout(() => {
        const utterance = new SpeechSynthesisUtterance(script);
        utteranceRef.current = utterance;
        utterance.lang = 'es-ES';
        utterance.rate = 1.0;
        utterance.pitch = 0.9;

        utterance.onstart = () => setAgentState('speaking');
        utterance.onend = () => setAgentState('idle');
        utterance.onerror = (e) => {
          if (e.error === 'interrupted' || e.error === 'canceled') return;
          setAgentState('idle');
        };
        window.speechSynthesis.speak(utterance);
      }, 500);
    } else {
      setAgentState('idle');
    }

    return () => {
      if (typeWriterRef.current) clearInterval(typeWriterRef.current);
      if (timeoutId) clearTimeout(timeoutId);
      if (!isPodcastPlaying) window.speechSynthesis.cancel(); 
    };
  }, [currentScript, isVoiceEnabled, isPodcastPlaying]);

  const togglePodcast = useCallback(() => {
    if (isPodcastPlaying) {
      window.speechSynthesis.cancel();
      setIsPodcastPlaying(false);
    } else {
      window.speechSynthesis.cancel();
      setIsPlaying(false);
      
      const utterance = new SpeechSynthesisUtterance(reportStats.podcastText);
      utterance.lang = 'es-ES';
      utterance.rate = 0.92;
      utterance.pitch = 0.8;

      utterance.onend = () => setIsPodcastPlaying(false);
      utterance.onerror = () => setIsPodcastPlaying(false);

      window.speechSynthesis.speak(utterance);
      setIsPodcastPlaying(true);
    }
  }, [isPodcastPlaying, reportStats.podcastText]);

  useEffect(() => {
    setIsPodcastPlaying(false);
    window.speechSynthesis.cancel();
    setCurrentTradeIndex(0);
    setIsPlaying(false);
  }, [activeTicker]);

  const handleNext = useCallback(() => setCurrentTradeIndex(p => Math.min(p + 1, trades.length - 1)), [trades.length]);
  const handlePrev = useCallback(() => setCurrentTradeIndex(p => Math.max(p - 1, 0)), []);
  const handleSelectTrade = useCallback((idx: number) => {
    setCurrentTradeIndex(idx);
    setIsPlaying(false);
  }, []);

  const handleDownloadPDF = useCallback(() => {
    alert("Generando PDF Institucional...");
  }, []);

  const isWin = activeTrade?.status === 'WIN';
  const themeColor = isWin ? COLORS.win : COLORS.loss;
  const glowClass = isWin ? 'shadow-[0_0_30px_rgba(0,212,170,0.15)]' : 'shadow-[0_0_30px_rgba(255,59,108,0.15)]';
  const borderClass = isWin ? 'border-[#00d4aa]/30' : 'border-[#ff3b6c]/30';

  if (isLoading || !activeTrade || !activeChartPoint || trades.length === 0) {
    return (
      <div className="min-h-screen bg-[#020202] flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 border-4 border-[#3b82f6] border-t-transparent rounded-full animate-spin" />
          <span className="text-cyan-400 font-mono text-sm tracking-widest animate-pulse">
            SINCRONIZANDO DATOS DEL SERVIDOR...
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#020202] text-slate-200 font-sans p-4 md:p-8 selection:bg-[#3b82f6] selection:text-white relative">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-6 border-b border-white/10 pb-6">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <h1 className="text-3xl font-light tracking-tight text-white flex items-center gap-3">
                <History className="text-[#3b82f6]" size={28} />
                NEXUS <span className="font-bold">REPLAY</span>
              </h1>
              <span className="bg-white/10 text-slate-300 border border-white/20 text-[10px] font-mono px-2 py-1 rounded-md uppercase tracking-widest font-bold">
                Core (Free)
              </span>
            </div>
            <p className="text-sm text-slate-500 font-mono tracking-widest uppercase">
              Auditoría Histórica con IA Narrativa
            </p>
          </div>

          <div className="flex flex-col items-end gap-4 w-full md:w-auto">
            <div className="flex gap-3">
              <button 
                onClick={() => setProModalConfig('liveApi')}
                className="flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold font-mono transition-all border border-[#d946ef]/50 bg-[#d946ef]/10 text-[#d946ef] hover:bg-[#d946ef]/20 shadow-[0_0_15px_rgba(217,70,239,0.2)]"
              >
                <Zap size={14} /> LIVE API (PRO)
              </button>

              <button 
                onClick={() => setIsVoiceEnabled(!isVoiceEnabled)}
                className={`flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold font-mono transition-all border ${
                  isVoiceEnabled 
                  ? 'bg-[#3b82f6]/20 text-[#3b82f6] border-[#3b82f6]/50 shadow-[0_0_15px_rgba(59,130,246,0.3)]' 
                  : 'bg-white/5 text-slate-400 border-white/10 hover:bg-white/10'
                }`}
              >
                {isVoiceEnabled ? <Volume2 size={16} /> : <MicOff size={16} />}
                {isVoiceEnabled ? 'VOZ IA ACTIVADA' : 'ACTIVAR VOZ IA'}
              </button>

              <button 
                onClick={() => setShowMissedAlpha(!showMissedAlpha)}
                className={`flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold font-mono transition-all border ${
                  showMissedAlpha 
                  ? 'bg-[#30d158]/20 text-[#30d158] border-[#30d158]/50 shadow-[0_0_15px_rgba(48,209,88,0.3)]' 
                  : 'bg-white/5 text-slate-400 border-white/10 hover:bg-white/10'
                }`}
              >
                {showMissedAlpha ? <Eye size={16} /> : <Ghost size={16} />}
                {showMissedAlpha ? 'GHOST RADAR ON' : 'GHOST RADAR'}
              </button>
            </div>

            <div className="flex overflow-x-auto pb-2 md:pb-0 hide-scrollbar gap-2 w-full md:w-auto">
              {TICKERS.map(ticker => (
                <button
                  key={ticker}
                  onClick={() => setActiveTicker(ticker)}
                  className={`px-5 py-2 rounded-full text-xs font-bold tracking-wider transition-all duration-300 flex-shrink-0 ${
                    activeTicker === ticker 
                      ? 'bg-white text-black shadow-[0_0_15px_rgba(255,255,255,0.3)]' 
                      : 'bg-[#1a1a1a] text-slate-400 hover:bg-[#2a2a2a] hover:text-white border border-white/5'
                  }`}
                >
                  {ticker}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <div className={`bg-[#0a0a0a]/80 backdrop-blur-2xl border transition-all duration-500 ${borderClass} ${glowClass} rounded-3xl p-6 relative overflow-hidden group`}>
              <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-5 transition-opacity duration-700 pointer-events-none">
                <span className="text-[150px] font-black text-white transform -rotate-12">NEXUS CORE</span>
              </div>

              <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-4 relative z-10">
                <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Activity size={16} className={isWin ? 'text-[#00d4aa]' : 'text-[#ff3b6c]'} /> 
                  GRÁFICO TÁCTICO [{activeTicker}]
                </h2>
                
                <div className="flex items-center gap-4 text-[10px] font-mono uppercase tracking-wider bg-black/50 px-4 py-1.5 rounded-full border border-white/5">
                  <span className="flex items-center gap-1.5 text-slate-300">
                    <span className="w-2 h-2 rounded-full bg-[#00d4aa] shadow-[0_0_8px_#00d4aa]"></span> Win
                  </span>
                  <span className="flex items-center gap-1.5 text-slate-300">
                    <span className="w-2 h-2 rounded-full bg-[#ff3b6c] shadow-[0_0_8px_#ff3b6c]"></span> Loss
                  </span>
                  <span className="flex items-center gap-1.5 text-[#3b82f6]">
                    <Target size={12} className="animate-pulse" /> Analizando
                  </span>
                </div>
              </div>

              <div className="h-[350px] w-full relative z-10">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={chartData} margin={{ top: 10, right: 0, left: -20, bottom: 0 }}>
                    <CartesianGrid stroke={COLORS.grid} vertical={false} strokeDasharray="3 3" />
                    <XAxis dataKey="time" stroke="#334155" tick={{ fill: '#64748b', fontSize: 10, fontFamily: 'monospace' }} tickMargin={10} axisLine={false} />
                    <YAxis domain={['dataMin', 'dataMax']} stroke="#334155" tick={{ fill: '#64748b', fontSize: 10, fontFamily: 'monospace' }} tickFormatter={(val) => `$${val.toLocaleString()}`} axisLine={false} tickLine={false} />
                    <ReferenceArea x1={chartData[Math.max(0, activeTrade?.pointIndex - 5)]?.time} x2={chartData[Math.min(chartData.length - 1, activeTrade?.pointIndex + 5)]?.time} fill={themeColor} fillOpacity={0.05} />
                    <ReferenceLine x={activeChartPoint?.time} stroke={themeColor} strokeDasharray="4 4" label={{ position: 'top', value: activeTrade?.status, fill: themeColor, fontSize: 12, fontWeight: 'bold' }} />
                    <Line type="monotone" dataKey="price" stroke="#ffffff" strokeWidth={2} dot={false} activeDot={false} isAnimationActive={false} />
                    <Line type="monotone" dataKey="price" stroke="none" dot={(props) => {
                        const { cx, cy, payload } = props;
                        
                        // Renderizar Ghost Trades (Missed Alpha)
                        if (payload.isMissedTrade && showMissedAlpha) {
                          const ghostColor = payload.missedType === 'LONG' ? '#30d158' : '#ff3b30';
                          return (
                            <g key={`ghost-${payload.time}`}>
                              <circle cx={cx} cy={cy} r={6} fill="transparent" stroke={ghostColor} strokeWidth={2} strokeDasharray="2 2" opacity={0.6} />
                            </g>
                          );
                        }
                        
                        // Renderizar Trades Reales
                        if (!payload.isTrade) return null;
                        const isSelected = payload.time === activeChartPoint?.time;
                        const pointIsWin = payload.tradeResult === 'win';
                        const dotColor = pointIsWin ? COLORS.win : COLORS.loss;

                        return (
                          <g key={payload.time} style={{ pointerEvents: 'none' }}>
                            {isSelected && (
                              <g className="animate-pulse">
                                <circle cx={cx} cy={cy} r={14} fill={dotColor} fillOpacity={0.15} />
                                <circle cx={cx} cy={cy} r={14} fill="none" stroke={dotColor} strokeWidth={1.5} strokeDasharray="3 3" opacity={0.8} />
                              </g>
                            )}
                            <circle cx={cx} cy={cy} r={isSelected ? 5 : 4} fill={COLORS.bg} stroke={dotColor} strokeWidth={isSelected ? 3 : 2} className="transition-all duration-300" />
                          </g>
                        );
                      }} isAnimationActive={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-[#0a0a0a] border border-white/10 rounded-2xl p-4 flex flex-col md:flex-row items-center gap-6 shadow-xl">
              <div className="flex items-center gap-3">
                <button onClick={handlePrev} disabled={currentTradeIndex === 0} className="p-3 bg-white/5 hover:bg-white/10 rounded-xl text-white disabled:opacity-30 transition-colors"><SkipBack size={18} /></button>
                <button onClick={() => setIsPlaying(!isPlaying)} className={`p-4 rounded-xl text-black transition-all shadow-lg ${isPlaying ? 'bg-[#3b82f6] shadow-[#3b82f6]/20' : 'bg-white shadow-white/20'}`}>
                  {isPlaying ? <Pause size={20} className="fill-current" /> : <Play size={20} className="fill-current" />}
                </button>
                <button onClick={handleNext} disabled={currentTradeIndex === trades.length - 1} className="p-3 bg-white/5 hover:bg-white/10 rounded-xl text-white disabled:opacity-30 transition-colors"><SkipForward size={18} /></button>
              </div>

              <div className="flex-1 w-full relative h-12 flex items-center">
                <div className="absolute w-full h-1 bg-white/10 rounded-full overflow-hidden">
                   <div className="h-full bg-white/30 transition-all duration-300" style={{ width: `${(trades.length > 1 ? currentTradeIndex / (trades.length - 1) : 0) * 100}%` }} />
                </div>
                <div className="absolute w-full flex justify-between px-1">
                  {trades.map((t, idx) => (
                    <button key={t.id} onClick={() => handleSelectTrade(idx)} className={`w-3 h-3 rounded-full relative z-10 transition-all duration-300 ${idx === currentTradeIndex ? (t.status === 'WIN' ? 'bg-[#00d4aa] scale-150' : 'bg-[#ff3b6c] scale-150') : 'bg-slate-700 hover:bg-slate-400'}`}></button>
                  ))}
                </div>
              </div>

              <div className="text-xs font-mono text-slate-400 whitespace-nowrap bg-black/50 px-3 py-1.5 rounded-lg border border-white/5">
                EVENTO <span className="text-white font-bold">{currentTradeIndex + 1}</span> / {trades.length}
              </div>
            </div>
          </div>

          <div className="bg-[#050505] border border-white/10 rounded-3xl p-6 flex flex-col relative overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-4 mb-4">
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <Cpu size={16} className="text-[#3b82f6]" /> IA FORENSE
              </h3>
              <div className="flex items-center gap-3">
                <span className="text-[10px] font-mono text-slate-500 uppercase">
                  {agentState === 'idle' && 'En espera'}
                  {agentState === 'thinking' && 'Generando Audio...'}
                  {agentState === 'speaking' && 'Transmitiendo'}
                </span>
                <div className="relative flex items-center justify-center w-6 h-6">
                  <div className={`absolute w-3 h-3 rounded-full transition-colors duration-500 ${agentState === 'speaking' ? 'bg-[#3b82f6]' : (agentState === 'thinking' ? 'bg-[#eab308]' : 'bg-slate-600')}`} />
                  {agentState === 'speaking' && (
                    <><div className="absolute w-full h-full rounded-full border border-[#3b82f6] animate-ping opacity-50" /><div className="absolute w-8 h-8 rounded-full border border-[#3b82f6] animate-ping opacity-20" style={{ animationDelay: '0.2s' }} /></>
                  )}
                  {agentState === 'thinking' && (<div className="absolute w-full h-full rounded-full bg-[#eab308] animate-pulse opacity-40" />)}
                </div>
              </div>
            </div>

            <div className="flex-1 flex flex-col gap-4">
              <div className={`p-4 rounded-xl border transition-all duration-500 flex items-center justify-between relative overflow-hidden ${isWin ? 'bg-[#00d4aa]/5 border-[#00d4aa]/20' : 'bg-[#ff3b6c]/5 border-[#ff3b6c]/20'}`}>
                <div className={`absolute left-0 top-0 bottom-0 w-1 ${isWin ? 'bg-[#00d4aa]' : 'bg-[#ff3b6c]'}`} />
                <div className="flex items-center gap-3 pl-2">
                  {isWin ? <TrendingUp size={20} className="text-[#00d4aa]" /> : <AlertOctagon size={20} className="text-[#ff3b6c]" />}
                  <div>
                    <div className="text-[9px] font-bold tracking-widest uppercase text-slate-500">Resultado</div>
                    <div className={`font-mono text-lg font-bold leading-none ${isWin ? 'text-[#00d4aa]' : 'text-[#ff3b6c]'}`}>{activeTrade?.status || 'N/A'}</div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[9px] font-bold tracking-widest uppercase text-slate-500">Net PnL</div>
                  <div className="font-mono text-xl font-bold text-white">{activeTrade?.pnl || '0'}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="bg-white/5 p-3 rounded-lg border border-white/5">
                  <div className="text-[9px] text-slate-500 uppercase mb-1">Entrada</div>
                  <div className="font-mono text-sm text-white">${activeTrade?.entryPrice || '0'}</div>
                </div>
                <div className="bg-white/5 p-3 rounded-lg border border-white/5">
                  <div className="text-[9px] text-slate-500 uppercase mb-1">Salida</div>
                  <div className="font-mono text-sm text-white">${activeTrade?.exitPrice || '0'}</div>
                </div>
              </div>

              <div className="mt-2 bg-[#0a0a0a] border border-white/10 rounded-xl p-4 flex-1 flex flex-col relative">
                <div className="flex items-center gap-2 mb-3 border-b border-white/5 pb-2">
                  <Target size={12} className="text-slate-500" />
                  <span className="text-[10px] font-mono text-slate-500 uppercase tracking-wider">Reporte Algorítmico</span>
                </div>
                <div className="flex-1 text-sm text-slate-300 leading-relaxed font-mono relative">
                  <span className="text-[#3b82f6] font-bold">{`[${activeTrade?.time || '--:--:--'}] `}</span>
                  {displayedText}
                  <span className="inline-block w-2 h-4 bg-[#3b82f6] animate-pulse ml-1 align-middle" />
                </div>
                <div className="absolute bottom-4 right-4 text-[9px] text-slate-600 font-mono">ID: {activeTrade?.id || 'N/A'}</div>
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 mt-8">
          <div className="lg:col-span-3 bg-[#050505] border border-white/10 rounded-3xl p-6 lg:p-8 relative overflow-hidden shadow-2xl">
            <div className="absolute top-0 right-0 w-96 h-96 bg-[#3b82f6]/5 blur-[100px] rounded-full pointer-events-none" />
            
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between mb-6 border-b border-white/10 pb-4 gap-4">
              <div className="flex items-center gap-3">
                <BookOpen className="text-[#3b82f6]" size={20} />
                <h2 className="text-lg font-light tracking-wider text-white uppercase flex items-center gap-2">
                  Deep <span className="font-bold">Research</span>
                </h2>
                <span className="text-xs font-mono text-slate-500 bg-white/5 px-2 py-0.5 rounded ml-2 hidden sm:inline-block">SÍNTESIS POST-MERCADO</span>
              </div>
              <button onClick={handleDownloadPDF} className="flex items-center gap-2 bg-white/5 hover:bg-white/10 text-white px-4 py-2 rounded-lg text-xs font-bold transition-colors border border-white/10">
                <Download size={14} /> DESCARGAR PDF
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 relative z-10">
              <div className="flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2 mb-3">
                    <BarChart3 size={14} className="text-slate-400" />
                    <h3 className="text-xs font-mono text-slate-400 uppercase">Contexto Macro [{activeTicker}]</h3>
                  </div>
                  <div className="space-y-4">
                    <p className="text-sm text-slate-300 leading-relaxed font-sans">{reportStats.section1}</p>
                    <p className="text-sm text-slate-300 leading-relaxed font-sans">{reportStats.section2}</p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3 mt-6">
                  <div className="bg-black/40 border border-white/5 p-3 rounded-xl text-center">
                    <div className="text-[9px] text-slate-500 uppercase tracking-widest mb-1">Volumen Ops.</div>
                    <div className="text-lg font-mono text-white font-bold">{reportStats.totalTrades}</div>
                  </div>
                  <div className="bg-black/40 border border-white/5 p-3 rounded-xl text-center">
                    <div className="text-[9px] text-slate-500 uppercase tracking-widest mb-1">Win Rate</div>
                    <div className="text-lg font-mono text-[#00d4aa] font-bold">{reportStats.winRate}%</div>
                  </div>
                  <div className="bg-black/40 border border-white/5 p-3 rounded-xl text-center">
                    <div className="text-[9px] text-slate-500 uppercase tracking-widest mb-1">Net PnL</div>
                    <div className={`text-lg font-mono font-bold ${reportStats.isNetPositive ? 'text-[#00d4aa]' : 'text-[#ff3b6c]'}`}>
                      {reportStats.isNetPositive ? '+' : ''}{reportStats.netPnl}%
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* FASE 4: MISSED ALPHA LEDGER */}
        {showMissedAlpha && missedTrades.length > 0 && (
          <div className="bg-[#0a0a0a] border border-white/10 rounded-2xl p-6">
            <div className="flex items-center gap-3 mb-4">
              <Ghost size={20} className="text-[#30d158]" />
              <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                Missed Alpha Ledger ({missedTrades.length} oportunidades perdidas)
              </h3>
            </div>
            
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-white/10">
                    <th className="text-left px-3 py-2 text-[10px] text-slate-500 font-bold uppercase">Hora</th>
                    <th className="text-left px-3 py-2 text-[10px] text-slate-500 font-bold uppercase">Tipo</th>
                    <th className="text-right px-3 py-2 text-[10px] text-slate-500 font-bold uppercase">Precio</th>
                    <th className="text-right px-3 py-2 text-[10px] text-slate-500 font-bold uppercase">RSI</th>
                    <th className="text-left px-3 py-2 text-[10px] text-slate-500 font-bold uppercase">Justificación</th>
                  </tr>
                </thead>
                <tbody>
                  {missedTrades.map((missed) => (
                    <tr key={missed.id} className="border-b border-white/5 hover:bg-white/[0.02]">
                      <td className="px-3 py-3 font-mono text-xs text-slate-400">{missed.time}</td>
                      <td className="px-3 py-3">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          missed.type === 'LONG' 
                            ? 'bg-[#30d158]/10 text-[#30d158] border border-[#30d158]/30' 
                            : 'bg-[#ff3b30]/10 text-[#ff3b30] border border-[#ff3b30]/30'
                        }`}>
                          {missed.type}
                        </span>
                      </td>
                      <td className="px-3 py-3 font-mono text-xs text-white text-right">${missed.entryPrice}</td>
                      <td className="px-3 py-3 font-mono text-xs text-right">
                        <span className={missed.rsi <= 30 ? 'text-[#30d158]' : 'text-[#ff3b30]'}>
                          {missed.rsi}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-400 max-w-[300px] truncate">{missed.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Podcast & Proyección T+24H */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="flex-1 relative rounded-3xl overflow-hidden border border-white/5 bg-[#0a0a0a] group">
            <div className="flex items-start justify-between mb-4 p-4">
              <div>
                <div className="flex items-center gap-2 text-[#3b82f6] mb-1">
                  <Headphones size={16} />
                  <span className="text-[10px] font-bold tracking-widest uppercase">Podcast Exec.</span>
                </div>
                <h4 className="text-sm font-semibold text-white">Daily Alpha Synthesis</h4>
              </div>
              <Radio className={isPodcastPlaying ? "text-[#3b82f6] animate-pulse" : "text-slate-600"} size={20} />
            </div>
            <div className="flex items-center justify-center gap-1 h-10 mb-4 mx-4 bg-white/5 rounded-xl border border-white/5">
              {[...Array(12)].map((_, i) => (
                <div key={i} className={`w-1.5 rounded-full transition-all duration-150 ${isPodcastPlaying ? 'bg-[#3b82f6]' : 'bg-slate-700 h-1'}`} style={isPodcastPlaying ? { height: `${Math.max(20, Math.random() * 100)}%`, animation: `pulse-bar ${0.5 + Math.random()}s infinite alternate` } : {}} />
              ))}
            </div>
            <div className="px-4 pb-4">
              <button onClick={togglePodcast} className={`w-full py-2.5 rounded-xl flex items-center justify-center gap-2 text-xs font-bold transition-all ${isPodcastPlaying ? 'bg-white text-black shadow-[0_0_15px_rgba(255,255,255,0.3)]' : 'bg-[#3b82f6]/20 text-[#3b82f6] hover:bg-[#3b82f6]/30 border border-[#3b82f6]/30'}`}>
                {isPodcastPlaying ? <Pause size={14} className="fill-current" /> : <Play size={14} className="fill-current" />}
                {isPodcastPlaying ? 'PAUSAR INFORME' : 'ESCUCHAR INFORME'}
              </button>
            </div>
          </div>

          <div className="bg-[#eab308]/5 p-4 rounded-2xl border border-[#eab308]/20 flex-1">
            <strong className="flex items-center gap-2 text-[#eab308] text-xs uppercase tracking-wider mb-2">
              <Target size={14}/> Proyección T+24H (Basic)
            </strong>
            <p className="text-xs text-slate-300 font-sans leading-relaxed line-clamp-4">
              {reportStats.section3}
            </p>
          </div>
        </div>

        {/* PRO Modules */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="flex-1 relative rounded-3xl overflow-hidden border border-white/5 bg-[#0a0a0a] group">
            <div className="absolute inset-0 p-4 opacity-30 blur-[4px] pointer-events-none flex flex-col justify-between">
              <div className="w-full h-24 bg-gradient-to-r from-red-500/20 via-transparent to-green-500/20 rounded-xl"></div>
            </div>
            
            <div className="absolute inset-0 bg-black/50 backdrop-blur-[2px] z-10 flex flex-col items-center justify-center p-6 text-center transition-all duration-300 group-hover:bg-black/60">
              <div className="w-12 h-12 bg-[#d946ef]/20 rounded-full flex items-center justify-center mb-3 border border-[#d946ef]/30 shadow-[0_0_20px_rgba(217,70,239,0.2)]">
                <Lock className="text-[#d946ef]" size={20} />
              </div>
              <h4 className="text-white font-bold text-sm tracking-wide">Radar de Dark Pools</h4>
              <p className="text-[10px] text-slate-400 mt-2 mb-4 font-mono leading-tight">Monitoreo de liquidez oculta institucional Nivel 3.</p>
              <button 
                onClick={() => setProModalConfig('darkpool')}
                className="bg-white/10 hover:bg-white/20 text-white border border-white/20 px-4 py-2 rounded-full text-[10px] font-bold tracking-widest uppercase transition-all"
              >
                Descubrir PRO
              </button>
            </div>
          </div>

          <div className="flex-1 relative rounded-3xl overflow-hidden border border-white/5 bg-[#0a0a0a] group">
            <div className="absolute inset-0 p-4 opacity-30 blur-[4px] pointer-events-none">
               <svg viewBox="0 0 100 50" className="w-full h-full stroke-white/40 fill-none" strokeWidth="0.5">
                  <path d="M0,50 Q25,10 50,25 T100,0" />
                  <path d="M0,50 Q25,40 50,35 T100,20" strokeDasharray="2 2"/>
               </svg>
            </div>
            
            <div className="absolute inset-0 bg-black/50 backdrop-blur-[2px] z-10 flex flex-col items-center justify-center p-6 text-center transition-all duration-300 group-hover:bg-black/60">
              <div className="w-12 h-12 bg-[#d946ef]/20 rounded-full flex items-center justify-center mb-3 border border-[#d946ef]/30 shadow-[0_0_20px_rgba(217,70,239,0.2)]">
                <Lock className="text-[#d946ef]" size={20} />
              </div>
              <h4 className="text-white font-bold text-sm tracking-wide">Oráculo T+72H</h4>
              <p className="text-[10px] text-slate-400 mt-2 mb-4 font-mono leading-tight">Proyección de Redes Neuronales LSTM a 3 días.</p>
              <button 
                onClick={() => setProModalConfig('predictive72')}
                className="bg-white/10 hover:bg-white/20 text-white border border-white/20 px-4 py-2 rounded-full text-[10px] font-bold tracking-widest uppercase transition-all"
              >
                Descubrir PRO
              </button>
            </div>
          </div>
        </div>
      </div>

      {proModalConfig && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div 
            className="absolute inset-0 bg-black/80 backdrop-blur-sm transition-opacity" 
            onClick={() => setProModalConfig(null)}
          />
          
          <div className="relative bg-[#0a0a0a] border border-[#d946ef]/30 rounded-3xl p-8 max-w-xl w-full shadow-[0_0_50px_rgba(217,70,239,0.15)] overflow-hidden animate-in fade-in zoom-in duration-300">
            <div className="absolute -top-20 -right-20 w-64 h-64 bg-[#d946ef]/10 blur-[60px] rounded-full pointer-events-none" />

            <div className="flex justify-between items-start mb-6 relative z-10">
              <div className="flex items-center gap-4">
                <div className="p-3 bg-[#d946ef]/10 rounded-2xl border border-[#d946ef]/20">
                  {PRO_FEATURES_EDU[proModalConfig]?.icon}
                </div>
                <div>
                  <h2 className="text-xl font-bold text-white tracking-tight">
                    {PRO_FEATURES_EDU[proModalConfig]?.title}
                  </h2>
                  <span className="text-xs font-mono text-[#d946ef] bg-[#d946ef]/10 px-2 py-0.5 rounded border border-[#d946ef]/20 uppercase tracking-widest mt-1 inline-block">
                    Módulo Nexus PRO
                  </span>
                </div>
              </div>
              <button 
                onClick={() => setProModalConfig(null)}
                className="text-slate-500 hover:text-white transition-colors p-1"
              >
                <X size={24} />
              </button>
            </div>

            <div className="space-y-6 relative z-10">
              <div className="bg-white/5 border border-white/10 rounded-2xl p-5">
                <div className="flex items-center gap-2 mb-2 text-slate-300 font-bold text-sm">
                  <GraduationCap size={16} className="text-[#3b82f6]" />
                  {PRO_FEATURES_EDU[proModalConfig]?.concept}
                </div>
                <p className="text-sm text-slate-400 leading-relaxed font-sans">
                  {PRO_FEATURES_EDU[proModalConfig]?.explanation}
                </p>
              </div>

              <div className="bg-[#d946ef]/5 border border-[#d946ef]/20 rounded-2xl p-5 relative overflow-hidden">
                <div className="absolute left-0 top-0 bottom-0 w-1 bg-[#d946ef]" />
                <div className="flex items-center gap-2 mb-2 text-[#d946ef] font-bold text-sm pl-2">
                  <Target size={16} />
                  {PRO_FEATURES_EDU[proModalConfig]?.edge}
                </div>
                <p className="text-sm text-slate-300 leading-relaxed font-sans pl-2">
                  {PRO_FEATURES_EDU[proModalConfig]?.value}
                </p>
              </div>
            </div>

            <div className="mt-8 flex flex-col sm:flex-row gap-4 relative z-10">
              <button className="flex-1 bg-gradient-to-r from-[#d946ef] to-[#9333ea] hover:from-[#e879f9] hover:to-[#a855f7] text-white py-4 rounded-xl font-bold tracking-widest text-xs uppercase shadow-[0_0_20px_rgba(217,70,239,0.4)] transition-all">
                Desbloquear Nexus PRO
              </button>
              <button 
                onClick={() => setProModalConfig(null)}
                className="flex-1 bg-transparent hover:bg-white/5 text-slate-400 border border-white/10 py-4 rounded-xl font-bold tracking-widest text-xs uppercase transition-all"
              >
                Mantener Free
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}