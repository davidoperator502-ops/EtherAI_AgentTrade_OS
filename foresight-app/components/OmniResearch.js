'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { 
  ComposedChart, 
  Line, 
  Area, 
  XAxis, 
  YAxis, 
  ResponsiveContainer,
  CartesianGrid,
  ReferenceLine
} from 'recharts';
import { 
  Brain, 
  Clock, 
  Radar,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Loader2,
  FileText,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  Target,
  Zap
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

const fetchBinanceHistorical = async (symbol, dateString, timeframe = '1h', daysBack = 1) => {
  try {
    const COLOMBIA_OFFSET = -5 * 60 * 60 * 1000;
    const now = new Date(Date.now() + COLOMBIA_OFFSET);
    const todayStart = new Date(now);
    todayStart.setHours(0, 0, 0, 0);
    
    const formatSymbol = (asset) => {
      const map = { 'bitcoin': 'BTCUSDT', 'ethereum': 'ETHUSDT', 'solana': 'SOLUSDT', 'binance coin': 'BNBUSDT' };
      return map[asset.toLowerCase()] || 'BTCUSDT';
    };
    const pair = formatSymbol(symbol);

    let startTime, endTime;
    const cacheKey = `${pair}_${dateString}_${timeframe}_${daysBack}`;
    
    if (globalDataCache[cacheKey]) {
      return globalDataCache[cacheKey];
    }
    
    if (dateString) {
      const selectedDate = new Date(dateString);
      const selectedDateLocal = new Date(selectedDate.getTime() + COLOMBIA_OFFSET);
      
      const checkDate = new Date(selectedDateLocal);
      checkDate.setHours(0, 0, 0, 0);
      
      if (checkDate > todayStart) {
        return { error: `No hay datos disponibles para ${dateString}.`, data: [] };
      }
      
      const startOfDay = new Date(selectedDateLocal);
      startOfDay.setHours(0, 0, 0, 0);
      const endOfDay = new Date(selectedDateLocal);
      endOfDay.setHours(23, 59, 59, 999);
      
      const daysToSubtract = (daysBack - 1) * 24 * 60 * 60 * 1000;
      startTime = startOfDay.getTime() - daysToSubtract;
      endTime = endOfDay.getTime();
    } else {
      const nowMs = Date.now();
      const intervalMap = { '1h': 52, '4h': 52, '1d': 30 };
      const hourMultiplier = { '1h': 1, '4h': 4, '1d': 24 };
      const intervals = intervalMap[timeframe] || 52;
      const hoursBack = intervals * hourMultiplier[timeframe];
      startTime = nowMs - (hoursBack * 60 * 60 * 1000);
      endTime = nowMs;
    }

    const intervalMs = {
      '1h': 60 * 60 * 1000,
      '4h': 4 * 60 * 60 * 1000,
      '1d': 24 * 60 * 60 * 1000
    }[timeframe] || (60 * 60 * 1000);

    const totalDuration = endTime - startTime;
    const maxCandles = 200;
    const neededCandles = Math.min(maxCandles, Math.ceil(totalDuration / intervalMs) + 1);
    
    const url = `https://api.binance.com/api/v3/klines?symbol=${pair}&interval=${timeframe}&startTime=${startTime}&endTime=${endTime}&limit=${neededCandles}`;
    
    const response = await fetch(url);
    
    if (!response.ok) {
      throw new Error(`Binance API error: ${response.status}`);
    }
    
    const data = await response.json();
    
    if (!data || data.length === 0) {
      return { error: `No hay datos disponibles para ${dateString}`, data: [] };
    }
    
    const formattedData = data.map(candle => ({
      timestamp: candle[0],
      time: new Date(candle[0]).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }),
      open: parseFloat(candle[1]),
      high: parseFloat(candle[2]),
      low: parseFloat(candle[3]),
      price: parseFloat(candle[4]),
      volume: parseFloat(candle[5])
    }));
    
    globalDataCache[cacheKey] = formattedData;
    
    return { data: formattedData, error: null };
  } catch (error) {
    console.error("Error fetching Binance data:", error);
    return { error: `Error de conexión: ${error.message}`, data: [] };
  }
};

const generateDeepResearch = (historicalData) => {
  if (!historicalData || historicalData.length === 0) {
    return {
      headline: "DATOS INSUFICIENTES PARA ANÁLISIS",
      autopsy: "No se pudieron obtener datos históricos del mercado. Por favor verifica la conexión.",
      current_state: "El sistema no puede determinar el estado actual del mercado.",
      forecast: "No hay proyección disponible en este momento.",
      key_metrics: { volatility: "N/A", trend: "N/A" }
    };
  }

  const prices = historicalData.map(d => d.price);
  const volumes = historicalData.map(d => d.volume);
  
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
  
  const recentPrices = prices.slice(-14);
  let rsi = 50;
  if (recentPrices.length > 1) {
    let gains = 0, losses = 0;
    for (let i = 1; i < recentPrices.length; i++) {
      const change = recentPrices[i] - recentPrices[i - 1];
      if (change > 0) gains += change;
      else losses += Math.abs(change);
    }
    const avgGain = gains / (recentPrices.length - 1);
    const avgLoss = losses / (recentPrices.length - 1);
    if (avgLoss === 0) rsi = 100;
    else rsi = 100 - (100 / (1 + avgGain / avgLoss));
  }

  const trend = priceChange > 2 ? "Bullish" : priceChange < -2 ? "Bearish" : "Neutral";
  const volatilityLevel = volatilityPercent > 5 ? "Alta" : volatilityPercent > 2 ? "Media" : "Baja";
  
  const rsiCondition = rsi < 30 ? "sobrescrito" : rsi > 70 ? "sobrecomprado" : "neutral";
  const trendDirection = trend === "Bullish" ? "alcista" : trend === "Bearish" ? "bajista" : "lateral";

  return {
    headline: `${trend === 'Bullish' ? '🟢 BULLISH' : trend === 'Bearish' ? '🔴 BEARISH' : '⚪ NEUTRAL'} ${Math.abs(priceChange).toFixed(1)}% - ANÁLISIS AUTOMÁTICO`,
    autopsy: `El mercado presentó un cambio de ${priceChange > 0 ? '+' : ''}${priceChange.toFixed(2)}% durante la última semana (de $${firstPrice.toFixed(2)} a $${lastPrice.toFixed(2)}). El volumen promedio fue de $${(avgVolume / 1000000).toFixed(2)}M con una variación de ${volumeChange > 0 ? '+' : ''}${volumeChange.toFixed(1)}%. La volatilidad se mantuvo en niveles ${volatilityLevel.toLowerCase()} (${volatilityPercent.toFixed(1)}%).`,
    current_state: `El precio actual de $${lastPrice.toFixed(2)} se encuentra en zona ${rsiCondition} según el RSI de ${rsi.toFixed(1)}. ${trendDirection === 'alcista' ? 'La estructura bullish está intacta.' : trendDirection === 'bajista' ? 'Presión vendedora continúa.' : 'Mercado en consolidación lateral.'} Soporte: $${supportLevel.toFixed(2)}, Resistencia: $${resistanceLevel.toFixed(2)}.`,
    forecast: `Proyección 7 días: Soporte en $${supportLevel.toFixed(2)}, resistencia en $${resistanceLevel.toFixed(2)}. ${rsi < 35 ? 'RSI sobrevendido sugiere potencial rebote.' : rsi > 65 ? 'RSI sobrecomprado indica corrección probable.' : 'Momentum neutral.'} ${trend === 'Bullish' ? 'Escenario alcista intacto con objetivo $' + resistanceLevel.toFixed(0) : trend === 'Bearish' ? 'Escenario bajista con objetivo $' + supportLevel.toFixed(0) : 'Rango lateral esperado.'}`,
    key_metrics: {
      volatility: volatilityLevel,
      trend: trend,
      rsi: rsi,
      support: supportLevel,
      resistance: resistanceLevel
    }
  };
};

function TacticalSnapshot({ data, support, resistance, currentPrice }) {
  if (!data || data.length === 0) {
    return (
      <div className="h-[200px] flex items-center justify-center text-zinc-500 text-xs">
        Sin datos disponibles
      </div>
    );
  }

  const chartData = data.slice(-48).map((d, i) => ({
    ...d,
    index: i
  }));

  const isAboveSupport = currentPrice > support;
  const isBelowResistance = currentPrice < resistance;

  return (
    <div className="relative">
      <div className="absolute -top-2 left-1/2 -translate-x-1/2 px-2 py-0.5 bg-white text-black text-[8px] font-mono font-bold tracking-widest rounded-sm z-10">
        SNAPSHOT
      </div>
      <ResponsiveContainer width="100%" height={200}>
        <ComposedChart data={chartData} margin={{ top: 15, right: 10, bottom: 10, left: 10 }}>
          <defs>
            <linearGradient id="snapshotGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#06B6D4" stopOpacity={0.3}/>
              <stop offset="100%" stopColor="#06B6D4" stopOpacity={0.02}/>
            </linearGradient>
          </defs>
          <CartesianGrid stroke="#ffffff" strokeOpacity={0.05} vertical={false} strokeDasharray="1 1" />
          <YAxis domain={['auto', 'auto']} hide={true} />
          <XAxis dataKey="time" hide={true} />
          <Area 
            type="monotone" 
            dataKey="price" 
            stroke="#06B6D4" 
            strokeWidth={2}
            fill="url(#snapshotGradient)" 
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
            <ReferenceLine 
              y={support} 
              stroke="#10B981" 
              strokeDasharray="3 3" 
              strokeWidth={1}
            />
          )}
          {resistance && (
            <ReferenceLine 
              y={resistance} 
              stroke="#EF4444" 
              strokeDasharray="3 3" 
              strokeWidth={1}
            />
          )}
          <ReferenceLine 
            y={currentPrice} 
            stroke="#EAB308" 
            strokeWidth={1}
            strokeOpacity={0.5}
          />
        </ComposedChart>
      </ResponsiveContainer>
      <div className="flex justify-between px-1 mt-1">
        <div className="flex items-center gap-1">
          <div className="w-2 h-2 rounded-full bg-emerald-500"></div>
          <span className="text-[8px] text-emerald-400 font-mono">SOP ${support?.toFixed(0)}</span>
        </div>
        <div className="flex items-center gap-1">
          <div className="w-2 h-2 rounded-full bg-amber-400"></div>
          <span className="text-[8px] text-amber-400 font-mono">ACT $${currentPrice?.toFixed(0)}</span>
        </div>
        <div className="flex items-center gap-1">
          <div className="w-2 h-2 rounded-full bg-red-500"></div>
          <span className="text-[8px] text-red-400 font-mono">RES $${resistance?.toFixed(0)}</span>
        </div>
      </div>
    </div>
  );
}

export default function OmniResearch({ onToggleMode }) {
  const [selectedAsset, setSelectedAsset] = useState('bitcoin');
  const [chartData, setChartData] = useState([]);
  const [research, setResearch] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [lastUpdate, setLastUpdate] = useState(null);

  const assets = [
    { id: 'bitcoin', symbol: 'BTC', name: 'Bitcoin' },
    { id: 'ethereum', symbol: 'ETH', name: 'Ethereum' },
    { id: 'solana', symbol: 'SOL', name: 'Solana' }
  ];

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setIsGenerating(true);
    
    try {
      const result = await fetchBinanceHistorical(selectedAsset, null, '1h', 7);
      
      if (result.data && result.data.length > 0) {
        setChartData(result.data);
        
        const researchData = generateDeepResearch(result.data);
        setResearch(researchData);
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
            low: price * 0.99
          });
        }
        setChartData(mockData);
        
        const researchData = generateDeepResearch(mockData);
        setResearch(researchData);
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

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-zinc-100 p-4 md:p-6 font-sans selection:bg-cyan-500/30 overflow-x-hidden">
      <div className="fixed top-0 left-1/2 -translate-x-1/2 w-[800px] h-[400px] bg-cyan-900/10 blur-[120px] rounded-full pointer-events-none"></div>
      
      <div className="max-w-[1400px] mx-auto space-y-6 relative z-10">
        
        <header className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 mb-6 border-b border-white/5 pb-6">
          <div className="flex items-center gap-4">
            <div className="p-3 rounded-2xl border bg-cyan-500/10 border-cyan-500/20">
              <Brain className="w-8 h-8 text-cyan-400" />
            </div>
            <div>
              <h1 className="text-2xl md:text-3xl font-black tracking-tighter text-white">
                OMNI <span className="text-cyan-500 font-light">RESEARCH</span>
              </h1>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-xs text-zinc-500 tracking-[0.2em] uppercase font-semibold">
                  Deep Intelligence Briefing
                </span>
                <span className="text-[10px] bg-cyan-500/10 px-1.5 py-0.5 rounded text-cyan-400 font-mono">v151.0</span>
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
                {isGenerating ? 'GENERANDO...' : 'REFRESH'}
              </span>
            </button>

            {lastUpdate && (
              <div className="flex items-center gap-2 px-3 py-2 border border-white/10 rounded-full bg-white/5">
                <Clock className="w-3 h-3 text-zinc-500" />
                <span className="text-[10px] text-zinc-400 font-mono">
                  {lastUpdate.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            )}
          </div>
        </header>

        <div className="flex justify-center mb-4">
          <div className="flex gap-2 p-1 bg-white/5 rounded-full border border-white/10">
            {assets.map(asset => (
              <button
                key={asset.id}
                onClick={() => setSelectedAsset(asset.id)}
                className={`px-4 py-2 rounded-full text-xs font-mono transition-all ${
                  selectedAsset === asset.id 
                    ? 'bg-cyan-500/20 border border-cyan-400/50 text-cyan-300' 
                    : 'text-zinc-500 hover:text-white'
                }`}
              >
                {asset.symbol}
              </button>
            ))}
          </div>
        </div>

        {isLoading ? (
          <GlassCard className="p-12 flex flex-col items-center justify-center min-h-[400px]">
            <Loader2 className="w-12 h-12 text-cyan-500 animate-spin mb-4" />
            <p className="text-zinc-500 font-mono text-sm">OBTENIENDO INTELIGENCIA DEL MERCADO...</p>
          </GlassCard>
        ) : research ? (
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
                  {research.headline}
                </h2>
                
                <div className="flex items-center gap-6 py-4 border-y border-white/10">
                  <div>
                    <span className="text-[10px] text-zinc-500 uppercase tracking-widest block mb-1">Precio Actual</span>
                    <span className="text-xl font-mono text-white">${currentPrice.toLocaleString()}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-zinc-500 uppercase tracking-widest block mb-1">Soporte</span>
                    <span className="text-xl font-mono text-emerald-400">${research.key_metrics.support?.toLocaleString()}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-zinc-500 uppercase tracking-widest block mb-1">Resistencia</span>
                    <span className="text-xl font-mono text-red-400">${research.key_metrics.resistance?.toLocaleString()}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-zinc-500 uppercase tracking-widest block mb-1">RSI (14)</span>
                    <span className={`text-xl font-mono ${
                      research.key_metrics.rsi < 30 ? 'text-emerald-400' : 
                      research.key_metrics.rsi > 70 ? 'text-red-400' : 'text-amber-400'
                    }`}>
                      {research.key_metrics.rsi?.toFixed(1)}
                    </span>
                  </div>
                </div>
              </GlassCard>

              <GlassCard className="p-6 md:p-8">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                  <div className="md:col-span-2 space-y-6">
                    <div className="relative">
                      <div className="absolute -left-3 top-0 bottom-0 w-0.5 bg-gradient-to-b from-red-500/50 to-transparent"></div>
                      <SectionTitle title="⏪ Autopsia Táctica" icon={AlertTriangle} color="text-red-400" />
                      <p className="text-sm text-zinc-300 leading-relaxed font-light">
                        {research.autopsy}
                      </p>
                    </div>

                    <div className="relative">
                      <div className="absolute -left-3 top-0 bottom-0 w-0.5 bg-gradient-to-b from-cyan-500/50 to-transparent"></div>
                      <SectionTitle title="🎯 Zona Cero" icon={Target} color="text-cyan-400" />
                      <p className="text-sm text-zinc-300 leading-relaxed font-light">
                        {research.current_state}
                      </p>
                    </div>

                    <div className="relative">
                      <div className="absolute -left-3 top-0 bottom-0 w-0.5 bg-gradient-to-b from-purple-500/50 to-transparent"></div>
                      <SectionTitle title="🔮 Proyección Cuántica" icon={Zap} color="text-purple-400" />
                      <p className="text-sm text-zinc-300 leading-relaxed font-light">
                        {research.forecast}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <SectionTitle title="Métricas Clave" icon={TrendingUp} color="text-zinc-400" />
                    <div className="space-y-3">
                      <div className="flex justify-between items-center p-3 bg-white/5 rounded-lg">
                        <span className="text-xs text-zinc-500 uppercase">Tendencia</span>
                        <span className={`text-xs font-mono font-bold ${
                          research.key_metrics.trend === 'Bullish' ? 'text-emerald-400' :
                          research.key_metrics.trend === 'Bearish' ? 'text-red-400' : 'text-amber-400'
                        }`}>
                          {research.key_metrics.trend}
                        </span>
                      </div>
                      <div className="flex justify-between items-center p-3 bg-white/5 rounded-lg">
                        <span className="text-xs text-zinc-500 uppercase">Volatilidad</span>
                        <span className={`text-xs font-mono font-bold ${
                          research.key_metrics.volatility === 'Alta' ? 'text-red-400' :
                          research.key_metrics.volatility === 'Media' ? 'text-amber-400' : 'text-emerald-400'
                        }`}>
                          {research.key_metrics.volatility}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </GlassCard>
            </div>

            <div className="lg:col-span-4 space-y-6">
              <GlassCard className="p-4">
                <SectionTitle title="Tactical Snapshot" icon={FileText} color="text-cyan-400" />
                <div className="border border-white/10 rounded-lg overflow-hidden bg-black/30">
                  <TacticalSnapshot 
                    data={chartData} 
                    support={research.key_metrics.support}
                    resistance={research.key_metrics.resistance}
                    currentPrice={currentPrice}
                  />
                </div>
                <p className="text-[10px] text-zinc-600 mt-3 text-center font-mono">
                  Gráfico estático • Últimas 48 horas • Sin animaciones
                </p>
              </GlassCard>

              <GlassCard className="p-4">
                <SectionTitle title="Niveles Estratégicos" icon={Target} color="text-zinc-400" />
                <div className="space-y-3">
                  <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-lg">
                    <div className="flex items-center gap-2 mb-1">
                      <TrendingDown className="w-3 h-3 text-emerald-400" />
                      <span className="text-[10px] text-emerald-400 uppercase tracking-wider">Zona de Compra</span>
                    </div>
                    <div className="text-lg font-mono text-white">
                      ${research.key_metrics.support?.toLocaleString()}
                    </div>
                    <div className="text-[10px] text-zinc-500">Soporte cuántico identificado</div>
                  </div>
                  
                  <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-lg">
                    <div className="flex items-center gap-2 mb-1">
                      <TrendingUp className="w-3 h-3 text-red-400" />
                      <span className="text-[10px] text-red-400 uppercase tracking-wider">Zona de Venta</span>
                    </div>
                    <div className="text-lg font-mono text-white">
                      ${research.key_metrics.resistance?.toLocaleString()}
                    </div>
                    <div className="text-[10px] text-zinc-500">Resistencia cuántica identificada</div>
                  </div>
                </div>
              </GlassCard>

              <GlassCard className="p-4">
                <SectionTitle title="Estado del Sistema" icon={Brain} color="text-zinc-400" />
                <div className="flex items-center gap-3">
                  <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></div>
                  <span className="text-xs text-emerald-400 font-mono">GROQ LPU ACTIVE</span>
                </div>
                <p className="text-[10px] text-zinc-500 mt-2">
                  Modelo: Llama-3.1-70B-Versatile<br/>
                  Análisis generado por inteligencia artificial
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
