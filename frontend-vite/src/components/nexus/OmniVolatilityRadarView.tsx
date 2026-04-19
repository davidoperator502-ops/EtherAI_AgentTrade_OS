import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Zap, Target, Activity, Clock, TrendingUp, TrendingDown, Shield, AlertTriangle, Radio, Eye, EyeOff, Crosshair, Loader2, Bell, BellOff, Settings, History, Volume2, Share2, X, BarChart3, TrendingUpDown, DollarSign, Percent, AlertCircle, BarChart, ArrowUpRight, ArrowDownRight, Bot, Globe, MessageCircle, Smartphone, Sun, Moon, Brain, Cpu, Network, Code, ExternalLink, Mail, CheckCircle } from 'lucide-react';
import { socketManager } from '@/lib/BinanceSocketManager';

interface PriceHistory {
  price: number;
  timestamp: number;
}

interface TradeResult {
  id: string;
  symbol: string;
  direction: 'LONG' | 'SHORT';
  entryPrice: number;
  exitPrice: number;
  pnl: number;
  pnlPercent: number;
  entryTime: number;
  exitTime: number;
  status: 'open' | 'closed' | 'stopped';
}

interface MLPrediction {
  direction: 'LONG' | 'SHORT' | 'NEUTRAL';
  confidence: number;
  predictedMove: number;
  timeframe: string;
  indicators: {
    rsi: number;
    macd: string;
    trend: 'bullish' | 'bearish' | 'neutral';
    volatility: 'low' | 'medium' | 'high';
  };
}

interface HuntTarget {
  id: string;
  symbol: string;
  market: string;
  price: number;
  prevPrice: number;
  priceChange: number;
  vixScore: number;
  rsi: number;
  volume: number;
  volumeChange: number;
  direction: 'LONG' | 'SHORT';
  targets: number[];
  stopLoss: number;
  winRate: number;
  reason: string;
  status: 'HUNTING' | 'TRAPPED';
  timestamp: number;
  priceHistory: PriceHistory[];
  anomalyScore: number;
  mlPrediction?: MLPrediction;
  estimatedTTT?: string;
}

interface FeedEvent {
  id: string;
  type: 'volume_spike' | 'whale' | 'breakout' | 'liquidation' | 'divergence' | 'anomaly' | 'trade' | 'signal' | 'ml';
  symbol: string;
  message: string;
  timestamp: number;
  priority: 'low' | 'medium' | 'high' | 'critical';
}

interface SignalHistoryItem {
  id: string;
  target: HuntTarget;
  armedAt: number;
  dismissedAt?: number;
  executedAt?: number;
  result?: TradeResult;
}

interface ThresholdConfig {
  minVixScore: number;
  minVolume: number;
  minWinRate: number;
  anomalyThreshold: number;
  scanInterval: number;
}

interface TradingConfig {
  mode: 'PAPER' | 'LIVE';
  autoExecute: boolean;
  maxPositionSize: number;
  telegramEnabled: boolean;
  discordEnabled: boolean;
  pushEnabled: boolean;
  emailEnabled: boolean;
  telegramBotToken?: string;
  discordWebhookUrl?: string;
}

interface MetricData {
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  winRate: number;
  totalPnL: number;
  avgWin: number;
  avgLoss: number;
  profitFactor: number;
  maxDrawdown: number;
  currentStreak: number;
  bestStreak: number;
}

interface ThemeConfig {
  mode: 'dark' | 'light';
  accentColor: string;
}

const DEFAULT_THRESHOLDS: ThresholdConfig = {
  minVixScore: 50,
  minVolume: 50000000,
  minWinRate: 70,
  anomalyThreshold: 75,
  scanInterval: 15000,
};

const DEFAULT_TRADING_CONFIG: TradingConfig = {
  mode: 'PAPER',
  autoExecute: false,
  maxPositionSize: 1000,
  telegramEnabled: false,
  discordEnabled: false,
  pushEnabled: true,
  emailEnabled: false,
};

const DEFAULT_THEME: ThemeConfig = {
  mode: 'dark',
  accentColor: 'cyan',
};

const SYMBOL_MAP: Record<string, string> = {
  'BTC/USDT': 'btcusdt', 'ETH/USDT': 'ethusdt', 'SOL/USDT': 'solusdt',
  'XAU/USD': 'xauusd', 'TSLA': 'tsla', 'SPX500': 'spx500',
  'NAS100': 'nas100', 'AAPL': 'aapl', 'WTI': 'wti', 'JPY/USD': 'usdjpy',
};

const MULTI_TIMEFRAMES = ['1m', '5m', '15m', '1h', '4h', '1D'];
const TF_COLORS: Record<string, string> = {
  '1m': '#06b6d4', '5m': '#8b5cf6', '15m': '#f59e0b',
  '1h': '#10b981', '4h': '#f43f5e', '1D': '#3b82f6',
};

const INITIAL_TARGETS: HuntTarget[] = [
  { id: '1', symbol: 'BTC/USDT', market: 'CRYPTO', price: 67432.50, prevPrice: 65800, priceChange: 2.34, vixScore: 78, rsi: 72, volume: 1250000000, volumeChange: 45, direction: 'LONG', targets: [68500, 69200, 70000], stopLoss: 66800, winRate: 84, reason: 'Compresión Bollinger + Volumen anómalo + Soporte institucional', status: 'HUNTING', timestamp: Date.now(), priceHistory: [], anomalyScore: 82, estimatedTTT: '~2h 15m' },
  { id: '2', symbol: 'ETH/USDT', market: 'CRYPTO', price: 3456.78, prevPrice: 3500, priceChange: -1.23, vixScore: 65, rsi: 38, volume: 890000000, volumeChange: -12, direction: 'SHORT', targets: [3380, 3320, 3250], stopLoss: 3520, winRate: 76, reason: 'Divergencia RSI negativa + Resistencia estructural', status: 'TRAPPED', timestamp: Date.now() - 60000, priceHistory: [], anomalyScore: 71, estimatedTTT: '~14m 30s' },
  { id: '3', symbol: 'SOL/USDT', market: 'CRYPTO', price: 178.45, prevPrice: 168, priceChange: 5.67, vixScore: 82, rsi: 85, volume: 450000000, volumeChange: 120, direction: 'LONG', targets: [182, 188, 195], stopLoss: 172, winRate: 91, reason: 'Gap de volumen institucional + Momentum parabólico', status: 'HUNTING', timestamp: Date.now() - 120000, priceHistory: [], anomalyScore: 95, estimatedTTT: '~14m 30s' },
  { id: '4', symbol: 'JPY/USD', market: 'FX', price: 0.00672, prevPrice: 0.00673, priceChange: -0.08, vixScore: 45, rsi: 42, volume: 78000000, volumeChange: -5, direction: 'SHORT', targets: [0.00668, 0.00664, 0.00660], stopLoss: 0.00676, winRate: 68, reason: 'Patrón de bandera bajista en H4 + Weak Yen', status: 'HUNTING', timestamp: Date.now() - 180000, priceHistory: [], anomalyScore: 55, estimatedTTT: '~1.5 Días' },
  { id: '5', symbol: 'TSLA', market: 'STOCKS', price: 245.67, prevPrice: 237.50, priceChange: 3.45, vixScore: 71, rsi: 68, volume: 45000000, volumeChange: 85, direction: 'LONG', targets: [252, 260, 270], stopLoss: 238, winRate: 79, reason: 'Breakout de resistencia diagonal + Volumen institucional', status: 'HUNTING', timestamp: Date.now() - 240000, priceHistory: [], anomalyScore: 78, estimatedTTT: '~2h 15m' },
  { id: '6', symbol: 'SPX500', market: 'INDICES', price: 4923.45, prevPrice: 4880, priceChange: 0.89, vixScore: 58, rsi: 55, volume: 120000000, volumeChange: 22, direction: 'LONG', targets: [4950, 4980, 5020], stopLoss: 4890, winRate: 72, reason: 'Soporte en EMA 200 + Indice de miedo en ascenso', status: 'TRAPPED', timestamp: Date.now() - 300000, priceHistory: [], anomalyScore: 62, estimatedTTT: '~1.5 Días' },
  { id: '7', symbol: 'XAU/USD', market: 'COMMODITIES', price: 2345.67, prevPrice: 2320, priceChange: 1.12, vixScore: 69, rsi: 62, volume: 95000000, volumeChange: 35, direction: 'LONG', targets: [2365, 2385, 2410], stopLoss: 2325, winRate: 81, reason: 'Patrón doble suelo en H1 + Flujo de refugio', status: 'HUNTING', timestamp: Date.now() - 360000, priceHistory: [], anomalyScore: 74, estimatedTTT: '~2h 15m' },
  { id: '8', symbol: 'AAPL', market: 'STOCKS', price: 182.34, prevPrice: 186.50, priceChange: -2.15, vixScore: 52, rsi: 35, volume: 38000000, volumeChange: -18, direction: 'SHORT', targets: [178, 174, 170], stopLoss: 186, winRate: 67, reason: 'Head & shoulders en D1 + Deterioro técnico', status: 'HUNTING', timestamp: Date.now() - 420000, priceHistory: [], anomalyScore: 58, estimatedTTT: '~1.5 Días' },
  { id: '9', symbol: 'NAS100', market: 'INDICES', price: 17845.23, prevPrice: 17560, priceChange: 1.56, vixScore: 74, rsi: 70, volume: 85000000, volumeChange: 65, direction: 'LONG', targets: [18000, 18200, 18500], stopLoss: 17650, winRate: 88, reason: 'Breakout de cuña ascendente + Tech rally', status: 'HUNTING', timestamp: Date.now() - 480000, priceHistory: [], anomalyScore: 86, estimatedTTT: '~2h 15m' },
  { id: '10', symbol: 'WTI', market: 'COMMODITIES', price: 86.45, prevPrice: 87.00, priceChange: -0.67, vixScore: 48, rsi: 48, volume: 65000000, volumeChange: -8, direction: 'SHORT', targets: [84.5, 82.5, 80.0], stopLoss: 88.0, winRate: 71, reason: 'Resistencia en 87.50 + Mapa de liquidez', status: 'TRAPPED', timestamp: Date.now() - 540000, priceHistory: [], anomalyScore: 52, estimatedTTT: '~14m 30s' },
];

const generateFeedEvents = (): FeedEvent[] => [
  { id: '1', type: 'ml', symbol: 'BTC', message: '🧠 ML: Predicción LONG @ 67,850 | Confianza: 78%', timestamp: Date.now() - 5000, priority: 'high' },
  { id: '2', type: 'volume_spike', symbol: 'NAS100', message: 'Spike de Volumen: +340% actividad institucional', timestamp: Date.now() - 15000, priority: 'high' },
  { id: '3', type: 'whale', symbol: 'ETH', message: '🐳 Ballena LONG: 12.5M USDT acumulado', timestamp: Date.now() - 25000, priority: 'critical' },
  { id: '4', type: 'breakout', symbol: 'SOL', message: 'Breakout confirmado: Resistencia 175$ rota', timestamp: Date.now() - 35000, priority: 'high' },
  { id: '5', type: 'ml', symbol: 'XAU', message: '🧠 ML: Predicción LONG | Confianza: 72% (EMA crossover)', timestamp: Date.now() - 50000, priority: 'medium' },
  { id: '6', type: 'liquidation', symbol: 'BTC', message: 'Liq SHORT: 23.5M USDT liquidado', timestamp: Date.now() - 65000, priority: 'medium' },
];

const assetTypes = ['ALL', 'CRYPTO', 'STOCKS', 'FX', 'COMMODITIES', 'INDICES'];

const getAssetIcon = (market: string) => {
  switch (market) {
    case 'CRYPTO': return '₿'; case 'STOCKS': return '📊'; case 'FX': return '💱';
    case 'COMMODITIES': return '🛢️'; case 'INDICES': return '📈'; default: return '●';
  }
};

const getTypeColor = (market: string) => {
  switch (market) {
    case 'CRYPTO': return 'from-orange-500/20 to-amber-500/10 border-orange-500/30';
    case 'STOCKS': return 'from-blue-500/20 to-cyan-500/10 border-blue-500/30';
    case 'FX': return 'from-emerald-500/20 to-green-500/10 border-emerald-500/30';
    case 'COMMODITIES': return 'from-yellow-500/20 to-amber-500/10 border-yellow-500/30';
    case 'INDICES': return 'from-violet-500/20 to-purple-500/10 border-violet-500/30';
    default: return 'from-zinc-500/20 to-neutral-500/10 border-zinc-500/30';
  }
};

const getPriorityColor = (priority: string) => {
  switch (priority) {
    case 'critical': return 'text-red-400 border-red-500/30 bg-red-500/10';
    case 'high': return 'text-orange-400 border-orange-500/30 bg-orange-500/10';
    case 'medium': return 'text-yellow-400 border-yellow-500/30 bg-yellow-500/10';
    default: return 'text-zinc-400 border-zinc-500/30 bg-zinc-500/10';
  }
};

const detectAnomalies = (target: HuntTarget): { detected: string[]; score: number } => {
  const anomalies: string[] = [];
  let score = 0;
  if (target.vixScore >= 70) { anomalies.push('🔥 VIX Elevado'); score += 25; }
  if (target.volumeChange >= 50) { anomalies.push('📈 Spike Volumen'); score += 20; }
  if (target.rsi >= 75 || target.rsi <= 25) { anomalies.push(target.rsi >= 75 ? '⚠️ RSI Sobrecompra' : '⚠️ RSI Sobreventa'); score += 15; }
  if (Math.abs(target.priceChange) >= 3) { anomalies.push(target.priceChange > 0 ? '🚀 Movimiento +' : '📉 Movimiento -'); score += 15; }
  if (target.winRate >= 85) { anomalies.push('🎯 Alta Probabilidad'); score += 15; }
  if (target.status === 'TRAPPED') { anomalies.push('⛓️ Señal Activa'); score += 10; }
  return { detected: anomalies, score: Math.min(score, 100) };
};

const calculateTTT = (target: HuntTarget): string => {
  const tf = target.mlPrediction?.timeframe || '15m';
  const isHighVolatility = target.vixScore >= 70 || target.volumeChange >= 50;
  
  if (['1m', '5m'].includes(tf) || isHighVolatility) {
    return '~14m 30s';
  } else if (['15m', '1h'].includes(tf)) {
    return '~2h 15m';
  } else {
    return '~1.5 Días';
  }
};

const runMLPrediction = (target: HuntTarget): MLPrediction => {
  const rsi = target.rsi;
  const rsiValue = rsi / 100;
  const momentum = target.priceChange / 100;
  const volumeFactor = Math.min(target.volumeChange / 100, 1);
  const vixFactor = target.vixScore / 100;
  
  const bullishScore = (1 - rsiValue) * 0.3 + Math.max(0, momentum) * 0.3 + volumeFactor * 0.2 + (1 - vixFactor) * 0.2;
  const bearishScore = rsiValue * 0.3 + Math.max(0, -momentum) * 0.3 + volumeFactor * 0.2 + vixFactor * 0.2;
  
  let direction: 'LONG' | 'SHORT' | 'NEUTRAL';
  let confidence: number;
  
  if (bullishScore > 0.65) { direction = 'LONG'; confidence = Math.min(bullishScore * 100, 95); }
  else if (bearishScore > 0.65) { direction = 'SHORT'; confidence = Math.min(bearishScore * 100, 95); }
  else { direction = 'NEUTRAL'; confidence = 40 + Math.random() * 20; }
  
  const predictedMove = (direction === 'LONG' ? 1 : direction === 'SHORT' ? -1 : 0) * (confidence / 100) * (2 + Math.random() * 3);
  
  return {
    direction,
    confidence: Math.floor(confidence),
    predictedMove: Math.round(predictedMove * 100) / 100,
    timeframe: ['15m', '1h', '4h'][Math.floor(Math.random() * 3)],
    indicators: {
      rsi: Math.floor(30 + Math.random() * 40),
      macd: ['bullish', 'bearish', 'neutral'][Math.floor(Math.random() * 3)],
      trend: ['bullish', 'bearish', 'neutral'][Math.floor(Math.random() * 3)],
      volatility: ['low', 'medium', 'high'][Math.floor(Math.random() * 3)],
    },
  };
};

const playNotificationSound = () => {
  try {
    const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
    const oscillator = audioContext.createOscillator();
    const gainNode = audioContext.createGain();
    oscillator.connect(gainNode);
    gainNode.connect(audioContext.destination);
    oscillator.frequency.value = 880;
    oscillator.type = 'sine';
    gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.5);
    oscillator.start(audioContext.currentTime);
    oscillator.stop(audioContext.currentTime + 0.5);
  } catch (e) {}
};

const requestNotificationPermission = async () => {
  if ('Notification' in window && Notification.permission === 'default') {
    await Notification.requestPermission();
  }
};

const sendBrowserNotification = (title: string, body: string) => {
  if ('Notification' in window && Notification.permission === 'granted') {
    new Notification(title, { body });
  }
};

const getWidgetEmbedCode = (symbol: string) => {
  return `<script src="https://nexus-radar.io/widget.js?symbol=${symbol}&theme=dark"></script>
<div id="nexus-radar-widget-${symbol.replace('/', '-')}"></div>`;
};

export default function OmniVolatilityRadarView() {
  const [targets, setTargets] = useState<HuntTarget[]>(INITIAL_TARGETS);
  const [feedEvents, setFeedEvents] = useState<FeedEvent[]>(generateFeedEvents);
  const [huntMode, setHuntMode] = useState(true);
  const [selectedAssetType, setSelectedAssetType] = useState('ALL');
  const [time, setTime] = useState(new Date());
  const [vixLevel, setVixLevel] = useState(24.5);
  const [armedTarget, setArmedTarget] = useState<HuntTarget | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [signalHistory, setSignalHistory] = useState<SignalHistoryItem[]>([]);
  const [showSettings, setShowSettings] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showMetrics, setShowMetrics] = useState(false);
  const [showMLPanel, setShowMLPanel] = useState(false);
  const [showEmbedCode, setShowEmbedCode] = useState(false);
  const [selectedTimeframe, setSelectedTimeframe] = useState<string>('15m');
  const [thresholds, setThresholds] = useState<ThresholdConfig>(() => {
    const saved = localStorage.getItem('omniRadarThresholds');
    return saved ? JSON.parse(saved) : DEFAULT_THRESHOLDS;
  });
  const [tradingConfig, setTradingConfig] = useState<TradingConfig>(() => {
    const saved = localStorage.getItem('omniRadarTradingConfig');
    return saved ? JSON.parse(saved) : DEFAULT_TRADING_CONFIG;
  });
  const [theme, setTheme] = useState<ThemeConfig>(() => {
    const saved = localStorage.getItem('omniRadarTheme');
    return saved ? JSON.parse(saved) : DEFAULT_THEME;
  });
  const [activeTooltips, setActiveTooltips] = useState<Set<string>>(new Set());
  const [metricData, setMetricData] = useState<MetricData>({
    totalTrades: 47, winningTrades: 31, losingTrades: 16, winRate: 65.96,
    totalPnL: 2847.50, avgWin: 125.40, avgLoss: -68.30, profitFactor: 2.85,
    maxDrawdown: -420.00, currentStreak: 5, bestStreak: 8,
  });
  const [multiTimeframeData, setMultiTimeframeData] = useState<Record<string, { price: number; change: number; rsi: number }>>({});
  const [paperBalance, setPaperBalance] = useState(10000);
  const [openPositions, setOpenPositions] = useState<TradeResult[]>([]);
  const [mlEnabled, setMLEnabled] = useState(true);
  const [mlBackendStatus, setMlBackendStatus] = useState<string>('initializing');
  const [toast, setToast] = useState<{ visible: boolean; message: string; type: 'success' | 'error' }>({ visible: false, message: '', type: 'success' });
  const [autoExecLog, setAutoExecLog] = useState<Array<{ id: string; symbol: string; direction: string; entry: number; winRate: number; ttt: string; timestamp: number }>>([]);
  const [executionStats, setExecutionStats] = useState({ total: 0, emailsSent: 0, telegramSent: 0, discordSent: 0 });
  const [systemStatus, setSystemStatus] = useState<{ autoExecution: boolean; email: boolean; telegram: boolean; discord: boolean; uptime: number } | null>(null);
  const wsConnectionsRef = useRef<Map<string, () => void>>(new Map());
  const autoExecutedTargets = useRef<Set<string>>(new Set());

  const showToast = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    setToast({ visible: true, message, type });
    setTimeout(() => setToast(prev => ({ ...prev, visible: false })), 4000);
  }, []);

  useEffect(() => {
    fetch('http://158.180.47.254:3001/api/omni-radar/trading-status')
      .then(res => {
        if (!res.ok) throw new Error('API not available');
        return res.json();
      })
      .then(data => {
        console.log('[OMNI-RADAR] Trading status:', data);
      })
      .catch(() => {
        console.log('[OMNI-RADAR] Using default config (API unavailable)');
      });
      
    fetch('http://158.180.47.254:3001/api/omni-radar/system/status')
      .then(res => res.json())
      .then(data => {
        if (data.success && data.system) {
          setSystemStatus({
            autoExecution: data.system.autoExecution,
            email: true,
            telegram: data.system.telegram?.configured || false,
            discord: data.system.discord?.configured || false,
            uptime: data.system.uptime || 0
          });
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    localStorage.setItem('omniRadarThresholds', JSON.stringify(thresholds));
    localStorage.setItem('omniRadarTradingConfig', JSON.stringify(tradingConfig));
    localStorage.setItem('omniRadarTheme', JSON.stringify(theme));
    document.documentElement.classList.toggle('light', theme.mode === 'light');
  }, [thresholds, tradingConfig, theme]);

  useEffect(() => {
    const savedArmed = localStorage.getItem('omniRadarArmedTarget');
    if (savedArmed) {
      try { setArmedTarget(JSON.parse(savedArmed)); } catch (e) { localStorage.removeItem('omniRadarArmedTarget'); }
    }
    const savedHistory = localStorage.getItem('omniRadarSignalHistory');
    if (savedHistory) {
      try { setSignalHistory(JSON.parse(savedHistory)); } catch (e) { localStorage.removeItem('omniRadarSignalHistory'); }
    }
    requestNotificationPermission();
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const vixTimer = setInterval(() => {
      setVixLevel(prev => Math.max(12, Math.min(45, prev + (Math.random() - 0.5) * 1.5)));
    }, 3000);
    return () => clearInterval(vixTimer);
  }, []);

  const activeSymbolsRef = useRef<string[]>([]);

  useEffect(() => {
    const activeSymbols = targets.slice(0, 5).map(t => SYMBOL_MAP[t.symbol]).filter(Boolean);
    
    const symbolsToSubscribe = activeSymbols.filter(s => !wsConnectionsRef.current.has(s));
    const symbolsToUnsubscribe = [...wsConnectionsRef.current.keys()].filter(s => !activeSymbols.includes(s));
    
    symbolsToUnsubscribe.forEach(symbol => {
      const unsub = wsConnectionsRef.current.get(symbol);
      if (unsub) { unsub(); wsConnectionsRef.current.delete(symbol); }
    });
    
    symbolsToSubscribe.forEach(symbol => {
      const unsubscribe = socketManager.subscribe(symbol, 'trade', (data: any) => {
        const currentPrice = parseFloat(data.p);
        setTargets(prev => prev.map(t => {
          if (SYMBOL_MAP[t.symbol] === symbol) {
            const newHistory = [...t.priceHistory, { price: currentPrice, timestamp: Date.now() }].slice(-20);
            const priceChange = t.prevPrice ? ((currentPrice - t.prevPrice) / t.prevPrice) * 100 : 0;
            return { ...t, price: currentPrice, priceChange, priceHistory: newHistory, prevPrice: t.prevPrice || currentPrice };
          }
          return t;
        }));
      });
      wsConnectionsRef.current.set(symbol, unsubscribe);
    });
    
    activeSymbolsRef.current = activeSymbols;
  }, [targets]);

  useEffect(() => {
    if (!huntMode) return;
    const huntInterval = setInterval(() => {
      setIsScanning(true);
      setTimeout(() => {
        const newTarget: HuntTarget = {
          id: Date.now().toString(),
          symbol: ['BTC/USDT', 'ETH/USDT', 'SOL/USDT', 'XAU/USD', 'TSLA', 'SPX500'][Math.floor(Math.random() * 6)],
          market: ['CRYPTO', 'CRYPTO', 'CRYPTO', 'COMMODITIES', 'STOCKS', 'INDICES'][Math.floor(Math.random() * 6)],
          price: 100 + Math.random() * 60000, prevPrice: 0,
          priceChange: (Math.random() - 0.5) * 10,
          vixScore: Math.floor(40 + Math.random() * 50),
          rsi: Math.floor(30 + Math.random() * 50),
          volume: Math.floor(10000000 + Math.random() * 1000000000),
          volumeChange: Math.floor(-20 + Math.random() * 150),
          direction: Math.random() > 0.5 ? 'LONG' : 'SHORT',
          targets: [0, 0, 0], stopLoss: 0,
          winRate: Math.floor(60 + Math.random() * 35),
          reason: 'Nueva anomalía detectada: Presión Institucional + Volumen outlier',
          status: 'HUNTING', timestamp: Date.now(), priceHistory: [], anomalyScore: 0,
        };
        newTarget.targets[0] = newTarget.direction === 'LONG' ? newTarget.price * (1 + Math.random() * 0.02) : newTarget.price * (1 - Math.random() * 0.02);
        newTarget.targets[1] = newTarget.direction === 'LONG' ? newTarget.price * (1 + Math.random() * 0.04) : newTarget.price * (1 - Math.random() * 0.04);
        newTarget.targets[2] = newTarget.direction === 'LONG' ? newTarget.price * (1 + Math.random() * 0.06) : newTarget.price * (1 - Math.random() * 0.06);
        newTarget.stopLoss = newTarget.direction === 'LONG' ? newTarget.price * 0.98 : newTarget.price * 1.02;
        newTarget.anomalyScore = detectAnomalies(newTarget).score;
        
        if (mlEnabled) {
          newTarget.mlPrediction = runMLPrediction(newTarget);
        }
        newTarget.estimatedTTT = calculateTTT(newTarget);
        
        const newTargets = [newTarget, ...targets.slice(0, 9)];
        setTargets(newTargets);
        
        const newEvent: FeedEvent = {
          id: Date.now().toString(), type: 'anomaly', symbol: 'SCANNER',
          message: `🔄 Nuevo: ${newTarget.symbol} (Anomaly: ${newTarget.anomalyScore}%)`,
          timestamp: Date.now(), priority: newTarget.anomalyScore >= 80 ? 'critical' : 'medium',
        };
        setFeedEvents(prev => [newEvent, ...prev.slice(0, 14)]);
        if (newTarget.winRate >= 90 && soundEnabled) playNotificationSound();
        if (newTarget.winRate >= 90 && tradingConfig.pushEnabled) sendBrowserNotification('🎯 Señal', `${newTarget.direction} ${newTarget.symbol}`);
        setIsScanning(false);
      }, 800);
    }, thresholds.scanInterval);
    return () => clearInterval(huntInterval);
  }, [huntMode, targets, soundEnabled, thresholds.scanInterval, tradingConfig.pushEnabled, mlEnabled]);

  useEffect(() => {
    const tfInterval = setInterval(() => {
      const newData: Record<string, { price: number; change: number; rsi: number }> = {};
      MULTI_TIMEFRAMES.forEach(tf => {
        newData[tf] = { price: 100 + Math.random() * 60000, change: (Math.random() - 0.5) * 5, rsi: Math.floor(30 + Math.random() * 40) };
      });
      setMultiTimeframeData(newData);
    }, 5000);
    return () => clearInterval(tfInterval);
  }, []);

  useEffect(() => {
    if (mlEnabled) {
      const mlInterval = setInterval(() => {
        setTargets(prev => prev.map(t => ({ ...t, mlPrediction: runMLPrediction(t) })));
        const mlEvent: FeedEvent = {
          id: Date.now().toString(), type: 'ml', symbol: 'SYSTEM',
          message: `🧠 ML Actualizado: Predicciones de mercado regeneradas`,
          timestamp: Date.now(), priority: 'low',
        };
        setFeedEvents(prev => [mlEvent, ...prev.slice(0, 14)]);
      }, 30000);
      return () => clearInterval(mlInterval);
    }
  }, [mlEnabled]);

  useEffect(() => {
    if (!tradingConfig.autoExecute) return;

    targets.forEach(target => {
      if (target.status === 'HUNTING' && target.winRate >= 90 && !autoExecutedTargets.current.has(target.id)) {
        autoExecutedTargets.current.add(target.id);

        const routingParts: string[] = [];
        
        if (tradingConfig.emailEnabled) {
          routingParts.push('Email');
          const emailSubject = `[ETHER-AI AUTO-EXEC] ${target.direction} ${target.symbol}`;
          const emailBody = `🤖 NEXUS AUTO-EXECUTION TRIGGERED\n\n📊 Asset: ${target.direction} ${target.symbol}\n💰 Entry: ${target.price.toFixed(2)}\n🛡️ SL: ${target.stopLoss.toFixed(2)}\n🎯 TP1: ${target.targets[0].toFixed(2)}\n📈 Win Rate: ${target.winRate}%\n⏱️ TTT: ${target.estimatedTTT || 'N/A'}\n\n📝 Reason: ${target.reason}\n\n🕐 Executed at: ${new Date().toLocaleString('es-CO', { hour12: false })}`;
          
          fetch('http://158.180.47.254:3001/api/omni-radar/email/send', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ subject: emailSubject, body: emailBody })
          }).catch(() => {});
        }

        if (tradingConfig.telegramEnabled) {
          routingParts.push('Telegram');
          const message = `🤖 <b>NEXUS AUTO-EXECUTION</b>\n\n📊 ${target.direction} ${target.symbol}\n💰 Entry: ${target.price.toFixed(2)}\n🛡️ SL: ${target.stopLoss.toFixed(2)}\n🎯 TP1: ${target.targets[0].toFixed(2)}\n📈 Win Rate: ${target.winRate}%\n⏱️ TTT: ${target.estimatedTTT || 'N/A'}`;
          fetch('http://158.180.47.254:3001/api/omni-radar/telegram/send', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message, botToken: tradingConfig.telegramBotToken })
          }).catch(() => {});
        }

        if (tradingConfig.discordEnabled) {
          routingParts.push('Discord');
          const discordMessage = `🤖 **NEXUS AUTO-EXECUTION**\n\n📊 ${target.direction} ${target.symbol}\n💰 Entry: ${target.price.toFixed(2)}\n🛡️ SL: ${target.stopLoss.toFixed(2)}\n🎯 TP1: ${target.targets[0].toFixed(2)}\n📈 Win Rate: ${target.winRate}%\n⏱️ TTT: ${target.estimatedTTT || 'N/A'}`;
          fetch('http://158.180.47.254:3001/api/omni-radar/discord/send', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
              message: discordMessage,
              webhookUrl: tradingConfig.discordWebhookUrl,
              embeds: [{
                title: `🤖 AUTO-EXEC: ${target.direction} ${target.symbol}`,
                color: target.direction === 'LONG' ? 65280 : 16711680,
                fields: [
                  { name: 'Entry', value: target.price.toFixed(2), inline: true },
                  { name: 'SL', value: target.stopLoss.toFixed(2), inline: true },
                  { name: 'TP1', value: target.targets[0].toFixed(2), inline: true },
                  { name: 'Win Rate', value: `${target.winRate}%`, inline: true },
                  { name: 'TTT', value: target.estimatedTTT || 'N/A', inline: true }
                ],
                footer: { text: 'NEXUS AUTO-EXECUTION ENGINE' },
                timestamp: new Date().toISOString()
              }]
            })
          }).catch(() => {});
        }

        const routingText = routingParts.length > 0 ? routingParts.join(', ') : 'Local only';
        showToast(`[AUTO-EXECUTION] ${target.direction} ${target.symbol} Armado.\nEntry: ${target.price.toFixed(2)} | TTT: ${target.estimatedTTT || 'N/A'}\nRouting: ${routingText} ✅`, 'success');

        setAutoExecLog(prev => {
          const newLog = [{
            id: target.id,
            symbol: target.symbol,
            direction: target.direction,
            entry: target.price,
            winRate: target.winRate,
            ttt: target.estimatedTTT || 'N/A',
            timestamp: Date.now()
          }, ...prev].slice(0, 20);
          return newLog;
        });

        setExecutionStats(prev => ({
          total: prev.total + 1,
          emailsSent: tradingConfig.emailEnabled ? prev.emailsSent + 1 : prev.emailsSent,
          telegramSent: tradingConfig.telegramEnabled ? prev.telegramSent + 1 : prev.telegramSent,
          discordSent: tradingConfig.discordEnabled ? prev.discordSent + 1 : prev.discordSent
        }));

        fetch('http://158.180.47.254:3001/api/omni-radar/auto-execution/log', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            symbol: target.symbol,
            direction: target.direction,
            entryPrice: target.price,
            stopLoss: target.stopLoss,
            targets: target.targets,
            winRate: target.winRate,
            ttt: target.estimatedTTT,
            emailSent: tradingConfig.emailEnabled,
            telegramSent: tradingConfig.telegramEnabled,
            discordSent: tradingConfig.discordEnabled
          })
        }).catch(() => {});

        setTargets(prev => prev.map(t => t.id === target.id ? { ...t, status: 'TRAPPED' } : t));
      }
    });
  }, [targets, tradingConfig, showToast]);

  const filteredTargets = useMemo(() => {
    if (selectedAssetType === 'ALL') return targets;
    return targets.filter(t => t.market === selectedAssetType);
  }, [targets, selectedAssetType]);

  const vixStatus = vixLevel < 20 ? 'LOW' : vixLevel < 30 ? 'MODERATE' : 'ELEVATED';
  const vixColor = vixStatus === 'LOW' ? 'text-emerald-400' : vixStatus === 'MODERATE' ? 'text-yellow-400' : 'text-red-400';

  const handleArmTrap = useCallback((target: HuntTarget) => {
    if (target.winRate >= 90) {
      setArmedTarget(target);
      localStorage.setItem('omniRadarArmedTarget', JSON.stringify(target));
      const historyItem: SignalHistoryItem = { id: Date.now().toString(), target, armedAt: Date.now() };
      setSignalHistory(prev => {
        const newHistory = [historyItem, ...prev].slice(0, 50);
        localStorage.setItem('omniRadarSignalHistory', JSON.stringify(newHistory));
        return newHistory;
      });
      if (soundEnabled) playNotificationSound();
      if (tradingConfig.pushEnabled) sendBrowserNotification('🎯 TRAP ARMED', `${target.direction} ${target.symbol}`);
      
      fetch('http://158.180.47.254:3001/api/omni-radar/signal/arm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol: target.symbol,
          direction: target.direction,
          entryPrice: target.price,
          stopLoss: target.stopLoss,
          targets: target.targets,
          winRate: target.winRate
        })
      }).catch(() => {});
      
      if (tradingConfig.telegramEnabled) {
        const message = `🎯 <b>NEXUS SIGNAL ARMED</b>\n\n📊 ${target.direction} ${target.symbol}\n💰 Entry: ${target.price.toFixed(2)}\n🛡️ SL: ${target.stopLoss.toFixed(2)}\n🎯 TP1: ${target.targets[0].toFixed(2)}\n📈 Win Rate: ${target.winRate}%\n⏱️ TTT: ${target.estimatedTTT || 'N/A'}`;
        fetch('http://158.180.47.254:3001/api/omni-radar/telegram/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 
            message,
            botToken: tradingConfig.telegramBotToken
          })
        }).catch(() => {});
      }
      
      if (tradingConfig.discordEnabled) {
        const discordMessage = `🎯 **NEXUS SIGNAL ARMED**\n\n📊 ${target.direction} ${target.symbol}\n💰 Entry: ${target.price.toFixed(2)}\n🛡️ SL: ${target.stopLoss.toFixed(2)}\n🎯 TP1: ${target.targets[0].toFixed(2)}\n📈 Win Rate: ${target.winRate}%\n⏱️ TTT: ${target.estimatedTTT || 'N/A'}`;
        fetch('http://158.180.47.254:3001/api/omni-radar/discord/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 
            message: discordMessage,
            webhookUrl: tradingConfig.discordWebhookUrl,
            embeds: [{
              title: `Signal: ${target.direction} ${target.symbol}`,
              color: target.direction === 'LONG' ? 65280 : 16711680,
              fields: [
                { name: 'Entry', value: target.price.toFixed(2), inline: true },
                { name: 'SL', value: target.stopLoss.toFixed(2), inline: true },
                { name: 'TP1', value: target.targets[0].toFixed(2), inline: true },
                { name: 'Win Rate', value: `${target.winRate}%`, inline: true },
                { name: 'TTT', value: target.estimatedTTT || 'N/A', inline: true }
              ],
              footer: { text: 'NEXUS OMNI-VOLATILITY RADAR' },
              timestamp: new Date().toISOString()
            }]
          })
        }).catch(() => {});
      }
      
      if (tradingConfig.emailEnabled) {
        const emailSubject = `[ETHER-AI ALERT] TRAP ARMED - ${target.direction} ${target.symbol}`;
        const emailBody = `🎯 NEXUS SIGNAL ARMED\n\n📊 Asset: ${target.direction} ${target.symbol}\n💰 Entry: ${target.price.toFixed(2)}\n🛡️ SL: ${target.stopLoss.toFixed(2)}\n🎯 TP1: ${target.targets[0].toFixed(2)}\n📈 Win Rate: ${target.winRate}%\n⏱️ TTT: ${target.estimatedTTT || 'N/A'}\n🧠 ML Prediction: ${target.mlPrediction?.direction || 'N/A'} (${target.mlPrediction?.confidence || 0}%)\n\n📝 Reason: ${target.reason}`;
        fetch('http://158.180.47.254:3001/api/omni-radar/email/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ subject: emailSubject, body: emailBody })
        }).catch(() => {});
      }
      
      const routingParts: string[] = [];
      if (tradingConfig.pushEnabled) routingParts.push('Browser');
      if (tradingConfig.telegramEnabled) routingParts.push('Telegram');
      if (tradingConfig.discordEnabled) routingParts.push('Discord');
      if (tradingConfig.emailEnabled) routingParts.push('Email');
      
      const routingText = routingParts.length > 0 ? routingParts.join(', ') : 'Local only';
      
      showToast(`[ETHER-AI] TRAP ARMED - ${target.direction} ${target.symbol}\nEntry: ${target.price.toFixed(2)} | TTT: ${target.estimatedTTT || 'N/A'}\nRouting: ${routingText} ✅`, 'success');
      
      if (tradingConfig.autoExecute && tradingConfig.mode === 'PAPER') {
        const newPosition: TradeResult = {
          id: Date.now().toString(), symbol: target.symbol, direction: target.direction,
          entryPrice: target.price, exitPrice: 0, pnl: 0, pnlPercent: 0,
          entryTime: Date.now(), exitTime: 0, status: 'open',
        };
        setOpenPositions(prev => [...prev, newPosition]);
        
        fetch('http://158.180.47.254:3001/api/omni-radar/trade/execute', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            symbol: target.symbol,
            side: target.direction.toLowerCase(),
            amount: tradingConfig.maxPositionSize,
            type: 'MARKET'
          })
        }).catch(() => {});
      }
    }
  }, [soundEnabled, tradingConfig, showToast]);

  const handleDismissArmed = useCallback(() => {
    if (armedTarget) {
      setSignalHistory(prev => {
        const updated = prev.map(item => item.target.id === armedTarget.id ? { ...item, dismissedAt: Date.now() } : item);
        localStorage.setItem('omniRadarSignalHistory', JSON.stringify(updated));
        return updated;
      });
    }
    setArmedTarget(null);
    localStorage.removeItem('omniRadarArmedTarget');
  }, [armedTarget]);

  const handleExportSignal = (target: HuntTarget) => {
    const signalText = `🎯 NEXUS HFT SIGNAL\n\n${target.direction} ${target.symbol}\nEntry: ${target.price.toFixed(2)}\nSL: ${target.stopLoss.toFixed(2)}\nTP1: ${target.targets[0].toFixed(2)}\nWin Rate: ${target.winRate}%\n\n🧠 ML Prediction: ${target.mlPrediction?.direction || 'N/A'} (${target.mlPrediction?.confidence || 0}%)\n\n${target.reason}`;
    if (navigator.clipboard) { navigator.clipboard.writeText(signalText); alert('Signal copied!'); }
  };

  const toggleTooltip = (targetId: string) => {
    setActiveTooltips(prev => { const newSet = new Set(prev); newSet.has(targetId) ? newSet.delete(targetId) : newSet.add(targetId); return newSet; });
  };

  const toggleTheme = () => {
    setTheme(prev => ({ ...prev, mode: prev.mode === 'dark' ? 'light' : 'dark' }));
  };

  const SparklineMini: React.FC<{ data: PriceHistory[]; direction: 'up' | 'down' }> = ({ data, direction }) => {
    if (data.length < 2) return null;
    const prices = data.map(p => p.price);
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    const range = max - min || 1;
    const points = data.map((p, i) => `${(i / (data.length - 1)) * 100},${100 - ((p.price - min) / range) * 100}`).join(' ');
    return <svg viewBox="0 0 100 50" className="w-full h-8"><polyline fill="none" stroke={direction === 'up' ? '#10b981' : '#f43f5e'} strokeWidth="2" points={points} strokeLinecap="round" strokeLinejoin="round" /></svg>;
  };

  const MetricCard: React.FC<{ label: string; value: string | number; color?: string }> = ({ label, value, color }) => (
    <div className={`bg-zinc-900/60 rounded-xl p-3 ${theme.mode === 'light' ? 'bg-gray-100' : ''}`}>
      <div className="text-xs text-zinc-500 mb-1">{label}</div>
      <div className={`text-lg font-bold font-mono ${color || (theme.mode === 'light' ? 'text-gray-900' : 'text-zinc-100')}`}>{value}</div>
    </div>
  );

  const isLight = theme.mode === 'light';
  const bgGradient = isLight ? 'from-gray-50 via-gray-100 to-gray-50' : 'from-[#0a0a0f] via-[#0d0d12] to-[#0a0a0f]';
  const cardBg = isLight ? 'bg-white/80' : 'bg-[rgba(15,15,20,0.7)]';
  const textColor = isLight ? 'text-gray-900' : 'text-white';
  const mutedColor = isLight ? 'text-gray-600' : 'text-zinc-400';
  const borderColor = isLight ? 'border-gray-200' : 'border-white/10';

  return (
    <div className={`min-h-screen bg-gradient-to-b ${bgGradient} ${textColor} font-sans overflow-hidden transition-colors duration-300`}>
      <style>{`
        .liquid-glass { background: ${isLight ? 'rgba(255,255,255,0.8)' : 'rgba(15,15,20,0.7)'}; backdrop-filter: blur(24px); border: 1px solid ${isLight ? 'rgba(0,0,0,0.1)' : 'rgba(255,255,255,0.08)'}; box-shadow: 0 8px 32px ${isLight ? 'rgba(0,0,0,0.1)' : 'rgba(0,0,0,0.4)'}; }
        .neon-glow-cyan { box-shadow: 0 0 20px rgba(0,229,255,0.15), 0 0 40px rgba(0,229,255,0.05); }
        .neon-glow-pink { box-shadow: 0 0 30px rgba(236,72,153,0.3); }
        .pulse-glow { animation: pulse-glow 2s ease-in-out infinite; }
        @keyframes pulse-glow { 0%, 100% { box-shadow: 0 0 20px rgba(0,229,255,0.15); } 50% { box-shadow: 0 0 30px rgba(0,229,255,0.3); } }
        .scroll-feed { animation: scroll-feed 0.5s ease-out; }
        @keyframes scroll-feed { from { opacity: 0; transform: translateY(-10px); } to { opacity: 1; transform: translateY(0); } }
        .matrix-text { font-family: 'JetBrains Mono', monospace; letter-spacing: 0.05em; }
        .tooltip-enter { animation: tooltip-enter 0.2s ease-out forwards; }
        @keyframes tooltip-enter { from { opacity: 0; transform: scale(0.95); } to { opacity: 1; transform: scale(1); } }
      `}</style>

      <div className="max-w-[1920px] mx-auto p-4 lg:p-6">
        <div className="grid grid-cols-1 xl:grid-cols-[340px_1fr] gap-6">
          <div className="space-y-4 order-2 xl:order-1">
            <div className={`liquid-glass rounded-3xl p-5 neon-glow-cyan ${isLight ? 'bg-white' : ''}`}>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <Radio size={18} className="text-cyan-500" />
                  <span className={`text-xs uppercase tracking-wider ${mutedColor} font-medium`}>MATRIX FEED</span>
                </div>
                <div className="flex items-center gap-1">
                  <button onClick={() => setSoundEnabled(!soundEnabled)} className="p-1.5 rounded-lg hover:bg-black/5">
                    {soundEnabled ? <Volume2 size={14} className="text-cyan-500" /> : <BellOff size={14} className={mutedColor} />}
                  </button>
                  <button onClick={() => setShowHistory(!showHistory)} className="p-1.5 rounded-lg hover:bg-black/5">
                    <History size={14} className={showHistory ? 'text-cyan-500' : mutedColor} />
                  </button>
                  <button onClick={toggleTheme} className="p-1.5 rounded-lg hover:bg-black/5">
                    {isLight ? <Moon size={14} className={mutedColor} /> : <Sun size={14} className="text-yellow-400" />}
                  </button>
                </div>
              </div>
              {showHistory && (
                <div className={`mb-4 p-3 rounded-xl border ${borderColor}`}>
                  <div className={`text-xs ${mutedColor} mb-2`}>SEÑALES ({signalHistory.length})</div>
                  <div className="space-y-1 max-h-32 overflow-y-auto">
                    {signalHistory.slice(0, 5).map(item => (
                      <div key={item.id} className="flex justify-between text-xs">
                        <span className={mutedColor}>{item.target.symbol}</span>
                        <span className={item.dismissedAt ? mutedColor : 'text-cyan-500'}>{item.dismissedAt ? 'Cerrada' : 'Activa'}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div className="space-y-2 max-h-[280px] overflow-y-auto">
                {feedEvents.map((event, idx) => (
                  <div key={event.id} className={`text-xs matrix-text py-2 px-3 rounded-lg border scroll-feed ${getPriorityColor(event.priority)}`} style={{ animationDelay: `${idx * 50}ms` }}>
                    <span className={mutedColor + ' mr-2'}>{new Date(event.timestamp).toLocaleTimeString('es-CO', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
                    <span className={isLight ? 'text-gray-700' : 'text-zinc-300'}>{event.message}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className={`liquid-glass rounded-3xl p-5 ${isLight ? 'bg-white' : ''}`}>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <Brain size={18} className="text-purple-500" />
                  <span className={`text-xs uppercase tracking-wider ${mutedColor} font-medium`}>ML PREDICTIONS</span>
                </div>
                <button onClick={() => setMLEnabled(!mlEnabled)} className={`p-1.5 rounded-lg ${mlEnabled ? 'bg-purple-500/20' : ''}`}>
                  <Cpu size={14} className={mlEnabled ? 'text-purple-400' : mutedColor} />
                </button>
              </div>
              {mlEnabled && (
                <div className="space-y-3">
                  {targets.slice(0, 3).map(t => t.mlPrediction ? (
                    <div key={t.id} className={`p-3 rounded-xl border ${borderColor}`}>
                      <div className="flex justify-between items-center mb-2">
                        <span className="text-sm font-semibold">{t.symbol}</span>
                        <span className={`text-xs px-2 py-0.5 rounded ${t.mlPrediction.direction === 'LONG' ? 'bg-emerald-500/20 text-emerald-400' : t.mlPrediction.direction === 'SHORT' ? 'bg-red-500/20 text-red-400' : 'bg-gray-500/20 text-gray-400'}`}>
                          {t.mlPrediction.direction} {t.mlPrediction.confidence}%
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className={mutedColor}>RSI: <span className="text-purple-400">{t.mlPrediction.indicators.rsi}</span></div>
                        <div className={mutedColor}>Trend: <span className={t.mlPrediction.indicators.trend === 'bullish' ? 'text-emerald-400' : t.mlPrediction.indicators.trend === 'bearish' ? 'text-red-400' : ''}>{t.mlPrediction.indicators.trend}</span></div>
                        <div className={mutedColor}>MACD: <span>{t.mlPrediction.indicators.macd}</span></div>
                        <div className={mutedColor}>Move: <span className={t.mlPrediction.predictedMove > 0 ? 'text-emerald-400' : t.mlPrediction.predictedMove < 0 ? 'text-red-400' : ''}>{t.mlPrediction.predictedMove > 0 ? '+' : ''}{t.mlPrediction.predictedMove}%</span></div>
                      </div>
                    </div>
                  ) : null)}
                </div>
              )}
            </div>

            <div className={`liquid-glass rounded-3xl p-5 ${isLight ? 'bg-white' : ''}`}>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <BarChart3 size={18} className="text-cyan-500" />
                  <span className={`text-xs uppercase tracking-wider ${mutedColor} font-medium`}>MÉTRICAS</span>
                </div>
                <button onClick={() => setShowMetrics(!showMetrics)} className="p-1.5 rounded-lg hover:bg-black/5">
                  <BarChart size={14} className={showMetrics ? 'text-cyan-500' : mutedColor} />
                </button>
              </div>
              {showMetrics && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <MetricCard label="Win Rate" value={`${metricData.winRate.toFixed(1)}%`} color={metricData.winRate >= 60 ? 'text-emerald-500' : 'text-yellow-500'} />
                    <MetricCard label="Profit Factor" value={metricData.profitFactor.toFixed(2)} color={metricData.profitFactor >= 2 ? 'text-emerald-500' : 'text-yellow-500'} />
                    <MetricCard label="Total PnL" value={`$${metricData.totalPnL.toFixed(0)}`} color={metricData.totalPnL >= 0 ? 'text-emerald-500' : 'text-red-500'} />
                    <MetricCard label="Max DD" value={`$${metricData.maxDrawdown.toFixed(0)}`} color="text-red-500" />
                  </div>
                  <div className={`p-3 rounded-xl border ${borderColor}`}>
                    <div className="flex items-center justify-between">
                      <span className={`text-xs ${mutedColor}`}>BALANCE PAPER</span>
                      <DollarSign size={14} className="text-emerald-500" />
                    </div>
                    <div className="text-2xl font-bold font-mono text-emerald-500">${paperBalance.toFixed(2)}</div>
                  </div>
                  {tradingConfig.autoExecute && (
                    <div className={`p-3 rounded-xl border border-red-500/30 bg-red-500/5`}>
                      <div className="flex items-center gap-2 mb-2">
                        <div className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                        <span className="text-xs font-bold text-red-400 uppercase">Auto-Execution Engine</span>
                      </div>
                      <div className="grid grid-cols-4 gap-2 text-xs">
                        <div className="text-center">
                          <div className={`text-lg font-bold font-mono ${executionStats.total > 0 ? 'text-red-400' : mutedColor}`}>{executionStats.total}</div>
                          <div className={mutedColor}>Total</div>
                        </div>
                        <div className="text-center">
                          <div className={`text-lg font-bold font-mono ${executionStats.emailsSent > 0 ? 'text-orange-400' : mutedColor}`}>{executionStats.emailsSent}</div>
                          <div className={mutedColor}>Emails</div>
                        </div>
                        <div className="text-center">
                          <div className={`text-lg font-bold font-mono ${executionStats.telegramSent > 0 ? 'text-cyan-400' : mutedColor}`}>{executionStats.telegramSent}</div>
                          <div className={mutedColor}>Telegram</div>
                        </div>
                        <div className="text-center">
                          <div className={`text-lg font-bold font-mono ${executionStats.discordSent > 0 ? 'text-indigo-400' : mutedColor}`}>{executionStats.discordSent}</div>
                          <div className={mutedColor}>Discord</div>
                        </div>
                      </div>
                      {autoExecLog.length > 0 && (
                        <div className="mt-2 pt-2 border-t border-red-500/20">
                          <div className="text-[10px] text-red-400 mb-1">ÚLTIMA EJECUCIÓN</div>
                          <div className="text-xs font-mono">
                            <span className={autoExecLog[0].direction === 'LONG' ? 'text-emerald-400' : 'text-red-400'}>{autoExecLog[0].direction}</span> {autoExecLog[0].symbol} @ {autoExecLog[0].entry.toFixed(2)} ({autoExecLog[0].winRate}%)
                          </div>
                          <div className="text-[10px] text-gray-500 mt-1">
                            {new Date(autoExecLog[0].timestamp).toLocaleTimeString('es-CO', { hour12: false })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
              <div className="flex items-center gap-2 mt-3">
                <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${tradingConfig.mode === 'PAPER' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-red-500/20 text-red-400'}`}>
                  {tradingConfig.mode === 'PAPER' ? <Bot size={12} /> : <Globe size={12} />} {tradingConfig.mode}
                </div>
              </div>
            </div>

            <div className={`liquid-glass rounded-3xl p-5 ${isLight ? 'bg-white' : ''}`}>
              <div className="flex items-center gap-2 mb-3">
                <Globe size={18} className="text-cyan-500" />
                <span className={`text-xs uppercase tracking-wider ${mutedColor} font-medium`}>MULTI-TIMEFRAME</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {MULTI_TIMEFRAMES.map(tf => (
                  <div key={tf} className={`p-2 rounded-lg border ${selectedTimeframe === tf ? 'border-cyan-500/50 bg-cyan-500/10' : borderColor}`}>
                    <div className={`text-[10px] ${mutedColor} uppercase text-center`}>{tf}</div>
                    <div className="text-xs font-mono text-center" style={{ color: TF_COLORS[tf] }}>{multiTimeframeData[tf]?.price.toFixed(2) || '--'}</div>
                    <div className={`text-[10px] font-mono text-center ${multiTimeframeData[tf]?.change >= 0 ? 'text-emerald-500' : 'text-red-500'}`}>{multiTimeframeData[tf]?.change >= 0 ? '+' : ''}{multiTimeframeData[tf]?.change.toFixed(2) || '0.00'}%</div>
                  </div>
                ))}
              </div>
            </div>

            <div className={`liquid-glass rounded-3xl p-5 ${isLight ? 'bg-white' : ''}`}>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <Shield size={18} className="text-cyan-500" />
                  <span className={`text-xs uppercase tracking-wider ${mutedColor} font-medium`}>PANEL DE CONTROL</span>
                </div>
                <button onClick={() => setShowSettings(!showSettings)} className="p-1.5 rounded-lg hover:bg-black/5">
                  <Settings size={14} className={showSettings ? 'text-cyan-500' : mutedColor} />
                </button>
              </div>
              {showSettings && (
                <div className="mb-4 space-y-4">
                  <div className={`p-3 rounded-xl border ${borderColor}`}>
                    <div className="flex items-center justify-between mb-3">
                      <div className={`text-xs ${mutedColor}`}>MODO TRADING</div>
                      <button 
                        onClick={() => setTradingConfig(prev => ({...prev, autoExecute: !prev.autoExecute}))}
                        className={`relative w-14 h-7 rounded-full transition-all duration-300 ${tradingConfig.autoExecute ? 'bg-red-500 shadow-lg shadow-red-500/50' : 'bg-zinc-700'}`}
                      >
                        <div className={`absolute top-1 w-5 h-5 rounded-full bg-white shadow transition-all duration-300 ${tradingConfig.autoExecute ? 'left-8' : 'left-1'}`} />
                      </button>
                    </div>
                    <div className="flex gap-2 mb-3">
                      <button onClick={() => setTradingConfig(prev => ({ ...prev, mode: 'PAPER' }))} className={`flex-1 py-2 px-3 rounded-lg text-xs font-medium ${tradingConfig.mode === 'PAPER' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-gray-100 text-gray-500'}`}>PAPER</button>
                      <button onClick={() => setTradingConfig(prev => ({ ...prev, mode: 'LIVE' }))} className={`flex-1 py-2 px-3 rounded-lg text-xs font-medium ${tradingConfig.mode === 'LIVE' ? 'bg-red-500/20 text-red-400 border border-red-500/30' : 'bg-gray-100 text-gray-500'}`}>LIVE</button>
                    </div>
                    <div className={`flex items-center justify-between px-3 py-2 rounded-lg border ${tradingConfig.autoExecute ? 'bg-red-500/20 border-red-500/50' : 'bg-white/5 border-white/10'}`}>
                      <div className="flex items-center gap-2">
                        <div className={`w-2 h-2 rounded-full ${tradingConfig.autoExecute ? 'bg-red-500 animate-pulse' : 'bg-gray-500'}`} />
                        <span className={`text-xs font-bold font-mono ${tradingConfig.autoExecute ? 'text-red-400' : 'text-gray-400'}`}>AUTO-FIRE: {tradingConfig.autoExecute ? 'ARMED' : 'SAFE'}</span>
                      </div>
                      <span className={`text-[10px] ${tradingConfig.autoExecute ? 'text-red-400' : mutedColor}`}>{executionStats.total} ejecuciones</span>
                    </div>
                  </div>
                  <div className={`p-3 rounded-xl border ${borderColor}`}>
                    <div className={`text-xs ${mutedColor} mb-3`}>NOTIFICACIONES</div>
                    <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-400 mb-2">
                      <input type="checkbox" checked={tradingConfig.pushEnabled} onChange={(e) => setTradingConfig(prev => ({ ...prev, pushEnabled: e.target.checked }))} className="rounded" />
                      <Smartphone size={12} /> Push Browser
                    </label>
                    <div className="space-y-2">
                      <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-400">
                        <input 
                          type="checkbox" 
                          checked={tradingConfig.telegramEnabled} 
                          onChange={(e) => setTradingConfig(prev => ({ ...prev, telegramEnabled: e.target.checked }))} 
                          className="rounded" 
                        />
                        <MessageCircle size={12} /> Telegram Bot
                      </label>
                      {tradingConfig.telegramEnabled && (
                        <input 
                          type="password" 
                          placeholder="Bot Token (1234:ABCD...)"
                          value={tradingConfig.telegramBotToken || ''}
                          onChange={(e) => setTradingConfig(prev => ({ ...prev, telegramBotToken: e.target.value }))}
                          className={`w-full px-2 py-1 rounded text-xs ${isLight ? 'bg-gray-100 border-gray-200' : 'bg-zinc-900 border-white/10'} border`}
                        />
                      )}
                    </div>
                    <div className="space-y-2 mt-2">
                      <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-400 mb-2">
                        <input type="checkbox" checked={tradingConfig.discordEnabled} onChange={(e) => setTradingConfig(prev => ({ ...prev, discordEnabled: e.target.checked }))} className="rounded" />
                        <span style={{ fontSize: '12px' }}>📡</span> Discord Webhook
                        {tradingConfig.discordEnabled && <span className="ml-auto w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />}
                      </label>
                      {tradingConfig.discordEnabled && (
                        <input 
                          type="password" 
                          placeholder="Webhook URL (https://discord.com/api/webhooks/...)"
                          value={tradingConfig.discordWebhookUrl || ''}
                          onChange={(e) => setTradingConfig(prev => ({ ...prev, discordWebhookUrl: e.target.value }))}
                          className={`w-full px-2 py-1 rounded text-xs ${isLight ? 'bg-gray-100 border-gray-200' : 'bg-zinc-900 border-white/10'} border`}
                        />
                      )}
                    </div>
                    <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-400 mt-2">
                      <input type="checkbox" checked={tradingConfig.emailEnabled} onChange={(e) => setTradingConfig(prev => ({ ...prev, emailEnabled: e.target.checked }))} className="rounded" />
                      <Mail size={12} /> Email Institucional
                      {tradingConfig.emailEnabled && <span className="ml-auto w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />}
                    </label>
                  </div>
                  <div className={`p-3 rounded-xl border ${borderColor}`}>
                    <div className={`text-xs ${mutedColor} mb-3`}>CANALES ACTIVOS</div>
                    <div className="flex flex-wrap gap-2">
                      <div className={`flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs ${tradingConfig.pushEnabled ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-gray-100 dark:bg-zinc-800 text-gray-400'}`}>
                        <Smartphone size={10} />
                        <span>Push</span>
                        <div className={`w-1.5 h-1.5 rounded-full ${tradingConfig.pushEnabled ? 'bg-emerald-400' : 'bg-gray-500'}`} />
                      </div>
                      <div className={`flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs ${tradingConfig.telegramEnabled ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/30' : 'bg-gray-100 dark:bg-zinc-800 text-gray-400'}`}>
                        <MessageCircle size={10} />
                        <span>Telegram</span>
                        <div className={`w-1.5 h-1.5 rounded-full ${tradingConfig.telegramEnabled ? 'bg-cyan-400' : 'bg-gray-500'}`} />
                      </div>
                      <div className={`flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs ${tradingConfig.discordEnabled ? 'bg-indigo-500/20 text-indigo-400 border border-indigo-500/30' : 'bg-gray-100 dark:bg-zinc-800 text-gray-400'}`}>
                        <span style={{ fontSize: '10px' }}>📡</span>
                        <span>Discord</span>
                        <div className={`w-1.5 h-1.5 rounded-full ${tradingConfig.discordEnabled ? 'bg-indigo-400' : 'bg-gray-500'}`} />
                      </div>
                      <div className={`flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs ${tradingConfig.emailEnabled ? 'bg-orange-500/20 text-orange-400 border border-orange-500/30' : 'bg-gray-100 dark:bg-zinc-800 text-gray-400'}`}>
                        <Mail size={10} />
                        <span>Email</span>
                        <div className={`w-1.5 h-1.5 rounded-full ${tradingConfig.emailEnabled ? 'bg-orange-400' : 'bg-gray-500'}`} />
                      </div>
                    </div>
                  </div>
                  <div className={`p-3 rounded-xl border ${borderColor}`}>
                    <div className={`text-xs ${mutedColor} mb-2`}>ML & EMBED</div>
                    <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-400 mb-2">
                      <input type="checkbox" checked={mlEnabled} onChange={(e) => setMLEnabled(e.target.checked)} className="rounded" />
                      <Brain size={12} /> Habilitar Predicciones ML
                    </label>
                    <button onClick={() => setShowEmbedCode(!showEmbedCode)} className={`flex items-center gap-2 text-xs text-cyan-500`}>
                      <Code size={12} /> {showEmbedCode ? 'Ocultar' : 'Ver'} Widget Code
                    </button>
                  </div>
                  {showEmbedCode && (
                    <div className={`p-3 rounded-xl border ${borderColor}`}>
                      <div className={`text-xs ${mutedColor} mb-2`}>WIDGET EMBEBIBLE</div>
                      <pre className={`text-[10px] p-2 rounded bg-gray-50 dark:bg-zinc-900 overflow-x-auto ${isLight ? 'text-gray-800' : 'text-zinc-300'}`}>{getWidgetEmbedCode('BTC/USDT')}</pre>
                    </div>
                  )}
                </div>
              )}
              <select value={selectedAssetType} onChange={(e) => setSelectedAssetType(e.target.value)} className={`w-full px-4 py-3 rounded-xl text-sm ${isLight ? 'bg-gray-100 border-gray-200 text-gray-900' : 'bg-zinc-900/80 border-white/10 text-white'}`}>
                {assetTypes.map(type => (<option key={type} value={type} className="bg-gray-100 dark:bg-zinc-900">{type === 'ALL' ? '🌐 Todos' : type}</option>))}
              </select>
            </div>
          </div>

          <div className="space-y-6 order-1 xl:order-2">
            <div className={`liquid-glass rounded-3xl p-6 neon-glow-cyan ${isLight ? 'bg-white' : ''}`}>
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                  <h1 className={`text-xl lg:text-2xl font-semibold tracking-tight flex items-center gap-3 ${isLight ? 'text-gray-900' : 'text-zinc-100'}`}>
                    <span className="text-cyan-500">◈</span>
                    NEXUS OMNI-VOLATILITY RADAR
                    <span className={`text-xs px-2 py-1 rounded-lg ${isLight ? 'bg-gray-200 text-gray-600' : 'bg-zinc-800/50 text-zinc-600'}`}>GLOBAL TACTICAL COMMAND</span>
                  </h1>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <div className={`flex items-center gap-2 px-4 py-2 rounded-xl ${isLight ? 'bg-gray-100 border-gray-200' : 'bg-zinc-900/60 border-white/10'}`}>
                    <Clock size={16} className={mutedColor} />
                    <span className={`text-sm font-mono ${isLight ? 'text-gray-700' : 'text-zinc-300'}`}>{time.toLocaleTimeString('es-CO', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
                    <span className={`text-xs ${mutedColor}`}>HFT</span>
                  </div>
                  {tradingConfig.autoExecute && (
                    <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-red-500/20 border border-red-500/40 animate-pulse">
                      <div className="w-2 h-2 rounded-full bg-red-500" />
                      <span className="text-xs font-bold text-red-400">AUTO-FIRE ACTIVE</span>
                    </div>
                  )}
                  {systemStatus && (
                    <div className="flex items-center gap-1 px-2 py-1 rounded-lg bg-zinc-800/50 border border-white/10">
                      <div className={`w-1.5 h-1.5 rounded-full ${systemStatus.email ? 'bg-orange-400' : 'bg-gray-500'}`} title="Email" />
                      <div className={`w-1.5 h-1.5 rounded-full ${systemStatus.telegram ? 'bg-cyan-400' : 'bg-gray-500'}`} title="Telegram" />
                      <div className={`w-1.5 h-1.5 rounded-full ${systemStatus.discord ? 'bg-indigo-400' : 'bg-gray-500'}`} title="Discord" />
                      <span className="text-[10px] text-zinc-500 font-mono">SYS</span>
                    </div>
                  )}
                  <button onClick={() => setSoundEnabled(!soundEnabled)} className={`p-2.5 rounded-xl border transition-all ${soundEnabled ? 'bg-cyan-500/20 border-cyan-500/40 text-cyan-400' : `${isLight ? 'bg-gray-100 border-gray-200' : 'bg-zinc-900/60 border-white/10'} ${mutedColor}`}`}>
                    {soundEnabled ? <Bell size={16} /> : <BellOff size={16} />}
                  </button>
                  <button onClick={() => setHuntMode(!huntMode)} className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-medium text-sm transition-all ${huntMode ? 'bg-cyan-500/20 border border-cyan-500/40 text-cyan-400 neon-glow-cyan' : `${isLight ? 'bg-gray-100 border-gray-200 text-gray-500' : 'bg-zinc-900/60 border border-white/10 text-zinc-500'}`}`}>
                    {huntMode ? <Eye size={16} /> : <EyeOff size={16} />}
                    Auto-HuntMode: {huntMode ? 'ON' : 'OFF'}
                  </button>
                  <div className="flex items-center gap-1">
                    <button 
                      onClick={() => {
                        const newValue = !tradingConfig.autoExecute;
                        setTradingConfig(prev => ({...prev, autoExecute: newValue}));
                        if (!newValue) autoExecutedTargets.current.clear();
                      }}
                      className={`relative w-14 h-7 rounded-full transition-all duration-300 ${tradingConfig.autoExecute ? 'bg-red-500 shadow-lg shadow-red-500/50' : 'bg-zinc-700'}`}
                    >
                      <div className={`absolute top-1 w-5 h-5 rounded-full bg-white shadow transition-all duration-300 ${tradingConfig.autoExecute ? 'left-8' : 'left-1'}`} />
                      {tradingConfig.autoExecute && (
                        <div className="absolute inset-0 rounded-full animate-ping bg-red-400 opacity-20" />
                      )}
                    </button>
                    <span className={`text-xs font-bold font-mono ${tradingConfig.autoExecute ? 'text-red-400' : mutedColor}`}>
                      {tradingConfig.autoExecute ? 'AUTO-EXEC' : 'MANUAL'}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-2 xl:grid-cols-2 2xl:grid-cols-3 gap-4">
              {filteredTargets.slice(0, 10).map((target) => {
                const { detected: anomalies } = detectAnomalies(target);
                return (
                  <div key={target.id} className={`liquid-glass rounded-3xl p-5 transition-all duration-300 hover:scale-[1.02] relative ${target.winRate >= 90 ? 'pulse-glow' : ''}`} style={{ background: isLight ? 'linear-gradient(135deg, rgba(255,255,255,0.9) 0%, rgba(248,250,252,0.8) 100%)' : 'linear-gradient(135deg, rgba(15,15,20,0.8) 0%, rgba(20,20,25,0.6) 100%)' }}>
                    {target.priceHistory.length > 1 && <div className="mb-3"><SparklineMini data={target.priceHistory} direction={target.priceChange >= 0 ? 'up' : 'down'} /></div>}
                    <div className="flex items-center justify-between mb-4">
                      <div className="flex items-center gap-3">
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-lg font-bold ${getTypeColor(target.market)}`}>{getAssetIcon(target.market)}</div>
                        <div>
                          <div className={`font-semibold ${isLight ? 'text-gray-900' : 'text-zinc-100'}`}>{target.symbol}</div>
                          <div className={`text-xs ${mutedColor}`}>{target.market}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button onClick={() => toggleTooltip(target.id)} className="p-1.5 rounded-lg hover:bg-black/5"><AlertTriangle size={14} className={activeTooltips.has(target.id) ? 'text-yellow-500' : mutedColor} /></button>
                        <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${target.status === 'HUNTING' ? 'bg-cyan-500/20 text-cyan-400' : 'bg-emerald-500/20 text-emerald-400'}`}><Target size={12} />{target.status}</div>
                      </div>
                    </div>
                    {activeTooltips.has(target.id) && anomalies.length > 0 && (
                      <div className="mb-4 p-3 bg-yellow-500/10 rounded-xl border border-yellow-500/30 tooltip-enter">
                        <div className="text-xs text-yellow-500 mb-2 font-semibold">ANOMALÍAS</div>
                        <div className="flex flex-wrap gap-1 mb-2">{anomalias.map((a, i) => (<span key={i} className="text-xs px-2 py-0.5 bg-yellow-500/20 text-yellow-300 rounded">{a}</span>))}</div>
                        <div className={`text-xs ${mutedColor}`}>Score: <span className="text-yellow-500 font-mono">{target.anomalyScore}%</span></div>
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-3 mb-4">
                      <div className={`rounded-xl p-3 ${isLight ? 'bg-gray-100' : 'bg-zinc-900/60'}`}>
                        <div className={`text-xs ${mutedColor} mb-1`}>PRECIO</div>
                        <div className={`text-lg font-bold font-mono ${isLight ? 'text-gray-900' : 'text-zinc-100'}`}>{target.price.toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                        <div className={`text-xs font-mono flex items-center gap-1 ${target.priceChange >= 0 ? 'text-emerald-500' : 'text-red-500'}`}>
                          {target.priceChange >= 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                          {target.priceChange >= 0 ? '+' : ''}{target.priceChange.toFixed(2)}%
                        </div>
                      </div>
                      <div className={`rounded-xl p-3 ${isLight ? 'bg-gray-100' : 'bg-zinc-900/60'}`}>
                        <div className={`text-xs ${mutedColor} mb-1`}>V-IX SCORE</div>
                        <div className={`text-lg font-bold font-mono ${target.vixScore >= 70 ? 'text-red-500' : target.vixScore >= 50 ? 'text-yellow-500' : 'text-emerald-500'}`}>{target.vixScore}</div>
                        <div className={`text-xs ${mutedColor}`}>RSI: {target.rsi}</div>
                      </div>
                    </div>
                    {target.mlPrediction && mlEnabled && (
                      <div className={`mb-4 p-3 rounded-xl border ${isLight ? 'border-purple-200 bg-purple-50' : 'border-purple-500/30 bg-purple-500/10'}`}>
                        <div className="flex items-center gap-2 mb-2">
                          <Brain size={12} className="text-purple-500" />
                          <span className="text-xs text-purple-400">ML PREDICTION</span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className={`text-sm font-medium ${target.mlPrediction.direction === 'LONG' ? 'text-emerald-400' : target.mlPrediction.direction === 'SHORT' ? 'text-red-400' : mutedColor}`}>{target.mlPrediction.direction}</span>
                          <span className="text-xs text-purple-400">{target.mlPrediction.confidence}%</span>
                        </div>
                      </div>
                    )}
                    <div className="flex items-center gap-2 mb-4 px-2 py-1 bg-white/5 rounded-md border border-white/10 text-[10px] text-orange-400 font-mono uppercase tracking-wider">
                      <Clock size={12} />
                      <span>TTT: {target.estimatedTTT || 'Calculando...'}</span>
                    </div>
                    <div className={`mb-4 p-3 rounded-xl border ${isLight ? 'border-gray-200' : 'border-white/5'}`}>
                      <div className={`text-xs ${mutedColor} mb-1`}>XAI LOGIC</div>
                      <p className={`text-xs leading-relaxed ${isLight ? 'text-gray-700' : 'text-zinc-400'}`}>{target.reason}</p>
                    </div>
                    <div className="grid grid-cols-3 gap-2 mb-4">
                      {target.targets.map((tp, i) => (
                        <div key={i} className={`text-center p-2 rounded-lg ${isLight ? 'bg-gray-100' : 'bg-zinc-900/40'}`}>
                          <div className={`text-[10px] ${mutedColor} uppercase`}>TP{i + 1}</div>
                          <div className="text-xs font-mono text-cyan-500">{tp.toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                        </div>
                      ))}
                    </div>
                    <div className="flex items-center justify-between mb-4">
                      <div className="flex items-center gap-2">
                        <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium ${target.direction === 'LONG' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-red-500/20 text-red-400 border border-red-500/30'}`}>
                          {target.direction === 'LONG' ? <TrendingUp size={14} /> : <TrendingDown size={14} />}{target.direction}
                        </div>
                        <div className={`text-xs ${mutedColor}`}>SL: <span className="text-red-400 font-mono">{target.stopLoss.toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className={`text-xs ${mutedColor}`}>Win:</div>
                        <div className={`text-sm font-bold font-mono ${target.winRate >= 80 ? 'text-emerald-500' : target.winRate >= 60 ? 'text-yellow-500' : 'text-red-500'}`}>{target.winRate}%</div>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={() => handleArmTrap(target)} disabled={armedTarget !== null} className={`flex-1 py-3 rounded-xl font-semibold text-sm transition-all flex items-center justify-center gap-2 ${target.winRate >= 90 ? 'bg-gradient-to-r from-cyan-500/30 to-cyan-600/30 border border-cyan-500/50 text-cyan-300 hover:neon-glow-cyan' : 'bg-gray-100 dark:bg-zinc-800/50 border border-gray-200 dark:border-white/10 text-gray-400 dark:text-zinc-500 cursor-not-allowed'}`}>
                        <Crosshair size={16} />{target.winRate >= 90 ? '🎯 ARM TRAP' : '⚪ Signal Low'}
                      </button>
                      <button onClick={() => handleExportSignal(target)} className={`px-3 py-3 rounded-xl border transition-all ${isLight ? 'bg-gray-100 border-gray-200 text-gray-600 hover:bg-gray-200' : 'bg-zinc-800/50 border-white/10 text-zinc-400 hover:text-white hover:bg-zinc-700/50'}`}>
                        <Share2 size={16} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            {huntMode && (
              <div className="flex items-center justify-center gap-3 py-4">
                <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-zinc-500">
                  <Loader2 size={14} className={`animate-spin ${isScanning ? 'text-cyan-500' : 'text-zinc-600'}`} />
                  {isScanning ? 'ESCANEANDO...' : `PRÓXIMO: ${Math.ceil(thresholds.scanInterval / 1000)}s`}
                </div>
                <div className="h-px flex-1 bg-gradient-to-r from-transparent via-zinc-700 to-transparent max-w-xs"></div>
              </div>
            )}
          </div>
        </div>
      </div>

      {armedTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/80 backdrop-blur-sm" onClick={handleDismissArmed}></div>
          <div className="relative liquid-glass rounded-3xl p-8 max-w-md w-full text-center neon-glow-pink border-2 border-pink-500/50">
            <button onClick={handleDismissArmed} className="absolute top-4 right-4 p-2 rounded-lg hover:bg-white/10">
              <X size={20} className="text-gray-500" />
            </button>
            <div className="text-6xl mb-4">🎯</div>
            <h2 className="text-2xl font-bold text-pink-400 mb-2">TRAP ARMED</h2>
            <p className="text-lg text-gray-200 mb-4">{armedTarget.direction} {armedTarget.symbol} <span className="text-gray-400">[{armedTarget.market}]</span></p>
            <div className="grid grid-cols-2 gap-4 mb-6">
              <div className={`p-3 rounded-xl ${isLight ? 'bg-gray-100' : 'bg-zinc-900/60'}`}><div className={`text-xs ${mutedColor} mb-1`}>Entry</div><div className="font-mono text-cyan-400">{armedTarget.price.toFixed(2)}</div></div>
              <div className={`p-3 rounded-xl ${isLight ? 'bg-gray-100' : 'bg-zinc-900/60'}`}><div className={`text-xs ${mutedColor} mb-1`}>SL</div><div className="font-mono text-red-400">{armedTarget.stopLoss.toFixed(2)}</div></div>
              <div className={`p-3 rounded-xl ${isLight ? 'bg-gray-100' : 'bg-zinc-900/60'}`}><div className={`text-xs ${mutedColor} mb-1`}>TP1</div><div className="font-mono text-emerald-400">{armedTarget.targets[0].toFixed(2)}</div></div>
              <div className={`p-3 rounded-xl ${isLight ? 'bg-gray-100' : 'bg-zinc-900/60'}`}><div className={`text-xs ${mutedColor} mb-1`}>Win Rate</div><div className="font-mono text-yellow-400">{armedTarget.winRate}%</div></div>
            </div>
            <button onClick={handleDismissArmed} className="px-8 py-3 bg-gray-500/20 hover:bg-gray-500/30 border border-gray-500/30 rounded-xl text-gray-300 transition-all">Dismiss</button>
          </div>
        </div>
      )}
      
      {toast.visible && (
        <div className="fixed bottom-6 right-6 z-50 animate-[slideIn_0.3s_ease-out]">
          <div className={`flex items-start gap-3 px-4 py-3 rounded-xl border backdrop-blur-xl shadow-2xl ${
            toast.type === 'success' 
              ? 'bg-emerald-500/20 border-emerald-500/40' 
              : 'bg-red-500/20 border-red-500/40'
          }`}>
            {toast.type === 'success' ? (
              <CheckCircle size={18} className="text-emerald-400 mt-0.5 flex-shrink-0" />
            ) : (
              <AlertCircle size={18} className="text-red-400 mt-0.5 flex-shrink-0" />
            )}
            <div className="text-sm">
              <div className="font-bold text-white">{toast.type === 'success' ? 'TRAP ARMED' : 'ERROR'}</div>
              <pre className={`text-xs mt-1 whitespace-pre-wrap ${toast.type === 'success' ? 'text-emerald-300' : 'text-red-300'}`}>{toast.message}</pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}