import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { io, Socket } from 'socket.io-client';
import { 
  Play, Pause, FastForward, Brain, Activity, Target, 
  ChevronDown, Download, Lock, ShieldAlert, Zap,
  Volume2, VolumeX, CheckCircle, MessageSquare,
  Crown, Check, X, Loader2, Database, ArrowUpRight, ArrowDownRight, History, Sparkles, Bell
} from 'lucide-react';

const API_BASE = import.meta.env.VITE_API_URL || 'http://158.180.47.254:3001';

const AVAILABLE_SYMBOLS = [
  { id: 'BTCUSDT', name: 'BTC/USD', icon: '₿' },
  { id: 'ETHUSDT', name: 'ETH/USD', icon: 'Ξ' },
  { id: 'SOLUSDT', name: 'SOL/USD', icon: '◎' },
  { id: 'BNBUSDT', name: 'BNB/USD', icon: '◆' },
];

const AVAILABLE_TIMEFRAMES = [
  { id: '1m', label: '1m', interval: '1m' },
  { id: '5m', label: '5m', interval: '5m' },
  { id: '15m', label: '15m', interval: '15m' },
  { id: '1h', label: '1H', interval: '1h' },
  { id: '4h', label: '4H', interval: '4h' },
];

interface FeatureAttribution {
  feature: string;
  contribution: number;
}

interface XAIReasoning {
  chainOfThought: string[];
  attributions: FeatureAttribution[];
  counterfactual: string;
}

interface TradeRecord {
  id: string;
  type: 'LONG' | 'SHORT';
  entryTime: number;
  entryPrice: number;
  exitTime?: number;
  exitPrice?: number;
  size: number;
  pnl?: number;
  status: 'OPEN' | 'CLOSED';
  symbol?: string;
  executionMode?: string;
  entry_time?: string | number;
  exit_time?: string | number;
  timestamp?: string | number;
}

const normalizeTimestamp = (dateVal: string | number | undefined): number => {
  if (!dateVal) return Math.floor(Date.now() / 1000);
  const num = typeof dateVal === 'string' ? new Date(dateVal).getTime() : dateVal;
  if (isNaN(num)) return Math.floor(Date.now() / 1000);
  return num > 99999999999 ? Math.floor(num / 1000) : num;
};

const toDateString = (timestamp: number): string => {
  return new Date(timestamp * 1000).toLocaleString();
};

interface BotAction {
  time: number;
  type: 'BUY' | 'SELL' | 'CLOSE';
  price: number;
  size: number;
  xai: XAIReasoning;
}

interface ChartDataPoint {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  ema20: number;
  bbUpper: number;
  bbLower: number;
  action?: BotAction;
  darkPool?: number;
}

interface TelemetryEvent {
  id: string;
  time: string;
  message: string;
  type: 'system' | 'execution' | 'risk' | 'xai';
  details?: {
    price: number;
    action: 'BUY' | 'SELL' | 'CLOSE';
    reasoning: string[];
    pnl?: number;
    confidence?: number;
    reasons?: string[];
  };
}

const calculateEMA = (data: number[], period: number): number => {
  if (data.length < period) return data[data.length - 1] || 0;
  const multiplier = 2 / (period + 1);
  let ema = data.slice(0, period).reduce((a, b) => a + b, 0) / period;
  for (let i = period; i < data.length; i++) {
    ema = (data[i] - ema) * multiplier + ema;
  }
  return ema;
};

interface EntrySignal {
  direction: 'LONG' | 'SHORT' | 'NEUTRAL';
  confidence: number;
  reasons: string[];
  entryPrice: number;
}

const predictEntry = (data: ChartDataPoint[]): EntrySignal => {
  if (data.length < 30) return { direction: 'NEUTRAL', confidence: 0, reasons: ['Insufficient data'], entryPrice: 0 };
  
  const closes = data.map(d => d.close);
  const currentPrice = closes[closes.length - 1];
  const rsi = calculateRSI(closes, 14);
  const macd = calculateMACD(closes);
  const { upper: bbUpper, lower: bbLower } = calculateBollingerBands(closes, 20);
  const ema20 = calculateEMA(closes, 20);
  const ema50 = calculateEMA(closes, 50);
  
  let score = 0;
  const reasons: string[] = [];
  
  // RSI signals
  if (rsi < 30) {
    score += 3;
    reasons.push('RSI oversold (<30)');
  } else if (rsi > 70) {
    score -= 3;
    reasons.push('RSI overbought (>70)');
  } else if (rsi < 40) {
    score += 1;
    reasons.push('RSI bullish zone');
  } else if (rsi > 60) {
    score -= 1;
    reasons.push('RSI bearish zone');
  }
  
  // MACD signals
  if (macd.macd > macd.signal && macd.histogram > 0) {
    score += 2;
    reasons.push('MACD bullish cross');
  } else if (macd.macd < macd.signal && macd.histogram < 0) {
    score -= 2;
    reasons.push('MACD bearish cross');
  }
  
  // EMA trend
  if (ema20 > ema50) {
    score += 1;
    reasons.push('Uptrend (EMA20 > EMA50)');
  } else {
    score -= 1;
    reasons.push('Downtrend (EMA20 < EMA50)');
  }
  
  // Bollinger Bands
  if (currentPrice <= bbLower) {
    score += 2;
    reasons.push('Price at lower BB');
  } else if (currentPrice >= bbUpper) {
    score -= 2;
    reasons.push('Price at upper BB');
  }
  
  // Price action - recent candles
  const lastCandle = data[data.length - 1];
  const prevCandle = data[data.length - 2];
  if (lastCandle.close > lastCandle.open && prevCandle.close > prevCandle.open) {
    score += 1;
    reasons.push('Bullish candles');
  } else if (lastCandle.close < lastCandle.open && prevCandle.close < prevCandle.open) {
    score -= 1;
    reasons.push('Bearish candles');
  }
  
  // Volume check (if available)
  if (lastCandle.volume && lastCandle.volume > data.slice(-10).reduce((a, b) => a + (b.volume || 0), 0) / 10 * 1.5) {
    if (score > 0) score += 1;
    else if (score < 0) score -= 1;
    reasons.push('High volume spike');
  }
  
  const confidence = Math.min(Math.abs(score) * 10, 95);
  
  if (score >= 4) {
    return { direction: 'LONG', confidence, reasons, entryPrice: currentPrice };
  } else if (score <= -4) {
    return { direction: 'SHORT', confidence, reasons, entryPrice: currentPrice };
  }
  return { direction: 'NEUTRAL', confidence, reasons, entryPrice: currentPrice };
};

const calculateBollingerBands = (data: number[], period: number = 20) => {
  if (data.length < period) return { upper: data[data.length - 1], lower: data[data.length - 1] };
  const slice = data.slice(-period);
  const mean = slice.reduce((a, b) => a + b, 0) / period;
  const stdDev = Math.sqrt(slice.reduce((acc, val) => acc + Math.pow(val - mean, 2), 0) / period);
  return { upper: mean + stdDev * 2, lower: mean - stdDev * 2 };
};

const calculateRSI = (data: number[], period: number = 14): number => {
  if (data.length < period + 1) return 50;
  
  let gains = 0;
  let losses = 0;
  
  for (let i = data.length - period; i < data.length; i++) {
    const change = data[i] - data[i - 1];
    if (change > 0) gains += change;
    else losses += Math.abs(change);
  }
  
  const avgGain = gains / period;
  const avgLoss = losses / period;
  
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return 100 - (100 / (1 + rs));
};

const calculateMACD = (data: number[], fastPeriod: number = 12, slowPeriod: number = 26, signalPeriod: number = 9) => {
  if (data.length < slowPeriod + signalPeriod) return { macd: 0, signal: 0, histogram: 0 };
  
  const fastEMA = calculateEMA(data, fastPeriod);
  const slowEMA = calculateEMA(data, slowPeriod);
  const macdLine = fastEMA - slowEMA;
  
  return { 
    macd: macdLine, 
    signal: macdLine * 0.9,
    histogram: macdLine * 0.1
  };
};

const generateFallbackData = (basePrice: number, count: number): ChartDataPoint[] => {
  const data: ChartDataPoint[] = [];
  let currentPrice = basePrice;
  const now = Math.floor(Date.now() / 1000);
  const interval = 15 * 60;

  for (let i = count; i > 0; i--) {
    const volatility = currentPrice * 0.015;
    const open = currentPrice;
    const high = open + Math.random() * volatility;
    const low = open - Math.random() * volatility;
    const close = low + Math.random() * (high - low);
    const volume = Math.floor(Math.random() * 1000) + 100;
    
    currentPrice = close;
    const time = Math.floor((now - i * interval) / 1000);
    const slice = data.slice(-20).map(d => d.close);
    if (slice.length > 0) slice.push(close);
    
    const ema20 = calculateEMA(slice, Math.min(slice.length, 20));
    const { upper, lower } = calculateBollingerBands(slice, Math.min(slice.length, 20));

    data.push({
      time,
      open, high, low, close, volume,
      ema20, bbUpper: upper, bbLower: lower
    });
  }
  return data;
};

import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL || '',
  import.meta.env.VITE_SUPABASE_ANON_KEY || ''
);

const iosSpring = { type: "spring" as const, damping: 28, stiffness: 180, duration: 0.4 };

export default function OmniChartTerminal() {
  const getStoredTimeframe = () => {
    if (typeof window === 'undefined') return '15m';
    return localStorage.getItem('omni_timeframe') || '15m';
  };
  
  const [isChartReady, setIsChartReady] = useState(false);
  const [timeframe, setTimeframe] = useState(getStoredTimeframe);
  const [selectedTimeframeObj, setSelectedTimeframeObj] = useState(
    AVAILABLE_TIMEFRAMES.find(t => t.interval === getStoredTimeframe()) || AVAILABLE_TIMEFRAMES[2]
  );
  const [symbol, setSymbol] = useState('BTCUSDT');
  const [selectedSymbolObj, setSelectedSymbolObj] = useState(AVAILABLE_SYMBOLS[0]);
  
  const [data, setData] = useState<ChartDataPoint[]>([]);
  const [allBotTrades, setAllBotTrades] = useState<TradeRecord[]>([]);
  const [displayedTrades, setDisplayedTrades] = useState<TradeRecord[]>([]);
  const [isUsingFallback, setIsUsingFallback] = useState(false);

  const [hoveredAction, setHoveredAction] = useState<BotAction | null>(null);
  const [hoveredHistoryTrade, setHoveredHistoryTrade] = useState<TradeRecord | null>(null);
  const [telemetry, setTelemetry] = useState<TelemetryEvent[]>([]);
  
  const getStoredPlan = (): 'free' | 'pro' | 'apex' => {
    if (typeof window === 'undefined') return 'free';
    const stored = localStorage.getItem('omni_plan');
    return (stored === 'pro' || stored === 'apex') ? stored : 'free';
  };
  
  const [isPremium, setIsPremium] = useState(getStoredPlan() !== 'free');
  const [activePlan, setActivePlan] = useState<'free' | 'pro' | 'apex'>(getStoredPlan);
  const [activeTab, setActiveTab] = useState<'feed' | 'history' | 'apex'>('feed');
  
  const [showPricingModal, setShowPricingModal] = useState(false);
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState<string | null>(null);

  const [isVoiceEnabled, setIsVoiceEnabled] = useState(false);
  const synthRef = useRef<SpeechSynthesis | null>(null);

  const [isReplayMode, setIsReplayMode] = useState(false);
  const [replayIndex, setReplayIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLiveConnected, setIsLiveConnected] = useState(false);

  const getStoredPaperTrades = (): TradeRecord[] => {
    if (typeof window === 'undefined') return [];
    const stored = localStorage.getItem('omni_paper_trades');
    return stored ? JSON.parse(stored) : [];
  };

  const getStoredPaperStats = () => {
    if (typeof window === 'undefined') return { totalTrades: 0, winningTrades: 0, losingTrades: 0, totalPnl: 0, winRate: 0, avgWin: 0, avgLoss: 0 };
    const stored = localStorage.getItem('omni_paper_stats');
    return stored ? JSON.parse(stored) : { totalTrades: 0, winningTrades: 0, losingTrades: 0, totalPnl: 0, winRate: 0, avgWin: 0, avgLoss: 0 };
  };

  const getStoredPaperBalance = (): number => {
    if (typeof window === 'undefined') return 10000;
    const stored = localStorage.getItem('omni_paper_balance');
    return stored ? parseFloat(stored) : 10000;
  };

  const [isPaperTrading, setIsPaperTrading] = useState(false);
  const [paperBalance, setPaperBalance] = useState(getStoredPaperBalance);
  const [paperTrades, setPaperTrades] = useState<TradeRecord[]>(getStoredPaperTrades);
  const [paperOpenPosition, setPaperOpenPosition] = useState<TradeRecord | null>(null);
  const [paperStats, setPaperStats] = useState(getStoredPaperStats);
  const [autoPilotEnabled, setAutoPilotEnabled] = useState(false);
  const [entrySignal, setEntrySignal] = useState<EntrySignal | null>(null);

  const [priceAlerts, setPriceAlerts] = useState<{id: string; price: number; direction: 'above' | 'below'; type: 'price' | 'percent' | 'indicator'; triggered: boolean}[]>([]);
  const [showAlertsPanel, setShowAlertsPanel] = useState(false);
  const [newAlertPrice, setNewAlertPrice] = useState('');
  const [newAlertType, setNewAlertType] = useState<'price' | 'percent'>('price');
  const [newAlertPercent, setNewAlertPercent] = useState('');

  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartInstanceRef = useRef<any>(null);
  const seriesRefs = useRef<any>({});
  const socketRef = useRef<Socket | null>(null);
  const binanceWsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      synthRef.current = window.speechSynthesis;
    }
  }, []);

  const playAgentVoice = (text: string) => {
    if (synthRef.current) {
      synthRef.current.cancel(); 
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'es-ES'; 
      utterance.rate = 1.15; 
      utterance.pitch = 0.95; 
      synthRef.current.speak(utterance);
    }
  };

  useEffect(() => {
    const scriptId = 'tradingview-lightweight-charts-v4';
    if (!document.getElementById(scriptId)) {
      const script = document.createElement('script');
      script.id = scriptId;
      script.src = 'https://unpkg.com/lightweight-charts@4.1.1/dist/lightweight-charts.standalone.production.js';
      script.onload = () => setIsChartReady(true);
      document.head.appendChild(script);
    } else {
      const checkReady = setInterval(() => {
        if ((window as any).LightweightCharts) {
          setIsChartReady(true);
          clearInterval(checkReady);
        }
      }, 100);
    }
  }, []);

  useEffect(() => {
    if (!isChartReady || !chartContainerRef.current || !(window as any).LightweightCharts) return;

    const { createChart } = (window as any).LightweightCharts;
    const chart = createChart(chartContainerRef.current, {
      layout: { background: { type: 'solid', color: 'transparent' }, textColor: 'rgba(255, 255, 255, 0.6)', fontFamily: '-apple-system, BlinkMacSystemFont, "San Francisco", Roboto, sans-serif' },
      grid: { vertLines: { color: 'rgba(255, 255, 255, 0.05)' }, horzLines: { color: 'rgba(255, 255, 255, 0.05)' } },
      crosshair: { mode: 0, vertLine: { color: 'rgba(255, 255, 255, 0.4)', width: 1, style: 3 }, horzLine: { color: 'rgba(255, 255, 255, 0.4)', width: 1, style: 3 } },
      rightPriceScale: { borderColor: 'rgba(255, 255, 255, 0.1)' },
      timeScale: { borderColor: 'rgba(255, 255, 255, 0.1)', timeVisible: true },
    });

    chartInstanceRef.current = chart;

    const candlestickSeries = chart.addCandlestickSeries({ upColor: '#30d158', downColor: '#ff3b30', borderVisible: false, wickUpColor: '#30d158', wickDownColor: '#ff3b30' });
    const emaSeries = chart.addLineSeries({ color: 'rgba(255, 255, 255, 0.8)', lineWidth: 2 });
    const bbUpperSeries = chart.addLineSeries({ color: 'rgba(48, 209, 88, 0.2)', lineWidth: 1, lineStyle: 2 });
    const bbLowerSeries = chart.addLineSeries({ color: 'rgba(255, 59, 48, 0.2)', lineWidth: 1, lineStyle: 2 });
    
    const highlightSeries = chart.addLineSeries({ 
      color: '#00e6ff', 
      lineWidth: 2, 
      lineStyle: 3,
      crosshairMarkerVisible: false,
      lastValueVisible: false,
      priceLineVisible: false
    });

    seriesRefs.current = { candlestickSeries, emaSeries, bbUpperSeries, bbLowerSeries, highlightSeries };

    chart.subscribeCrosshairMove((param: any) => {
      if (param.time && param.seriesData) {
        const dataPoint = data.find((d: any) => d.time === param.time);
        if (dataPoint?.action) {
          setHoveredAction(dataPoint.action);
          if (navigator.vibrate) navigator.vibrate(50);
        } else {
          setHoveredAction(null);
        }
      }
    });

    const handleResize = () => chart.applyOptions({ width: chartContainerRef.current?.clientWidth });
    window.addEventListener('resize', handleResize);

    return () => { window.removeEventListener('resize', handleResize); chart.remove(); };
  }, [isChartReady]);

  const fetchHistoricalData = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/ohlcv/${symbol}?timeframe=15m&limit=200`);
      
      if (!res.ok) {
        throw new Error(`API error: ${res.status}`);
      }
      
      const klines = await res.json();
      
      if (!klines || !Array.isArray(klines) || klines.length === 0) {
        console.warn('[OMNI] No klines received, using fallback');
        setIsUsingFallback(true);
        const fallbackData = generateFallbackData(64200, 200);
        setData(fallbackData);
        setIsChartReady(true);
        return;
      }

      setIsUsingFallback(false);
      const closes = klines.map((k: any) => k.close);
      
      const chartData: ChartDataPoint[] = klines.map((k: any) => {
        const slice = closes.slice(0, closes.indexOf(k.close) + 1);
        const ema20 = calculateEMA(slice, 20);
        const { upper, lower } = calculateBollingerBands(slice, 20);
        
        return {
          time: Math.floor(k.time / 1000),
          open: k.open,
          high: k.high,
          low: k.low,
          close: k.close,
          volume: k.volume,
          ema20,
          bbUpper: upper,
          bbLower: lower
        };
      });

      setData(chartData);
      setIsChartReady(true);
      console.log(`[OMNI] Loaded ${chartData.length} historical candles`);
    } catch (e) {
      console.error('[OMNI] Error fetching historical data:', e);
      console.log('[OMNI] Using fallback data');
      setIsUsingFallback(true);
      const fallbackData = generateFallbackData(64200, 200);
      setData(fallbackData);
      setIsChartReady(true);
    }
  };

  const connectBinanceWebSocket = () => {
    if (binanceWsRef.current) return;
    
    const streamName = `${symbol.toLowerCase()}@kline_${timeframe}`;
    const wsUrl = `wss://stream.binance.com:9443/ws/${streamName}`;
    let reconnectAttempts = 0;
    const maxReconnectAttempts = 5;
    const reconnectDelay = 3000;
    
    const connect = () => {
      console.log(`[BINANCE] Connecting to ${wsUrl} (attempt ${reconnectAttempts + 1})`);
      const ws = new WebSocket(wsUrl);
      
      ws.onopen = () => {
        console.log('[BINANCE] WebSocket connected');
        setIsLiveConnected(true);
        reconnectAttempts = 0;
      };
      
      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data);
        const k = msg.k;
        
        if (!k) return;
        
        const newCandle = {
          time: Math.floor(k.t / 1000),
          open: parseFloat(k.o),
          high: parseFloat(k.h),
          low: parseFloat(k.l),
          close: parseFloat(k.c),
          volume: parseFloat(k.v),
          ema20: 0,
          bbUpper: 0,
          bbLower: 0
        };

        setData(prev => {
          const closes = [...prev.map(d => d.close), newCandle.close];
          const ema20 = calculateEMA(closes, 20);
          const { upper, lower } = calculateBollingerBands(closes, 20);
          
          newCandle.ema20 = ema20;
          newCandle.bbUpper = upper;
          newCandle.bbLower = lower;

          const updated = [...prev];
          const lastIdx = updated.length - 1;
          
          if (lastIdx >= 0 && updated[lastIdx].time === newCandle.time) {
            updated[lastIdx] = newCandle;
          } else {
            updated.push(newCandle);
          }
          
          return updated;
        });

        if (priceAlerts.length > 0) {
          const currentPrice = newCandle.close;
          const closes = [...data.map(d => d.close), currentPrice];
          const rsi = calculateRSI(closes, 14);
          const macd = calculateMACD(closes);
          
          priceAlerts.forEach(alert => {
            if (!alert.triggered) {
              let triggered = false;
              
              if (alert.type === 'price') {
                if ((alert.direction === 'above' && currentPrice >= alert.price) ||
                    (alert.direction === 'below' && currentPrice <= alert.price)) {
                  triggered = true;
                }
              } else if (alert.type === 'indicator') {
                if (alert.price === 70 && rsi >= 70 && alert.direction === 'above') {
                  triggered = true;
                } else if (alert.price === 30 && rsi <= 30 && alert.direction === 'below') {
                  triggered = true;
                } else if (alert.price === 0 && macd.macd > 0 && alert.direction === 'above') {
                  triggered = true;
                } else if (alert.price === 0 && macd.macd < 0 && alert.direction === 'below') {
                  triggered = true;
                }
              }
              
              if (triggered) {
                setPriceAlerts(prev => prev.map(a => 
                  a.id === alert.id ? { ...a, triggered: true } : a
                ));
                
                const alertType = alert.type === 'indicator' 
                  ? (alert.price === 70 ? 'RSI sobrecomprado' : alert.price === 30 ? 'RSI sobrevendido' : 'Cruce MACD')
                  : `precio ${alert.direction === 'above' ? 'resistencia' : 'soporte'}`;
                
                playAgentVoice(`Alerta: ${alertType} alcanzado en ${currentPrice.toLocaleString()}`);
                if (Notification.permission === 'granted') {
                  new Notification('OMNI Alert', { 
                    body: `${symbol}: ${alertType} @ $${currentPrice.toLocaleString()}`
                  });
                }
              }
            }
          });
        }
      };

      ws.onerror = (err) => console.error('[BINANCE] WS Error:', err);
      
      ws.onclose = (event) => {
        console.log(`[BINANCE] WebSocket closed: ${event.code}`);
        setIsLiveConnected(false);
        binanceWsRef.current = null;
        
        if (reconnectAttempts < maxReconnectAttempts && !event.wasClean) {
          reconnectAttempts++;
          console.log(`[BINANCE] Reconnecting in ${reconnectDelay}ms...`);
          setTimeout(connect, reconnectDelay);
        }
      };

      binanceWsRef.current = ws;
    };
    
    connect();
  };

  const disconnectBinanceWebSocket = () => {
    if (binanceWsRef.current) {
      binanceWsRef.current.close();
      binanceWsRef.current = null;
      setIsLiveConnected(false);
    }
  };

  const connectBackendSocket = () => {
    if (socketRef.current) return;
    
    const socket = io(API_BASE, { transports: ['polling'] });
    
    socket.on('connect', () => console.log('[BACKEND] Socket connected'));
    socket.on('trade_executed', (trade: any) => {
      console.log('[OMNI] Trade executed:', trade);
      
      const tradeRecord: TradeRecord = {
        id: trade.id || `trade-${Date.now()}`,
        type: trade.side === 'buy' ? 'LONG' : 'SHORT',
        entryTime: trade.entryTime || Math.floor(Date.now() / 1000),
        entryPrice: trade.entryPrice,
        exitTime: trade.exitTime,
        exitPrice: trade.exitPrice,
        size: trade.size || 1,
        pnl: trade.pnl || trade.realizedPnl,
        status: trade.status || 'CLOSED'
      };

      if (tradeRecord.status === 'OPEN') {
        setAllBotTrades(prev => [...prev, tradeRecord]);
      } else {
        setAllBotTrades(prev => [...prev, tradeRecord]);
        setDisplayedTrades(prev => [...prev, tradeRecord]);
        
        if (isVoiceEnabled && tradeRecord.pnl !== undefined) {
          const pnlStr = Math.abs(tradeRecord.pnl).toLocaleString('es-ES', { maximumFractionDigits: 0 });
          playAgentVoice(`Operación ${tradeRecord.type} finalizada con ${tradeRecord.pnl > 0 ? 'ganancia' : 'pérdida'} de ${pnlStr} dólares.`);
        }
      }

      if (tradeRecord.entryTime) {
        setData(prev => {
          const updated = [...prev];
          const idx = updated.findIndex(d => d.time === tradeRecord.entryTime);
          
          if (idx >= 0) {
            updated[idx].action = {
              time: tradeRecord.entryTime,
              type: tradeRecord.type === 'LONG' ? 'BUY' : 'SELL',
              price: tradeRecord.entryPrice,
              size: tradeRecord.size,
              xai: {
                chainOfThought: trade.reasoning || trade.xai?.chainOfThought || ["Orden ejecutada por motor automático."],
                attributions: trade.xai?.attributions || [],
                counterfactual: trade.xai?.counterfactual || "Análisis completado."
              }
            };
          }
          return updated;
        });
      }

      const telemetryEvent: TelemetryEvent = {
        id: `exec-${Date.now()}`,
        time: new Date().toLocaleTimeString(),
        message: `Acción: ${tradeRecord.type}`,
        type: 'execution',
        details: {
          price: tradeRecord.entryPrice || tradeRecord.exitPrice || 0,
          action: tradeRecord.type === 'LONG' ? 'BUY' : 'SELL',
          reasoning: trade.reasoning || ["Orden ejecutada"],
          pnl: tradeRecord.pnl
        }
      };
      setTelemetry(prev => [telemetryEvent, ...prev].slice(0, 50));
    });

    socket.on('ai_thought', (data: { reasoning: string[]; price: number; action: string }) => {
      if (isVoiceEnabled) {
        playAgentVoice(`Pensamiento de IA: ${data.reasoning.join('. ')}`);
      }
    });

    socket.on('omni_state_update', (state: { positions: any[]; balance: number; realizedPnl: number }) => {
      // State update received - silently update if needed
    });

    socketRef.current = socket;
  };

  const fetchTradesHistory = async () => {
    try {
      const { data: dbTrades, error } = await supabase
        .from('trades')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50);

      if (!error && dbTrades && dbTrades.length > 0) {
        const mappedTrades: TradeRecord[] = dbTrades.map((t: any) => ({
          id: t.id,
          type: t.direction === 'LONG' || t.direction === 'LONG' ? 'LONG' : 'SHORT',
          entryTime: normalizeTimestamp(t.entry_time || t.timestamp || t.created_at),
          entryPrice: parseFloat(t.entry_price || t.entryPrice || 0),
          exitTime: t.exit_time ? normalizeTimestamp(t.exit_time) : undefined,
          exitPrice: t.exit_price || t.exitPrice,
          size: t.size || 1,
          pnl: parseFloat(t.pnl || t.pnl_usd || 0),
          status: t.status || 'OPEN',
          symbol: t.symbol,
          executionMode: t.execution_mode || t.executionMode
        }));

        setAllBotTrades(mappedTrades);
        setDisplayedTrades(mappedTrades);
        console.log('[OMNI] Loaded', mappedTrades.length, 'trades from Supabase Ledger');
        console.table(mappedTrades.slice(-5).map(t => ({
          ID: t.id?.slice(0, 8),
          Type: t.type,
          Entry: toDateString(t.entryTime),
          Price: t.entryPrice,
          PnL: t.pnl?.toFixed(2),
          Status: t.status
        })));
        return;
      }

      const res = await fetch(`${API_BASE}/api/shadow/trades?limit=50`);
      const trades = await res.json();
      
      if (trades && Array.isArray(trades) && trades.length > 0) {
        const mappedTrades: TradeRecord[] = trades.map((t: any) => ({
          id: t.id || `trade-${t.time}`,
          type: t.side === 'buy' ? 'LONG' : 'SHORT',
          entryTime: normalizeTimestamp(t.time || t.entryTime),
          entryPrice: t.entryPrice || t.price || 0,
          exitTime: t.exitTime ? normalizeTimestamp(t.exitTime) : undefined,
          exitPrice: t.exitPrice,
          size: t.size || 1,
          pnl: t.realizedPnl || t.pnl || 0,
          status: t.status || 'CLOSED'
        }));
        
        setAllBotTrades(mappedTrades);
        setDisplayedTrades(mappedTrades);
        console.log('[OMNI] Loaded', mappedTrades.length, 'trades from backend API');
      }
    } catch (e) {
      console.error('[OMNI] Error fetching trades:', e);
    }
  };

  const connectRealTimeData = async () => {
    disconnectBinanceWebSocket();
    await fetchHistoricalData();
    await fetchTradesHistory();
    connectBinanceWebSocket();
    connectBackendSocket();
  };

  useEffect(() => {
    connectRealTimeData();

    const syncInterval = setInterval(async () => {
      await fetchTradesHistory();
    }, 10000);

    return () => {
      clearInterval(syncInterval);
      disconnectBinanceWebSocket();
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (symbol) {
      console.log(`[OMNI] Symbol changed to ${symbol}, reconnecting...`);
      connectRealTimeData();
    }
  }, [symbol]);

  useEffect(() => {
    if (!chartInstanceRef.current || !seriesRefs.current.candlestickSeries) return;

    const visibleData = isReplayMode ? data.slice(0, replayIndex) : data;
    
    seriesRefs.current.candlestickSeries.setData(visibleData);
    seriesRefs.current.emaSeries.setData(visibleData.map(d => ({ time: d.time, value: d.ema20 })).filter(d => d.value > 0));
    seriesRefs.current.bbUpperSeries.setData(visibleData.map(d => ({ time: d.time, value: d.bbUpper })).filter(d => d.value > 0));
    seriesRefs.current.bbLowerSeries.setData(visibleData.map(d => ({ time: d.time, value: d.bbLower })).filter(d => d.value > 0));

    if (hoveredHistoryTrade && hoveredHistoryTrade.exitTime) {
       seriesRefs.current.highlightSeries.setData([
         { time: hoveredHistoryTrade.entryTime, value: hoveredHistoryTrade.entryPrice },
         { time: hoveredHistoryTrade.exitTime, value: hoveredHistoryTrade.exitPrice }
       ]);
    } else {
       seriesRefs.current.highlightSeries.setData([]);
    }

    const markers: any[] = [];
    visibleData.forEach(d => {
      if (d.action) {
        const isHoveredTradeNode = hoveredHistoryTrade && (d.time === hoveredHistoryTrade.entryTime || d.time === hoveredHistoryTrade.exitTime);
        
        let color = d.action.type === 'BUY' ? '#30d158' : d.action.type === 'SELL' ? '#ff3b30' : '#ffffff';
        if (isHoveredTradeNode) color = '#00e6ff';

        markers.push({
          time: d.time,
          position: d.action.type === 'BUY' || (d.action.type === 'CLOSE' && d.action.price < d.ema20) ? 'belowBar' : 'aboveBar',
          color: color,
          shape: d.action.type === 'BUY' || (d.action.type === 'CLOSE' && d.action.price < d.ema20) ? 'arrowUp' : 'arrowDown',
          text: isHoveredTradeNode ? `🎯 SELECTED` : d.action.type === 'BUY' ? 'LONG' : d.action.type === 'SELL' ? 'SHORT' : 'CLOSE',
          size: isHoveredTradeNode ? 2 : 1,
        });
      }
    });
    seriesRefs.current.candlestickSeries.setMarkers(markers);

  }, [data, isReplayMode, replayIndex, hoveredHistoryTrade]);

  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isReplayMode && isPlaying && replayIndex < data.length) {
      interval = setInterval(() => {
        setReplayIndex(prev => {
          if (!isPremium && prev > 180) {
            setIsPlaying(false);
            setShowPricingModal(true); 
            return prev; 
          }
          return prev + 1;
        });
      }, 150);
    }
    return () => clearInterval(interval);
  }, [isReplayMode, isPlaying, replayIndex, data.length, isPremium]);

  useEffect(() => {
    if (!autoPilotEnabled || !isPaperTrading || data.length < 30 || paperOpenPosition) return;

    const signal = predictEntry(data);
    setEntrySignal(signal);

    if (signal.direction !== 'NEUTRAL' && signal.confidence >= 50) {
      const action = signal.direction === 'LONG' ? 'BUY' : 'SELL';
      
      setTimeout(() => {
        executePaperTrade(action);
        
        const telemetryEvent: TelemetryEvent = {
          id: `auto-${Date.now()}`,
          time: new Date().toLocaleTimeString(),
          message: `AUTO ${action} @ $${signal.entryPrice} (${signal.confidence}% conf)`,
          type: 'execution',
          details: { price: signal.entryPrice, action, confidence: signal.confidence, reasoning: signal.reasons }
        };
        setTelemetry(prev => [telemetryEvent, ...prev].slice(0, 50));

        if (isVoiceEnabled) {
          playAgentVoice(`Auto ${action === 'BUY' ? 'largo' : 'corto'} ejecutado. Confianza ${signal.confidence} por ciento.`);
        }
      }, 100);
    }
  }, [data.length, autoPilotEnabled, isPaperTrading, paperOpenPosition]);

  const handleAutoPilotToggle = async (active: boolean) => {
    try {
      const endpoint = active ? `${API_BASE}/api/autopilot/start` : `${API_BASE}/api/autopilot/stop`;
      const res = await fetch(endpoint, { method: 'POST' });
      const result = await res.json();
      console.log('[OMNI] Autopilot:', result);
      
      if (isVoiceEnabled) {
        playAgentVoice(active ? "Auto-pilot activado. El motor autónomo现在开始." : "Auto-pilot desactivado.");
      }
    } catch (e) {
      console.error('[OMNI] Autopilot error:', e);
    }
  };

  const executePaperTrade = (action: 'BUY' | 'SELL' | 'CLOSE') => {
    if (!isPaperTrading || data.length === 0) return;
    
    const currentPrice = data[data.length - 1].close;
    const currentTime = Math.floor(Date.now() / 1000);
    const tradeSize = 1000 / currentPrice; // Always $1,000 USD

    if (action === 'BUY' && !paperOpenPosition) {
      const newPosition: TradeRecord = {
        id: `paper-${Date.now()}`,
        type: 'LONG',
        entryTime: currentTime,
        entryPrice: currentPrice,
        size: tradeSize,
        status: 'OPEN'
      };
      setPaperOpenPosition(newPosition);
      
      const markerData = { ...data[data.length - 1] };
      markerData.action = {
        time: currentTime,
        type: 'BUY',
        price: currentPrice,
        size: tradeSize,
        xai: {
          chainOfThought: ["Entrada en largo por手动 trading.", "Precio actual: $" + currentPrice.toLocaleString()],
          attributions: [],
          counterfactual: "Si RSI > 70, orden cancelada."
        }
      };
      setData([...data.slice(0, -1), markerData]);

      if (isVoiceEnabled) {
        playAgentVoice(`Paper LONG ejecutado a ${currentPrice.toLocaleString()}`);
      }

      const telemetryEvent: TelemetryEvent = {
        id: `paper-exec-${Date.now()}`,
        time: new Date().toLocaleTimeString(),
        message: `PAPER LONG @ $${currentPrice.toLocaleString()}`,
        type: 'execution',
        details: { price: currentPrice, action: 'BUY', reasoning: ["Manual paper trade"] }
      };
      setTelemetry(prev => [telemetryEvent, ...prev].slice(0, 50));

    } else if (action === 'SELL' && !paperOpenPosition) {
      const newPosition: TradeRecord = {
        id: `paper-${Date.now()}`,
        type: 'SHORT',
        entryTime: currentTime,
        entryPrice: currentPrice,
        size: tradeSize,
        status: 'OPEN'
      };
      setPaperOpenPosition(newPosition);
      
      const markerData = { ...data[data.length - 1] };
      markerData.action = {
        time: currentTime,
        type: 'SELL',
        price: currentPrice,
        size: tradeSize,
        xai: {
          chainOfThought: ["Entrada en corto por手动 trading.", "Precio actual: $" + currentPrice.toLocaleString()],
          attributions: [],
          counterfactual: "Si RSI < 30, orden cancelada."
        }
      };
      setData([...data.slice(0, -1), markerData]);

      if (isVoiceEnabled) {
        playAgentVoice(`Paper SHORT ejecutado a ${currentPrice.toLocaleString()}`);
      }

      const telemetryEvent: TelemetryEvent = {
        id: `paper-exec-${Date.now()}`,
        time: new Date().toLocaleTimeString(),
        message: `PAPER SHORT @ $${currentPrice.toLocaleString()}`,
        type: 'execution',
        details: { price: currentPrice, action: 'SELL', reasoning: ["Manual paper trade"] }
      };
      setTelemetry(prev => [telemetryEvent, ...prev].slice(0, 50));

    } else if (action === 'CLOSE' && paperOpenPosition) {
      const exitPrice = currentPrice;
      const pnl = paperOpenPosition.type === 'LONG' 
        ? (exitPrice - paperOpenPosition.entryPrice) * paperOpenPosition.size * 100
        : (paperOpenPosition.entryPrice - exitPrice) * paperOpenPosition.size * 100;

      const closedTrade: TradeRecord = {
        ...paperOpenPosition,
        exitTime: currentTime,
        exitPrice: exitPrice,
        pnl: pnl,
        status: 'CLOSED'
      };

      const isEffectiveTrade = pnl >= 10; // Only save trades with $10+ profit
      
      if (isEffectiveTrade) {
        const updatedTrades = [...paperTrades, closedTrade];
        setPaperTrades(updatedTrades);
        localStorage.setItem('omni_paper_trades', JSON.stringify(updatedTrades));
        
        setPaperBalance(prev => {
          const newBalance = prev + pnl;
          localStorage.setItem('omni_paper_balance', newBalance.toString());
          return newBalance;
        });
      } else {
        // Update balance but don't save to ledger
        setPaperBalance(prev => {
          const newBalance = prev + pnl;
          localStorage.setItem('omni_paper_balance', newBalance.toString());
          return newBalance;
        });
      }
      
      setPaperOpenPosition(null);

      const newStats = {
        totalTrades: paperStats.totalTrades + 1,
        winningTrades: pnl > 0 ? paperStats.winningTrades + 1 : paperStats.winningTrades,
        losingTrades: pnl <= 0 ? paperStats.losingTrades + 1 : paperStats.losingTrades,
        totalPnl: paperStats.totalPnl + pnl,
        winRate: 0,
        avgWin: 0,
        avgLoss: 0
      };
      newStats.winRate = newStats.totalTrades > 0 ? (newStats.winningTrades / newStats.totalTrades) * 100 : 0;
      const wins = newStats.winningTrades > 0 ? (paperStats.avgWin * paperStats.winningTrades + (pnl > 0 ? pnl : 0)) / newStats.winningTrades : 0;
      const losses = newStats.losingTrades > 0 ? (paperStats.avgLoss * paperStats.losingTrades + (pnl <= 0 ? pnl : 0)) / newStats.losingTrades : 0;
      newStats.avgWin = wins;
      newStats.avgLoss = Math.abs(losses);
      setPaperStats(newStats);
      localStorage.setItem('omni_paper_stats', JSON.stringify(newStats));

      const markerData = { ...data[data.length - 1] };
      markerData.action = {
        time: currentTime,
        type: 'CLOSE',
        price: currentPrice,
        size: tradeSize,
        xai: {
          chainOfThought: [`Cierre de posición ${closedTrade.type}. PnL: $${pnl.toFixed(2)}`],
          attributions: [],
          counterfactual: "Trade cerrado manualmente."
        }
      };
      setData([...data.slice(0, -1), markerData]);

      if (isVoiceEnabled) {
        playAgentVoice(`Posición cerrada. PnL: ${pnl > 0 ? 'ganancia' : 'pérdida'} de ${Math.abs(pnl).toFixed(2)} dólares.`);
      }

      const telemetryEvent: TelemetryEvent = {
        id: `paper-exec-${Date.now()}`,
        time: new Date().toLocaleTimeString(),
        message: `PAPER CLOSE: ${pnl > 0 ? '+' : ''}$${pnl.toFixed(2)}`,
        type: 'execution',
        details: { price: currentPrice, action: 'CLOSE', reasoning: ["Cierre manual"], pnl: pnl }
      };
      setTelemetry(prev => [telemetryEvent, ...prev].slice(0, 50));
    }
  };

  const exportPaperTradesToCSV = () => {
    if (paperTrades.length === 0) return;
    
    const headers = ['ID', 'Type', 'Entry Time', 'Entry Price', 'Exit Time', 'Exit Price', 'Size', 'PnL', 'Status'];
    const rows = paperTrades.map(t => [
      t.id,
      t.type,
      toDateString(t.entryTime),
      t.entryPrice.toString(),
      t.exitTime ? toDateString(t.exitTime) : '',
      t.exitPrice?.toString() || '',
      t.size.toString(),
      t.pnl?.toString() || '',
      t.status
    ]);

    const csvContent = [headers, ...rows].map(row => row.join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `paper_trades_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    
    if (isVoiceEnabled) {
      playAgentVoice(`Exportados ${paperTrades.length} trades a CSV`);
    }
  };

  const clearPaperTrades = () => {
    if (confirm('¿Estás seguro de borrar todos los trades de papel?')) {
      setPaperTrades([]);
      setPaperStats({ totalTrades: 0, winningTrades: 0, losingTrades: 0, totalPnl: 0, winRate: 0, avgWin: 0, avgLoss: 0 });
      setPaperBalance(10000);
      localStorage.removeItem('omni_paper_trades');
      localStorage.removeItem('omni_paper_stats');
      localStorage.removeItem('omni_paper_balance');
      
      if (isVoiceEnabled) {
        playAgentVoice('Historial de papel borrado');
      }
    }
  };

  const handleSubscribe = async (planId: 'pro' | 'apex') => {
    setSelectedPlan(planId);
    setIsProcessingPayment(true);
    await new Promise(resolve => setTimeout(resolve, 2500));
    setIsPremium(true);
    setActivePlan(planId);
    localStorage.setItem('omni_plan', planId);
    localStorage.setItem('omni_premium', 'true');
    setIsProcessingPayment(false);
    setShowPricingModal(false);
    setSelectedPlan(null);
    if (isVoiceEnabled) {
      if (planId === 'apex') playAgentVoice("Cortex Apex activado. Motor autónomo iniciado. Operaré en su nombre a partir de ahora.");
      else playAgentVoice("Cortex Pro activado. Interfaz cuántica desbloqueada.");
    }
  };

  const currentPrice = isReplayMode 
    ? data[Math.min(replayIndex - 1, data.length - 1)]?.close 
    : data[data.length - 1]?.close;

  return (
    <div className="min-h-screen w-full bg-black text-white/90 font-sans selection:bg-[#30d158]/30 overflow-hidden flex flex-col">
      
      <header className="h-20 px-6 border-b border-white/10 flex items-center justify-between shrink-0 bg-[#1c1c1e]/40 backdrop-blur-3xl z-50">
        <div className="flex items-center gap-6">
          <div className="flex flex-col">
            <span className="text-white/40 text-xs font-semibold tracking-wider uppercase mb-1 flex items-center gap-2">
              <Activity size={12} className={isLiveConnected ? 'text-[#30d158] animate-pulse' : 'text-[#ff3b30]'} /> 
              {activePlan === 'apex' ? 'Apex Auto-Pilot' : 'EtherAI Cortex'}
              {isLiveConnected && <span className="text-[9px] text-[#30d158] bg-[#30d158]/10 px-1.5 py-0.5 rounded">LIVE</span>}
            </span>
            <div className="flex items-end gap-3">
              <h1 className="text-4xl font-light tracking-tight flex items-center gap-2">
                {selectedSymbolObj.icon} {selectedSymbolObj.name} <ChevronDown size={20} className="text-white/40" />
              </h1>
              <select 
                value={symbol}
                onChange={(e) => {
                  const newSym = AVAILABLE_SYMBOLS.find(s => s.id === e.target.value);
                  if (newSym) {
                    setSymbol(newSym.id);
                    setSelectedSymbolObj(newSym);
                  }
                }}
                className="bg-black/40 border border-white/10 rounded-lg px-2 py-1 text-xs text-white/80 cursor-pointer hover:border-white/30"
              >
                {AVAILABLE_SYMBOLS.map(s => (
                  <option key={s.id} value={s.id}>{s.icon} {s.name}</option>
                ))}
              </select>
              <span className="text-white/40 text-xs">TF</span>
              <select 
                value={timeframe}
                onChange={(e) => {
                  const newTf = AVAILABLE_TIMEFRAMES.find(t => t.interval === e.target.value);
                  if (newTf) {
                    setTimeframe(newTf.interval);
                    setSelectedTimeframeObj(newTf);
                    localStorage.setItem('omni_timeframe', newTf.interval);
                  }
                }}
                className="bg-black/40 border border-white/10 rounded-lg px-2 py-1 text-xs text-white/80 cursor-pointer hover:border-white/30"
              >
                {AVAILABLE_TIMEFRAMES.map(t => (
                  <option key={t.id} value={t.interval}>{t.label}</option>
                ))}
              </select>
              <button
                onClick={() => setIsPaperTrading(!isPaperTrading)}
                className={`px-2 py-1 rounded-lg text-xs font-medium border transition-colors ${isPaperTrading ? 'bg-yellow-500/20 border-yellow-500/50 text-yellow-500' : 'bg-white/5 border-white/10 text-white/60 hover:text-white'}`}
                title={isPaperTrading ? 'Paper Trading ACTIVO' : 'Activar Paper Trading'}
              >
                PAPER
              </button>
              {isPaperTrading && (
                <>
                  <button
                    onClick={() => executePaperTrade('BUY')}
                    disabled={!!paperOpenPosition}
                    className="px-2 py-1 rounded-lg text-xs font-medium bg-[#30d158]/20 border border-[#30d158]/30 text-[#30d158] hover:bg-[#30d158]/30 disabled:opacity-30 disabled:cursor-not-allowed"
                    title="Paper LONG"
                  >
                    LONG
                  </button>
                  <button
                    onClick={() => executePaperTrade('SELL')}
                    disabled={!!paperOpenPosition}
                    className="px-2 py-1 rounded-lg text-xs font-medium bg-[#ff3b30]/20 border border-[#ff3b30]/30 text-[#ff3b30] hover:bg-[#ff3b30]/30 disabled:opacity-30 disabled:cursor-not-allowed"
                    title="Paper SHORT"
                  >
                    SHORT
                  </button>
                  <button
                    onClick={() => executePaperTrade('CLOSE')}
                    disabled={!paperOpenPosition}
                    className="px-2 py-1 rounded-lg text-xs font-medium bg-white/10 border border-white/20 text-white hover:bg-white/20 disabled:opacity-30 disabled:cursor-not-allowed"
                    title="Cerrar posición"
                  >
                    CLOSE
                  </button>
                </>
              )}
              <button
                onClick={() => setShowAlertsPanel(!showAlertsPanel)}
                className={`p-2 rounded-lg border transition-colors ${showAlertsPanel ? 'bg-red-500/20 border-red-500/50 text-red-500' : 'bg-white/5 border-white/10 text-white/60 hover:text-white'}`}
                title="Alertas de precio"
              >
                <Bell size={16} />
              </button>
              <span className={`text-lg font-medium tracking-tight mb-1 ${isLiveConnected ? 'text-[#30d158]' : 'text-white/60'}`}>
                ${currentPrice?.toLocaleString('en-US', { minimumFractionDigits: 2 }) || '---'}
              </span>
              {isUsingFallback && (
                <span className="text-[9px] text-yellow-500 bg-yellow-500/10 px-1.5 py-0.5 rounded" title="Usando datos de respaldo">FALLBACK</span>
              )}
              <div className="flex flex-col items-start ml-4 pl-4 border-l border-white/10">
                <span className="text-[9px] text-white/40 uppercase tracking-widest mb-0.5 flex items-center gap-1">
                  <Database size={10} /> Data Audit Status
                </span>
                <span className={`text-xs font-mono font-bold ${displayedTrades.length > 0 ? 'text-[#30d158]' : 'text-[#ff9f0a]'}`}>
                  Último Trade: {displayedTrades.length > 0 
                    ? toDateString(displayedTrades[0].exitTime || displayedTrades[0].entryTime) 
                    : 'Esperando ejecución...'}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {activePlan === 'apex' && (
             <div className="hidden md:flex items-center gap-2 px-4 py-2 bg-[#00e6ff]/10 border border-[#00e6ff]/30 text-[#00e6ff] rounded-full text-sm font-bold animate-pulse">
               <Sparkles size={16} /> Autonomous Trading Active
             </div>
          )}
          <button 
            onClick={() => { 
              const newMode = !isReplayMode;
              setIsReplayMode(newMode); 
              if(!newMode) setReplayIndex(0);
            }}
            className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition-colors border ${isReplayMode ? 'bg-[#ff3b30]/20 text-[#ff3b30] border-[#ff3b30]/30' : 'bg-white/5 text-white border-white/10 hover:bg-white/10'}`}
          >
            <FastForward size={16} /> {isReplayMode ? 'Exit Replay' : 'Run Live Auto-Trading'}
          </button>
          <div className="h-6 w-px bg-white/10 hidden md:block"></div>
          <button 
            onClick={() => handleAutoPilotToggle(!isLiveConnected)}
            className="hidden md:flex items-center gap-2 px-4 py-2 bg-white/5 border border-white/10 rounded-full text-sm hover:bg-white/10 transition-colors"
          >
            <Database size={16} className={isLiveConnected ? 'text-[#30d158]' : 'text-white/40'} /> {isLiveConnected ? 'Connected' : 'Connect'}
          </button>
          {activePlan !== 'apex' && (
            <button 
              onClick={() => setShowPricingModal(true)}
              className="hidden md:flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-[#30d158] to-[#00e6ff] text-black rounded-full text-sm font-bold hover:opacity-90 transition-opacity shadow-[0_0_15px_rgba(0,230,255,0.3)]"
            >
              <Crown size={16} /> Ver Planes
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 grid grid-cols-1 lg:grid-cols-10 h-[calc(100vh-80px)] relative">
        
        <div className="col-span-1 lg:col-span-7 relative flex flex-col">
          <div ref={chartContainerRef} className="flex-1 w-full h-full relative z-10" />

          {!isChartReady && (
            <div className="absolute inset-0 z-50 flex items-center justify-center bg-black backdrop-blur-md">
              <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1.5, ease: "linear" }} className="w-8 h-8 border-2 border-white/20 border-t-[#30d158] rounded-full" />
            </div>
          )}

          <AnimatePresence>
            {isReplayMode && data.length > 0 && (
              <motion.div 
                key="replay-overlay"
                initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }} transition={iosSpring}
                className="absolute bottom-6 left-1/2 -translate-x-1/2 bg-[#1c1c1e]/90 backdrop-blur-3xl border border-white/10 rounded-[32px] p-2 flex items-center gap-4 z-40 shadow-2xl"
              >
                <button onClick={() => setIsPlaying(!isPlaying)} className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center hover:bg-white/20">
                  {isPlaying ? <Pause size={18} className="text-white" /> : <Play size={18} className="text-white ml-1" />}
                </button>
                <div className="w-64 h-1 bg-white/10 rounded-full relative overflow-hidden">
                  <motion.div className="absolute top-0 left-0 h-full bg-[#30d158]" style={{ width: `${(replayIndex / data.length) * 100}%` }} />
                </div>
                <span className="text-xs font-medium text-white/60 pr-4">{replayIndex} / {data.length}</span>
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {hoveredAction && hoveredAction.type !== 'CLOSE' && !hoveredHistoryTrade && (
              <motion.div
                key="xai-overlay"
                initial={{ opacity: 0, scale: 0.95, y: 10, filter: 'blur(5px)' }} animate={{ opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }} exit={{ opacity: 0, scale: 0.95, y: 10, filter: 'blur(5px)' }} transition={{ type: "spring", stiffness: 300, damping: 25 }}
                className={`absolute top-6 left-6 w-80 bg-[#1c1c1e]/70 backdrop-blur-3xl border rounded-[24px] p-5 shadow-2xl z-40 pointer-events-none transition-colors duration-300 ${hoveredAction.type === 'BUY' ? 'border-[#30d158]/30' : 'border-[#ff3b30]/30'}`}
              >
                <div className="absolute inset-0 rounded-[24px] pointer-events-none bg-gradient-to-b from-white/[0.05] to-transparent" />
                <div className="relative z-10 flex items-center justify-between mb-5 border-b border-white/5 pb-4">
                  <div className="flex items-center gap-2.5">
                    <div className={`w-2 h-2 rounded-full ${hoveredAction.type === 'BUY' ? 'bg-[#30d158]' : 'bg-[#ff3b30]'}`} />
                    <span className={`text-xs font-bold tracking-widest uppercase ${hoveredAction.type === 'BUY' ? 'text-[#30d158]' : 'text-[#ff3b30]'}`}>
                      {hoveredAction.type === 'BUY' ? 'LONG ENTRY' : 'SHORT ENTRY'}
                    </span>
                  </div>
                  <span className="text-white/80 font-mono text-sm bg-white/5 px-2.5 py-1 rounded-md border border-white/10">${hoveredAction.price.toLocaleString()}</span>
                </div>
                <div className="relative z-10 space-y-5">
                  <div>
                    <h4 className="text-[10px] text-white/40 font-bold uppercase tracking-widest mb-3 flex items-center gap-1.5"><Brain size={12}/> Chain of Thought</h4>
                    <ul className="text-xs text-white/80 space-y-2.5">
                      {hoveredAction.xai.chainOfThought.map((step, idx) => (
                        <li key={idx} className="flex items-start gap-2.5">
                          <span className={`mt-1.5 w-1.5 h-1.5 rounded-full shrink-0 ${hoveredAction.type === 'BUY' ? 'bg-[#30d158]/50' : 'bg-[#ff3b30]/50'}`}></span>
                          <span className="leading-relaxed font-medium">{step}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <h4 className="text-[10px] text-white/40 font-bold uppercase tracking-widest mb-3">Feature Attribution (SHAP)</h4>
                    <div className="space-y-2.5">
                      {hoveredAction.xai.attributions.map((attr, idx) => (
                        <div key={idx} className="flex items-center justify-between gap-3">
                          <span className="text-xs text-white/60 truncate w-24 font-medium">{attr.feature}</span>
                          <div className="flex-1 h-1 bg-white/10 rounded-full overflow-hidden flex">
                            {attr.contribution > 0 ? (
                              <>
                                <div className="w-1/2"></div>
                                <div className="h-full bg-[#30d158]" style={{ width: `${attr.contribution * 50}%` }} />
                              </>
                            ) : (
                              <>
                                <div className="h-full bg-[#ff3b30] ml-auto" style={{ width: `${Math.abs(attr.contribution) * 50}%` }} />
                                <div className="w-1/2"></div>
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="p-3.5 bg-black/40 rounded-[16px] border border-white/5 shadow-inner">
                    <p className="text-[11px] text-white/50 italic leading-relaxed">
                      <span className="font-bold text-white/70 not-italic tracking-wide">CONTRAFACTUAL: </span> 
                      {hoveredAction.xai.counterfactual}
                    </p>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="col-span-1 lg:col-span-3 border-t lg:border-t-0 lg:border-l border-white/10 bg-[#1c1c1e]/20 flex flex-col z-30">
          
          <div className="flex border-b border-white/10 p-2 gap-2">
             <button 
                onClick={() => setActiveTab('feed')}
                className={`flex-1 py-2 text-[10px] font-bold tracking-widest uppercase rounded-[14px] transition-all flex items-center justify-center gap-1.5 ${activeTab === 'feed' ? 'bg-white/10 text-white shadow-inner' : 'text-white/40 hover:bg-white/5 hover:text-white/80'}`}
             >
                <MessageSquare size={12} /> Feed
             </button>
             <button 
                onClick={() => setActiveTab('history')}
                className={`flex-1 py-2 text-[10px] font-bold tracking-widest uppercase rounded-[14px] transition-all flex items-center justify-center gap-1.5 ${activeTab === 'history' ? 'bg-[#30d158]/10 text-[#30d158] border border-[#30d158]/20 shadow-inner' : 'text-white/40 hover:bg-white/5 hover:text-white/80'}`}
             >
                <Database size={12} /> Ledger
             </button>
             <button 
                onClick={() => setActiveTab('apex')}
                className={`flex-1 py-2 text-[10px] font-bold tracking-widest uppercase rounded-[14px] transition-all flex items-center justify-center gap-1.5 ${activeTab === 'apex' ? 'bg-[#00e6ff]/10 text-[#00e6ff] border border-[#00e6ff]/20 shadow-inner' : 'text-white/40 hover:bg-white/5 hover:text-white/80'}`}
             >
                <Crown size={12} /> Apex
             </button>
          </div>

          <div className="flex-1 overflow-y-auto custom-scrollbar flex flex-col p-6">
            
            {activeTab === 'feed' && (
              <>
                <div className="flex items-center justify-between mb-6">
                  <div className="flex items-center gap-3">
                    <h4 className="text-xs font-bold text-white/50 uppercase tracking-widest flex items-center gap-2">
                       Agent Telemetry
                    </h4>
                    <span className={`text-[9px] ${isLiveConnected ? 'text-[#30d158] bg-[#30d158]/10 border border-[#30d158]/20' : 'text-[#ff3b30] bg-[#ff3b30]/10 border border-[#ff3b30]/20'} px-2 py-0.5 rounded-full flex items-center gap-1.5 font-bold tracking-wider`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${isLiveConnected ? 'bg-[#30d158] animate-pulse' : 'bg-[#ff3b30]'}`}></span> 
                      {isLiveConnected ? 'EN LÍNEA' : 'DESCONECTADO'}
                    </span>
                  </div>
                  <button 
                    onClick={() => { if (!isVoiceEnabled) playAgentVoice("Voz inicializada."); setIsVoiceEnabled(!isVoiceEnabled); }}
                    className={`p-1.5 rounded-full transition-all duration-300 ${isVoiceEnabled ? 'bg-[#30d158]/20 text-[#30d158]' : 'bg-white/5 text-white/40'}`}
                  >
                    {isVoiceEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
                  </button>
                </div>
                
                <div className="space-y-4 relative flex flex-col">
                  <AnimatePresence initial={false}>
                    {telemetry.map((event) => (
                      <motion.div key={event.id} initial={{ opacity: 0, scale: 0.95, y: 10 }} animate={{ opacity: 1, scale: 1, y: 0 }} className="w-full">
                        {event.type === 'execution' && event.details ? (
                          <div className={`w-full bg-[#1c1c1e]/70 border rounded-[24px] p-5 flex flex-col gap-3 relative overflow-hidden group ${event.details.action==='BUY'?'border-[#30d158]/20':event.details.action==='SELL'?'border-[#ff3b30]/20':'border-white/20'}`}>
                            <div className="flex items-center justify-between relative z-10">
                              <span className={`text-[11px] font-bold tracking-widest uppercase flex items-center gap-1.5 ${event.details.action === 'BUY' ? 'text-[#30d158]' : event.details.action === 'SELL' ? 'text-[#ff3b30]' : 'text-white'}`}>
                                <Zap size={10} /> 
                                {event.details.action === 'BUY' ? 'OPEN LONG' : event.details.action === 'SELL' ? 'OPEN SHORT' : 'POSITION CLOSED'}
                              </span>
                              <span className="text-[10px] text-white/40 font-mono">{event.time}</span>
                            </div>
                            
                            <div className="text-3xl font-light tracking-tight text-white relative z-10 flex items-center justify-between">
                              ${event.details.price.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                            </div>

                            {event.details.pnl !== undefined && (
                               <div className={`text-sm font-mono font-bold mt-1 ${event.details.pnl > 0 ? 'text-[#30d158]' : 'text-[#ff3b30]'}`}>
                                 PnL: {event.details.pnl > 0 ? '+' : ''}${event.details.pnl.toLocaleString('en-US', {minimumFractionDigits:2})}
                               </div>
                            )}
                            
                            <div className="space-y-1.5 relative z-10 mt-2">
                              {event.details.reasoning.map((reason, idx) => (
                                <p key={idx} className="text-xs text-white/60 leading-relaxed font-medium">{reason}</p>
                              ))}
                            </div>
                          </div>
                        ) : null}
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>
              </>
            )}

            {activeTab === 'history' && (
              <>
                <div className="flex items-center justify-between mb-6">
                  <h4 className="text-xs font-bold text-[#30d158] uppercase tracking-widest flex items-center gap-2">
                    <History size={14} /> PnL Ledger
                  </h4>
                  <div className="flex gap-2">
                    <button 
                      onClick={() => setDisplayedTrades(paperTrades)}
                      className={`text-[9px] px-2 py-1 rounded ${paperTrades.length > 0 ? 'bg-yellow-500/20 text-yellow-500' : 'bg-white/5 text-white/40'}`}
                    >
                      PAPER ({paperTrades.length})
                    </button>
                    <button 
                      onClick={() => setDisplayedTrades(allBotTrades)}
                      className={`text-[9px] px-2 py-1 rounded ${allBotTrades.length > 0 ? 'bg-[#30d158]/20 text-[#30d158]' : 'bg-white/5 text-white/40'}`}
                    >
                      REAL ({allBotTrades.length})
                    </button>
                    {isPaperTrading && paperTrades.length > 0 && (
                      <>
                        <button 
                          onClick={exportPaperTradesToCSV}
                          className="text-[9px] px-2 py-1 rounded bg-blue-500/20 text-blue-400 hover:bg-blue-500/30"
                          title="Exportar a CSV"
                        >
                          CSV
                        </button>
                        <button 
                          onClick={clearPaperTrades}
                          className="text-[9px] px-2 py-1 rounded bg-red-500/20 text-red-400 hover:bg-red-500/30"
                          title="Borrar historial"
                        >
                          ✕
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {isPaperTrading && paperStats.totalTrades > 0 && (
                  <div className="grid grid-cols-2 gap-2 mb-4 p-3 bg-yellow-500/5 border border-yellow-500/20 rounded-lg">
                    <div className="text-center">
                      <div className="text-[10px] text-yellow-500/60 uppercase">Balance</div>
                      <div className="text-lg font-bold text-yellow-500">${paperBalance.toFixed(2)}</div>
                    </div>
                    <div className="text-center">
                      <div className="text-[10px] text-yellow-500/60 uppercase">Win Rate</div>
                      <div className="text-lg font-bold text-yellow-500">{paperStats.winRate.toFixed(1)}%</div>
                    </div>
                    <div className="text-center">
                      <div className="text-[10px] text-yellow-500/60 uppercase">Total PnL</div>
                      <div className={`text-lg font-bold ${paperStats.totalPnl >= 0 ? 'text-[#30d158]' : 'text-[#ff3b30]'}`}>
                        {paperStats.totalPnl >= 0 ? '+' : ''}${paperStats.totalPnl.toFixed(2)}
                      </div>
                    </div>
                    <div className="text-center">
                      <div className="text-[10px] text-yellow-500/60 uppercase">Trades</div>
                      <div className="text-lg font-bold text-white">{paperStats.totalTrades}</div>
                    </div>
                  </div>
                )}

                {isPaperTrading && paperOpenPosition && (
                  <div className="mb-4 p-3 bg-yellow-500/10 border border-yellow-500/30 rounded-lg">
                    <div className="flex justify-between items-center">
                      <div>
                        <span className="text-[10px] text-yellow-500/60 uppercase">Posición Abierta</span>
                        <div className="text-sm font-bold text-white flex items-center gap-2">
                          {paperOpenPosition.type === 'LONG' ? <ArrowUpRight size={14} className="text-[#30d158]" /> : <ArrowDownRight size={14} className="text-[#ff3b30]" />}
                          {paperOpenPosition.type}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] text-yellow-500/60 uppercase">Entry</div>
                        <div className="text-sm font-mono text-white">${paperOpenPosition.entryPrice.toLocaleString()}</div>
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] text-yellow-500/60 uppercase">Current</div>
                        <div className="text-sm font-mono text-white">${currentPrice?.toLocaleString()}</div>
                      </div>
                      <button 
                        onClick={() => executePaperTrade('CLOSE')}
                        className="px-3 py-1.5 bg-yellow-500/20 border border-yellow-500/40 text-yellow-500 rounded-lg text-xs font-medium hover:bg-yellow-500/30"
                      >
                        Cerrar
                      </button>
                    </div>
                  </div>
                )}
                
                <div className="space-y-3">
                  <AnimatePresence>
                    {(displayedTrades.length === 0 && paperTrades.length === 0) && (
                       <div className="text-center text-sm text-white/30 italic mt-10">
                         {isPaperTrading ? 'Paper trades aparecern aquí' : 'Conectando con backend...'}
                       </div>
                    )}
                    {[...(isPaperTrading && displayedTrades.length === 0 ? paperTrades : displayedTrades)].reverse().map((trade) => (
                      <motion.div 
                        key={trade.id}
                        initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }}
                        onMouseEnter={() => setHoveredHistoryTrade(trade)}
                        onMouseLeave={() => setHoveredHistoryTrade(null)}
                        className={`border rounded-[20px] p-4 flex flex-col gap-3 cursor-crosshair transition-all duration-300 ${
                          hoveredHistoryTrade?.id === trade.id 
                            ? 'bg-white/10 border-[#00e6ff]/50 shadow-[0_0_20px_rgba(0,230,255,0.15)] scale-[1.02]' 
                            : trade.id.startsWith('paper-') 
                              ? 'bg-yellow-500/5 border-yellow-500/20 hover:bg-yellow-500/10'
                              : 'bg-white/5 border-white/10 hover:bg-white/[0.07]'
                        }`}
                      >
                         <div className="flex justify-between items-center pointer-events-none">
                           <div className="flex items-center gap-2">
                             <div className={`w-8 h-8 rounded-full flex items-center justify-center bg-black/50 border transition-colors ${hoveredHistoryTrade?.id === trade.id ? 'border-[#00e6ff] text-[#00e6ff]' : trade.type === 'LONG' ? 'border-[#30d158]/30 text-[#30d158]' : 'border-[#ff3b30]/30 text-[#ff3b30]'}`}>
                               {trade.type === 'LONG' ? <ArrowUpRight size={16}/> : <ArrowDownRight size={16}/>}
                             </div>
                             <div>
                               <div className={`text-xs font-bold uppercase tracking-wider transition-colors ${hoveredHistoryTrade?.id === trade.id ? 'text-[#00e6ff]' : 'text-white'}`}>
                                 {trade.type}
                                 {trade.id.startsWith('paper-') && <span className="ml-1 text-yellow-500">[PAPER]</span>}
                               </div>
                                <div className="text-[10px] text-white/40 font-mono">
                                  {toDateString(trade.exitTime || trade.entryTime)}
                                </div>
                             </div>
                           </div>
                           <div className="text-right">
                             <div className={`text-lg font-mono font-medium ${(trade.pnl || 0) > 0 ? 'text-[#30d158]' : 'text-[#ff3b30]'}`}>
                               {(trade.pnl || 0) > 0 ? '+' : ''}${(trade.pnl || 0).toLocaleString('en-US', {maximumFractionDigits:2})}
                             </div>
                           </div>
                         </div>
                         <div className="flex justify-between text-[10px] text-white/50 bg-black/30 rounded-lg px-3 py-1.5 font-mono pointer-events-none">
                           <span>Entry: ${trade.entryPrice.toLocaleString()}</span>
                           <span>Exit: ${trade.exitPrice?.toLocaleString() || '---'}</span>
                         </div>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>
              </>
            )}

            {activeTab === 'apex' && (
              <div className="flex flex-col h-full relative">
                 <div className="absolute -top-10 -right-10 w-48 h-48 bg-[#00e6ff]/10 blur-[60px] pointer-events-none rounded-full" />
                 
                 <div className="flex items-center justify-between mb-6">
                    <h4 className="text-xs font-bold text-[#00e6ff] uppercase tracking-widest flex items-center gap-2">
                       <Sparkles size={14} /> Apex Auto-Pilot
                    </h4>
                 </div>
                 
                 {activePlan === 'apex' ? (
                   <div className="flex flex-col gap-4 mt-4">
                     <div className="border border-[#00e6ff]/30 bg-[#00e6ff]/5 rounded-[24px] p-6 text-center shadow-[0_0_30px_rgba(0,230,255,0.1)] relative overflow-hidden">
                        <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-[#00e6ff] to-transparent animate-[pulse_2s_ease-in-out_infinite]" />
                        <div className="w-16 h-16 mx-auto bg-[#00e6ff]/20 rounded-full flex items-center justify-center mb-4 border border-[#00e6ff]/50">
                           <Activity size={28} className="text-[#00e6ff] animate-pulse" />
                        </div>
                        <h3 className="text-white font-bold text-lg mb-1 tracking-tight">Motor Autónomo En Línea</h3>
                        <p className="text-[#00e6ff]/60 text-xs">Escaneando Dark Pools y ejecutando HFT en su nombre de forma ininterrumpida.</p>
                     </div>
                   </div>
                 ) : (
                   <div className="flex flex-col gap-5">
                     <div className="border border-white/10 bg-black/40 rounded-[24px] p-6 text-center relative overflow-hidden group shadow-xl">
                        <div className="absolute inset-0 bg-gradient-to-b from-[#00e6ff]/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                        
                        <div className="w-12 h-12 mx-auto bg-white/5 rounded-xl flex items-center justify-center mb-4 border border-white/10">
                           <Brain size={20} className="text-[#00e6ff]" />
                        </div>

                        <h3 className="text-white font-light text-2xl mb-2 tracking-tight">Delega el <span className="font-bold text-[#00e6ff]">Control</span></h3>
                        <p className="text-white/50 text-xs leading-relaxed mb-6">
                          Transforma tu terminal en un fondo de cobertura autónomo. Análisis XAI milimétrico 24/7 y ejecución sin intervención humana.
                        </p>
                        
                        <button 
                           onClick={() => {
                             if (!isVoiceEnabled) setIsVoiceEnabled(true);
                             playAgentVoice("Bienvenido al Hub Apex. Delega tu capital a nuestro motor cuántico.");
                           }}
                           className="w-full py-3 rounded-xl bg-white/5 border border-[#00e6ff]/20 text-[#00e6ff] text-[11px] font-bold uppercase tracking-wider flex items-center justify-center gap-2 mb-3 hover:bg-[#00e6ff]/10 transition-colors"
                        >
                           <Volume2 size={14} /> Escuchar Briefing Cuántico
                        </button>
                        
                        <button 
                           onClick={() => setShowPricingModal(true)}
                           className="w-full py-3 rounded-xl bg-[#00e6ff] text-black text-xs font-bold uppercase tracking-wider hover:bg-[#00e6ff]/90 transition-all shadow-[0_0_20px_rgba(0,230,255,0.3)]"
                        >
                           Ver Plan Apex
                        </button>
                     </div>

                     <div className="bg-[#1c1c1e]/60 border border-white/10 rounded-[20px] p-5 backdrop-blur-md">
                        <h4 className="text-white/80 font-bold text-xs uppercase tracking-widest mb-4 flex items-center gap-2">
                          <Target size={12} className="text-[#00e6ff]" /> Live Connection
                        </h4>
                        <div className="space-y-4">
                           <div className="flex justify-between items-center">
                              <span className="text-xs text-white/50 font-medium">Binance Stream</span>
                              <span className={`text-xs font-bold ${isLiveConnected ? 'text-[#30d158] bg-[#30d158]/10' : 'text-[#ff3b30] bg-[#ff3b30]/10'} px-2 py-0.5 rounded-md`}>
                                {isLiveConnected ? 'CONNECTED' : 'DISCONNECTED'}
                              </span>
                           </div>
                           <div className="flex justify-between items-center">
                              <span className="text-xs text-white/50 font-medium">Backend Socket</span>
                              <span className="text-xs font-bold text-white bg-white/10 px-2 py-0.5 rounded-md">
                                {socketRef.current?.connected ? 'CONNECTED' : 'CONNECTING...'}
                              </span>
                           </div>
                           <div className="flex justify-between items-center">
                              <span className="text-xs text-white/50 font-medium">Data Points</span>
                              <span className="text-xs font-bold text-[#00e6ff] bg-[#00e6ff]/10 px-2 py-0.5 rounded-md">
                                {data.length} candles
                              </span>
                           </div>
                        </div>
                     </div>
                   </div>
                 )}
              </div>
            )}

          </div>

          {activePlan === 'free' && (
            <div className="p-4 border-t border-white/10 bg-black/20 shrink-0">
              <div onClick={() => setShowPricingModal(true)} className="rounded-[20px] bg-gradient-to-br from-[#1c1c1e] to-black border border-[#30d158]/30 relative overflow-hidden group cursor-pointer hover:border-[#30d158]/60 transition-colors p-4">
                <div className="absolute top-0 right-0 w-32 h-32 bg-[#30d158]/10 blur-3xl rounded-full group-hover:bg-[#30d158]/20 transition-colors" />
                <h4 className="text-sm font-bold text-white flex items-center gap-1 mb-1">
                  <Zap size={14} className="text-[#30d158]" /> Upgrade to Cortex Pro
                </h4>
                <p className="text-[10px] text-white/60 mb-3 leading-relaxed">
                  Desbloquea Replay ilimitado, insights de IA profundos y el motor Apex Auto-Pilot.
                </p>
                <button className="w-full py-2 rounded-full bg-white text-black text-xs font-bold group-hover:bg-[#30d158] transition-colors shadow-lg">
                  Ver Planes y Precios
                </button>
              </div>
            </div>
          )}
        </div>
      </main>

      <AnimatePresence>
        {showAlertsPanel && (
          <motion.div 
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }}
            className="fixed top-24 right-6 w-80 bg-[#1c1c1e]/90 backdrop-blur-xl border border-white/10 rounded-[24px] p-4 z-50 shadow-2xl"
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Target size={16} className="text-red-500" /> Price Alerts
              </h3>
              <button onClick={() => setShowAlertsPanel(false)} className="text-white/40 hover:text-white">
                <X size={16} />
              </button>
            </div>
            
            <div className="space-y-2 mb-4">
              {priceAlerts.length === 0 && (
                <p className="text-xs text-white/40 text-center py-2">No hay alertas configuradas</p>
              )}
              {priceAlerts.map(alert => (
                <div key={alert.id} className={`flex items-center justify-between p-2 rounded-lg border ${alert.triggered ? 'bg-red-500/10 border-red-500/30' : 'bg-white/5 border-white/10'}`}>
                  <div className="text-xs">
                    <span className={`font-medium ${alert.direction === 'above' ? 'text-[#30d158]' : 'text-[#ff3b30]'}`}>
                      {alert.direction === 'above' ? '↑' : '↓'}
                    </span>
                    <span className="text-white/80 ml-1">${alert.price.toLocaleString()}</span>
                  </div>
                  {alert.triggered && (
                    <span className="text-[9px] text-red-500 font-bold">TRIGGERED</span>
                  )}
                  <button 
                    onClick={() => setPriceAlerts(prev => prev.filter(a => a.id !== alert.id))}
                    className="text-white/40 hover:text-red-500"
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex gap-2">
              <input
                type="number"
                placeholder="Precio"
                value={newAlertPrice}
                onChange={(e) => setNewAlertPrice(e.target.value)}
                className="flex-1 bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-xs text-white placeholder-white/30"
              />
              <button
                onClick={() => {
                  if (newAlertPrice && parseFloat(newAlertPrice) > 0) {
                    setPriceAlerts(prev => [...prev, {
                      id: `alert-${Date.now()}`,
                      price: parseFloat(newAlertPrice),
                      direction: 'above',
                      type: newAlertType,
                      triggered: false
                    }]);
                    setNewAlertPrice('');
                  }
                }}
                className="px-3 py-2 bg-[#30d158]/20 border border-[#30d158]/30 text-[#30d158] rounded-lg text-xs font-medium"
              >
                ↑
              </button>
              <button
                onClick={() => {
                  if (newAlertPrice && parseFloat(newAlertPrice) > 0) {
                    setPriceAlerts(prev => [...prev, {
                      id: `alert-${Date.now()}`,
                      price: parseFloat(newAlertPrice),
                      direction: 'below',
                      type: newAlertType,
                      triggered: false
                    }]);
                    setNewAlertPrice('');
                  }
                }}
                className="px-3 py-2 bg-[#ff3b30]/20 border border-[#ff3b30]/30 text-[#ff3b30] rounded-lg text-xs font-medium"
              >
                ↓
              </button>
            </div>

            <button
              onClick={() => {
                if (Notification.permission === 'default') {
                  Notification.requestPermission();
                }
              }}
              className="w-full mt-3 py-2 bg-white/5 border border-white/10 rounded-lg text-xs text-white/60 hover:text-white"
            >
              {Notification.permission === 'granted' ? 'Notificaciones activadas' : 'Activar notificaciones'}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showPricingModal && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6">
            <motion.div 
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} 
              className="absolute inset-0 bg-black/70 backdrop-blur-xl"
              onClick={() => !isProcessingPayment && setShowPricingModal(false)}
            />
            
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95, y: 20 }} transition={{ type: "spring", stiffness: 300, damping: 30 }}
              className="relative w-full max-w-6xl bg-[#1c1c1e]/90 border border-white/10 rounded-[32px] overflow-hidden shadow-2xl flex flex-col z-10"
            >
              <button onClick={() => !isProcessingPayment && setShowPricingModal(false)} className="absolute top-4 right-4 p-2 rounded-full bg-white/5 text-white/40 hover:text-white z-20"><X size={20} /></button>

              <div className="p-8 text-center border-b border-white/10 bg-black/40">
                <h2 className="text-3xl font-light tracking-tight text-white mb-2">Desbloquea el Poder <span className="font-bold">Quant</span></h2>
                <p className="text-white/60 text-sm">Desde análisis XAI ilimitado hasta delegación completa a nuestra Inteligencia Artificial autónoma.</p>
              </div>

              <div className="flex flex-col md:flex-row p-6 md:p-8 gap-6 relative z-10">
                
                <div className="flex-1 rounded-[24px] bg-white/5 border border-white/10 p-6 flex flex-col">
                  <h3 className="text-lg font-medium text-white/60 mb-2">Hobby</h3>
                  <div className="text-3xl font-bold text-white mb-6">$0<span className="text-sm font-normal text-white/40">/mo</span></div>
                  <div className="flex-1 space-y-3 mb-6">
                    <div className="h-px w-full bg-white/5 my-2"></div>
                    <p className="text-[11px] text-white/60 flex items-center gap-1.5"><Check size={12} className="text-white/40"/> Replay 150 velas máx</p>
                    <p className="text-[11px] text-white/60 flex items-center gap-1.5"><Check size={12} className="text-white/40"/> XAI Básico (CoT)</p>
                  </div>
                  <button disabled className="w-full py-2.5 rounded-full bg-white/5 text-white/40 text-xs font-bold cursor-not-allowed">
                    {activePlan === 'free' ? 'Plan Actual' : 'Downgrade'}
                  </button>
                </div>

                <div className="flex-1 rounded-[24px] bg-[#30d158]/5 border border-[#30d158]/40 p-6 flex flex-col relative shadow-[0_0_30px_rgba(48,209,88,0.1)]">
                  <h3 className="text-lg font-medium text-[#30d158] mb-2">Quant Pro</h3>
                  <div className="text-3xl font-bold text-white mb-6">$99<span className="text-sm font-normal text-white/40">/mo</span></div>
                  <div className="flex-1 space-y-3 mb-6">
                    <div className="h-px w-full bg-[#30d158]/20 my-2"></div>
                    <p className="text-[11px] text-white/80 flex items-center gap-1.5"><Check size={12} className="text-[#30d158]"/> Replay Ilimitado</p>
                    <p className="text-[11px] text-white/80 flex items-center gap-1.5"><Check size={12} className="text-[#30d158]"/> XAI Profundo (SHAP)</p>
                    <p className="text-[11px] text-white/80 flex items-center gap-1.5"><Check size={12} className="text-[#30d158]"/> Señales Dark Pool</p>
                  </div>
                  <button onClick={() => handleSubscribe('pro')} disabled={isProcessingPayment} className="w-full py-2.5 rounded-full bg-[#30d158] text-black text-xs font-bold hover:bg-[#30d158]/90 transition-all flex items-center justify-center h-10">
                    {isProcessingPayment && selectedPlan === 'pro' ? <Loader2 size={16} className="animate-spin" /> : activePlan === 'pro' ? 'Activo' : 'Upgrade to Pro'}
                  </button>
                </div>

                <div className="flex-1 rounded-[24px] bg-[#00e6ff]/5 border border-[#00e6ff]/50 p-6 flex flex-col relative transform md:-translate-y-4 shadow-[0_0_40px_rgba(0,230,255,0.15)] overflow-hidden">
                  <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full h-20 bg-[#00e6ff]/20 blur-[30px] pointer-events-none" />
                  
                  <div className="absolute top-0 right-0 bg-[#00e6ff] text-black text-[9px] font-bold uppercase tracking-widest px-3 py-1 rounded-bl-xl flex items-center gap-1">
                    <Sparkles size={10} /> Supremo
                  </div>

                  <h3 className="text-lg font-bold text-[#00e6ff] mb-2 flex items-center gap-2">Apex Auto-Pilot</h3>
                  <div className="text-3xl font-bold text-white mb-2">$299<span className="text-sm font-normal text-white/40">/mo</span></div>
                  <div className="text-xs font-medium text-[#00e6ff]/80 mb-4">+ 2% Profit Share por Operación</div>
                  
                  <div className="flex-1 space-y-3 mb-6">
                    <div className="h-px w-full bg-[#00e6ff]/20 my-2"></div>
                    <p className="text-[11px] text-white flex items-center gap-1.5 font-bold"><Check size={12} className="text-[#00e6ff]"/> Auto-Trading Institucional</p>
                    <p className="text-[11px] text-white/80 flex items-center gap-1.5"><Check size={12} className="text-[#00e6ff]"/> Ejecución HFT (API Webhook)</p>
                    <p className="text-[11px] text-white/80 flex items-center gap-1.5"><Check size={12} className="text-[#00e6ff]"/> Smart Slippage Protection</p>
                    <p className="text-[11px] text-white/80 flex items-center gap-1.5"><Check size={12} className="text-[#00e6ff]"/> Supabase Real-Time Sync</p>
                  </div>
                  <button onClick={() => handleSubscribe('apex')} disabled={isProcessingPayment} className="w-full py-2.5 rounded-full bg-[#00e6ff] text-black text-xs font-bold hover:bg-[#00e6ff]/90 transition-all flex items-center justify-center h-10 shadow-[0_0_15px_rgba(0,230,255,0.4)]">
                    {isProcessingPayment && selectedPlan === 'apex' ? <Loader2 size={16} className="animate-spin" /> : activePlan === 'apex' ? 'Autonomía Activa' : 'Desbloquear Apex'}
                  </button>
                </div>

              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <style dangerouslySetInnerHTML={{__html: `
        .custom-scrollbar::-webkit-scrollbar { width: 4px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.1); border-radius: 4px; }
      `}} />
    </div>
  );
}
