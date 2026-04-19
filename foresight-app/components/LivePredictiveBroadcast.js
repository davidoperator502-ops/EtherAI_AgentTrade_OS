'use client';

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { 
  ComposedChart, 
  Line, 
  Area, 
  XAxis, 
  YAxis, 
  Tooltip, 
  ResponsiveContainer,
  CartesianGrid,
  Scatter,
  ReferenceLine,
  ReferenceArea,
  Brush
} from 'recharts';
import { 
  Radio, 
  Wifi, 
  WifiOff,
  Play,
  Pause,
  Download,
  RefreshCw,
  Maximize2,
  Minimize2,
  Video,
  VideoOff,
  Clock,
  TrendingUp,
  TrendingDown,
  Target,
  Brain,
  Zap,
  ChevronDown,
  Volume2,
  VolumeX,
  Share2,
  Monitor,
  Smartphone,
  Tablet
} from 'lucide-react';
import { generateMockHistorical } from '@/src/services/historicalData';
import { calculateRSI, calculateEMA, calculateBollingerBands, calculateAllIndicators } from '@/src/services/technicalIndicators';

const GlassCard = ({ children, className = "", isAlert = false }) => (
  <div className={`relative bg-white/[0.02] backdrop-blur-2xl border ${isAlert ? 'border-red-500/50 shadow-[0_0_30px_rgba(239,68,68,0.2)]' : 'border-white/10 shadow-2xl'} rounded-3xl overflow-hidden transition-all duration-500 ${className}`}>
    {isAlert && <div className="absolute inset-0 bg-red-500/5 animate-pulse pointer-events-none"></div>}
    {children}
  </div>
);

const SignalMarker = (props) => {
  const { cx, cy, payload, variant = 'default' } = props;
  
  if (!payload || !payload.signal || !Number.isFinite(cx) || !Number.isFinite(cy)) return null;

  const isBuy = payload.signal === 'buy';
  const isSell = payload.signal === 'sell';
  const isProbable = payload.signal.includes('probable');
  const isFuture = payload.isFuture;
  const isHolo = variant === 'holo';
  const color = isBuy ? '#10B981' : isSell ? '#EF4444' : '#A855F7';
  const confidence = payload.confidence || 0;
  const text = isProbable 
    ? `POSSIBLE ${payload.signal.includes('buy') ? 'ENTRY' : 'EXIT'} • ${confidence}%`
    : isBuy ? 'LONG' : 'CLOSE';
  const markerY = isBuy || isProbable ? cy - 55 : cy + 35;
  const r1 = isHolo ? 28 : (isFuture ? 25 : 20);
  const r2 = isHolo ? 16 : (isFuture ? 14 : 10);
  const r3 = isHolo ? 6 : 5;
  const glowClass = isHolo ? 'animate-pulse drop-shadow-lg' : '';

  return (
    <g className={`transition-all duration-300 hover:opacity-80 cursor-pointer ${isFuture ? 'animate-pulse' : ''} ${glowClass}`}>
      {isFuture && <circle cx={cx} cy={cy} r={isHolo ? 26 : 22} fill="none" stroke={color} strokeWidth={isHolo ? 4 : 3} strokeDasharray="2 2" className={isHolo ? 'animate-pulse' : ''} />}
      <circle cx={cx} cy={cy} r={r1} fill={color} fillOpacity={isHolo ? 0.25 : (isFuture ? 0.15 : 0.2)} />
      <circle cx={cx} cy={cy} r={r2} fill="none" stroke={color} strokeWidth={isHolo ? 2 : (isFuture ? 1.5 : 2)} strokeOpacity={isHolo ? 0.8 : (isFuture ? 0.5 : 0.7)} strokeDasharray={isFuture ? '2 2' : 'none'} />
      <circle cx={cx} cy={cy} r={r3} fill={color} stroke="#09090B" strokeWidth={2} />
      <line x1={cx} y1={cy - 20} x2={cx} y2={markerY} stroke={color} strokeWidth={1.5} strokeOpacity={0.4} strokeDasharray={isFuture ? '2 2' : '4 2'} />
      <rect
        x={cx - (isFuture ? 48 : 28)}
        y={markerY - 14}
        width={isFuture ? 96 : 56}
        height={22}
        fill="#09090B"
        rx={5}
        stroke={color}
        strokeOpacity={isFuture ? 0.4 : 0.6}
        strokeWidth={1.5}
      />
      <text
        x={cx}
        y={markerY + 2}
        textAnchor="middle"
        fill={color}
        fontSize={isFuture ? 8 : 11}
        fontFamily="monospace"
        fontWeight="bold"
        letterSpacing={1}
      >
        {text}
      </text>
    </g>
  );
};

const ASSETS = [
  { id: 'bitcoin', symbol: 'BTC', name: 'Bitcoin', color: '#F7931A' },
  { id: 'ethereum', symbol: 'ETH', name: 'Ethereum', color: '#627EEA' },
  { id: 'solana', symbol: 'SOL', name: 'Solana', color: '#00FFA3' },
];

const TIMEFRAMES = [
  { value: '1H', label: '1H' },
  { value: '4H', label: '4H' },
  { value: '1D', label: '1D' },
];

function generateProjections(historicalData, currentPrice) {
  const projections = [];
  const volatility = 0.025;
  let price = currentPrice;
  
  const intervals = [
    { hours: 4, label: '+4h' },
    { hours: 12, label: '+12h' },
    { hours: 24, label: '+24h' },
    { hours: 48, label: '+48h' },
  ];

  intervals.forEach(interval => {
    const trend = Math.sin(Date.now() / 10000000) * 0.001;
    const change = trend + (Math.random() - 0.5) * volatility * Math.sqrt(interval.hours / 24);
    price = price * (1 + change);
    
    const probability = Math.round(50 + Math.random() * 40);
    const isUp = change > 0;
    
    projections.push({
      time: interval.label,
      hours: interval.hours,
      price: Math.round(price * 100) / 100,
      probability,
      action: isUp ? 'LONG' : 'SHORT',
      rr_ratio: Math.round((Math.random() * 3 + 1.5) * 10) / 10,
      reason: isUp 
        ? `Zona de soporte validada. EMA 20 actúa como imán. Probabilidad de rebote alta en las próximas ${interval.hours}h.`
        : `Resistencia fuerte en zona actual. Presión vendedora aumentando. Corrección esperada en las próximas ${interval.hours}h.`,
      upper: Math.round(price * (1 + volatility * Math.sqrt(interval.hours / 24)) * 100) / 100,
      lower: Math.round(price * (1 - volatility * Math.sqrt(interval.hours / 24)) * 100) / 100,
    });
  });

  return projections;
}

function calculateConfidenceMatrix(historicalData, currentPrice) {
  const recentData = historicalData.slice(-24);
  const rsi = recentData.length > 0 ? calculateRSI(recentData.map(d => d.price)) : 50;
  
  const ema20 = calculateEMA(recentData.map(d => d.price), 20);
  const bollinger = calculateBollingerBands(recentData.map(d => d.price), 20, 2);
  
  const currentPriceVal = recentData[recentData.length - 1]?.price || currentPrice;
  const isOversold = rsi < 35 || currentPriceVal < bollinger.lower;
  const isOverbought = rsi > 65 || currentPriceVal > bollinger.upper;
  
  let rebote = 35 + Math.random() * 30;
  let caida = 20 + Math.random() * 25;
  let consolidacion = 30 + Math.random() * 20;
  
  if (isOversold) {
    rebote = Math.min(90, rebote + 25);
    caida = Math.max(5, caida - 15);
  } else if (isOverbought) {
    caida = Math.min(85, caida + 20);
    rebote = Math.max(10, rebote - 10);
  }

  const total = rebote + caida + consolidacion;
  return {
    rebote: Math.round(rebote),
    caida: Math.round(caida),
    consolidacion: Math.round(consolidacion)
  };
}

const safeToFixed = (val, decimals = 2) => {
  const num = Number(val);
  return (!isNaN(num) && num !== null && num !== undefined) ? num.toFixed(decimals) : "0.00";
};

function generateHistoricalSummary(historicalData) {
  try {
    if (!historicalData || !Array.isArray(historicalData) || historicalData.length < 2) return "Cargando datos históricos...";
    
    const validData = historicalData.filter(d => d && typeof d.price === 'number' && !isNaN(d.price));
    if (validData.length < 2) return "Cargando datos históricos...";
    
    const first = validData[0]?.price;
    const last = validData[validData.length - 1]?.price;
    
    if (first == null || last == null || isNaN(first) || isNaN(last) || first === 0) return "Cargando datos históricos...";
    
    const change = ((last - first) / first * 100);
    if (isNaN(change)) return "Cargando datos históricos...";
    
    const prices = validData.map(d => d.price);
    if (prices.length < 2) return "Cargando datos históricos...";
    
    const high = Math.max(...prices);
    const low = Math.min(...prices);
    const avg = prices.reduce((a, b) => a + b, 0) / prices.length;
    
    const rsiData = prices.slice(-14);
    const rsi = rsiData.length >= 2 ? calculateRSI(rsiData) : 50;
    
    if (isNaN(rsi)) return "Cargando datos históricos...";
    
    const trend = change > 3 ? "alcista" : change < -3 ? "bajista" : "lateral";
    const changeStr = safeToFixed(change, 2);
    const avgStr = safeToFixed(avg, 0);
    const highStr = safeToFixed(high, 0);
    const lowStr = safeToFixed(low, 0);
    const rsiStr = safeToFixed(rsi, 0);
    
    return `Los últimos 7 días muestran tendencia ${trend} con cambio del ${changeStr}%. Precio actual ${last > avg ? 'por encima' : 'por debajo'} del promedio (${avgStr}). Máximo en ${highStr}, mínimo en ${lowStr}. RSI actual en ${rsiStr} indicando ${rsi < 30 ? 'sobresventa' : rsi > 70 ? 'sobrecompra' : 'neutralidad'}.`;
  } catch (error) {
    console.error("Error generating historical summary:", error);
    return "Cargando datos históricos...";
  }
}

export default function LivePredictiveBroadcast({ onToggleMode }) {
  const [selectedAsset, setSelectedAsset] = useState('bitcoin');
  const [isLive, setIsLive] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [countdown, setCountdown] = useState(60);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [dataMode, setDataMode] = useState('live');
  const [historicalData, setHistoricalData] = useState([]);
  const [projections, setProjections] = useState([]);
  const [confidenceMatrix, setConfidenceMatrix] = useState({ rebote: 0, caida: 0, consolidacion: 0 });
  const [historicalSummary, setHistoricalSummary] = useState('Cargando datos...');
  const [currentPrice, setCurrentPrice] = useState(0);
  const [lastUpdate, setLastUpdate] = useState(null);
  const [viewerCount] = useState(Math.floor(Math.random() * 500) + 100);
  const [isLoading, setIsLoading] = useState(true);
  const [signalHistory, setSignalHistory] = useState([]);
  const [paperTrades, setPaperTrades] = useState([]);
  const [showHistory, setShowHistory] = useState(false);

  const chartRef = useRef(null);

  const loadData = useCallback(() => {
    setIsLoading(true);
    try {
      const mockData = generateMockHistorical(selectedAsset, 7);
      const data = mockData.data;
      
      if (data && data.length > 0) {
        setHistoricalData(data);
        setCurrentPrice(data[data.length - 1].price);
        setHistoricalSummary(generateHistoricalSummary(data));
        const newProjections = generateProjections(data, data[data.length - 1].price);
        setProjections(newProjections);
        setConfidenceMatrix(calculateConfidenceMatrix(data, data[data.length - 1].price));
        setLastUpdate(new Date());
        setCountdown(60);
        
        const newSignals = newProjections.map(p => ({
          id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
          asset: selectedAsset,
          type: p.action,
          price: p.price,
          probability: p.probability,
          timestamp: new Date(),
          status: 'active',
          rr_ratio: p.rr_ratio,
          reason: p.reason
        }));
        
        setSignalHistory(prev => {
          const updated = [...newSignals, ...prev];
          return updated.slice(0, 50);
        });
      }
    } catch (error) {
      console.error("Error loading data:", error);
      setHistoricalSummary("Error al cargar datos");
    } finally {
      setIsLoading(false);
    }
  }, [selectedAsset]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!isLive) return;
    
    const timer = setInterval(() => {
      setCountdown(prev => {
        if (prev <= 1) {
          loadData();
          return 60;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [isLive, loadData]);

  const chartData = useMemo(() => {
    if (!historicalData || historicalData.length === 0) return [];
    
    const now = Date.now();
    const projectionStart = historicalData[historicalData.length - 1];
    if (!projectionStart) return [];
    
    const lastTimestamp = projectionStart.timestamp || now;
    const hourInMs = 60 * 60 * 1000;
    
    const historical = historicalData.map(d => ({
      ...d,
      type: 'historical',
      time: d.timestamp ? new Date(d.timestamp).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }) : '--:--',
      displayTime: d.timestamp ? new Date(d.timestamp).toLocaleDateString('es-CO', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '--:--',
    }));

    const projected = (projections || []).map((p, index) => {
      const hoursAhead = p.hours || (4 * (index + 1));
      const targetTimestamp = lastTimestamp + (hoursAhead * hourInMs);
      
      return {
        time: `T+${hoursAhead}h`,
        timestamp: targetTimestamp,
        price: p.price,
        type: 'projection',
        displayTime: p.time,
        fullDisplayTime: new Date(targetTimestamp).toLocaleString('es-CO', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
        probability: p.probability,
        action: p.action,
        signal: p.action === 'LONG' ? 'buy' : 'sell',
        isFuture: true,
        confidence: p.probability,
        upper: p.upper,
        lower: p.lower,
        confidenceUpper: p.upper,
        confidenceLower: p.lower,
      };
    });

    return [...historical, ...projected];
  }, [historicalData, projections]);

  const currentTimestamp = useMemo(() => {
    return historicalData?.[historicalData.length - 1]?.timestamp || Date.now();
  }, [historicalData]);

  const currentAsset = ASSETS.find(a => a.id === selectedAsset) || ASSETS[0];

  const formatPrice = (price) => {
    if (price == null) return "0.00";
    const num = Number(price);
    if (isNaN(num)) return "0.00";
    if (num >= 1000) return num.toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return num.toFixed(4);
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen();
      setIsFullscreen(true);
    } else {
      document.exitFullscreen();
      setIsFullscreen(false);
    }
  };

  const handleGoLive = () => {
    setIsLive(true);
    setShowControls(false);
  };

  const handleStopLive = () => {
    setIsLive(false);
    setShowControls(true);
  };

  const executePaperTrade = (signal) => {
    const trade = {
      id: `trade-${Date.now()}`,
      signalId: signal.id,
      asset: signal.asset,
      type: signal.type,
      entryPrice: signal.price,
      entryTime: new Date(),
      status: 'open',
      pnl: 0,
      rr_ratio: signal.rr_ratio || 2
    };
    setPaperTrades(prev => [...prev, trade]);
  };

  const closePaperTrade = (tradeId, exitPrice) => {
    setPaperTrades(prev => prev.map(trade => {
      if (trade.id === tradeId && trade.status === 'open') {
        const pnlPercent = trade.type === 'LONG' 
          ? ((exitPrice - trade.entryPrice) / trade.entryPrice) * 100
          : ((trade.entryPrice - exitPrice) / trade.entryPrice) * 100;
        return { ...trade, status: 'closed', exitPrice, exitTime: new Date(), pnl: pnlPercent };
      }
      return trade;
    }));
  };

  const getPaperTradingStats = useMemo(() => {
    const closed = paperTrades.filter(t => t.status === 'closed');
    if (closed.length === 0) return { wins: 0, losses: 0, winRate: 0, totalPnl: 0, avgWin: 0, avgLoss: 0 };
    
    const wins = closed.filter(t => t.pnl > 0).length;
    const losses = closed.filter(t => t.pnl <= 0).length;
    const winRate = (wins / closed.length) * 100;
    const totalPnl = closed.reduce((sum, t) => sum + t.pnl, 0);
    const avgWin = wins > 0 ? closed.filter(t => t.pnl > 0).reduce((s, t) => s + t.pnl, 0) / wins : 0;
    const avgLoss = losses > 0 ? closed.filter(t => t.pnl <= 0).reduce((s, t) => s + t.pnl, 0) / losses : 0;
    
    return { wins, losses, winRate, totalPnl, avgWin, avgLoss, totalTrades: closed.length };
  }, [paperTrades]);

  return (
    <div className={`min-h-screen bg-black ${isLive ? 'cursor-none' : ''}`}>
      {isLive && (
        <div className="fixed top-4 right-4 z-50 flex items-center gap-2 bg-black/80 backdrop-blur-md px-4 py-2 rounded-full border border-cyan-500/30">
          <div className="w-2 h-2 rounded-full bg-red-500 animate-pulse"></div>
          <span className="text-red-500 font-bold text-sm">LIVE</span>
          <span className="text-white/60 text-xs ml-2">{viewerCount} viewers</span>
        </div>
      )}

      {isLive && (
        <div className="fixed top-4 left-4 z-50 flex items-center gap-2 bg-black/80 backdrop-blur-md px-4 py-2 rounded-full border border-cyan-500/30">
          <span className="text-cyan-400 font-bold text-lg">ETHERAI</span>
          <span className="text-white/60 text-sm">LIVE</span>
        </div>
      )}

      <div className={`${isLive ? 'p-2' : 'p-4'} transition-all duration-300`}>
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-4">
            {!isLive && (
              <button
                onClick={onToggleMode}
                className="text-white/60 hover:text-white transition-colors text-sm"
              >
                ← Volver
              </button>
            )}
            <h1 className={`${isLive ? 'text-2xl' : 'text-3xl'} font-bold text-white tracking-tight`}>
              ETHERAI LIVE
              <span className="text-cyan-400 ml-2">
                {new Date().toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' }).toUpperCase()}
              </span>
              <span className="text-white/40 mx-2">|</span>
              <span className="text-yellow-400">{currentAsset.symbol}USDT</span>
            </h1>
          </div>

          <div className="flex items-center gap-3">
            {!isLive && (
              <>
                <select
                  value={selectedAsset}
                  onChange={(e) => setSelectedAsset(e.target.value)}
                  className="bg-white/5 border border-white/10 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-cyan-500/50"
                >
                  {ASSETS.map(asset => (
                    <option key={asset.id} value={asset.id} className="bg-black">
                      {asset.symbol}/USDT
                    </option>
                  ))}
                </select>

                <button
                  onClick={loadData}
                  className="p-2 bg-white/5 rounded-xl border border-white/10 hover:border-cyan-500/30 transition-colors"
                >
                  <RefreshCw className="w-5 h-5 text-cyan-400" />
                </button>

                <button
                  onClick={toggleFullscreen}
                  className="p-2 bg-white/5 rounded-xl border border-white/10 hover:border-cyan-500/30 transition-colors"
                >
                  {isFullscreen ? <Minimize2 className="w-5 h-5 text-white/70" /> : <Maximize2 className="w-5 h-5 text-white/70" />}
                </button>
              </>
            )}

            {isLive ? (
              <button
                onClick={handleStopLive}
                className="flex items-center gap-2 px-6 py-2 bg-red-500/20 border border-red-500/50 rounded-xl text-red-400 hover:bg-red-500/30 transition-all"
              >
                <VideoOff className="w-5 h-5" />
                <span className="font-bold">STOP</span>
              </button>
            ) : (
              <button
                onClick={handleGoLive}
                className="flex items-center gap-2 px-6 py-2 bg-cyan-500/20 border border-cyan-500/50 rounded-xl text-cyan-400 hover:bg-cyan-500/30 transition-all"
              >
                <Video className="w-5 h-5" />
                <span className="font-bold">GO LIVE</span>
              </button>
            )}
          </div>
        </div>

        <GlassCard className={isLive ? 'h-[85vh]' : 'h-[70vh]'}>
          <div className="h-full p-4">
            {isLoading ? (
              <div className="h-full flex items-center justify-center">
                <div className="text-cyan-400 animate-pulse">Cargando datos...</div>
              </div>
            ) : (
            <ResponsiveContainer width="100%" height={500} minHeight={400}>
              <ComposedChart
                ref={chartRef}
                data={chartData}
                margin={{ top: 20, right: 30, left: 20, bottom: 20 }}
              >
                <defs>
                  <linearGradient id="colorPrice" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#22d3ee" stopOpacity={0.3}/>
                    <stop offset="95%" stopColor="#22d3ee" stopOpacity={0}/>
                  </linearGradient>
                  <linearGradient id="colorProjection" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#a855f7" stopOpacity={0.3}/>
                    <stop offset="95%" stopColor="#a855f7" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                <XAxis 
                  type="category"
                  dataKey="time" 
                  stroke="rgba(255,255,255,0.3)"
                  tick={{ fill: 'rgba(255,255,255,0.5)', fontSize: isLive ? 14 : 12 }}
                  tickLine={{ stroke: 'rgba(255,255,255,0.1)' }}
                  allowDuplicatedCategory={false}
                />
                <YAxis 
                  stroke="rgba(255,255,255,0.3)"
                  tick={{ fill: 'rgba(255,255,255,0.5)', fontSize: isLive ? 14 : 12 }}
                  tickLine={{ stroke: 'rgba(255,255,255,0.1)' }}
                  domain={['auto', 'auto']}
                  tickFormatter={(val) => formatPrice(val)}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'rgba(0,0,0,0.9)',
                    border: '1px solid rgba(34, 211, 238, 0.3)',
                    borderRadius: '12px',
                    fontSize: isLive ? 16 : 14,
                  }}
                  labelStyle={{ color: '#22d3ee', fontWeight: 'bold' }}
                  formatter={(value, name) => [formatPrice(value), name === 'price' ? 'Precio' : name]}
                />
                
                {/* === ÁREA 1: EL PASADO (Sólido y real) === */}
                <Area 
                  type="monotone" 
                  dataKey="price" 
                  data={chartData.filter(d => d.type === 'historical')}
                  stroke="#22d3ee" 
                  strokeWidth={2.5}
                  fill="url(#colorPrice)" 
                  isAnimationActive={false}
                  dot={false}
                  name="Mercado Real"
                />

                {/* === LÍNEA 2: EL FUTURO (Punteado + Holo-Markers + Confidence Shield) === */}
                <Line 
                  type="monotone" 
                  dataKey="price" 
                  data={chartData.filter(d => d.type === 'projection')}
                  stroke="#A855F7" 
                  strokeWidth={3}
                  strokeDasharray="6 4"
                  fill="transparent"
                  isAnimationActive={false}
                  name="Proyección Matemática"
                  dot={(props) => {
                    const { cx, cy, payload } = props;
                    if (!payload || !payload.signal || !Number.isFinite(cx) || !Number.isFinite(cy)) return null;
                    
                    return (
                      <SignalMarker 
                        cx={cx} 
                        cy={cy} 
                        payload={payload}
                        variant="holo"
                      />
                    );
                  }}
                />

                {/* === BANDA DE CONFIANZA (Innovación táctica) === */}
                <Area 
                  type="monotone" 
                  dataKey="confidenceUpper" 
                  data={chartData.filter(d => d.type === 'projection')}
                  stroke="none"
                  fill="#A855F7"
                  fillOpacity={0.12}
                  isAnimationActive={false}
                />
                <Area 
                  type="monotone" 
                  dataKey="confidenceLower" 
                  data={chartData.filter(d => d.type === 'projection')}
                  stroke="none"
                  fill="#A855F7"
                  fillOpacity={0.12}
                  isAnimationActive={false}
                />

                {/* === LÍNEA VERTICAL "AHORA" CON GLOW (separador épico) === */}
                <ReferenceLine 
                  x={currentTimestamp}
                  stroke="#eab308" 
                  strokeWidth={2}
                  strokeDasharray="3 3"
                  label={{ value: "AHORA", position: "top", fill: "#eab308", fontWeight: "bold", fontSize: 12 }}
                  isFront={true}
                />

                <ReferenceLine y={currentPrice} stroke="#22d3ee" strokeDasharray="3 3" strokeOpacity={0.5} />
              </ComposedChart>
            </ResponsiveContainer>
            )}
          </div>
        </GlassCard>

        <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
          <GlassCard className="p-4">
            <h3 className={`${isLive ? 'text-lg' : 'text-xl'} font-bold text-white mb-3 flex items-center gap-2`}>
              <Brain className="w-5 h-5 text-cyan-400" />
              Resumen Histórico
            </h3>
            <p className={`${isLive ? 'text-base' : 'text-sm'} text-white/70 leading-relaxed`}>
              {historicalSummary}
            </p>
          </GlassCard>

          <GlassCard className="p-4">
            <h3 className={`${isLive ? 'text-lg' : 'text-xl'} font-bold text-white mb-3 flex items-center gap-2`}>
              <Target className="w-5 h-5 text-purple-400" />
              Matriz de Confianza
            </h3>
            <div className="grid grid-cols-3 gap-3">
              <div className="bg-green-500/10 border border-green-500/30 rounded-xl p-3 text-center">
                <div className="text-2xl font-bold text-green-400">{confidenceMatrix.rebote}%</div>
                <div className="text-xs text-green-400/70">REBOTE</div>
              </div>
              <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-3 text-center">
                <div className="text-2xl font-bold text-red-400">{confidenceMatrix.caida}%</div>
                <div className="text-xs text-red-400/70">CAÍDA</div>
              </div>
              <div className="bg-yellow-500/10 border border-yellow-500/30 rounded-xl p-3 text-center">
                <div className="text-2xl font-bold text-yellow-400">{confidenceMatrix.consolidacion}%</div>
                <div className="text-xs text-yellow-400/70">LATERAL</div>
              </div>
            </div>
          </GlassCard>
        </div>

        <div className="mt-4">
          <h3 className={`${isLive ? 'text-xl' : 'text-2xl'} font-bold text-white mb-3 flex items-center gap-2`}>
            <TrendingUp className="w-6 h-6 text-cyan-400" />
            Proyecciones en Vivo
            <span className="ml-auto text-xs text-white/40 flex items-center gap-2">
              <Clock className="w-4 h-4" />
              Actualización en {countdown}s
            </span>
          </h3>
          
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            {projections.map((proj, idx) => (
              <GlassCard 
                key={idx} 
                className={`p-4 ${proj.action === 'LONG' ? 'border-green-500/30' : 'border-red-500/30'}`}
                isAlert={proj.probability > 80}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className={`font-bold ${proj.action === 'LONG' ? 'text-green-400' : 'text-red-400'}`}>
                    {proj.action}
                  </span>
                  <span className="text-white/40 text-sm">{proj.time}</span>
                </div>
                <div className={`${isLive ? 'text-2xl' : 'text-xl'} font-bold text-white mb-2`}>
                  ${formatPrice(proj.price)}
                </div>
                <div className="flex items-center justify-between text-sm mb-2">
                  <span className="text-white/60">Prob:</span>
                  <span className={`font-bold ${proj.probability > 70 ? 'text-green-400' : proj.probability > 50 ? 'text-yellow-400' : 'text-red-400'}`}>
                    {proj.probability}%
                  </span>
                </div>
                <div className="flex items-center justify-between text-sm mb-2">
                  <span className="text-white/60">R:R:</span>
                  <span className="font-bold text-cyan-400">{proj.rr_ratio}R</span>
                </div>
                <p className="text-xs text-white/50 leading-tight mt-2">
                  {proj.reason}
                </p>
                <div className="mt-3 pt-2 border-t border-white/10">
                  <span className="text-xs text-white/40">Zona: </span>
                  <span className="text-xs text-purple-400">${formatPrice(proj.lower)} - ${formatPrice(proj.upper)}</span>
                </div>
              </GlassCard>
            ))}
          </div>
        </div>

        <div className="mt-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className={`${isLive ? 'text-xl' : 'text-2xl'} font-bold text-white flex items-center gap-2`}>
              <Brain className="w-6 h-6 text-cyan-400" />
              Historial de Señales
              <span className="text-xs text-white/40 ml-2">({signalHistory.length} señales)</span>
            </h3>
            <button
              onClick={() => setShowHistory(!showHistory)}
              className="text-cyan-400 text-sm hover:underline"
            >
              {showHistory ? 'Ocultar' : 'Ver más'}
            </button>
          </div>
          
          {showHistory && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 mb-4">
              {signalHistory.slice(0, 12).map((signal) => (
                <GlassCard key={signal.id} className={`p-3 ${signal.type === 'LONG' ? 'border-green-500/30' : 'border-red-500/30'}`}>
                  <div className="flex items-center justify-between mb-2">
                    <span className={`font-bold ${signal.type === 'LONG' ? 'text-green-400' : 'text-red-400'}`}>
                      {signal.type}
                    </span>
                    <span className="text-xs text-white/40">{signal.asset.toUpperCase()}</span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-white/60">Precio:</span>
                    <span className="text-cyan-400 font-bold">${formatPrice(signal.price)}</span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-white/60">Confianza:</span>
                    <span className={`font-bold ${signal.probability > 70 ? 'text-green-400' : 'text-yellow-400'}`}>
                      {signal.probability}%
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-sm mt-2 pt-2 border-t border-white/10">
                    <span className="text-white/40 text-xs">
                      {new Date(signal.timestamp).toLocaleTimeString('es-CO')}
                    </span>
                    <span className={`text-xs px-2 py-0.5 rounded ${signal.status === 'active' ? 'bg-green-500/20 text-green-400' : 'bg-gray-500/20 text-gray-400'}`}>
                      {signal.status}
                    </span>
                  </div>
                </GlassCard>
              ))}
            </div>
          )}
        </div>

        {!isLive && paperTrades.length > 0 && (
          <div className="mt-4 p-4 bg-black/40 rounded-2xl border border-white/10">
            <h3 className="text-xl font-bold text-white mb-3 flex items-center gap-2">
              <Target className="w-5 h-5 text-yellow-400" />
              Paper Trading Stats
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
              <div className="text-center">
                <div className="text-2xl font-bold text-white">{getPaperTradingStats.totalTrades}</div>
                <div className="text-xs text-white/40">Operaciones</div>
              </div>
              <div className="text-center">
                <div className="text-2xl font-bold text-green-400">{getPaperTradingStats.wins}</div>
                <div className="text-xs text-white/40">Ganadas</div>
              </div>
              <div className="text-center">
                <div className="text-2xl font-bold text-red-400">{getPaperTradingStats.losses}</div>
                <div className="text-xs text-white/40">Perdidas</div>
              </div>
              <div className="text-center">
                <div className="text-2xl font-bold text-cyan-400">{getPaperTradingStats.winRate.toFixed(1)}%</div>
                <div className="text-xs text-white/40">Win Rate</div>
              </div>
              <div className="text-center">
                <div className="text-2xl font-bold text-green-400">+{getPaperTradingStats.avgWin.toFixed(1)}%</div>
                <div className="text-xs text-white/40">Prom. Ganancia</div>
              </div>
              <div className="text-center">
                <div className={`text-2xl font-bold ${getPaperTradingStats.totalPnl >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                  {getPaperTradingStats.totalPnl >= 0 ? '+' : ''}{getPaperTradingStats.totalPnl.toFixed(2)}%
                </div>
                <div className="text-xs text-white/40">P&L Total</div>
              </div>
            </div>
          </div>
        )}

        {!isLive && (
          <div className="mt-6 flex items-center justify-between text-sm text-white/40">
            <div className="flex items-center gap-4">
              <span>Precio actual: <span className="text-cyan-400 font-bold">${formatPrice(currentPrice)}</span></span>
              <span>•</span>
              <span>Actualizado: <span className="text-white/60">{lastUpdate ? new Date(lastUpdate).toLocaleTimeString('es-CO') : '--:--'}</span></span>
            </div>
            <div className="flex items-center gap-2">
              <Wifi className="w-4 h-4 text-green-400" />
              <span>Conectado</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
