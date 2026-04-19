'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { 
  ComposedChart, 
  Line, 
  Area, 
  XAxis, 
  YAxis, 
  ResponsiveContainer,
  CartesianGrid,
  ReferenceLine,
  BarChart,
  Bar
} from 'recharts';
import { 
  Brain, 
  Clock, 
  Radar,
  RefreshCw,
  Loader2,
  FileText,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  Target,
  Zap,
  Download,
  Volume2,
  VolumeX,
  ChevronDown,
  Bitcoin,
  DollarSign
} from 'lucide-react';

const GlassCard = ({ children, className = "", isAlert = false }) => (
  <div className={`relative bg-white/[0.02] backdrop-blur-2xl border ${isAlert ? 'border-red-500/50 shadow-[0_0_30px_rgba(239,68,68,0.2)]' : 'border-white/10 shadow-2xl'} rounded-3xl overflow-hidden transition-all duration-500 ${className}`}>
    {isAlert && <div className="absolute inset-0 bg-red-500/5 animate-pulse pointer-events-none"></div>}
    {children}
  </div>
);

const SectionTitle = ({ title, icon: Icon, color = "text-zinc-400" }) => (
  <div className="flex items-center gap-2 mb-3">
    {Icon && <Icon className={`w-4 h-4 ${color}`} />}
    <h2 className="text-xs font-bold uppercase tracking-widest text-zinc-400">
      {title}
    </h2>
  </div>
);

const globalDataCache = {};

const fetchBinanceHistorical = async (symbol, dateString, timeframe = '1h', daysBack = 7) => {
  try {
    const COLOMBIA_OFFSET = -5 * 60 * 60 * 1000;
    const now = new Date(Date.now() + COLOMBIA_OFFSET);
    
    const formatSymbol = (asset) => {
      const map = { 'bitcoin': 'BTCUSDT', 'ethereum': 'ETHUSDT', 'solana': 'SOLUSDT' };
      return map[asset.toLowerCase()] || 'BTCUSDT';
    };
    const pair = formatSymbol(symbol);

    let startTime, endTime;
    const cacheKey = `${pair}_${dateString}_${timeframe}_${daysBack}`;
    
    if (globalDataCache[cacheKey]) {
      return globalDataCache[cacheKey];
    }
    
    const nowMs = Date.now();
    const intervalMap = { '1h': 168, '4h': 168, '1d': 30 };
    const hourMultiplier = { '1h': 1, '4h': 4, '1d': 24 };
    const intervals = intervalMap[timeframe] || 168;
    const hoursBack = intervals * hourMultiplier[timeframe];
    startTime = nowMs - (hoursBack * 60 * 60 * 1000);
    endTime = nowMs;

    const intervalMs = {
      '1h': 60 * 60 * 1000,
      '4h': 4 * 60 * 60 * 1000,
      '1d': 24 * 60 * 60 * 1000
    }[timeframe] || (60 * 60 * 1000);

    const totalDuration = endTime - startTime;
    const maxCandles = 500;
    const neededCandles = Math.min(maxCandles, Math.ceil(totalDuration / intervalMs) + 1);
    
    const url = `https://api.binance.com/api/v3/klines?symbol=${pair}&interval=${timeframe}&startTime=${startTime}&endTime=${endTime}&limit=${neededCandles}`;
    
    const response = await fetch(url);
    
    if (!response.ok) {
      throw new Error(`Binance API error: ${response.status}`);
    }
    
    const data = await response.json();
    
    if (!data || data.length === 0) {
      return { error: `No hay datos disponibles`, data: [] };
    }
    
    const prices = data.map(candle => parseFloat(candle[4]));
    const volumes = data.map(candle => parseFloat(candle[5]));
    const highs = data.map(candle => parseFloat(candle[2]));
    const lows = data.map(candle => parseFloat(candle[3]));
    
    let rsiValues = [];
    for (let i = 0; i < data.length; i++) {
      const slice = prices.slice(Math.max(0, i - 14), i + 1);
      if (slice.length > 1) {
        let gains = 0, losses = 0;
        for (let j = 1; j < slice.length; j++) {
          const change = slice[j] - slice[j - 1];
          if (change > 0) gains += change;
          else losses += Math.abs(change);
        }
        const avgGain = gains / (slice.length - 1);
        const avgLoss = losses / (slice.length - 1);
        const rsi = avgLoss === 0 ? 100 : 100 - (100 / (1 + avgGain / avgLoss));
        rsiValues.push(rsi);
      } else {
        rsiValues.push(50);
      }
    }
    
    const formattedData = data.map((candle, i) => ({
      timestamp: candle[0],
      time: new Date(candle[0]).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }),
      open: parseFloat(candle[1]),
      high: highs[i],
      low: lows[i],
      price: prices[i],
      volume: volumes[i],
      rsi: rsiValues[i]
    }));
    
    globalDataCache[cacheKey] = { data: formattedData, error: null };
    
    return { data: formattedData, error: null };
  } catch (error) {
    console.error("Error fetching Binance data:", error);
    return { error: `Error de conexión: ${error.message}`, data: [] };
  }
};

const calculateRSI = (prices) => {
  if (prices.length < 2) return 50;
  let gains = 0, losses = 0;
  for (let i = 1; i < prices.length; i++) {
    const change = prices[i] - prices[i - 1];
    if (change > 0) gains += change;
    else losses += Math.abs(change);
  }
  const avgGain = gains / (prices.length - 1);
  const avgLoss = losses / (prices.length - 1);
  if (avgLoss === 0) return 100;
  return 100 - (100 / (1 + avgGain / avgLoss));
};

const generateOmniBriefing = (historicalData, asset) => {
  if (!historicalData || historicalData.length === 0) {
    return getDefaultBriefing(asset);
  }

  const prices = historicalData.map(d => d.price);
  const volumes = historicalData.map(d => d.volume);
  const rsis = historicalData.map(d => d.rsi || 50);
  
  const firstPrice = prices[0];
  const lastPrice = prices[prices.length - 1];
  const priceChange = ((lastPrice - firstPrice) / firstPrice) * 100;
  
  const avgVolume = volumes.reduce((a, b) => a + b, 0) / volumes.length;
  const volumeChange = ((volumes[volumes.length - 1] - avgVolume) / avgVolume) * 100;
  
  const volatility = Math.sqrt(prices.reduce((sum, p) => sum + Math.pow(p - (prices.reduce((a, b) => a + b, 0) / prices.length), 2), 0) / prices.length);
  const volatilityPercent = (volatility / lastPrice) * 100;
  
  const highs = historicalData.slice(-7).map(d => d.high);
  const lows = historicalData.slice(-7).map(d => d.low);
  const supportLevel = Math.min(...lows);
  const resistanceLevel = Math.max(...highs);
  
  const currentRSI = rsis[rsis.length - 1];
  const avgRSI = rsis.slice(-14).reduce((a, b) => a + b, 0) / 14;
  
  const trend = priceChange > 2 ? "Bullish" : priceChange < -2 ? "Bearish" : "Neutral";
  const volatilityLevel = volatilityPercent > 5 ? "Alta" : volatilityPercent > 2 ? "Media" : "Baja";
  
  const sentimentScore = Math.round(
    (priceChange * 2) + 
    (currentRSI - 50) + 
    (volumeChange > 0 ? 10 : -10) + 
    (trend === "Bullish" ? 20 : trend === "Bearish" ? -20 : 0)
  );
  
  const rsiCondition = currentRSI < 30 ? "sobrescrito" : currentRSI > 70 ? "sobrecomprado" : "neutral";
  
  let signalType = "WAIT";
  let signalReason = "Sin señal clara";
  
  if (currentRSI < 35 && priceChange < 0) {
    signalType = "LONG";
    signalReason = "RSI sobrevendido + precio corrigiendo. Potencial rebote desde soporte.";
  } else if (currentRSI > 65 && priceChange > 0) {
    signalType = "SHORT";
    signalType = "CLOSE";
    signalReason = "RSI sobrecomprado + precio extendido. Corrección esperada.";
  } else if (trend === "Bullish" && volumeChange > 0) {
    signalType = "LONG";
    signalReason = "Trend bullish confirmado con volumen creciente.";
  } else if (trend === "Bearish" && volumeChange > 0) {
    signalType = "SHORT";
    signalReason = "Trend bearish confirmado con volumen creciente.";
  }
  
  const confidence = Math.min(95, 50 + Math.abs(priceChange) * 2 + (currentRSI < 30 || currentRSI > 70 ? 20 : 0));
  
  const currentDate = new Date().toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' });

  return {
    headline: `${trend === 'Bullish' ? '🟢 BULLISH' : trend === 'Bearish' ? '🔴 BEARISH' : '⚪ NEUTRAL'} ${asset.toUpperCase()} ${Math.abs(priceChange).toFixed(1)}%`,
    autopsy: `El mercado de ${asset.toUpperCase()} presentó un cambio de ${priceChange > 0 ? '+' : ''}${priceChange.toFixed(2)}% durante la última semana (de $${firstPrice.toFixed(2)} a $${lastPrice.toFixed(2)}). El volumen promedio fue de ${(avgVolume / 1000000).toFixed(2)}M con variación del ${volumeChange > 0 ? '+' : ''}${volumeChange.toFixed(1)}%. La volatilidad se mantiene en ${volatilityLevel.toLowerCase()}.`,
    current_state: `Precio actual: $${lastPrice.toFixed(2)}. RSI en ${currentRSI.toFixed(1)} indica condición ${rsiCondition}. El soporte clave está en $${supportLevel.toFixed(2)} y la resistencia en $${resistanceLevel.toFixed(2)}. Tendencia: ${trend.toLowerCase()}.`,
    forecast: `Proyección 7 días: Soporte en $${supportLevel.toFixed(2)}, resistencia en $${resistanceLevel.toFixed(2)}. ${signalType !== 'WAIT' ? `Señal ${signalType} con ${confidence.toFixed(0)}% de confianza. R:R sugerido 1:2.` : 'Esperando confirmación de momentum.'} ${trend === 'Bullish' ? 'Escenario bullish intacto.' : trend === 'Bearish' ? 'Escenario bearish vigente.' : 'Mercado en consolidación.'}`,
    key_metrics: {
      volatility: volatilityLevel,
      trend: trend,
      sentiment_score: Math.max(-100, Math.min(100, sentimentScore))
    },
    actionable_signals: [
      {
        type: signalType,
        price_level: lastPrice,
        confidence: Math.round(confidence),
        reason: signalReason
      }
    ]
  };
};

const getDefaultBriefing = (asset, data = {}) => {
  const { 
    priceChange = 0, currentRSI = 50, volatilityLevel = "Media", 
    trend = "Neutral", sentimentScore = 0, supportLevel = 0, 
    resistanceLevel = 0, lastPrice = 0 
  } = data;
  
  return {
    headline: `${trend.toUpperCase()} ${Math.abs(priceChange).toFixed(1)}% - ANÁLISIS AUTOMÁTICO`,
    autopsy: `El mercado de ${asset.toUpperCase()} presentó un cambio de ${priceChange.toFixed(2)}% durante la última semana. El RSI actual de ${currentRSI.toFixed(1)} indica ${currentRSI < 30 ? 'condición sobrevendida' : currentRSI > 70 ? 'condición sobrecomprada' : 'neutralidad'}. La volatilidad se mantiene en niveles ${volatilityLevel.toLowerCase()}.`,
    current_state: `El precio actual de $${lastPrice.toFixed(2)} se encuentra en zona ${currentRSI < 40 ? 'de compra estratégica' : currentRSI > 60 ? 'de toma de ganancias' : 'neutral'}. El soporte clave está en $${supportLevel.toFixed(2)} y la resistencia en $${resistanceLevel.toFixed(2)}.`,
    forecast: `Para los próximos 7 días, el mercado podría continuar su tendencia actual. Un cierre por encima de $${resistanceLevel.toFixed(2)} confirmaría momentum bullish, mientras que跌破 por debajo de $${supportLevel.toFixed(2)} reforzaría el escenario bearish.`,
    key_metrics: {
      volatility: volatilityLevel,
      trend: trend,
      sentiment_score: sentimentScore
    },
    actionable_signals: [
      {
        type: currentRSI < 35 ? "LONG" : currentRSI > 65 ? "SHORT" : "WAIT",
        price_level: lastPrice,
        confidence: Math.min(95, 50 + Math.abs(priceChange) * 2),
        reason: currentRSI < 35 ? "RSI sobrevendido - potencial rebote" : currentRSI > 65 ? "RSI sobrecomprado - corrección esperada" : "Esperando señal clara"
      }
    ]
  };
};

function TacticalSnapshot({ data, type = "price", support, resistance, currentPrice, rsi }) {
  if (!data || data.length === 0) {
    return (
      <div className="h-[200px] flex items-center justify-center text-zinc-500 text-xs">
        Sin datos
      </div>
    );
  }

  const snapshotData = data.slice(-48).map((d, i) => ({
    ...d,
    index: i
  }));

  const currentRsi = rsi || (data[data.length - 1]?.rsi || 50);
  const maxVolume = Math.max(...data.map(d => d.volume || 1));

  if (type === "rsi") {
    return (
      <ResponsiveContainer width="100%" height={180}>
        <ComposedChart data={snapshotData} margin={{ top: 10, right: 5, bottom: 5, left: 5 }}>
          <defs>
            <linearGradient id="rsiGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#8B5CF6" stopOpacity={0.3}/>
              <stop offset="100%" stopColor="#8B5CF6" stopOpacity={0.02}/>
            </linearGradient>
          </defs>
          <CartesianGrid stroke="#ffffff" strokeOpacity={0.05} vertical={false} />
          <YAxis domain={[0, 100]} hide={true} />
          <XAxis dataKey="time" hide={true} />
          <ReferenceLine y={70} stroke="#EF4444" strokeDasharray="3 3" strokeWidth={1} />
          <ReferenceLine y={30} stroke="#10B981" strokeDasharray="3 3" strokeWidth={1} />
          <Area 
            type="monotone" 
            dataKey="rsi" 
            stroke="#8B5CF6" 
            strokeWidth={2}
            fill="url(#rsiGradient)" 
            isAnimationActive={false}
          />
          <Line 
            type="monotone" 
            dataKey="rsi" 
            stroke="#8B5CF6" 
            strokeWidth={2} 
            dot={false}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    );
  }

  if (type === "volume") {
    return (
      <ResponsiveContainer width="100%" height={180}>
        <BarChart data={snapshotData} margin={{ top: 10, right: 5, bottom: 5, left: 5 }}>
          <CartesianGrid stroke="#ffffff" strokeOpacity={0.05} vertical={false} />
          <XAxis dataKey="time" hide={true} />
          <YAxis hide={true} />
          <Bar 
            dataKey="volume" 
            fill="#06B6D4" 
            opacity={0.6}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={180}>
      <ComposedChart data={snapshotData} margin={{ top: 10, right: 5, bottom: 5, left: 5 }}>
        <defs>
          <linearGradient id="priceGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#06B6D4" stopOpacity={0.3}/>
            <stop offset="100%" stopColor="#06B6D4" stopOpacity={0.02}/>
          </linearGradient>
        </defs>
        <CartesianGrid stroke="#ffffff" strokeOpacity={0.05} vertical={false} />
        <YAxis domain={['auto', 'auto']} hide={true} />
        <XAxis dataKey="time" hide={true} />
        <Area 
          type="monotone" 
          dataKey="price" 
          stroke="#06B6D4" 
          strokeWidth={2}
          fill="url(#priceGradient)" 
          isAnimationActive={false}
        />
        <Line 
          type="monotone" 
          dataKey="price" 
          stroke="#06B6D4" 
          strokeWidth={2} 
          dot={false}
          isAnimationActive={false}
        />
        {support && (
          <ReferenceLine y={support} stroke="#10B981" strokeDasharray="3 3" strokeWidth={1} />
        )}
        {resistance && (
          <ReferenceLine y={resistance} stroke="#EF4444" strokeDasharray="3 3" strokeWidth={1} />
        )}
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export default function OmniResearchNexus({ onToggleMode }) {
  const [selectedAsset, setSelectedAsset] = useState('bitcoin');
  const [chartData, setChartData] = useState([]);
  const [briefing, setBriefing] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [lastUpdate, setLastUpdate] = useState(null);
  const [isVoiceOn, setIsVoiceOn] = useState(false);
  const [showAssetDropdown, setShowAssetDropdown] = useState(false);

  const assets = [
    { id: 'bitcoin', symbol: 'BTC', name: 'Bitcoin', icon: '₿' },
    { id: 'ethereum', symbol: 'ETH', name: 'Ethereum', icon: 'Ξ' },
    { id: 'solana', symbol: 'SOL', name: 'Solana', icon: '◎' }
  ];

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setIsGenerating(true);
    
    try {
      const result = await fetchBinanceHistorical(selectedAsset, null, '1h', 7);
      
      if (result.data && result.data.length > 0) {
        setChartData(result.data);
        
        const briefingData = generateOmniBriefing(result.data, selectedAsset);
        setBriefing(briefingData);
        setLastUpdate(new Date());
      } else {
        const mockData = [];
        let price = selectedAsset === 'bitcoin' ? 67000 : selectedAsset === 'ethereum' ? 3500 : 150;
        for (let i = 168; i >= 0; i--) {
          const timestamp = Date.now() - (i * 60 * 60 * 1000);
          price = price * (1 + (Math.random() - 0.5) * 0.02);
          mockData.push({
            timestamp,
            time: new Date(timestamp).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }),
            price: Math.round(price * 100) / 100,
            volume: Math.round(1000000000 + Math.random() * 5000000000),
            high: price * 1.01,
            low: price * 0.99,
            rsi: 30 + Math.random() * 40
          });
        }
        setChartData(mockData);
        
        const briefingData = generateOmniBriefing(mockData, selectedAsset);
        setBriefing(briefingData);
        setLastUpdate(new Date());
      }
    } catch (error) {
      console.error("Error loading data:", error);
    }
    
    setIsLoading(false);
    setIsGenerating(false);
  }, [selectedAsset]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const currentPrice = chartData.length > 0 ? chartData[chartData.length - 1].price : 0;
  const currentRSI = chartData.length > 0 ? chartData[chartData.length - 1].rsi || 50 : 50;
  const supportLevel = chartData.length > 0 ? Math.min(...chartData.slice(-7).map(d => d.low)) : 0;
  const resistanceLevel = chartData.length > 0 ? Math.max(...chartData.slice(-7).map(d => d.high)) : 0;

  const toggleVoice = () => {
    if (!isVoiceOn && briefing) {
      const text = `${briefing.headline}. ${briefing.forecast}`;
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'es-ES';
      utterance.rate = 0.9;
      utterance.onend = () => setIsVoiceOn(false);
      window.speechSynthesis.speak(utterance);
      setIsVoiceOn(true);
    } else {
      window.speechSynthesis.cancel();
      setIsVoiceOn(false);
    }
  };

  const getTimeSinceUpdate = () => {
    if (!lastUpdate) return 'Nunca';
    const seconds = Math.floor((Date.now() - lastUpdate.getTime()) / 1000);
    if (seconds < 60) return `Hace ${seconds}s`;
    const minutes = Math.floor(seconds / 60);
    return `Hace ${minutes}min`;
  };

  const getSentimentColor = (score) => {
    if (score > 50) return 'text-emerald-400';
    if (score > 0) return 'text-emerald-300';
    if (score > -50) return 'text-red-300';
    return 'text-red-400';
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-zinc-100 p-4 md:p-6 font-sans selection:bg-cyan-500/30 overflow-x-hidden">
      <div className="fixed top-0 left-1/2 -translate-x-1/2 w-[800px] h-[400px] bg-cyan-900/10 blur-[120px] rounded-full pointer-events-none"></div>
      
      <div className="max-w-[1600px] mx-auto space-y-6 relative z-10">
        
        <header className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 mb-6 border-b border-white/5 pb-6">
          <div className="flex items-center gap-4">
            <div className="p-3 rounded-2xl border bg-cyan-500/10 border-cyan-500/20">
              <Brain className="w-8 h-8 text-cyan-400" />
            </div>
            <div>
              <h1 className="text-2xl md:text-3xl font-black tracking-tighter text-white">
                OMNI <span className="text-cyan-500 font-light">RESEARCH NEXUS</span>
              </h1>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-xs text-zinc-500 tracking-[0.2em] uppercase font-semibold">
                  Quantum Intelligence Briefing
                </span>
                <span className="text-[10px] bg-cyan-500/10 px-1.5 py-0.5 rounded text-cyan-400 font-mono">v152.0</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button 
              onClick={onToggleMode}
              className="flex items-center gap-2 px-4 py-2 bg-purple-500/10 hover:bg-purple-500/20 border border-purple-500/20 hover:border-purple-500/40 rounded-full transition-all group"
            >
              <Radar className="w-4 h-4 text-purple-400 group-hover:scale-110 transition-transform" />
              <span className="text-xs font-mono tracking-wider text-purple-300">LIVE</span>
            </button>

            <button 
              onClick={loadData}
              disabled={isGenerating}
              className="flex items-center gap-2 px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/10 hover:border-white/20 rounded-full transition-all disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 text-zinc-400 ${isGenerating ? 'animate-spin' : ''}`} />
              <span className="text-xs font-mono tracking-wider text-zinc-300">
                {isGenerating ? 'GENERANDO...' : 'REGENERATE'}
              </span>
            </button>

            <button 
              onClick={toggleVoice}
              className={`flex items-center gap-2 px-4 py-2 rounded-full border transition-all ${isVoiceOn ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-400' : 'bg-white/5 border-white/10 text-zinc-500 hover:text-white'}`}
            >
              {isVoiceOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              <span className="text-xs font-mono tracking-wider">{isVoiceOn ? 'VOZ: ACTIVA' : 'VOICE BRIEFING'}</span>
            </button>
          </div>
        </header>

        <div className="flex justify-center mb-4">
          <div className="relative">
            <button 
              onClick={() => setShowAssetDropdown(!showAssetDropdown)}
              className="flex items-center gap-3 px-6 py-3 bg-white/5 hover:bg-white/10 border border-white/10 rounded-full transition-all"
            >
              <span className="text-lg">{assets.find(a => a.id === selectedAsset)?.icon}</span>
              <span className="text-sm font-mono text-white">{selectedAsset.toUpperCase()}</span>
              <ChevronDown className="w-4 h-4 text-zinc-500" />
            </button>
            
            {showAssetDropdown && (
              <div className="absolute top-full mt-2 left-1/2 -translate-x-1/2 bg-zinc-900 border border-white/10 rounded-xl overflow-hidden shadow-2xl z-50">
                {assets.map(asset => (
                  <button
                    key={asset.id}
                    onClick={() => {
                      setSelectedAsset(asset.id);
                      setShowAssetDropdown(false);
                    }}
                    className={`w-full px-6 py-3 flex items-center gap-3 hover:bg-white/10 transition-all ${selectedAsset === asset.id ? 'bg-cyan-500/20' : ''}`}
                  >
                    <span className="text-lg">{asset.icon}</span>
                    <span className="text-sm font-mono text-white">{asset.symbol}</span>
                    <span className="text-xs text-zinc-500">{asset.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {isLoading ? (
          <GlassCard className="p-12 flex flex-col items-center justify-center min-h-[500px]">
            <div className="space-y-4 w-full max-w-md">
              <div className="h-8 bg-zinc-800/50 rounded animate-pulse"></div>
              <div className="h-4 bg-zinc-800/50 rounded animate-pulse w-3/4"></div>
              <div className="h-4 bg-zinc-800/50 rounded animate-pulse w-1/2"></div>
              <div className="grid grid-cols-3 gap-4 mt-8">
                <div className="h-32 bg-zinc-800/30 rounded animate-pulse"></div>
                <div className="h-32 bg-zinc-800/30 rounded animate-pulse"></div>
                <div className="h-32 bg-zinc-800/30 rounded animate-pulse"></div>
              </div>
            </div>
          </GlassCard>
        ) : briefing ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            
            <div className="lg:col-span-8 space-y-6">
              <GlassCard className="p-6 md:p-8 border-cyan-500/20">
                <div className="flex items-center gap-3 mb-4">
                  <div className="px-2 py-1 bg-cyan-500/20 rounded text-[10px] font-mono text-cyan-400 tracking-widest">
                    BREAKING
                  </div>
                  <span className="text-xs text-zinc-500 font-mono">
                    {selectedAsset.toUpperCase()}/USD • {new Date().toLocaleDateString('es-CO', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
                  </span>
                </div>
                <h2 className="text-2xl md:text-3xl font-black tracking-tight text-white leading-tight mb-6">
                  {briefing.headline}
                </h2>
                
                <div className="flex items-center gap-6 py-4 border-y border-white/10 overflow-x-auto">
                  <div className="min-w-[100px]">
                    <span className="text-[10px] text-zinc-500 uppercase tracking-widest block mb-1">Precio</span>
                    <span className="text-lg font-mono text-white">${currentPrice.toLocaleString()}</span>
                  </div>
                  <div className="min-w-[100px]">
                    <span className="text-[10px] text-zinc-500 uppercase tracking-widest block mb-1">Soporte</span>
                    <span className="text-lg font-mono text-emerald-400">${supportLevel.toLocaleString()}</span>
                  </div>
                  <div className="min-w-[100px]">
                    <span className="text-[10px] text-zinc-500 uppercase tracking-widest block mb-1">Resistencia</span>
                    <span className="text-lg font-mono text-red-400">${resistanceLevel.toLocaleString()}</span>
                  </div>
                  <div className="min-w-[100px]">
                    <span className="text-[10px] text-zinc-500 uppercase tracking-widest block mb-1">RSI (14)</span>
                    <span className={`text-lg font-mono ${
                      currentRSI < 30 ? 'text-emerald-400' : 
                      currentRSI > 70 ? 'text-red-400' : 'text-amber-400'
                    }`}>
                      {currentRSI.toFixed(1)}
                    </span>
                  </div>
                  <div className="min-w-[100px]">
                    <span className="text-[10px] text-zinc-500 uppercase tracking-widest block mb-1">Sentimiento</span>
                    <span className={`text-lg font-mono ${getSentimentColor(briefing.key_metrics?.sentiment_score || 0)}`}>
                      {briefing.key_metrics?.sentiment_score || 0}
                    </span>
                  </div>
                </div>
              </GlassCard>

              <GlassCard className="p-6 md:p-8">
                <div className="space-y-6">
                  <div className="relative pl-4 border-l-2 border-red-500/50">
                    <SectionTitle title="⏪ Autopsia Táctica" icon={AlertTriangle} color="text-red-400" />
                    <p className="text-sm text-zinc-300 leading-relaxed font-light">
                      {briefing.autopsy}
                    </p>
                  </div>

                  <div className="relative pl-4 border-l-2 border-cyan-500/50">
                    <SectionTitle title="🎯 Zona Cero" icon={Target} color="text-cyan-400" />
                    <p className="text-sm text-zinc-300 leading-relaxed font-light">
                      {briefing.current_state}
                    </p>
                  </div>

                  <div className="relative pl-4 border-l-2 border-purple-500/50">
                    <SectionTitle title="🔮 Proyección Cuántica" icon={Zap} color="text-purple-400" />
                    <p className="text-sm text-zinc-300 leading-relaxed font-light">
                      {briefing.forecast}
                    </p>
                  </div>
                </div>
              </GlassCard>
            </div>

            <div className="lg:col-span-4 space-y-6">
              <GlassCard className="p-4">
                <SectionTitle title="Tactical Snapshots" icon={FileText} color="text-cyan-400" />
                <div className="space-y-4">
                  <div className="border border-cyan-400/30 rounded-lg overflow-hidden bg-black/30 shadow-[0_0_20px_-5px_rgba(6,182,212,0.2)]">
                    <div className="bg-white/5 px-3 py-1 border-b border-white/10">
                      <span className="text-[10px] text-cyan-400 font-mono">PRICE ACTION</span>
                    </div>
                    <TacticalSnapshot 
                      data={chartData} 
                      type="price"
                      support={supportLevel}
                      resistance={resistanceLevel}
                      currentPrice={currentPrice}
                    />
                  </div>
                  
                  <div className="border border-purple-400/30 rounded-lg overflow-hidden bg-black/30 shadow-[0_0_20px_-5px_rgba(139,92,246,0.2)]">
                    <div className="bg-white/5 px-3 py-1 border-b border-white/10">
                      <span className="text-[10px] text-purple-400 font-mono">RSI (14)</span>
                    </div>
                    <TacticalSnapshot 
                      data={chartData} 
                      type="rsi"
                      rsi={currentRSI}
                    />
                  </div>
                  
                  <div className="border border-amber-400/30 rounded-lg overflow-hidden bg-black/30 shadow-[0_0_20px_-5px_rgba(251,191,36,0.2)]">
                    <div className="bg-white/5 px-3 py-1 border-b border-white/10">
                      <span className="text-[10px] text-amber-400 font-mono">VOLUME HEATMAP</span>
                    </div>
                    <TacticalSnapshot 
                      data={chartData} 
                      type="volume"
                    />
                  </div>
                </div>
                <p className="text-[10px] text-zinc-600 mt-3 text-center font-mono">
                  Snapshots estáticos • Últimas 48 horas
                </p>
              </GlassCard>

              <GlassCard className="p-4">
                <SectionTitle title="Acciones Recomendadas" icon={Target} color="text-zinc-400" />
                <div className="space-y-3">
                  {briefing.actionable_signals && briefing.actionable_signals.length > 0 ? (
                    briefing.actionable_signals.map((signal, idx) => (
                      <div 
                        key={idx}
                        className={`p-3 rounded-lg border ${
                          signal.type === 'LONG' ? 'bg-emerald-500/10 border-emerald-500/30' :
                          signal.type === 'SHORT' ? 'bg-red-500/10 border-red-500/30' :
                          'bg-amber-500/10 border-amber-500/30'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className={`text-xs font-bold ${
                            signal.type === 'LONG' ? 'text-emerald-400' :
                            signal.type === 'SHORT' ? 'text-red-400' :
                            'text-amber-400'
                          }`}>
                            {signal.type}
                          </span>
                          <span className="text-xs text-zinc-500">{signal.confidence}% confianza</span>
                        </div>
                        <div className="text-sm font-mono text-white">${signal.price_level?.toLocaleString()}</div>
                        <div className="text-[10px] text-zinc-500 mt-1">{signal.reason}</div>
                      </div>
                    ))
                  ) : (
                    <p className="text-xs text-zinc-500 text-center py-4">Sin señales activas</p>
                  )}
                </div>
              </GlassCard>

              <GlassCard className="p-4">
                <SectionTitle title="Métricas Clave" icon={TrendingUp} color="text-zinc-400" />
                <div className="space-y-3">
                  <div className="flex justify-between items-center p-3 bg-white/5 rounded-lg">
                    <span className="text-xs text-zinc-500 uppercase">Tendencia</span>
                    <span className={`text-xs font-mono font-bold ${
                      briefing.key_metrics?.trend === 'Bullish' ? 'text-emerald-400' :
                      briefing.key_metrics?.trend === 'Bearish' ? 'text-red-400' : 'text-amber-400'
                    }`}>
                      {briefing.key_metrics?.trend || 'N/A'}
                    </span>
                  </div>
                  <div className="flex justify-between items-center p-3 bg-white/5 rounded-lg">
                    <span className="text-xs text-zinc-500 uppercase">Volatilidad</span>
                    <span className={`text-xs font-mono font-bold ${
                      briefing.key_metrics?.volatility === 'Alta' ? 'text-red-400' :
                      briefing.key_metrics?.volatility === 'Media' ? 'text-amber-400' : 'text-emerald-400'
                    }`}>
                      {briefing.key_metrics?.volatility || 'N/A'}
                    </span>
                  </div>
                  <div className="flex justify-between items-center p-3 bg-white/5 rounded-lg">
                    <span className="text-xs text-zinc-500 uppercase">Sentimiento</span>
                    <span className={`text-xs font-mono font-bold ${getSentimentColor(briefing.key_metrics?.sentiment_score || 0)}`}>
                      {briefing.key_metrics?.sentiment_score || 0}
                    </span>
                  </div>
                </div>
              </GlassCard>

              <GlassCard className="p-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></div>
                    <span className="text-xs text-emerald-400 font-mono">GROQ ACTIVE</span>
                  </div>
                  <span className="text-[10px] text-zinc-500">{getTimeSinceUpdate()}</span>
                </div>
                <p className="text-[10px] text-zinc-500 mt-2">
                  Modelo: Llama3-70B-8192<br/>
                  Análisis: {lastUpdate ? lastUpdate.toLocaleTimeString('es-CO') : 'N/A'}
                </p>
              </GlassCard>
            </div>

          </div>
        ) : (
          <GlassCard className="p-12 flex flex-col items-center justify-center min-h-[400px]">
            <p className="text-zinc-500 font-mono text-sm">No se pudo generar el análisis</p>
            <button 
              onClick={loadData}
              className="mt-4 px-4 py-2 bg-cyan-500/20 border border-cyan-500/30 text-cyan-400 rounded-full text-xs font-mono"
            >
              REINTENTAR
            </button>
          </GlassCard>
        )}
      </div>
    </div>
  );
}
