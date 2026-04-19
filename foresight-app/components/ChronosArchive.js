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
  BarChart,
  Bar,
  Brush
} from 'recharts';
import { 
  Clock, 
  TrendingUp, 
  TrendingDown, 
  Target,
  Brain,
  Calendar,
  Archive,
  Radar,
  Play,
  Pause,
  Download,
  Activity,
  Settings,
  Layers,
  FileText,
  Share2,
  RefreshCw,
  BarChart3,
  Coins,
  Wifi,
  WifiOff,
  Loader2,
  Zap,
  Bell,
  BellOff,
  FolderOpen,
  Save,
  Trash2,
  Plus,
  X,
  Wallet,
  BarChart2
} from 'lucide-react';
import { 
  getHistoricalData, 
  getAvailableAssets, 
  detectSignals, 
  generateMockHistorical 
} from '@/src/services/historicalData';
import { 
  calculateRSI, 
  calculateEMA, 
  calculateMACD, 
  calculateBollingerBands, 
  calculateVWAP,
  calculateAllIndicators,
  generateAdvancedSignals
} from '@/src/services/technicalIndicators';
import { 
  getPortfolio, 
  savePortfolio, 
  addPosition, 
  closePosition, 
  getPortfolioStats,
  exportPortfolio,
  importPortfolio as importPortfolioFile
} from '@/src/services/portfolioService';
import { connectLiveData, isConnected as isWsConnected } from '@/src/services/liveDataService';
import { 
  requestPermission, 
  isEnabled as isNotificationEnabled,
  notifySignal,
  notifyTrade,
  notifyAlert 
} from '@/src/services/notificationService';
import {
  saveBacktest,
  getBacktests,
  exportDatabase,
  importDatabase,
  saveSetting,
  getSetting
} from '@/src/services/databaseService';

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

const strategies = {
  RSI_DIVERGENCE: {
    name: 'RSI Divergence',
    description: 'Estrategia basada en divergencias RSI',
    color: '#10B981',
    icon: '📊'
  },
  BREAKOUT_MOMENTUM: {
    name: 'Breakout Momentum',
    description: 'Estrategia de ruptura con medias móviles',
    color: '#F59E0B',
    icon: '🚀'
  },
  MEAN_REVERSION: {
    name: 'Mean Reversion',
    description: 'Reversion a la media con bandas de Bollinger',
    color: '#8B5CF6',
    icon: '📉'
  },
  MACD_CROSS: {
    name: 'MACD Cross',
    description: 'Cruces de MACD con histograma',
    color: '#EC4899',
    icon: '⚡'
  }
};

const calculateMetrics = (data, signals, params = {}) => {
  const { stopLoss = 5, takeProfit = 10, initialCapital = 100 } = params;
  
  if (!data || data.length === 0 || signals.length === 0) {
    return {
      initialCapital, finalCapital: initialCapital, roi: 0, trades: 0,
      maxDrawdown: 0, profit: 0, wins: 0, losses: 0, tradesList: []
    };
  }

  let capital = initialCapital;
  let trades = 0, wins = 0, losses = 0;
  let maxCapital = initialCapital, maxDrawdown = 0;
  let tradesList = [];
  let entryPrice = null, entryTime = null, positionType = null;

  for (let i = 0; i < data.length; i++) {
    const point = data[i];
    const signal = signals.find(s => s.time === point.time);

    if (signal && !entryPrice) {
      entryPrice = point.price;
      entryTime = point.time;
      positionType = signal.type;
    }

    if (entryPrice && positionType) {
      const priceChange = positionType === 'buy' 
        ? ((point.price - entryPrice) / entryPrice) * 100
        : ((entryPrice - point.price) / entryPrice) * 100;

      let shouldExit = false, exitReason = '';

      if (priceChange <= -stopLoss) { shouldExit = true; exitReason = 'Stop Loss'; }
      else if (priceChange >= takeProfit) { shouldExit = true; exitReason = 'Take Profit'; }

      if (shouldExit) {
        const profit = (priceChange / 100) * capital;
        capital += profit;
        trades++;
        
        tradesList.push({
          type: positionType.toUpperCase(), entry: entryPrice, exit: point.price,
          entryTime, exitTime: point.time, profit, roi: priceChange, reason: exitReason
        });

        if (profit > 0) wins++; else losses++;
        entryPrice = null; entryTime = null; positionType = null;
      }
    }

    if (capital > maxCapital) maxCapital = capital;
    const drawdown = ((maxCapital - capital) / maxCapital) * 100;
    if (drawdown > maxDrawdown) maxDrawdown = drawdown;
  }

  const lastPrice = data[data.length - 1]?.price;
  let floatingPnL = 0;
  
  if (entryPrice && lastPrice && positionType) {
    const floatingChange = positionType === 'buy' 
      ? ((lastPrice - entryPrice) / entryPrice) * 100
      : ((entryPrice - lastPrice) / entryPrice) * 100;
    floatingPnL = (floatingChange / 100) * capital;
  }

  const totalCapitalWithFloating = capital + floatingPnL;
  
  return {
    initialCapital, 
    finalCapital: totalCapitalWithFloating, 
    roi: ((totalCapitalWithFloating - initialCapital) / initialCapital) * 100,
    trades, maxDrawdown: -maxDrawdown, profit: totalCapitalWithFloating - initialCapital,
    wins, losses, tradesList,
    floatingPnL,
    hasOpenPosition: !!entryPrice
  };
};

const CustomTooltip = ({ active, payload }) => {
  if (active && payload && payload.length) {
    const data = payload[0]?.payload;
    if (!data) return null;
    
    return (
      <div className={`bg-zinc-950/95 backdrop-blur-xl rounded-xl p-3 shadow-2xl text-xs ${data.isFuture ? 'border border-purple-500/30' : 'border border-white/10'}`}>
        <p className="text-zinc-500 font-mono mb-1">
          {data.isFuture ? (
            <span className="text-purple-400">🔮 Projected • {data.confidence}% confidence</span>
          ) : data.time}
        </p>
        <p className={`text-lg font-mono font-bold ${data.isFuture ? 'text-purple-300' : 'text-white'}`}>${data.price?.toLocaleString()}</p>
        <div className="mt-2 pt-2 border-t border-white/10 grid grid-cols-2 gap-2 text-[10px]">
          {data.rsi && <div>RSI: <span className={data.rsi < 30 ? 'text-emerald-400' : data.rsi > 70 ? 'text-red-400' : 'text-white'}>{data.rsi.toFixed(1)}</span></div>}
          {data.ema9 && <div>EMA9: ${data.ema9.toFixed(0)}</div>}
          {data.bbUpper && <div>BB: ${data.bbLower?.toFixed(0)}-${data.bbUpper.toFixed(0)}</div>}
          {data.macd && <div>MACD: {data.macd.toFixed(2)}</div>}
          {data.signal && data.isFuture && <div className="col-span-2 text-purple-400">⚡ {data.signal.includes('buy') ? 'POSSIBLE ENTRY' : 'POSSIBLE EXIT'}</div>}
        </div>
      </div>
    );
  }
  return null;
};

const SignalMarker = (props) => {
  const { cx, cy, payload } = props;
  
  if (!payload || !payload.signal || !Number.isFinite(cx) || !Number.isFinite(cy)) return null;

  const isBuy = payload.signal === 'buy';
  const isSell = payload.signal === 'sell';
  const isProbable = payload.signal.includes('probable');
  const isFuture = payload.isFuture;
  const color = isBuy ? '#10B981' : isSell ? '#EF4444' : '#A855F7';
  const confidence = payload.confidence || 0;
  const text = isProbable 
    ? `POSSIBLE ${payload.signal.includes('buy') ? 'ENTRY' : 'EXIT'} • ${confidence}%`
    : isBuy ? 'LONG' : 'CLOSE';
  const markerY = isBuy || isProbable ? cy - 55 : cy + 35;

  return (
    <g className={`transition-all duration-300 hover:opacity-80 cursor-pointer ${isFuture ? 'animate-pulse' : ''}`}>
      {isFuture && <circle cx={cx} cy={cy} r={22} fill="none" stroke={color} strokeWidth={3} strokeDasharray="2 2" className="animate-pulse" />}
      <circle cx={cx} cy={cy} r={isFuture ? 25 : 20} fill={color} fillOpacity={isFuture ? 0.15 : 0.2} />
      <circle cx={cx} cy={cy} r={isFuture ? 14 : 10} fill="none" stroke={color} strokeWidth={isFuture ? 1.5 : 2} strokeOpacity={isFuture ? 0.5 : 0.7} strokeDasharray={isFuture ? '2 2' : 'none'} />
      <circle cx={cx} cy={cy} r={5} fill={color} stroke="#09090B" strokeWidth={2} />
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

const globalDataCache = {};

const fetchBinanceHistorical = async (symbol, dateString, timeframe = '1h', daysBack = 1) => {
  try {
    const COLOMBIA_OFFSET = -5 * 60 * 60 * 1000;
    const now = new Date(Date.now() + COLOMBIA_OFFSET);
    const todayStart = new Date(now);
    todayStart.setHours(0, 0, 0, 0);
    
    console.log("🕐 FETCHING BINANCE PARA:", dateString, "timeframe:", timeframe, "días:", daysBack);
    
    const formatSymbol = (asset) => {
      const map = { 'bitcoin': 'BTCUSDT', 'ethereum': 'ETHUSDT', 'solana': 'SOLUSDT', 'binance coin': 'BNBUSDT' };
      return map[asset.toLowerCase()] || 'BTCUSDT';
    };
    const pair = formatSymbol(symbol);

    let startTime, endTime;
    const cacheKey = `${pair}_${dateString}_${timeframe}_${daysBack}`;
    
    if (globalDataCache[cacheKey]) {
      console.log("📦 USANDO CACHE para:", cacheKey);
      return globalDataCache[cacheKey];
    }
    
    if (dateString) {
      const selectedDate = new Date(dateString);
      const selectedDateLocal = new Date(selectedDate.getTime() + COLOMBIA_OFFSET);
      
      const checkDate = new Date(selectedDateLocal);
      checkDate.setHours(0, 0, 0, 0);
      
      if (checkDate > todayStart) {
        console.warn("⚠️ FECHA FUTURA SELECCIONADA:", dateString);
        return { error: `No hay datos disponibles para ${dateString}. Binance no tiene datos del futuro.`, data: [] };
      }
      
      const startOfDay = new Date(selectedDateLocal);
      startOfDay.setHours(0, 0, 0, 0);
      const endOfDay = new Date(selectedDateLocal);
      endOfDay.setHours(23, 59, 59, 999);
      
      const daysToSubtract = (daysBack - 1) * 24 * 60 * 60 * 1000;
      startTime = startOfDay.getTime() - daysToSubtract;
      endTime = endOfDay.getTime();
      
      console.log("📅 RANGO FECHA SELECCIONADA:", new Date(startTime).toISOString(), "->", new Date(endTime).toISOString());
      console.log("🌍 Zona horaria: Colombia (UTC-5)");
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
    
    console.log(`📊 Solicitando ${neededCandles} velas desde ${new Date(startTime).toISOString()}`);
    
    const url = `https://api.binance.com/api/v3/klines?symbol=${pair}&interval=${timeframe}&startTime=${startTime}&endTime=${endTime}&limit=${neededCandles}`;
    console.log("🔗 URL:", url);
    
    const response = await fetch(url);
    
    if (!response.ok) {
      throw new Error(`Binance API error: ${response.status}`);
    }
    
    const data = await response.json();
    
    if (!data || data.length === 0) {
      console.warn("⚠️ No data returned from Binance for date:", dateString);
      return { error: `No hay datos disponibles para ${dateString}`, data: [] };
    }
    
    const formattedData = data.map(candle => ({
      timestamp: candle[0],
      time: new Date(candle[0]).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }),
      open: parseFloat(candle[1]),
      high: parseFloat(candle[2]),
      low: parseFloat(candle[3]),
      price: parseFloat(candle[4]),
      volume: parseFloat(candle[5]),
      baseConfidence: 50 + ((parseFloat(candle[4]) - parseFloat(candle[1])) / parseFloat(candle[1]) * 1000)
    }));

    console.log("✅ DATOS REALES DE BINANCE:", formattedData.length, "velas");
    
    globalDataCache[cacheKey] = formattedData;
    console.log("💾 Guardado en cache:", cacheKey, "(|=)", Object.keys(globalDataCache).length, "elementos");
    
    return { data: formattedData, error: null };
  } catch (error) {
    console.error("❌ Error fetching real data:", error);
    return { error: `Error de conexión: ${error.message}`, data: [] };
  }
};

export default function ChronosArchive({ onToggleMode, onToggleResearch, onToggleBroadcast }) {
  const [selectedAsset, setSelectedAsset] = useState('bitcoin');
  const [selectedStrategy, setSelectedStrategy] = useState('RSI_DIVERGENCE');
  const [selectedTimeframe, setSelectedTimeframe] = useState('1h');
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [showSettings, setShowSettings] = useState(false);
  const [showCompare, setShowCompare] = useState(false);
  const [showPortfolio, setShowPortfolio] = useState(false);
  const [showIndicators, setShowIndicators] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [isLiveConnected, setIsLiveConnected] = useState(false);
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [historicalData, setHistoricalData] = useState(null);
  const [dataWithIndicators, setDataWithIndicators] = useState(null);
  const [portfolio, setPortfolio] = useState(null);
  const [backtests, setBacktests] = useState([]);
  const [params, setParams] = useState({ stopLoss: 5, takeProfit: 10, initialCapital: 100 });
  const [selectedDate, setSelectedDate] = useState('2026-03-21');
  const [selectedCapital, setSelectedCapital] = useState(100);
  const [isFetchingBinance, setIsFetchingBinance] = useState(false);
  const [dateRange, setDateRange] = useState(1);
  const [errorMessage, setErrorMessage] = useState(null);
  const [showProjection, setShowProjection] = useState(false);
  const [projectionMode, setProjectionMode] = useState('base');
  const [horizonLength, setHorizonLength] = useState(24);
  const [projectionAlert, setProjectionAlert] = useState(null);
  const [alertThreshold, setAlertThreshold] = useState(2);
  const [alertsEnabled, setAlertsEnabled] = useState(false);
  const [alertHistory, setAlertHistory] = useState([]);
  const [projectionHistory, setProjectionHistory] = useState(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('projectionHistory');
        return saved ? JSON.parse(saved) : [];
      } catch { return []; }
    }
    return [];
  });
  const [showBacktest, setShowBacktest] = useState(false);
  const [multiAssetMode, setMultiAssetMode] = useState(false);
  const [secondaryAsset, setSecondaryAsset] = useState('ethereum');
  const [mlPrediction, setMlPrediction] = useState(null);
  const [isClient, setIsClient] = useState(false);

  useEffect(() => {
    setIsClient(true);
  }, []);

  useEffect(() => {
    if (!isClient) return;
    
    const savedMode = localStorage.getItem('projectionMode');
    const savedHorizon = localStorage.getItem('horizonLength');
    const savedThreshold = localStorage.getItem('alertThreshold');
    const savedHistory = localStorage.getItem('alertHistory');
    
    if (savedMode) setProjectionMode(savedMode);
    if (savedHorizon) setHorizonLength(parseInt(savedHorizon));
    if (savedThreshold) setAlertThreshold(parseFloat(savedThreshold));
    if (savedHistory) {
      try { setAlertHistory(JSON.parse(savedHistory)); } catch {}
    }
  }, [isClient]);

  useEffect(() => {
    if (isClient) {
      localStorage.setItem('projectionMode', projectionMode);
    }
  }, [projectionMode, isClient]);

  useEffect(() => {
    if (isClient) {
      localStorage.setItem('horizonLength', horizonLength.toString());
    }
  }, [horizonLength, isClient]);

  useEffect(() => {
    if (isClient) {
      localStorage.setItem('alertThreshold', alertThreshold.toString());
    }
  }, [alertThreshold, isClient]);

  useEffect(() => {
    if (isClient) {
      localStorage.setItem('alertHistory', JSON.stringify(alertHistory.slice(0, 20)));
    }
  }, [alertHistory, isClient]);

  const projectedData = useMemo(() => {
    if (!showProjection || !historicalData?.data || historicalData.data.length === 0) return [];
    return generateProjection(historicalData.data, projectionMode, horizonLength);
  }, [showProjection, historicalData, projectionMode, horizonLength]);

  useEffect(() => {
    if (!isClient || !showProjection || !projectedData.length || !alertsEnabled || !historicalData?.data) return;
    
    const signalPoints = projectedData.filter(p => p.signal && p.signal.includes('probable'));
    if (signalPoints.length === 0) return;
    
    const currentPrice = historicalData.data[historicalData.data.length - 1]?.price;
    if (!currentPrice) return;
    
    const todayKey = new Date().toDateString();
    const alertKey = `alert_${selectedAsset}_${projectionMode}_${todayKey}`;
    const alreadyAlerted = localStorage.getItem(alertKey);
    if (alreadyAlerted) return;
    
    const threshold = alertThreshold / 100;
    const nearestSignal = signalPoints.reduce((nearest, signal) => {
      const diff = Math.abs(currentPrice - signal.price) / currentPrice;
      if (!nearest || diff < nearest.diff) {
        return { ...signal, diff };
      }
      return nearest;
    }, null);
    
    if (nearestSignal && nearestSignal.diff <= threshold) {
      const newAlert = {
        id: Date.now(),
        asset: selectedAsset,
        mode: projectionMode,
        currentPrice,
        targetPrice: nearestSignal.price,
        confidence: nearestSignal.confidence,
        timestamp: new Date().toISOString(),
        triggered: true
      };
      
      setAlertHistory(prev => [newAlert, ...prev].slice(0, 20));
      setProjectionAlert(newAlert);
      
      if (notificationsEnabled) {
        notifySignal(
          selectedAsset, 
          nearestSignal.signal, 
          currentPrice, 
          `Precio a ${(nearestSignal.diff * 100).toFixed(2)}% de zona de entrada proyectada`
        );
      }
      
      localStorage.setItem(alertKey, 'true');
    }
  }, [showProjection, projectedData, historicalData, alertsEnabled, alertThreshold, selectedAsset, projectionMode, notificationsEnabled]);

  const clearAlertHistory = () => {
    setAlertHistory([]);
    setProjectionAlert(null);
  };

  const generateProjection = (historicalData, mode = 'base', hours = 24) => {
    if (!historicalData || historicalData.length === 0) return [];
    const last = historicalData[historicalData.length - 1];
    const last10 = historicalData.slice(-10);
    
    const prices = last10.map(d => d.price);
    const trend = prices.length > 1 ? (prices[prices.length - 1] - prices[0]) / prices.length : 0;
    const mean = prices.reduce((a, b) => a + b, 0) / prices.length;
    const variance = prices.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / prices.length;
    const volatility = Math.sqrt(variance) || last.price * 0.008;
    
    const lastEma = last.ema9 || last.price;
    const multiplier = mode === 'bullish' ? 1.8 : mode === 'bearish' ? -1.2 : 1.0;
    
    const signalIndices = {
      24: [8, 16],
      48: [16, 32],
      72: [24, 48]
    };
    const signals = signalIndices[hours] || [8, 16];
    
    return Array.from({ length: hours }, (_, i) => {
      const noise = (Math.random() - 0.5) * volatility * 1.8;
      const projectedPrice = last.price + (trend * multiplier * (i + 1)) + noise;
      const confidence = mode === 'base' ? 65 : mode === 'bullish' ? 82 : 71;
      
      const emaAlpha = 2 / (9 + 1);
      const emaProjection = i === 0 
        ? lastEma 
        : last.ema9 * (1 - emaAlpha) + projectedPrice * emaAlpha;
      
      const rsiDrift = mode === 'bullish' ? 5 : mode === 'bearish' ? -5 : 0;
      const rsiValue = Math.min(100, Math.max(0, (last.rsi || 50) + (Math.random() * 10 - 5) + rsiDrift));
      
      const isSignalPoint = signals.includes(i);
      
      return {
        time: `+${i + 1}h`,
        price: Math.max(0, projectedPrice),
        open: projectedPrice * 0.998,
        high: projectedPrice * 1.012,
        low: projectedPrice * 0.988,
        close: projectedPrice,
        ema9: emaProjection,
        rsi: rsiValue,
        isFuture: true,
        signal: isSignalPoint ? (mode === 'bearish' ? 'probable_sell' : 'probable_buy') : null,
        confidence: confidence
      };
    });
  };

  const capitalOptions = [100, 200, 300, 500, 1000];
  const fileInputRef = useRef(null);
  const dbImportRef = useRef(null);

  const availableAssets = useMemo(() => getAvailableAssets(), []);

  useEffect(() => {
    setMounted(true);
    setIsOnline(navigator.onLine);
    loadPortfolio();
    loadBacktests();
    checkNotifications();
  }, []);

  const checkNotifications = async () => {
    const enabled = isNotificationEnabled();
    setNotificationsEnabled(enabled);
  };

  const loadPortfolio = () => {
    const p = getPortfolio();
    setPortfolio(p);
  };

  const loadBacktests = async () => {
    try {
      const bt = await getBacktests(selectedAsset, 10);
      setBacktests(bt);
    } catch (e) {
      console.error('Error loading backtests:', e);
    }
  };

  const mapSignalsToData = useCallback((dataArray, signalsArray) => {
    const signalMap = new Map();
    signalsArray.forEach(s => signalMap.set(s.timestamp, s.type));
    return dataArray.map(point => ({
      ...point,
      signal: signalMap.get(point.timestamp) || null
    }));
  }, []);

  useEffect(() => {
    let cancelled = false;
    
    async function loadData() {
      setIsLoading(true);
      setIsFetchingBinance(true);
      try {
        const result = await fetchBinanceHistorical(selectedAsset, selectedDate, selectedTimeframe, dateRange);
        
        if (cancelled) return;
        setIsFetchingBinance(false);
        
        if (result.error) {
          setErrorMessage(result.error);
        } else {
          setErrorMessage(null);
        }
        
        const realMarketData = result.data || [];
        
        if (realMarketData.length > 0) {
          const withIndicators = calculateAllIndicators(realMarketData);
          const signals = generateAdvancedSignals(withIndicators);
          
          const dataWithSignalsMapped = mapSignalsToData(withIndicators, signals);
          
          console.log('[DATA] Sample with signals:', dataWithSignalsMapped.slice(-10).map(d => ({ time: d.time, signal: d.signal })));
          console.log('[DATA] Scatter data:', signals.slice(0, 3));
          
          setHistoricalData({ data: dataWithSignalsMapped, signals, asset: availableAssets[selectedAsset] });
          setDataWithIndicators(withIndicators);
        } else {
          const data = isOnline 
            ? await getHistoricalData(selectedAsset, 30)
            : generateMockHistorical(selectedAsset, 30);
          
          const withIndicators = calculateAllIndicators(data);
          const signals = generateAdvancedSignals(withIndicators);
          
          const dataWithSignalsMapped = mapSignalsToData(withIndicators, signals);
          
          setHistoricalData({ data: dataWithSignalsMapped, signals, asset: availableAssets[selectedAsset] });
          setDataWithIndicators(withIndicators);
        }
      } catch (error) {
        console.error('Error loading data:', error);
        setErrorMessage(`Error: ${error.message}`);
        const mock = generateMockHistorical(selectedAsset, 30);
        const withIndicators = calculateAllIndicators(mock.data || mock);
        const signals = generateAdvancedSignals(withIndicators);
        
        const dataWithSignalsMapped = mapSignalsToData(withIndicators, signals);
        
        setHistoricalData({ data: dataWithSignalsMapped, signals });
        setDataWithIndicators(withIndicators);
      }
      if (!cancelled) {
        setIsLoading(false);
      }
    }
    
    if (mounted && selectedAsset) {
      loadData();
    }
    
    return () => { cancelled = true; };
  }, [selectedAsset, selectedDate, selectedStrategy, selectedTimeframe, dateRange, isOnline, availableAssets, mapSignalsToData]);

  useEffect(() => {
    let timer;
    if (isPlaying && historicalData?.data) {
      timer = setInterval(() => {
        setCurrentIndex(prev => {
          if (prev >= historicalData.data.length - 1) {
            setIsPlaying(false);
            return prev;
          }
          return prev + 1;
        });
      }, 150);
    }
    return () => clearInterval(timer);
  }, [isPlaying, historicalData?.data?.length]);

  useEffect(() => {
    setCurrentIndex(0);
    setIsPlaying(false);
  }, [selectedAsset, selectedStrategy]);

  

  const handleToggleNotifications = async () => {
    if (!notificationsEnabled) {
      const granted = await requestPermission();
      setNotificationsEnabled(granted);
      if (granted) notifyAlert(selectedAsset, 'Notificaciones activadas', 'success');
    } else {
      setNotificationsEnabled(false);
    }
  };

  

  const handleExportPDF = async () => {
    if (!historicalData) return;
    const metrics = calculateMetrics(historicalData.data, historicalData.signals, params);
    
    await saveBacktest({
      asset: selectedAsset,
      strategy: selectedStrategy,
      date: new Date().toISOString().split('T')[0],
      metrics,
      signals: historicalData.signals
    });
    loadBacktests();

    notifyAlert(selectedAsset, 'Backtest guardado', 'success');
    
    const printWindow = window.open('', '_blank');
    printWindow.document.write(`
      <html><head><title>Backtest ${selectedAsset}</title>
      <style>body{font-family:monospace;background:#000;color:#fff;padding:20px}</style></head>
      <body>
        <h1 style="color:#a78bfa">CHRONOS ARCHIVE - Backtest Report</h1>
        <h2>${availableAssets[selectedAsset]?.symbol} / ${strategies[selectedStrategy].name}</h2>
        <hr style="border-color:#333"/>
        <p>Capital: $${metrics.initialCapital} → $${metrics.finalCapital.toFixed(2)}</p>
        <p>ROI: ${metrics.roi.toFixed(2)}%</p>
        <p>Trades: ${metrics.trades} | Win Rate: ${metrics.trades > 0 ? (metrics.wins/metrics.trades*100).toFixed(0) : 0}%</p>
        <hr style="border-color:#333"/>
        <p style="color:#71717a">Generado: ${new Date().toLocaleString()}</p>
      </body></html>
    `);
    printWindow.document.close();
    printWindow.print();
  };

  const handleExportCSV = () => {
    if (!historicalData) return;
    const metrics = calculateMetrics(historicalData.data, historicalData.signals, params);
    let csv = 'Type,Entry,Exit,Profit,ROI\n';
    metrics.tradesList.forEach(t => {
      csv += `${t.type},${t.entry},${t.exit},${t.profit.toFixed(2)},${t.roi.toFixed(2)}\n`;
    });
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `backtest_${selectedAsset}_${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleShare = () => {
    const url = new URL(window.location.href);
    url.searchParams.set('asset', selectedAsset);
    url.searchParams.set('strategy', selectedStrategy);
    navigator.clipboard.writeText(url.toString());
    notifyAlert(selectedAsset, 'URL copiada', 'info');
  };

  const handleOpenPosition = (signal) => {
    if (!portfolio) return;
    const updated = addPosition(portfolio, selectedAsset, signal.type, 1, signal.price, { ...params, strategy: selectedStrategy });
    setPortfolio({ ...updated });
    notifySignal(selectedAsset, signal.type, signal.price, signal.reason);
  };

  const handleClosePosition = (positionId, exitPrice) => {
    if (!portfolio) return;
    const position = portfolio.positions.find(p => p.id === positionId);
    const updated = closePosition(portfolio, positionId, exitPrice, 'Manual close');
    setPortfolio({ ...updated });
    if (position) {
      const profit = position.type === 'long' ? exitPrice - position.entryPrice : position.entryPrice - exitPrice;
      notifyTrade(selectedAsset, position.type, profit, (profit / position.entryPrice) * 100);
    }
  };

  const handleExportDB = async () => {
    await exportDatabase();
    notifyAlert(selectedAsset, 'Base de datos exportada', 'success');
  };

  const handleImportDB = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      importDatabase(file).then(() => {
        loadBacktests();
        loadPortfolio();
        notifyAlert(selectedAsset, 'Base de datos importada', 'success');
      });
    }
  };

  const effectiveCapital = selectedCapital || params.initialCapital;
  
  const metrics = useMemo(() => {
    if (!historicalData) return null;
    return calculateMetrics(historicalData.data, historicalData.signals, { ...params, initialCapital: effectiveCapital });
  }, [historicalData, params, effectiveCapital]);

  const portfolioStats = useMemo(() => {
    if (!portfolio) return null;
    return getPortfolioStats(portfolio);
  }, [portfolio]);

  const comparisonData = useMemo(() => {
    if (!historicalData?.data) return [];
    const dataForCalc = historicalData.data;
    const indicators = calculateAllIndicators(dataForCalc);
    return Object.keys(strategies).map(strat => {
      const signals = generateAdvancedSignals(indicators);
      const m = calculateMetrics(dataForCalc, signals, params);
      return { name: strategies[strat].name, ...m, color: strategies[strat].color };
    });
  }, [historicalData?.data, params]);

  const displayedData = useMemo(() => {
    if (!historicalData?.data) return [];
    return isPlaying ? historicalData.data.slice(0, currentIndex + 1) : historicalData.data;
  }, [historicalData, isPlaying, currentIndex]);

  const fullData = useMemo(() => {
    return [...displayedData, ...projectedData];
  }, [displayedData, projectedData]);

  const horizonLine = useMemo(() => {
    if (!historicalData?.data || historicalData.data.length === 0) return null;
    const lastIdx = historicalData.data.length - 1;
    return historicalData.data[lastIdx]?.time;
  }, [historicalData]);

  const calculateBacktestStats = useMemo(() => {
    const validated = projectionHistory.filter(p => p.validated && p.actualOutcome);
    if (validated.length === 0) return null;
    
    const errors = validated.map(p => p.actualOutcome.error).filter(e => e !== null);
    const avgError = errors.reduce((a, b) => a + b, 0) / errors.length;
    const accuracy = errors.filter(e => e < 5).length / errors.length * 100;
    
    return {
      totalProjections: projectionHistory.length,
      validatedCount: validated.length,
      avgError: avgError.toFixed(2),
      accuracy5pct: accuracy.toFixed(1),
      byMode: {
        base: validated.filter(p => p.mode === 'base').length,
        bullish: validated.filter(p => p.mode === 'bullish').length,
        bearish: validated.filter(p => p.mode === 'bearish').length
      }
    };
  }, [projectionHistory]);

  const runMLPrediction = useCallback(() => {
    if (!historicalData?.data || historicalData.data.length < 20) return;
    
    const prices = historicalData.data.slice(-20).map(d => d.price);
    const volumes = historicalData.data.slice(-20).map(d => d.volume || 1);
    
    const priceChange = (prices[prices.length - 1] - prices[0]) / prices[0];
    const avgVolume = volumes.reduce((a, b) => a + b, 0) / volumes.length;
    const volumeTrend = volumes[volumes.length - 1] / avgVolume;
    
    let score = 50;
    if (priceChange > 0.02) score += 15;
    else if (priceChange < -0.02) score -= 15;
    if (volumeTrend > 1.2) score += 10;
    else if (volumeTrend < 0.8) score -= 10;
    
    const rsi = historicalData.data[historicalData.data.length - 1]?.rsi || 50;
    if (rsi < 30) score += 10;
    else if (rsi > 70) score -= 10;
    
    const ema9 = historicalData.data[historicalData.data.length - 1]?.ema9 || prices[prices.length - 1];
    if (ema9 > prices[prices.length - 1]) score += 5;
    else score -= 5;
    
    const confidence = Math.min(95, Math.max(20, Math.abs(score - 50) * 2 + 30));
    
    setMlPrediction({
      score: Math.round(score),
      confidence: Math.round(confidence),
      direction: score > 55 ? 'bullish' : score < 45 ? 'bearish' : 'neutral',
      factors: {
        priceChange: (priceChange * 100).toFixed(2),
        volumeTrend: volumeTrend.toFixed(2),
        rsi: rsi.toFixed(1),
        emaSignal: ema9 > prices[prices.length - 1] ? 'above' : 'below'
      },
      generatedAt: new Date().toISOString()
    });
  }, [historicalData]);

  const handleExportProjection = () => {
    if (!projectedData?.length || !isClient) return;
    
    const modeLabels = { base: 'NEUTRO', bullish: 'BULLISH', bearish: 'BEARISH' };
    const signalPoints = projectedData.filter(p => p.signal);
    const avgConfidence = signalPoints.length > 0 
      ? Math.round(signalPoints.reduce((a, b) => a + (b.confidence || 0), 0) / signalPoints.length)
      : 0;
    
    const lastPrice = historicalData?.data?.[historicalData.data.length - 1]?.price;
    const lastRsi = historicalData?.data?.[historicalData.data.length - 1]?.rsi;
    
    const newProjection = {
      id: Date.now(),
      asset: selectedAsset,
      mode: projectionMode,
      horizon: horizonLength,
      createdAt: new Date().toISOString(),
      currentPrice: lastPrice,
      currentRsi: lastRsi,
      projections: projectedData.slice(0, 12).map(p => ({
        time: p.time,
        price: p.price,
        rsi: p.rsi,
        signal: p.signal,
        confidence: p.confidence
      })),
      signalCount: signalPoints.length,
      avgConfidence,
      validated: false,
      actualOutcome: null
    };
    
    setProjectionHistory(prev => {
      const updated = [newProjection, ...prev].slice(0, 50);
      if (isClient) localStorage.setItem('projectionHistory', JSON.stringify(updated));
      return updated;
    });
    
    const content = `
🌌 NEXUS HORIZON - Quantum Projection Report

📊 CONFIGURACIÓN
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Escenario: ${modeLabels[projectionMode]}
Horizonte: ${horizonLength}h
Señales Detectadas: ${signalPoints.length}
Confianza Promedio: ${avgConfidence}%

📈 PUNTO ACTUAL
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Precio: $${lastPrice?.toLocaleString() || 'N/A'}
RSI: ${lastRsi?.toFixed(1) || 'N/A'}

🔮 PROYECCIÓN (PRIMERAS 12 HORAS)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
${projectedData.slice(0, 12).map(p => 
  `${p.time} | $${p.price?.toFixed(2)} | RSI: ${p.rsi?.toFixed(1)} | ${p.signal ? (p.signal.includes('buy') ? '📈 ENTRY' : '📉 EXIT') : '—'} | ${p.confidence}%`
).join('\n')}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Generado por NEXUS HORIZON v149.0
${new Date().toLocaleString()}
    `.trim();
    
    if (isClient) {
      const blob = new Blob([content], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `projection_${selectedAsset}_${Date.now()}.txt`;
      a.click();
      URL.revokeObjectURL(url);
    }
    
    notifyAlert(selectedAsset, 'Proyección guardada en historial', 'success');
  };

  const validateProjection = (projectionId, actualPrice) => {
    setProjectionHistory(prev => {
      const updated = prev.map(p => {
        if (p.id === projectionId) {
          const projectedPrice = p.projections[0]?.price;
          const error = projectedPrice ? Math.abs(actualPrice - projectedPrice) / actualPrice * 100 : null;
          return { ...p, validated: true, actualOutcome: { actualPrice, error, validatedAt: new Date().toISOString() } };
        }
        return p;
      });
      if (isClient) localStorage.setItem('projectionHistory', JSON.stringify(updated));
      return updated;
    });
  };

  if (!mounted || !isClient) return (
    <div className="min-h-screen bg-black flex items-center justify-center">
      <div className="animate-pulse text-purple-500">Cargando NEXUS HORIZON...</div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#000000] text-zinc-100 p-3 md:p-6 font-sans selection:bg-purple-500/30 overflow-x-hidden">
      <div className="fixed top-0 left-1/2 -translate-x-1/2 w-[1000px] h-[500px] bg-purple-900/10 blur-[150px] rounded-full pointer-events-none"></div>

      <div className="max-w-[1800px] mx-auto space-y-4 relative z-10">
        
        <header className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3 mb-4 border-b border-white/5 pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl border bg-purple-500/10 border-purple-500/20">
              <Clock className="w-6 h-6 text-purple-500 animate-spin" style={{ animationDuration: '10s' }} />
            </div>
            <div>
              <h1 className="text-xl md:text-2xl font-black tracking-tighter text-white">
                NEXUS <span className="text-purple-500 font-light">HORIZON</span>
              </h1>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="text-[10px] text-zinc-500 tracking-widest uppercase">Quantum Foresight Engine Ultra</span>
                <span className="text-[9px] bg-white/10 px-1 rounded font-mono">v149.0</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {onToggleResearch && (
              <button onClick={onToggleResearch} className="flex items-center gap-1.5 px-3 py-1.5 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/20 rounded-full text-xs">
                <Brain className="w-3.5 h-3.5 text-cyan-400" /> DEEP RESEARCH
              </button>
            )}
            {onToggleBroadcast && (
              <button onClick={onToggleBroadcast} className="flex items-center gap-1.5 px-3 py-1.5 bg-purple-500/10 hover:bg-purple-500/20 border border-purple-500/20 rounded-full text-xs">
                <Zap className="w-3.5 h-3.5 text-purple-400" /> BROADCAST
              </button>
            )}
            <button onClick={onToggleMode} className="flex items-center gap-1.5 px-3 py-1.5 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/20 rounded-full text-xs">
              <Radar className="w-3.5 h-3.5 text-cyan-400" /> LIVE
            </button>
            <button onClick={() => setShowPortfolio(!showPortfolio)} className={`flex items-center gap-1.5 px-3 py-1.5 border rounded-full text-xs ${showPortfolio ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300' : 'bg-white/5 border-white/10 text-zinc-400'}`}>
              <Wallet className="w-3.5 h-3.5" /> PORTFOLIO
            </button>
            <button onClick={() => setShowCompare(!showCompare)} className={`flex items-center gap-1.5 px-3 py-1.5 border rounded-full text-xs ${showCompare ? 'bg-purple-500/20 border-purple-400/50 text-purple-300' : 'bg-white/5 border-white/10 text-zinc-400'}`}>
              <Layers className="w-3.5 h-3.5" /> COMPARE
            </button>
            <button onClick={() => setShowSettings(!showSettings)} className={`flex items-center gap-1.5 px-3 py-1.5 border rounded-full text-xs ${showSettings ? 'bg-amber-500/20 border-amber-400/50 text-amber-300' : 'bg-white/5 border-white/10 text-zinc-400'}`}>
              <Settings className="w-3.5 h-3.5" /> CONFIG
            </button>
            <button onClick={handleToggleNotifications} className={`flex items-center gap-1.5 px-3 py-1.5 border rounded-full text-xs ${notificationsEnabled ? 'bg-blue-500/20 border-blue-400/50 text-blue-300' : 'bg-white/5 border-white/10 text-zinc-400'}`}>
              {notificationsEnabled ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
            </button>
            <button onClick={() => setShowIndicators(!showIndicators)} className={`flex items-center gap-1.5 px-3 py-1.5 border rounded-full text-xs ${showIndicators ? 'bg-pink-500/20 border-pink-400/50 text-pink-300' : 'bg-white/5 border-white/10 text-zinc-400'}`}>
              <BarChart2 className="w-3.5 h-3.5" /> INDICATORS
            </button>
            <div className={`flex items-center gap-1.5 px-3 py-1.5 border rounded-full text-xs ${isOnline ? 'bg-emerald-500/10 border-emerald-500/20' : 'bg-red-500/10 border-red-500/20'}`}>
              {isOnline ? <Wifi className="w-3.5 h-3.5 text-emerald-400" /> : <WifiOff className="w-3.5 h-3.5 text-red-400" />}
              <span className={isOnline ? 'text-emerald-400' : 'text-red-400'}>{isOnline ? 'ON' : 'OFF'}</span>
            </div>
          </div>
        </header>

        {showSettings && (
          <GlassCard className="p-4">
            <div className="flex items-center gap-2 mb-4">
              <Settings className="w-4 h-4 text-amber-400" />
              <span className="text-sm font-bold uppercase text-amber-400">Configuración</span>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {Object.entries(params).map(([key, value]) => (
                <div key={key}>
                  <label className="text-[10px] text-zinc-500 uppercase block mb-1">{key}</label>
                  <input type="number" value={value} onChange={(e) => setParams({...params, [key]: Number(e.target.value)})}
                    className="w-full bg-zinc-900/50 border border-white/10 rounded-lg px-3 py-2 text-white text-sm font-mono" />
                </div>
              ))}
            </div>
            <div className="flex gap-2 mt-4">
              <button onClick={handleExportDB} className="flex items-center gap-1.5 px-3 py-1.5 bg-white/5 border border-white/10 rounded-lg text-xs">
                <Save className="w-3.5 h-3.5" /> Export DB
              </button>
              <button onClick={() => dbImportRef.current?.click()} className="flex items-center gap-1.5 px-3 py-1.5 bg-white/5 border border-white/10 rounded-lg text-xs">
                <FolderOpen className="w-3.5 h-3.5" /> Import DB
              </button>
              <input ref={dbImportRef} type="file" accept=".json" onChange={handleImportDB} className="hidden" />
            </div>
          </GlassCard>
        )}

        {showCompare && (
          <GlassCard className="p-4">
            <div className="flex items-center gap-2 mb-4">
              <Layers className="w-4 h-4 text-purple-400" />
              <span className="text-sm font-bold uppercase text-purple-400">Comparador de Estrategias</span>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {comparisonData.map((strat, idx) => (
                <div key={idx} onClick={() => setSelectedStrategy(Object.keys(strategies)[idx])}
                  className={`p-3 rounded-xl border cursor-pointer transition-all ${selectedStrategy === Object.keys(strategies)[idx] ? 'bg-white/10 border-white/30' : 'bg-white/5 border-white/5'}`}>
                  <div className="flex items-center gap-2 mb-2">
                    <div className="w-2 h-2 rounded-full" style={{ backgroundColor: strat.color }}></div>
                    <span className="text-xs font-bold text-white">{strat.name}</span>
                  </div>
                  <div className="text-lg font-mono font-bold" style={{ color: strat.color }}>{strat.roi >= 0 ? '+' : ''}{strat.roi.toFixed(1)}%</div>
                  <div className="text-[10px] text-zinc-500">{strat.trades} trades</div>
                </div>
              ))}
            </div>
          </GlassCard>
        )}

        {showPortfolio && portfolio && (
          <GlassCard className="p-4">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Wallet className="w-4 h-4 text-emerald-400" />
                <span className="text-sm font-bold uppercase text-emerald-400">Portfolio</span>
              </div>
              <div className="text-xs text-zinc-500">Cash: ${portfolio.cash.toFixed(2)}</div>
            </div>
            {portfolio.positions.length > 0 ? (
              <div className="space-y-2">
                {portfolio.positions.map(pos => (
                  <div key={pos.id} className="flex items-center justify-between p-2 bg-white/5 rounded-lg">
                    <div>
                      <span className={`text-xs font-bold ${pos.type === 'buy' ? 'text-emerald-400' : 'text-red-400'}`}>{pos.type.toUpperCase()}</span>
                      <span className="text-xs text-zinc-400 ml-2">@{pos.entryPrice}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`text-xs font-mono ${pos.pnl >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                        {pos.pnl >= 0 ? '+' : ''}${pos.pnl?.toFixed(2)}
                      </span>
                      <button onClick={() => handleClosePosition(pos.id, historicalData?.data?.[historicalData.data.length-1]?.price)} className="p-1 hover:bg-white/10 rounded">
                        <X className="w-3.5 h-3.5 text-zinc-400" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-zinc-500">Sin posiciones abiertas</p>
            )}
            {portfolioStats && (
              <div className="grid grid-cols-3 gap-2 mt-3 pt-3 border-t border-white/10 text-[10px]">
                <div><span className="text-zinc-500">Total:</span> <span className="text-white font-mono">${portfolioStats.totalValue.toFixed(2)}</span></div>
                <div><span className="text-zinc-500">Win Rate:</span> <span className="text-white font-mono">{portfolioStats.winRate.toFixed(0)}%</span></div>
                <div><span className="text-zinc-500">PnL:</span> <span className={portfolioStats.totalPnL >= 0 ? 'text-emerald-400' : 'text-red-400'}>{portfolioStats.totalPnL >= 0 ? '+' : ''}${portfolioStats.totalPnL.toFixed(2)}</span></div>
              </div>
            )}
          </GlassCard>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">

          <GlassCard className="lg:col-span-12 p-3">
            <div className="flex flex-col md:flex-row gap-3 items-center">
              <div className="p-2 rounded-lg border bg-purple-500/10 border-purple-500/30 text-purple-400">
                <Coins className="w-4 h-4" />
              </div>
              <div className="flex-1 flex flex-wrap gap-2 justify-center">
                {Object.entries(availableAssets).slice(0, 8).map(([id, asset]) => (
                  <button key={id} onClick={() => setSelectedAsset(id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-mono flex items-center gap-1.5 transition-all ${selectedAsset === id ? 'bg-purple-500/20 border border-purple-400/50 text-purple-300' : 'bg-white/5 border border-white/10 text-zinc-500 hover:text-white'}`}>
                    <div className="w-2 h-2 rounded-full" style={{ backgroundColor: asset.color }}></div>
                    {asset.symbol}
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                {Object.keys(strategies).slice(0, 3).map(strat => (
                  <button key={strat} onClick={() => setSelectedStrategy(strat)}
                    className={`px-3 py-1 rounded-lg text-[10px] ${selectedStrategy === strat ? 'bg-white/10 text-white' : 'text-zinc-500'}`}>
                    {strategies[strat].icon}
                  </button>
                ))}
                <button 
                  onClick={() => setShowProjection(!showProjection)}
                  className={`px-3 py-1 rounded-lg text-[10px] flex items-center gap-1.5 transition-all ${
                    showProjection 
                      ? 'bg-purple-500/20 border border-purple-400/50 text-purple-300 shadow-[0_0_10px_rgba(168,85,247,0.3)]' 
                      : 'bg-white/5 border border-white/10 text-zinc-500 hover:text-white'
                  }`}
                >
                  🔮 PROJECT HORIZON
                </button>
                {showProjection && (
                  <button 
                    onClick={() => { setShowProjection(false); setProjectionMode('base'); }}
                    className="px-3 py-1 rounded-lg text-[10px] flex items-center gap-1.5 bg-white/5 border border-white/10 text-zinc-500 hover:text-white transition-all"
                  >
                    🧹 CLEAR
                  </button>
                )}
              </div>
            </div>
          </GlassCard>

            <GlassCard className="col-span-1 lg:col-span-8 p-4 min-h-[550px]">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-3">
                <SectionTitle title={`${availableAssets[selectedAsset]?.symbol || ''} Price Action`} icon={TrendingUp} />
                <div className="flex gap-1">
                  {['1h', '4h', '1d'].map(tf => (
                    <button
                      key={tf}
                      onClick={() => setSelectedTimeframe(tf)}
                      className={`px-2 py-1 rounded text-[10px] font-mono transition-all ${
                        selectedTimeframe === tf 
                          ? 'bg-cyan-500/20 border border-cyan-400/50 text-cyan-300' 
                          : 'bg-white/5 border border-white/10 text-zinc-500 hover:text-white'
                      }`}
                    >
                      {tf.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>
              {isFetchingBinance && (
                <div className="flex items-center gap-1 text-[10px] text-cyan-400">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Binance
                </div>
              )}
            </div>
            
            {isLoading ? (
              <div className="flex-1 flex items-center justify-center py-20">
                <Loader2 className="w-8 h-8 text-purple-500 animate-spin" />
              </div>
            ) : (
              <div className="relative">
                <ResponsiveContainer width="100%" height={550} className="min-h-[550px]">
                  <ComposedChart data={fullData} margin={{ top: 10, right: 0, bottom: 0, left: 0 }}>
                    <defs>
                      <linearGradient id="colorPrice" x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0%" stopColor="#22D3EE" stopOpacity={0.9}/>
                        <stop offset="100%" stopColor="#A1A1AA" stopOpacity={0.4}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="#ffffff" strokeOpacity={0.03} vertical={false} />
                    <YAxis domain={['auto', 'auto']} hide />
                    <Tooltip content={<CustomTooltip />} />
                    <Area type="monotone" dataKey="price" data={displayedData} stroke="none" fill="url(#colorPrice)" fillOpacity={0.25} />
                    <Line type="monotone" dataKey="price" data={displayedData} stroke="url(#colorPrice)" strokeWidth={2.5} dot={false} activeDot={{ r: 6 }} />
                    {showProjection && projectedData.length > 0 && (
                      <>
                        <Line 
                          type="monotone" 
                          dataKey="price" 
                          data={projectedData} 
                          stroke="#a855f7" 
                          strokeWidth={2.5} 
                          strokeDasharray="3 3"
                          dot={false}
                          animationDuration={1500}
                        />
                        <Area 
                          type="monotone" 
                          dataKey="price" 
                          data={projectedData} 
                          fill="#a855f7" 
                          fillOpacity={0.08} 
                          stroke="none"
                        />
                        {showIndicators && (
                          <Line 
                            type="monotone" 
                            dataKey="ema9" 
                            data={projectedData} 
                            stroke="#F59E0B" 
                            strokeWidth={1.5} 
                            strokeDasharray="4 2"
                            dot={false}
                            strokeOpacity={0.6}
                          />
                        )}
                      </>
                    )}
                    {showIndicators && dataWithIndicators && (
                      <>
                        <Line type="monotone" dataKey="ema9" stroke="#F59E0B" strokeWidth={1} dot={false} strokeOpacity={0.5} />
                        <Line type="monotone" dataKey="bbUpper" stroke="#8B5CF6" strokeWidth={1} dot={false} strokeOpacity={0.3} />
                        <Line type="monotone" dataKey="bbLower" stroke="#8B5CF6" strokeWidth={1} dot={false} strokeOpacity={0.3} />
                      </>
                    )}
                    <Scatter 
                      name="signals"
                      data={fullData}
                      shape={<SignalMarker />}
                      dataKey="price"
                      isAnimationActive={false}
                    />
                    {showProjection && horizonLine && (
                      <ReferenceLine x={horizonLine} stroke="#a855f7" strokeDasharray="2 2" label={{ value: 'HORIZON', position: 'top', fill: '#a855f7', fontSize: 10 }} />
                    )}
                    <XAxis dataKey="time" stroke="#52525b" tick={{fill: '#52525b', fontSize: 9}} axisLine={false} tickLine={false} />
                    <Brush 
                      dataKey="time" 
                      height={28}
                      stroke="#22d3ee" 
                      fill="#0a0a0a"
                      travellerWidth={10}
                      travellerStroke="#22d3ee"
                      travellerFill="#111113"
                      tickFormatter={() => ''}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
                {showProjection && (
                  <div className="absolute top-4 right-4 bg-zinc-950/90 backdrop-blur-xl border border-purple-500/30 rounded-xl p-3 z-10 min-w-[180px]">
                    <div className="text-[10px] text-purple-400 font-bold uppercase tracking-wider mb-2">🎯 Escenarios</div>
                    <div className="flex gap-2 mb-2">
                      {['base', 'bullish', 'bearish'].map(mode => (
                        <button
                          key={mode}
                          onClick={() => setProjectionMode(mode)}
                          className={`px-2 py-1 rounded text-[9px] font-mono transition-all ${
                            projectionMode === mode 
                              ? mode === 'base' ? 'bg-purple-500/30 text-purple-300 border border-purple-400/50' 
                              : mode === 'bullish' ? 'bg-emerald-500/30 text-emerald-300 border border-emerald-400/50'
                              : 'bg-red-500/30 text-red-300 border border-red-400/50'
                              : 'bg-white/5 text-zinc-500 border border-white/10 hover:text-white'
                          }`}
                        >
                          {mode === 'base' ? '📊' : mode === 'bullish' ? '🚀' : '🐻'}
                        </button>
                      ))}
                    </div>
                    <div className="text-[10px] text-purple-400 font-bold uppercase tracking-wider mb-2 mt-3">⏱️ Horizonte</div>
                    <div className="flex gap-1">
                      {[24, 48, 72].map(h => (
                        <button
                          key={h}
                          onClick={() => setHorizonLength(h)}
                          className={`flex-1 px-2 py-1 rounded text-[9px] font-mono transition-all ${
                            horizonLength === h 
                              ? 'bg-purple-500/30 text-purple-300 border border-purple-400/50' 
                              : 'bg-white/5 text-zinc-500 border border-white/10 hover:text-white'
                          }`}
                        >
                          {h}h
                        </button>
                      ))}
                    </div>
                    <div className="mt-3 pt-2 border-t border-white/10">
                      <button
                        onClick={handleExportProjection}
                        className="w-full px-2 py-1.5 rounded text-[9px] font-mono bg-white/5 border border-white/10 text-zinc-400 hover:text-white hover:border-purple-500/50 transition-all flex items-center justify-center gap-1"
                      >
                        📄 Export PDF
                      </button>
                    </div>
                    <div className="mt-2 pt-2 border-t border-white/10">
                      <button
                        onClick={() => {
                          if (!alertsEnabled && !notificationsEnabled) {
                            handleToggleNotifications();
                          }
                          setAlertsEnabled(!alertsEnabled);
                          if (!alertsEnabled) notifyAlert(selectedAsset, 'Alertas de proximidad activadas', 'info');
                        }}
                        className={`w-full px-2 py-1.5 rounded text-[9px] font-mono transition-all flex items-center justify-center gap-1 ${
                          alertsEnabled 
                            ? 'bg-emerald-500/20 border border-emerald-500/50 text-emerald-400' 
                            : 'bg-white/5 border border-white/10 text-zinc-500 hover:text-white'
                        }`}
                      >
                        🔔 {alertsEnabled ? 'ALERTA ON' : 'ALERTA OFF'}
                      </button>
                    </div>
                    {alertsEnabled && (
                      <div className="mt-2">
                        <div className="text-[9px] text-zinc-500 mb-1">Umbral: {alertThreshold}%</div>
                        <input 
                          type="range" 
                          min="1" 
                          max="10" 
                          step="0.5"
                          value={alertThreshold}
                          onChange={(e) => setAlertThreshold(parseFloat(e.target.value))}
                          className="w-full h-1 bg-white/20 rounded-lg appearance-none cursor-pointer"
                        />
                        <div className="flex justify-between text-[8px] text-zinc-600 mt-1">
                          <span>1%</span>
                          <span>10%</span>
                        </div>
                      </div>
                    )}
                    {alertHistory.length > 0 && (
                      <div className="mt-2 pt-2 border-t border-white/10">
                        <div className="flex justify-between items-center mb-1">
                          <span className="text-[9px] text-zinc-500">Historial</span>
                          <button onClick={clearAlertHistory} className="text-[8px] text-zinc-600 hover:text-white">Limpiar</button>
                        </div>
                        <div className="max-h-16 overflow-y-auto space-y-1">
                          {alertHistory.slice(0, 3).map(alert => (
                            <div key={alert.id} className="text-[8px] bg-purple-500/10 rounded px-1 py-0.5 text-purple-400">
                              ${alert.currentPrice?.toFixed(0)} → ${alert.targetPrice?.toFixed(0)} ({alert.confidence}%)
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    <div className="mt-2 pt-2 border-t border-white/10 text-[9px] text-zinc-500 text-center">
                      Confianza: <span className="text-purple-400 font-mono">
                        {projectionMode === 'base' ? '65%' : projectionMode === 'bullish' ? '82%' : '71%'}
                      </span>
                    </div>
                    <div className="mt-2 pt-2 border-t border-white/10 flex gap-1">
                      <button
                        onClick={() => { runMLPrediction(); notifyAlert(selectedAsset, 'Análisis ML ejecutado', 'info'); }}
                        className="flex-1 px-2 py-1.5 rounded text-[9px] font-mono bg-gradient-to-r from-purple-500/20 to-cyan-500/20 border border-purple-500/30 text-purple-400 hover:text-white transition-all"
                      >
                        🤖 ML
                      </button>
                      <button
                        onClick={() => setShowBacktest(!showBacktest)}
                        className={`flex-1 px-2 py-1.5 rounded text-[9px] font-mono transition-all ${
                          showBacktest ? 'bg-cyan-500/20 border border-cyan-400/50 text-cyan-300' : 'bg-white/5 border border-white/10 text-zinc-500 hover:text-white'
                        }`}
                      >
                        📊 Backtest
                      </button>
                    </div>
                    {mlPrediction && (
                      <div className="mt-2 p-2 bg-gradient-to-r from-purple-500/10 to-cyan-500/10 rounded-lg border border-purple-500/20">
                        <div className="text-[9px] text-purple-400 font-bold mb-1">🤖 Predicción ML</div>
                        <div className="flex justify-between items-center">
                          <span className={`text-lg font-mono font-bold ${
                            mlPrediction.direction === 'bullish' ? 'text-emerald-400' : mlPrediction.direction === 'bearish' ? 'text-red-400' : 'text-zinc-400'
                          }`}>
                            {mlPrediction.direction === 'bullish' ? '📈' : mlPrediction.direction === 'bearish' ? '📉' : '➡️'} {mlPrediction.score}
                          </span>
                          <span className="text-[9px] text-cyan-400">{mlPrediction.confidence}%</span>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </GlassCard>

          {showBacktest && (
            <GlassCard className="p-4 mt-4">
              <div className="flex items-center justify-between mb-3">
                <span className="text-[10px] text-cyan-400 font-bold uppercase">📊 Análisis de Proyecciones</span>
                <button onClick={() => setProjectionHistory([])} className="text-[8px] text-zinc-500 hover:text-white">Limpiar</button>
              </div>
              {calculateBacktestStats ? (
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="bg-white/5 rounded-lg p-2">
                    <div className="text-zinc-500 text-[8px]">Total Proyecciones</div>
                    <div className="text-white font-mono font-bold">{calculateBacktestStats.totalProjections}</div>
                  </div>
                  <div className="bg-white/5 rounded-lg p-2">
                    <div className="text-zinc-500 text-[8px]">Validadas</div>
                    <div className="text-purple-400 font-mono font-bold">{calculateBacktestStats.validatedCount}</div>
                  </div>
                  <div className="bg-white/5 rounded-lg p-2">
                    <div className="text-zinc-500 text-[8px]">Error Promedio</div>
                    <div className="text-cyan-400 font-mono font-bold">{calculateBacktestStats.avgError}%</div>
                  </div>
                  <div className="bg-white/5 rounded-lg p-2">
                    <div className="text-zinc-500 text-[8px]">Precisión (&lt;5%)</div>
                    <div className="text-emerald-400 font-mono font-bold">{calculateBacktestStats.accuracy5pct}%</div>
                  </div>
                </div>
              ) : (
                <div className="text-[10px] text-zinc-500 text-center py-4">
                  No hay proyecciones validadas aún.<br/>
                  Exporta proyecciones para comenzar el análisis.
                </div>
              )}
              {projectionHistory.length > 0 && (
                <div className="mt-3 max-h-32 overflow-y-auto">
                  <div className="text-[9px] text-zinc-500 mb-2">Últimas proyecciones</div>
                  {projectionHistory.slice(0, 5).map(p => (
                    <div key={p.id} className="flex justify-between items-center text-[8px] py-1 border-b border-white/5">
                      <span className="text-zinc-400">{p.asset.toUpperCase()} {p.mode}</span>
                      <span className="text-purple-400">${p.currentPrice?.toFixed(0)}</span>
                      <span className={p.validated ? (p.actualOutcome?.error < 5 ? 'text-emerald-400' : 'text-red-400') : 'text-zinc-600'}>
                        {p.validated ? `${p.actualOutcome?.error?.toFixed(1)}%` : '⏳'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </GlassCard>
          )}

          <div className="col-span-1 lg:col-span-4 flex flex-col gap-3">
            <GlassCard className="p-3">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] text-cyan-400 font-bold uppercase tracking-wider">Munición Táctica</span>
                <Calendar className="w-3 h-3 text-cyan-400" />
              </div>
              <div className="grid grid-cols-5 gap-1 mb-3">
                {capitalOptions.map((amount) => (
                  <button
                    key={amount}
                    onClick={() => { setSelectedCapital(amount); setParams(prev => ({ ...prev, initialCapital: amount })); }}
                    className={`py-1.5 rounded-lg text-[10px] font-mono font-bold transition-all ${
                      selectedCapital === amount 
                        ? 'bg-cyan-500/20 border border-cyan-400/50 text-cyan-300 shadow-[0_0_10px_rgba(34,211,238,0.3)]' 
                        : 'bg-white/5 border border-white/10 text-zinc-500 hover:text-zinc-300 hover:border-white/20'
                    }`}
                  >
                    ${amount}
                  </button>
                ))}
              </div>
              <div className="mb-3">
                <label className="text-[9px] text-zinc-500 uppercase block mb-1">Rango de Tiempo</label>
                <div className="flex gap-1 mb-2">
                  {[1, 3, 7].map((days) => (
                    <button
                      key={days}
                      onClick={() => setDateRange(days)}
                      className={`flex-1 py-1 rounded text-[10px] font-mono transition-all ${
                        dateRange === days 
                          ? 'bg-cyan-500/20 border border-cyan-400/50 text-cyan-300' 
                          : 'bg-white/5 border border-white/10 text-zinc-500 hover:text-white'
                      }`}
                    >
                      {days}d
                    </button>
                  ))}
                </div>
                <label className="text-[9px] text-zinc-500 uppercase block mb-1">Máquina del Tiempo</label>
                <input 
                  type="date" 
                  value={selectedDate}
                  max={new Date().toISOString().split('T')[0]}
                  onChange={(e) => { setSelectedDate(e.target.value); setErrorMessage(null); }}
                  className="w-full bg-zinc-900/50 border border-white/10 rounded-lg px-2 py-1.5 text-white text-[10px] font-mono"
                />
                {errorMessage && (
                  <div className="mt-2 p-2 bg-red-500/10 border border-red-500/30 rounded-lg">
                    <div className="text-[10px] text-red-400 flex items-center gap-1">
                      <span>⚠️</span> {errorMessage}
                    </div>
                  </div>
                )}
                <div className="mt-1 text-[9px] text-zinc-600 flex items-center gap-1">
                  <Clock className="w-3 h-3" /> UTC-5 (Colombia)
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="bg-white/5 rounded-lg p-2">
                  <div className="text-zinc-500">Capital</div>
                  <div className="text-lg font-mono text-white">${effectiveCapital}</div>
                </div>
                <div className={`rounded-lg p-2 ${metrics?.roi >= 0 ? 'bg-emerald-500/10' : 'bg-red-500/10'}`}>
                  <div className="text-zinc-500">Final</div>
                  <div className={`text-lg font-mono font-bold ${metrics?.roi >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                    ${metrics?.finalCapital?.toFixed(2) || '0.00'}
                  </div>
                </div>
                <div className="bg-white/5 rounded-lg p-2">
                  <div className="flex items-center justify-between">
                    <div className="text-zinc-500">ROI</div>
                    {metrics?.hasOpenPosition && (
                      <span className="text-[8px] bg-amber-500/20 text-amber-400 px-1 rounded">FLOTANTE</span>
                    )}
                  </div>
                  <div className={`text-lg font-mono font-bold ${metrics?.roi >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                    {metrics?.roi >= 0 ? '+' : ''}{metrics?.roi?.toFixed(2) || '0.00'}%
                  </div>
                  {metrics?.floatingPnL !== 0 && (
                    <div className={`text-[10px] font-mono ${metrics?.floatingPnL >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                      {metrics?.floatingPnL >= 0 ? '+' : ''}${metrics?.floatingPnL?.toFixed(2) || '0.00'} flotante
                    </div>
                  )}
                </div>
                <div className="bg-white/5 rounded-lg p-2">
                  <div className="text-zinc-500">Trades</div>
                  <div className="text-lg font-mono text-white">{metrics?.trades || 0}</div>
                </div>
              </div>
            </GlassCard>

            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => setIsPlaying(!isPlaying)} disabled={isLoading}
                className="py-2 bg-emerald-500/10 border border-emerald-500/30 rounded-lg flex items-center justify-center gap-1.5 disabled:opacity-50">
                {isPlaying ? <><Pause className="w-3.5 h-3.5 text-emerald-400" /> <span className="text-xs text-emerald-400">PAUSE</span></> : 
                 <><Play className="w-3.5 h-3.5 text-emerald-400" /> <span className="text-xs text-emerald-400">PLAY</span></>}
              </button>
              <button onClick={() => { setCurrentIndex(0); setIsPlaying(false); }} className="py-2 bg-white/5 border border-white/10 rounded-lg flex items-center justify-center">
                <RefreshCw className="w-3.5 h-3.5 text-zinc-400" />
              </button>
              <button onClick={handleExportPDF} className="py-2 bg-white/5 border border-white/10 rounded-lg flex items-center justify-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-zinc-400" /> <span className="text-xs text-zinc-400">PDF</span>
              </button>
              <button onClick={handleShare} className="py-2 bg-white/5 border border-white/10 rounded-lg flex items-center justify-center gap-1.5">
                <Share2 className="w-3.5 h-3.5 text-zinc-400" /> <span className="text-xs text-zinc-400">SHARE</span>
              </button>
            </div>

            {historicalData?.signals?.length > 0 && (
              <GlassCard className="p-3">
                <SectionTitle title="Señales" icon={Zap} />
                <div className="space-y-1.5 max-h-32 overflow-y-auto">
                  {historicalData.signals.slice(-5).map((signal, idx) => (
                    <div key={idx} className={`flex items-center justify-between p-2 rounded-lg ${signal.type === 'buy' ? 'bg-emerald-500/10' : 'bg-red-500/10'}`}>
                      <div className="flex items-center gap-2">
                        <span className={`text-[10px] font-bold ${signal.type === 'buy' ? 'text-emerald-400' : 'text-red-400'}`}>
                          {signal.type === 'buy' ? '🟢 BUY' : '🔴 SELL'}
                        </span>
                        <span className="text-[10px] text-zinc-400">${signal.price?.toFixed(0)}</span>
                      </div>
                      <button onClick={() => handleOpenPosition(signal)} className="p-1 hover:bg-white/10 rounded">
                        <Plus className="w-3 h-3 text-zinc-400" />
                      </button>
                    </div>
                  ))}
                </div>
              </GlassCard>
            )}
          </div>

          {backtests.length > 0 && (
            <GlassCard className="lg:col-span-12 p-4">
              <SectionTitle title="Historial de Backtests" icon={Archive} />
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-white/10">
                      <th className="text-left py-2 px-2 text-zinc-500">Fecha</th>
                      <th className="text-left py-2 px-2 text-zinc-500">Activo</th>
                      <th className="text-left py-2 px-2 text-zinc-500">Estrategia</th>
                      <th className="text-right py-2 px-2 text-zinc-500">ROI</th>
                      <th className="text-right py-2 px-2 text-zinc-500">Trades</th>
                    </tr>
                  </thead>
                  <tbody>
                    {backtests.slice(0, 5).map((bt, idx) => (
                      <tr key={idx} className="border-b border-white/5">
                        <td className="py-2 px-2 font-mono text-zinc-400">{bt.date}</td>
                        <td className="py-2 px-2 text-white">{bt.asset?.toUpperCase()}</td>
                        <td className="py-2 px-2 text-zinc-400">{bt.strategy}</td>
                        <td className={`py-2 px-2 text-right font-mono font-bold ${bt.metrics?.roi >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                          {bt.metrics?.roi >= 0 ? '+' : ''}{bt.metrics?.roi?.toFixed(2)}%
                        </td>
                        <td className="py-2 px-2 text-right text-zinc-400">{bt.metrics?.trades}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </GlassCard>
          )}

        </div>
      </div>
    </div>
  );
}
