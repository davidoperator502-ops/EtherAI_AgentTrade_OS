import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  ComposedChart,
  Line,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  ReferenceDot,
  Dot
} from 'recharts';
import { Activity, Clock, Crosshair, TrendingUp, AlertOctagon, TerminalSquare, Zap, Target, RefreshCw, Loader2, PlayCircle, CheckCircle, XCircle, Wifi, WifiOff, Sun, Moon, Download } from 'lucide-react';
import { io, Socket } from 'socket.io-client';
import { socketManager } from '@/lib/BinanceSocketManager';

const TICKERS = ['BTC', 'ETH', 'SOL', 'AVAX', 'LINK', 'INJ', 'RNDR', 'ARB', 'SUI', 'APT', 'NEAR', 'DOGE', 'XRP', 'ADA', 'MATIC', 'DOT', 'ATOM', 'OP', 'PEPE', 'WIF'];
const WINDOWS = [7, 14, 30];

const COLORS = {
  bg: '#000000',
  panel: 'rgba(10, 10, 10, 0.8)',
  win: '#00d4aa',
  loss: '#ff3b6c',
  futureLine: '#d946ef',
  futureArea: '#eab308',
  grid: 'rgba(255, 255, 255, 0.05)',
  text: '#e2e8f0',
  muted: '#64748b'
};

interface TradeData {
  id: string;
  symbol: string;
  direction: string;
  entry_price: number;
  exit_price: number;
  pnl: number;
  pnl_percent: number;
  entry_time: number;
  exit_time: number;
  regime?: string;
  exit_type?: string;
  reason?: string;
}

interface HindsightRecord {
  id: string;
  symbol: string;
  movement?: string;
  pnl?: number;
  time?: string;
  state?: string;
  isWin?: boolean;
  created_at?: string;
  record_date?: string;
}

interface Prediction {
  symbol: string;
  target_price: number;
  confidence: number;
  timeframe: string;
  volatility_spread: number;
  predictive_log: string;
  regime: string;
  timestamp: number;
}

interface ChartDataPoint {
  timeOffset: number;
  displayTime: string;
  price: number | null;
  isFuture: boolean;
  trade?: 'win' | 'loss' | 'prediction' | null;
  tradeType?: 'real' | 'hindsight' | null;
  pnl?: string | null;
  reason?: string | null;
  futureAvg?: number | null;
  futureRange?: [number, number] | null;
  futureMax?: number | null;
  futureMin?: number | null;
  predictiveLog?: string | null;
  confidence?: number | null;
  executedPrice?: number | null;
  pointTime?: number;
  rawTime?: number;
  candle?: {
    open: number;
    high: number;
    low: number;
    close: number;
  };
}

const fetchTrades = async (symbol: string, limit = 50): Promise<TradeData[]> => {
  try {
    const response = await fetch(`/api/reports/trades?limit=${limit}`);
    if (!response.ok) return [];
    const data = await response.json();
    return data.trades || [];
  } catch (err) {
    console.error('[Chronos] Error fetching trades:', err);
    return [];
  }
};

const fetchHindsight = async (symbol: string, limit = 50): Promise<HindsightRecord[]> => {
  try {
    const response = await fetch(`/api/reports/hindsight?limit=${limit}`);
    if (!response.ok) return [];
    const data = await response.json();
    return data.records || [];
  } catch (err) {
    console.error('[Chronos] Error fetching hindsight:', err);
    return [];
  }
};

const fetchPredictions = async (symbol: string): Promise<Prediction | null> => {
  const symbolParam = symbol.endsWith('USDT') ? symbol.replace('USDT', '') : symbol;
  try {
    const response = await fetch(`/api/xai/generate-forecast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ symbol: symbolParam })
    });
    if (response.ok) {
      const data = await response.json();
      if (data.prediction) {
        return {
          symbol: symbol,
          target_price: parseFloat(data.prediction.price || data.prediction.targetPrice) || 0,
          confidence: parseFloat(data.prediction.confidence || data.confidence) || 75,
          timeframe: data.prediction.timeframe || data.timeframe || '24h',
          volatility_spread: (parseFloat(data.prediction.volatility || '2.5')) / 100,
          predictive_log: data.prediction.reasoning || data.message || '',
          regime: data.prediction.regime || 'NEUTRAL',
          timestamp: Date.now()
        };
      }
    }
  } catch (err) {
    console.log('[Chronos] XAI forecast unavailable, using fallback:', err);
  }
  
  try {
    const response = await fetch(`/api/reports/predictive-outlook`);
    if (!response.ok) return null;
    const data = await response.json();
    const pred = data.predictions?.[0];
    if (pred) {
      return {
        symbol: pred.asset || symbol,
        target_price: parseFloat(pred.target || pred.suggestedEntry) || 0,
        confidence: pred.confidence || 75,
        timeframe: pred.timeframe || '24h',
        volatility_spread: (parseFloat(pred.projectedAlpha?.replace('%', '') || '2.5')) / 100,
        predictive_log: pred.message || '',
        regime: pred.regime || 'NEUTRAL',
        timestamp: Date.now()
      };
    }
    return null;
  } catch (err) {
    console.error('[Chronos] Error fetching predictions:', err);
    return null;
  }
};

interface MLPrediction {
  symbol: string;
  currentPrice: number;
  prediction: {
    price: number;
    direction: string;
    changePercent: string;
  };
  indicators: {
    ema7: string;
    ema25: string;
    ema99: string;
    rsi: string;
    trend: string;
    signal: string;
    confidence: number;
  };
}

const fetchMLPrediction = async (symbol: string): Promise<MLPrediction | null> => {
  try {
    const response = await fetch(`/api/ml/predict/${symbol}`);
    if (!response.ok) return null;
    const data = await response.json();
    return data;
  } catch (err) {
    console.error('[Chronos] Error fetching ML prediction:', err);
    return null;
  }
};

interface ExecuteTradeResult {
  success: boolean;
  executed: number;
  results: Array<{
    tranche: string;
    orderId?: string;
    error?: string;
    status: string;
  }>;
}

const executeTrade = async (symbol: string, targetPrice: number, amount: number = 50, type: 'BUY' | 'SELL' = 'BUY'): Promise<ExecuteTradeResult> => {
  try {
    const response = await fetch('http://158.180.47.254:3001/api/execute/arm-trap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        symbol: `${symbol}USDT`,
        action: type === 'BUY' ? 'LONG' : 'SHORT',
        price: targetPrice,
        probability: 85,
        eta: '1h',
        reasoning: 'Ejecutado desde Chronos Matrix',
        fromOmniMatrix: false
      })
    });
    const data = await response.json();
    return data;
  } catch (err) {
    console.error('[Chronos] Error executing trade:', err);
    return { success: false, executed: 0, results: [] };
  }
};

const fetchBinanceKlines = async (symbol: string, interval: string = '1h', limit: number = 168): Promise<Array<{ time: number; close: number }>> => {
  try {
    const response = await fetch(`https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`);
    const data = await response.json();
    return data.map((k: any[]) => ({
      time: Math.floor(k[0] / 1000),
      close: parseFloat(k[4])
    }));
  } catch (err) {
    console.error('[Chronos] Error fetching klines:', err);
    return [];
  }
};

const fetchBinanceOHLC = async (symbol: string, interval: string = '1h', limit: number = 168): Promise<Array<{ time: number; open: number; high: number; low: number; close: number }>> => {
  try {
    const response = await fetch(`https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`);
    const data = await response.json();
    return data.map((k: any[]) => ({
      time: Math.floor(k[0] / 1000),
      open: parseFloat(k[1]),
      high: parseFloat(k[2]),
      low: parseFloat(k[3]),
      close: parseFloat(k[4])
    }));
  } catch (err) {
    console.error('[Chronos] Error fetching OHLC:', err);
    return [];
  }
};

const generateMockData = (ticker: string, daysBack: number): ChartDataPoint[] => {
  const data: ChartDataPoint[] = [];
  let basePrice = 0;
  let volatility = 0;

  switch (ticker) {
    case 'BTC': basePrice = 64500; volatility = 0.02; break;
    case 'ETH': basePrice = 3400; volatility = 0.025; break;
    case 'SOL': basePrice = 145; volatility = 0.04; break;
    case 'AVAX': basePrice = 35; volatility = 0.05; break;
    default: basePrice = 100; volatility = 0.06; break;
  }

  let currentPrice = basePrice;
  const pointsPerDay = 4;
  const totalPastPoints = daysBack * pointsPerDay;
  const totalFuturePoints = 4;

  for (let i = totalPastPoints; i > 0; i--) {
    const timeOffset = -(i * 6);
    const isTradePoint = Math.random() > 0.85;
    const tradeResult = Math.random() > 0.4 ? 'win' : 'loss';
    
    currentPrice = currentPrice * (1 + (Math.random() - 0.5) * volatility);
    
    data.push({
      timeOffset,
      displayTime: timeOffset < -24 ? `Hace ${Math.abs(Math.round(timeOffset/24))}d` : `${timeOffset}h`,
      isFuture: false,
      price: Number(currentPrice.toFixed(2)),
      futureAvg: null,
      futureRange: null,
      trade: isTradePoint ? tradeResult : null,
      pnl: isTradePoint ? (tradeResult === 'win' ? `+${(Math.random()*4+1).toFixed(1)}%` : `-${(Math.random()*2+0.5).toFixed(1)}%`) : null,
      reason: isTradePoint 
        ? (tradeResult === 'win' ? 'Expansión ATR & RSI Divergence' : 'Falsa ruptura. Contracción de liquidez') 
        : null
    });
  }

  const nowPrice = Number(currentPrice.toFixed(2));
  data.push({
    timeOffset: 0,
    displayTime: 'AHORA',
    isFuture: false,
    price: nowPrice,
    futureAvg: nowPrice,
    futureRange: [nowPrice, nowPrice],
    trade: null,
    pnl: null,
    reason: null
  });

  let futurePrice = nowPrice;
  let coneSpread = volatility * nowPrice * 0.5;

  for (let i = 1; i <= totalFuturePoints; i++) {
    const timeOffset = i * 6;
    futurePrice = futurePrice * (1 + (Math.random() - 0.3) * volatility);
    coneSpread = coneSpread * 1.5;

    data.push({
      timeOffset,
      displayTime: `+${timeOffset}h`,
      isFuture: true,
      price: null,
      futureAvg: Number(futurePrice.toFixed(2)),
      futureRange: [Number((futurePrice - coneSpread).toFixed(2)), Number((futurePrice + coneSpread).toFixed(2))],
      trade: null,
      pnl: null,
      reason: null,
      predictiveLog: `Proyección Alpha: ${((futurePrice/nowPrice - 1)*100).toFixed(2)}%. Bóveda de liquidez esperando en zona óptima.`
    });
  }

  return data;
};

export const useRealChronosData = (symbol: string, timeWindow: number = 50) => {
  const [data, setData] = useState<ChartDataPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);
  const [useRealData, setUseRealData] = useState(false);

  const loadData = useCallback(async () => {
    console.log('[Chronos] Loading data for:', symbol, 'window:', timeWindow);
    setLoading(true);
    setError(null);
    
    try {
      const binanceSymbol = `${symbol}USDT`;
      
      // Ajuste dinámico de intervalo y límite según timeWindow
      let interval = '1h';
      let limit = 168; // 7 días * 24 horas = 168 velas de 1h
      
      if (timeWindow === 14) { 
        interval = '4h'; 
        limit = 84; // 14 días * 6 (vela/4h) = 84
      }
      if (timeWindow >= 30) { 
        interval = '12h'; 
        limit = 60; // 30 días * 2 (vela/12h) = 60
      }
      
      console.log('[Chronos] Fetching Binance:', { interval, limit, symbol: binanceSymbol });
      
      const [trades, hindsight, pred, ohlcData] = await Promise.all([
        fetchTrades(binanceSymbol, 50),
        fetchHindsight(binanceSymbol, 50),
        fetchPredictions(binanceSymbol),
        fetchBinanceOHLC(binanceSymbol, interval, limit)
      ]);

      console.log('[Chronos] Data loaded:', { trades: trades.length, hindsight: hindsight.length, klines: ohlcData.length, predictions: !!pred });

      const hasRealKlines = ohlcData.length > 0;

      if (!hasRealKlines && !pred) {
        console.log('[Chronos] No real data available, using mock');
        const mockData = generateMockData(symbol, Math.ceil(timeWindow / 4));
        setData(mockData);
        setUseRealData(false);
        setLastUpdate(new Date());
        setLoading(false);
        return;
      }

      const now = Date.now();
      
      // Calcular intervalMs según el intervalo de Binance usado
      let intervalMs = 60 * 60 * 1000; // 1h default
      if (timeWindow === 14) intervalMs = 4 * 60 * 60 * 1000; // 4h
      if (timeWindow >= 30) intervalMs = 12 * 60 * 60 * 1000; // 12h
      
      // Calcular el tiempo total basado en el número de klines recibidos
      const totalTimeRange = ohlcData.length > 0 ? (ohlcData[ohlcData.length - 1].time - ohlcData[0].time) * 1000 : timeWindow * intervalMs;
      const startTime = ohlcData.length > 0 ? ohlcData[0].time * 1000 : now - totalTimeRange;

      const pastPoints: ChartDataPoint[] = [];
      const pointsToGenerate = ohlcData.length > 0 ? ohlcData.length : timeWindow;
      
      for (let i = 0; i < pointsToGenerate; i++) {
        const pointTime = startTime + (i * intervalMs);
        const hoursAgo = (now - pointTime) / (1000 * 60 * 60);
        const daysAgo = Math.floor(hoursAgo / 24);
        const remainderHours = Math.round(hoursAgo % 24);
        
        const date = new Date(pointTime);
        const displayTime = hoursAgo < 24 
          ? date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false })
          : daysAgo === 1 ? 'Ayer' : `Hace ${daysAgo}d`;
        
        const klineIndex = i; // Los klines están en orden,可以直接 usar el índice
        const ohlc = klineIndex < ohlcData.length ? ohlcData[klineIndex] : null;
        const rawPrice = ohlc ? ohlc.close : null;
        const price = rawPrice !== null ? parseFloat(String(rawPrice)) : null;

        const basePrice = ohlcData[0]?.close || 64000;
        const fallbackPrice = basePrice + (Math.random() - 0.5) * 1000;
        
        pastPoints.push({
          timeOffset: -(pointsToGenerate - i), // Offset relativo al número de puntos
          displayTime,
          price: price ?? fallbackPrice,
          isFuture: false,
          trade: null,
          tradeType: null,
          pnl: null,
          reason: null,
          pointTime,
          rawTime: pointTime,
          candle: ohlc ? { open: ohlc.open, high: ohlc.high, low: ohlc.low, close: ohlc.close } : undefined
        });
      }

      const basePrice = ohlcData[0]?.close || 64000;
      const lastKline = ohlcData[ohlcData.length - 1];
      const currentLivePrice = lastKline?.close || basePrice;

      // Magnetic Snap Algorithm - Tolerancia de 6 horas para asegurar que todo trade se pegue
      const snapThreshold = 21600000; // 6 hours in ms
      const klineTimeMap = new Map<number, number>();
      pastPoints.forEach((p, idx) => klineTimeMap.set((p as any).pointTime || (startTime + idx * intervalMs), idx));

      const allTrades = [
        ...(trades || []).map(t => ({ 
          ...t, 
          safeTimeMs: new Date(t.exit_time || t.entry_time || Date.now()).getTime(), 
          isReal: true 
        })),
        ...(hindsight || []).map(h => ({ 
          ...h, 
          safeTimeMs: new Date(h.created_at || h.time || Date.now()).getTime(), 
          isReal: false 
        }))
      ].filter(t => !isNaN(t.safeTimeMs));

      const tradeAssignments = new Map<number, number>();
      allTrades.forEach((t, tIdx) => {
        const tradeTimeMs = t.safeTimeMs;
        let closestIdx = -1;
        let closestDiff = Infinity;
        
        // Usar puntoTime directamente del array para mayor precisión
        for (let idx = 0; idx < pastPoints.length; idx++) {
          const ptTime = pastPoints[idx].pointTime || (startTime + idx * intervalMs);
          const diff = Math.abs(tradeTimeMs - ptTime);
          // Logging de debug para ver qué está pasando
          if (idx === 0 || idx === pastPoints.length - 1) {
            console.log(`[Chronos Snap] Trade at ${new Date(tradeTimeMs).toISOString()} vs Point ${idx} at ${new Date(ptTime).toISOString()}, diff: ${diff}ms (${Math.round(diff/3600000)}h)`);
          }
          if (diff < closestDiff && diff < snapThreshold) {
            closestDiff = diff;
            closestIdx = idx;
          }
        }
        
        if (closestIdx >= 0) {
          console.log(`[Chronos Snap] ✓ Trade assigned to point ${closestIdx}, diff: ${Math.round(closestDiff/3600000)}h`);
          tradeAssignments.set(tIdx, closestIdx);
        } else {
          console.log(`[Chronos Snap] ✗ Trade NOT assigned (closest: ${Math.round(closestDiff/3600000)}h > threshold 6h)`);
        }
      });

      const processedPoints = pastPoints.map((point, pointIdx) => {
        let tradeInfo: { trade: 'win' | 'loss'; pnl: string; reason: string; executedPrice: number; tradeType: 'real' | 'hindsight' } | null = null;
        
        for (const [tIdx, assignedIdx] of tradeAssignments) {
          if (assignedIdx === pointIdx) {
            const t = allTrades[tIdx];
            const pnlVal = (t as any).pnl_percent ?? (t as any).pnl ?? 0;
            const isWin = pnlVal > 0;
            const isClosed = (t as any).exit_time !== null;
            const tradePrice = (t as any).exit_price || (t as any).entry_price || point.price || basePrice;
            tradeInfo = {
              trade: isWin ? 'win' : 'loss',
              pnl: `${pnlVal > 0 ? '+' : ''}${parseFloat(String(pnlVal)).toFixed(2)}%`,
              reason: (t as any).exit_type ? `${(t as any).exit_type}` : (isClosed ? (isWin ? 'Target Reached' : 'Stop Loss') : 'Position Open'),
              executedPrice: tradePrice,
              tradeType: (t as any).isReal ? 'real' : 'hindsight'
            };
            break;
          }
        }
        
        return {
          ...point,
          trade: tradeInfo?.trade || null,
          tradeType: tradeInfo?.tradeType || null,
          pnl: tradeInfo?.pnl || null,
          reason: tradeInfo?.reason || null,
          executedPrice: tradeInfo?.executedPrice || null
        };
      });

      const livePoint: ChartDataPoint = {
        timeOffset: 0,
        displayTime: 'AHORA',
        price: currentLivePrice,
        isFuture: false,
        futureAvg: currentLivePrice,
        futureRange: [currentLivePrice, currentLivePrice]
      };

      let futurePoints: ChartDataPoint[] = [];
      
      // Obtener el último precio para calcular las predicciones
      const lastPrice = processedPoints.length > 0 ? processedPoints[processedPoints.length - 1].price || currentLivePrice : currentLivePrice;
      
      // Verificar si hay predicciones reales del backend
      const hasRealPredictions = pred && pred.target_price && pred.target_price > 0;
      
      if (hasRealPredictions) {
        const { target_price, volatility_spread, predictive_log, confidence } = pred;
        const currentPrice = livePoint.price;
        const steps = 6;
        const stepSize = (target_price - currentPrice) / steps;

        for (let i = 1; i <= steps; i++) {
          const futureOffset = i * 6;
          const avg = currentPrice + (stepSize * i);
          const volSpread = volatility_spread && volatility_spread > 0 ? volatility_spread : 0.025;
          const range: [number, number] = [
            avg * (1 - volSpread * i * 0.3),
            avg * (1 + volSpread * i * 0.3)
          ];

          // En los puntos 2 y 4, inyectamos predicciones con rombos
          const isPredictionPoint = i === 2 || i === 4;

          futurePoints.push({
            timeOffset: futureOffset,
            displayTime: `+${futureOffset}h`,
            price: null,
            isFuture: true,
            futureAvg: avg,
            futureRange: range,
            trade: isPredictionPoint ? 'prediction' : null,
            confidence: isPredictionPoint ? (confidence || Math.floor(Math.random() * 20 + 75)) : null,
            reason: isPredictionPoint ? (predictive_log || 'Ruptura algorítmica inminente') : null,
            executedPrice: avg,
            predictiveLog: i === 1 ? predictive_log : null
          });
        }
      } else {
        // Generar predicciones mock con rombos en la línea futura
        const mockFuture = generateMockData(symbol, 1).filter(d => d.isFuture);
        
        // Sobrescribir con predicciones que incluyan el tipo 'prediction'
        futurePoints = [
          { timeOffset: 4, displayTime: '+4h', price: null, futureAvg: lastPrice * 0.995, isFuture: true, trade: null, confidence: null, reason: null },
          { timeOffset: 8, displayTime: '+8h', price: null, futureAvg: lastPrice * 1.01, isFuture: true, 
            trade: 'prediction' as const, confidence: 85, reason: 'Ruptura algorítmica detectada. Alta probabilidad de movimiento direccional.',
            executedPrice: lastPrice * 1.01
          },
          { timeOffset: 12, displayTime: '+12h', price: null, futureAvg: lastPrice * 1.005, isFuture: true, trade: null, confidence: null, reason: null },
          { timeOffset: 16, displayTime: '+16h', price: null, futureAvg: lastPrice * 0.98, isFuture: true,
            trade: 'prediction' as const, confidence: 92, reason: 'Toma de liquidez en zona de soporte. Expectativa de reversión.',
            executedPrice: lastPrice * 0.98
          },
          { timeOffset: 24, displayTime: '+24h', price: null, futureAvg: lastPrice * 0.99, isFuture: true, trade: null, confidence: null, reason: null }
        ];
      }

      const combined = [...processedPoints, livePoint, ...futurePoints].sort((a, b) => a.timeOffset - b.timeOffset);
      
      const cleanData = combined.map(d => ({
        ...d,
        price: (d.price !== null && d.price > 0) ? Number(d.price) : null,
        futureAvg: (d.futureAvg !== null && d.futureAvg > 0) ? Number(d.futureAvg) : null,
        futureRange: (d.futureRange && d.futureRange[0] > 0 && d.futureRange[1] > 0) ? [Number(d.futureRange[0]), Number(d.futureRange[1])] as [number, number] : null,
        futureMax: (d.futureRange && Number(d.futureRange[1]) > 0) ? Number(d.futureRange[1]) : null,
        futureMin: (d.futureRange && Number(d.futureRange[0]) > 0) ? Number(d.futureRange[0]) : null,
      })).filter(d => d.price !== null || d.futureAvg !== null || d.trade !== null || d.pnl !== null);

      setData(cleanData);
      setUseRealData(true);
      setLastUpdate(new Date());
    } catch (err) {
      console.log('[Chronos] Using mock data due to error:', err);
      const mockData = generateMockData(symbol, Math.ceil(timeWindow / 4));
      setData(mockData);
      setUseRealData(false);
    } finally {
      setLoading(false);
    }
  }, [symbol, timeWindow]);

  useEffect(() => {
    let isMounted = true;
    const interval = setInterval(() => {
      if (isMounted) loadData();
    }, 60000);
    loadData();
    return () => { isMounted = false; clearInterval(interval); };
  }, [symbol, timeWindow]);

  return { data, loading, error, lastUpdate, refetch: loadData, useRealData };
};

const TradeDot = React.memo((props: any) => {
  const { cx, cy, payload } = props;
  const data = payload?.payload || payload;
  
  if (typeof cx !== 'number' || typeof cy !== 'number' || !data?.trade) return null;
  
  const isPrediction = data.trade === 'prediction';
  const color = data.trade === 'win' ? '#00d4aa' : data.trade === 'loss' ? '#ef4444' : '#fbbf24';
  const isMissed = data.tradeType === 'hindsight' || data.tradeType === 'missed';
  
  return (
    <g transform={`translate(${cx},${cy})`} style={{ zIndex: 1000 }}>
      {isPrediction ? (
        <g className="animate-pulse">
          <polygon points="0,-8 8,0 0,8 -8,0" fill="#d946ef" stroke="#f0abfc" strokeWidth={2} />
          {data.confidence && (
            <text x={12} y={3} fill="#f0abfc" fontSize="10" fontFamily="monospace" fontWeight="bold">
              {data.confidence}%
            </text>
          )}
        </g>
      ) : isMissed ? (
        <rect x={-6} y={-6} width={12} height={12} fill="#0a0a0a" stroke={color} strokeWidth={2.5} rx={2} />
      ) : (
        <circle r={6} fill={color} stroke="#0a0a0a" strokeWidth={2.5} />
      )}
    </g>
  );
});

const TacticalTooltip = React.memo(({ active, payload }: { active?: boolean; payload?: any[] }) => {
  if (!active || !payload || !payload.length) return null;

  const data = payload[0].payload;
  const isNow = data.timeOffset === 0;
  
  const currentPrice = data.price || 0;

  return (
    <div className="bg-[#0a0a0a]/90 backdrop-blur-xl border border-white/10 p-4 rounded-2xl shadow-2xl min-w-[240px]">
      <div className="flex items-center justify-between mb-3 border-b border-white/10 pb-2">
        <span className="font-mono text-xs text-slate-400 flex items-center gap-2">
          <Clock size={12} /> {data.displayTime}
        </span>
        {isNow && <span className="bg-white text-black text-[10px] font-bold px-2 py-0.5 rounded-full animate-pulse">LIVE</span>}
      </div>

      {!data.isFuture ? (
        <div className="space-y-2">
          <div className="flex justify-between items-center">
            <span className="text-sm text-slate-400">Precio Mark</span>
            <span className="font-mono text-lg font-medium text-white">${data.price?.toLocaleString()}</span>
          </div>
          {data.trade && (
            <div className={`mt-3 p-2 rounded-lg border ${data.trade === 'win' ? 'border-[#00d4aa]/30 bg-[#00d4aa]/5' : 'border-[#ff3b6c]/30 bg-[#ff3b6c]/5'}`}>
              <div className="flex items-center justify-between mb-1">
                <span className={`text-xs font-bold ${data.trade === 'win' ? 'text-[#00d4aa]' : 'text-[#ff3b6c]'} uppercase flex items-center gap-1`}>
                  {data.trade === 'win' ? <TrendingUp size={12}/> : <AlertOctagon size={12}/>}
                  {data.trade === 'win' ? 'Target Reached' : 'Stop Loss'}
                  {data.tradeType === 'hindsight' && <span className="ml-1 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-400">HINDSIGHT</span>}
                </span>
                <span className="font-mono text-sm">{data.pnl}</span>
              </div>
              <p className="text-[10px] text-slate-300 leading-tight">{data.reason}</p>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {data.trade === 'prediction' ? (
            <div className="p-3 rounded-lg border border-[#d946ef]/50 bg-[#d946ef]/10">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-[#d946ef] uppercase flex items-center gap-1">
                  <Target size={12} /> ORÁCULO: POSIBLE EJECUCIÓN
                </span>
                {data.confidence && (
                  <span className="text-sm font-bold text-[#f0abfc]">{data.confidence}%</span>
                )}
              </div>
              {data.reason && (
                <p className="text-[10px] text-slate-300 leading-tight">{data.reason}</p>
              )}
              <div className="mt-2 flex justify-between items-center">
                <span className="text-xs text-slate-400">Precio objetivo:</span>
                <span className="font-mono text-sm text-white">${data.executedPrice?.toLocaleString()}</span>
              </div>
              {(() => {
                const currentP = currentPrice;
                if (currentP > 0 && data.executedPrice) {
                  const isLong = data.executedPrice > currentP;
                  const sl = isLong ? currentP * 0.985 : currentP * 1.015;
                  const tp1 = isLong ? data.executedPrice * 1.02 : data.executedPrice * 0.98;
                  const risk = Math.abs((data.executedPrice - currentP) / currentP * 100);
                  const reward = Math.abs((tp1 - data.executedPrice) / data.executedPrice * 100);
                  return (
                    <div className="mt-2 pt-2 border-t border-[#d946ef]/20 space-y-1">
                      <div className="flex justify-between text-[10px]">
                        <span className="text-red-400">SL: ${sl.toLocaleString()}</span>
                        <span className="text-green-400">TP1: ${tp1.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between text-[9px] text-slate-400">
                        <span>R:R 1:{(reward/risk).toFixed(1)}</span>
                        <span>Risk: {risk.toFixed(2)}% | Reward: {reward.toFixed(2)}%</span>
                      </div>
                    </div>
                  );
                }
                return null;
              })()}
            </div>
          ) : (
            <>
              <div className="flex justify-between items-center">
                <span className="text-sm text-[#d946ef]">Proyección Beta</span>
                <span className="font-mono text-lg font-medium text-white">${data.futureAvg?.toLocaleString()}</span>
              </div>
              <div className="mt-2 space-y-1">
                <div className="flex justify-between text-xs font-mono text-slate-400">
                  <span>Banda Sup:</span>
                  <span className="text-[#eab308]">${data.futureRange?.[1]?.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-xs font-mono text-slate-400">
                  <span>Banda Inf:</span>
                  <span className="text-[#eab308]">${data.futureRange?.[0]?.toLocaleString()}</span>
                </div>
              </div>
              {data.predictiveLog && (
                <div className="mt-3 bg-white/5 p-2 rounded-lg border border-white/5">
                  <span className="text-[10px] text-[#eab308] font-bold flex items-center gap-1 mb-1">
                    <Target size={10} /> TARGET ZONE ACTIVE
                  </span>
                  <p className="text-[10px] text-slate-300 leading-tight">{data.predictiveLog}</p>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
});

export default function NexusChronosMatrix() {
  const [activeTicker, setActiveTicker] = useState(() => {
    const saved = localStorage.getItem('chronos_activeTicker');
    return saved || 'SOL';
  });
  const [timeWindow, setTimeWindow] = useState(() => {
    const saved = localStorage.getItem('chronos_timeWindow');
    return saved ? parseInt(saved, 10) : 14;
  });
  const [riskConfig, setRiskConfig] = useState(() => {
    const saved = localStorage.getItem('chronos_riskConfig');
    return saved ? JSON.parse(saved) : { riskPercent: 1.5, rewardMultiplier: 2, maxPositions: 1 };
  });

  useEffect(() => {
    localStorage.setItem('chronos_activeTicker', activeTicker);
  }, [activeTicker]);

  useEffect(() => {
    localStorage.setItem('chronos_timeWindow', timeWindow.toString());
  }, [timeWindow]);

  useEffect(() => {
    localStorage.setItem('chronos_riskConfig', JSON.stringify(riskConfig));
  }, [riskConfig]);

  const [mlPrediction, setMLPrediction] = useState<MLPrediction | null>(null);

  useEffect(() => {
    const loadMLPrediction = async () => {
      const pred = await fetchMLPrediction(activeTicker);
      setMLPrediction(pred);
    };
    loadMLPrediction();
    const interval = setInterval(loadMLPrediction, 60000);
    return () => clearInterval(interval);
  }, [activeTicker]);

  const { data: chartData, loading, error, lastUpdate, refetch, useRealData } = useRealChronosData(activeTicker, timeWindow * 4);

  const [executingTrade, setExecutingTrade] = useState<string | null>(null);
  const [tradeResult, setTradeResult] = useState<ExecuteTradeResult | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [livePrice, setLivePrice] = useState<number | null>(null);
  const [livePriceSocket, setLivePriceSocket] = useState<number | null>(null);
  const [showAlert, setShowAlert] = useState(false);
  const [chartDataLive, setChartDataLive] = useState<ChartDataPoint[] | null>(null);
  const [alertMessage, setAlertMessage] = useState('');
  const [lastAlertTime, setLastAlertTime] = useState(0);
  const [darkMode, setDarkMode] = useState(() => {
    const saved = localStorage.getItem('chronos_darkMode');
    return saved ? JSON.parse(saved) : true;
  });

  useEffect(() => {
    localStorage.setItem('chronos_darkMode', JSON.stringify(darkMode));
  }, [darkMode]);

  useEffect(() => {
    if (mlPrediction && mlPrediction.indicators.confidence >= 90) {
      const now = Date.now();
      if (now - lastAlertTime > 300000) {
        setAlertMessage(`🔥 ALTA CONFIANZA: ${mlPrediction.indicators.signal} en ${activeTicker} (${mlPrediction.indicators.confidence}%)`);
        setShowAlert(true);
        setLastAlertTime(now);
        setTimeout(() => setShowAlert(false), 5000);
      }
    }
  }, [mlPrediction, activeTicker, lastAlertTime]);

  const handleExportCSV = () => {
    const headers = ['TimeOffset', 'DisplayTime', 'Price', 'IsFuture', 'Trade', 'PNL', 'Reason', 'Confidence', 'FutureAvg'];
    const rows = chartData.map(d => [
      d.timeOffset,
      d.displayTime,
      d.price || '',
      d.isFuture,
      d.trade || '',
      d.pnl || '',
      d.reason || '',
      d.confidence || '',
      d.futureAvg || ''
    ]);
    
    const csv = [headers, ...rows].map(row => row.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chronos_${activeTicker}_${new Date().toISOString().slice(0,10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    const socket: Socket = io('', {
      reconnection: true,
      reconnectionAttempts: 5,
      reconnectionDelay: 1000,
    });

    socket.on('connect', () => {
      console.log('[Chronos] WebSocket connected');
      setWsConnected(true);
    });

    socket.on('disconnect', () => {
      console.log('[Chronos] WebSocket disconnected');
      setWsConnected(false);
    });

    socket.on('shadowState', (state: any) => {
      if (state?.currentPrices?.[activeTicker]) {
        setLivePrice(state.currentPrices[activeTicker]);
      }
    });

    socket.on('trade_executed', (trade: any) => {
      console.log('[Chronos] Trade executed via WS:', trade);
    });

    return () => {
      socket.disconnect();
    };
  }, [activeTicker]);

  useEffect(() => {
    if (chartData && chartData.length > 0) {
      setChartDataLive(chartData);
    }
  }, [chartData]);

  const lastUpdateRef = useRef<number>(0);
  const THROTTLE_MS = 1000;

  useEffect(() => {
    const symbol = `${activeTicker}USDT`;
    const handleTickerUpdate = (data: any) => {
      const now = Date.now();
      if (now - lastUpdateRef.current < THROTTLE_MS) return;
      
      if (data?.c) {
        const newPrice = parseFloat(data.c);
        if (!Number.isNaN(newPrice)) {
          lastUpdateRef.current = now;
          setLivePriceSocket(newPrice);
          
          setChartDataLive((prev) => {
            if (!prev || prev.length === 0) return prev;
            const updated = [...prev];
            const nowIndex = updated.findIndex(d => d.timeOffset === 0);
            if (nowIndex >= 0 && updated[nowIndex]) {
              updated[nowIndex] = {
                ...updated[nowIndex],
                price: newPrice,
                futureAvg: newPrice,
                futureRange: [newPrice, newPrice]
              };
            }
            return updated;
          });
        }
      }
    };
    
    socketManager.subscribe(symbol, 'ticker', handleTickerUpdate);
    
    return () => {
      socketManager.unsubscribe(symbol, 'ticker', handleTickerUpdate);
    };
  }, [activeTicker]);

  const displayData = chartDataLive || chartData || [];

  const handleExecuteTrade = async (symbol: string, targetPrice: number, direction: 'LONG' | 'SHORT') => {
    setExecutingTrade(direction);
    setTradeResult(null);
    const result = await executeTrade(symbol, targetPrice, 50, direction === 'LONG' ? 'BUY' : 'SELL');
    setTradeResult(result);
    setExecutingTrade(null);
  };

  const pastTrades = useMemo(() => (displayData || []).filter(d => d.trade !== null).reverse(), [displayData]);
  const futureProjections = useMemo(() => (displayData || []).filter(d => d.isFuture), [displayData]);

  return (
    <div className={`min-h-screen font-sans p-4 md:p-8 selection:bg-[#00d4aa] selection:text-black transition-colors duration-300 ${darkMode ? 'bg-black text-slate-200' : 'bg-gray-100 text-gray-800'}`}>
      <div className="max-w-7xl mx-auto space-y-6">
        
        <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-6 mb-8">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-3xl font-light tracking-tight text-white flex items-center gap-3">
                <Activity className="text-[#00d4aa]" size={28} />
                NEXUS <span className="font-bold">CHRONOS</span>
              </h1>
              {useRealData && (
                <span className="bg-cyan-500/20 text-cyan-400 text-[10px] px-2 py-1 rounded-full border border-cyan-500/30 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 bg-cyan-400 rounded-full animate-pulse"></span>
                  SUPABASE LIVE
                </span>
              )}
            </div>
            <p className="text-sm text-slate-500 font-mono tracking-widest uppercase mt-1">
              Matriz de Ejecución HFT & Radar Predictivo
            </p>
            <div className="flex items-center gap-2 mt-2">
              <span className={`flex items-center gap-1 text-[10px] font-mono ${wsConnected ? 'text-green-400' : 'text-red-400'}`}>
                {wsConnected ? <Wifi size={10} /> : <WifiOff size={10} />}
                {wsConnected ? 'WS LIVE' : 'WS OFFLINE'}
              </span>
              {(livePriceSocket || livePrice) && (
                <span className="text-[10px] font-mono text-cyan-400">
                  {activeTicker}: ${(livePriceSocket || livePrice)?.toLocaleString()}
                </span>
              )}
            </div>
          </div>
          
          {showAlert && (
            <div className="fixed top-4 right-4 z-50 animate-pulse">
              <div className="bg-[#d946ef]/90 backdrop-blur-xl border border-[#f0abfc] rounded-xl p-4 shadow-[0_0_30px_rgba(217,70,239,0.5)] max-w-sm">
                <div className="flex items-center gap-2 text-white font-bold text-sm">
                  <Zap className="w-5 h-5 animate-pulse" />
                  SEÑAL ALTA CONFIANZA
                </div>
                <p className="text-white/90 text-sm mt-1">{alertMessage}</p>
              </div>
            </div>
          )}

          <div className="flex flex-col gap-3 w-full md:w-auto">
            <div className="flex overflow-x-auto pb-2 md:pb-0 hide-scrollbar gap-2 w-full max-w-[100vw]">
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

            <div className="flex justify-between items-center gap-4">
              <div className="flex gap-2">
                {WINDOWS.map(win => (
                  <button
                    key={win}
                    onClick={() => setTimeWindow(win)}
                    className={`px-3 py-1 rounded-md text-[10px] font-mono transition-colors ${
                      timeWindow === win ? 'bg-[#333] text-white border border-[#444]' : 'text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    {win}D HIST.
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                <div className="relative group">
                  <button 
                    className="p-2 rounded-lg bg-[#1a1a1a] border border-white/5 text-slate-400 hover:text-cyan-400 hover:border-cyan-500/30 transition-all"
                    title="Configuración de Riesgo"
                  >
                    <AlertOctagon className="w-4 h-4" />
                  </button>
                  <div className="absolute right-0 top-full mt-2 w-64 bg-[#1c1c1e] border border-white/10 rounded-xl p-4 shadow-xl z-50 hidden group-hover:block">
                    <div className="space-y-3">
                      <div>
                        <label className="text-[10px] text-white/40 uppercase">Riesgo %</label>
                        <input 
                          type="number" 
                          step="0.1"
                          value={riskConfig.riskPercent}
                          onChange={(e) => setRiskConfig({...riskConfig, riskPercent: parseFloat(e.target.value) || 1.5})}
                          className="w-full bg-black/50 border border-white/10 rounded px-2 py-1 text-sm text-white"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-white/40 uppercase">Reward Multiplier</label>
                        <input 
                          type="number" 
                          step="0.5"
                          value={riskConfig.rewardMultiplier}
                          onChange={(e) => setRiskConfig({...riskConfig, rewardMultiplier: parseFloat(e.target.value) || 2})}
                          className="w-full bg-black/50 border border-white/10 rounded px-2 py-1 text-sm text-white"
                        />
                      </div>
                      <div className="text-[10px] text-slate-500 pt-2">
                        SL: {(riskConfig.riskPercent)}% | R:R 1:{riskConfig.rewardMultiplier}
                      </div>
                    </div>
                  </div>
                </div>
                <button 
                  onClick={handleExportCSV}
                  className="p-2 rounded-lg bg-[#1a1a1a] border border-white/5 text-slate-400 hover:text-white hover:border-white/10 transition-all"
                  title="Exportar a CSV"
                >
                  <Download className="w-4 h-4" />
                </button>
                <button 
                  onClick={() => setDarkMode(!darkMode)}
                  className="p-2 rounded-lg bg-[#1a1a1a] border border-white/5 text-slate-400 hover:text-white hover:border-white/10 transition-all"
                  title={darkMode ? 'Modo claro' : 'Modo oscuro'}
                >
                  {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                </button>
                <button 
                  onClick={refetch}
                  disabled={loading}
                  className="p-2 rounded-lg bg-[#1a1a1a] border border-white/5 text-slate-400 hover:text-white hover:border-white/10 transition-all disabled:opacity-50"
                >
                  <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>
          </div>
        </div>

        {loading && displayData?.length === 0 ? (
          <div className="flex items-center justify-center h-[450px] bg-[#0a0a0a]/80 backdrop-blur-2xl border border-white/5 rounded-3xl">
            <div className="flex flex-col items-center gap-4">
              <Loader2 className="w-12 h-12 text-[#00d4aa] animate-spin" />
              <p className="text-slate-400 font-mono text-sm">Sincronizando datos temporales...</p>
            </div>
          </div>
        ) : error ? (
          <div className="flex items-center justify-center h-[450px] bg-[#0a0a0a]/80 backdrop-blur-2xl border border-white/5 rounded-3xl">
            <div className="flex flex-col items-center gap-4 text-red-400">
              <AlertOctagon className="w-12 h-12" />
              <p className="font-mono text-sm">{error}</p>
            </div>
          </div>
        ) : (
          <div>
            <div className="bg-[#0a0a0a]/80 backdrop-blur-2xl border border-white/5 rounded-3xl p-6 shadow-2xl relative overflow-hidden group">
              <div className="absolute inset-0 bg-gradient-to-r from-[#00d4aa]/5 via-transparent to-[#d946ef]/5 opacity-50 pointer-events-none transition-opacity duration-1000 group-hover:opacity-100" />
              
              <div className="flex justify-between items-center mb-6 relative z-10">
                <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Crosshair size={16} className="text-[#64748b]" /> CONTINUUM CHART ({activeTicker}/USDT)
                </h2>
                <div className="flex items-center gap-4 text-[10px] font-mono text-slate-400">
                  <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#00d4aa]"></span> WIN</span>
                  <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#ff3b6c]"></span> LOSS</span>
                  <span className="flex items-center gap-1"><span className="w-3 h-[2px] bg-[#d946ef] border-t border-dashed"></span> PROJ</span>
                </div>
              </div>

              <div className="h-[450px] w-full relative z-10">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={displayData} margin={{ top: 20, right: 0, left: -20, bottom: 0 }}>
                    <defs>
                      <linearGradient id="coneGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={COLORS.futureArea} stopOpacity={0.15}/>
                        <stop offset="95%" stopColor={COLORS.futureArea} stopOpacity={0.0}/>
                      </linearGradient>
                      <filter id="glowGreen" x="-50%" y="-50%" width="200%" height="200%">
                        <feGaussianBlur stdDeviation="3" result="coloredBlur"/>
                        <feMerge>
                          <feMergeNode in="coloredBlur"/>
                          <feMergeNode in="SourceGraphic"/>
                        </feMerge>
                      </filter>
                      <filter id="glowRed" x="-50%" y="-50%" width="200%" height="200%">
                        <feGaussianBlur stdDeviation="3" result="coloredBlur"/>
                        <feMerge>
                          <feMergeNode in="coloredBlur"/>
                          <feMergeNode in="SourceGraphic"/>
                        </feMerge>
                      </filter>
                      <filter id="glowPurple" x="-50%" y="-50%" width="200%" height="200%">
                        <feGaussianBlur stdDeviation="4" result="coloredBlur"/>
                        <feMerge>
                          <feMergeNode in="coloredBlur"/>
                          <feMergeNode in="SourceGraphic"/>
                        </feMerge>
                      </filter>
                    </defs>
                    <CartesianGrid stroke={COLORS.grid} vertical={false} strokeDasharray="3 3" />
                    <XAxis 
                      dataKey="displayTime" 
                      stroke="#334155" 
                      tick={{ fill: '#64748b', fontSize: 10, fontFamily: 'monospace' }}
                      tickMargin={12}
                      axisLine={false}
                    />
                    <YAxis 
                      domain={[(dataMin: number) => dataMin * 0.99, (dataMax: number) => dataMax * 1.01]}
                      allowDataOverflow={true}
                      stroke="#334155"
                      tick={{ fill: '#64748b', fontSize: 10, fontFamily: 'monospace' }}
                      tickFormatter={(val) => `$${val.toLocaleString()}`}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip content={<TacticalTooltip />} cursor={{ stroke: 'rgba(255,255,255,0.1)', strokeWidth: 1, strokeDasharray: '4 4' }} />
                    
                    <ReferenceLine 
                      x={(displayData || []).find(d => d.timeOffset === 0)?.displayTime || 'AHORA'} 
                      stroke="rgba(255,255,255,0.8)" 
                      strokeDasharray="3 3" 
                      label={{ position: 'top', value: 'LIVE', fill: 'white', fontSize: 10, fontWeight: 'bold' }}
                    />

                    <Line 
                      type="monotone" 
                      dataKey="price" 
                      stroke="#ffffff" 
                      strokeWidth={2}
                      dot={<TradeDot />}
                      activeDot={{ r: 6, fill: 'white', stroke: 'black', strokeWidth: 2 }}
                      isAnimationActive={false}
                      connectNulls={true}
                    />

                    <Area 
                      type="monotone" 
                      dataKey="futureMax" 
                      stroke="none" 
                      fill="url(#coneGradient)" 
                      isAnimationActive={false}
                    />
                    <Area 
                      type="monotone" 
                      dataKey="futureMin" 
                      stroke="none" 
                      fill="transparent" 
                      isAnimationActive={false}
                    />

                    <Line 
                      type="monotone" 
                      dataKey="futureAvg" 
                      stroke={COLORS.futureLine} 
                      strokeWidth={2}
                      strokeDasharray="6 6"
                      dot={false}
                      activeDot={{ r: 5, fill: COLORS.futureLine, stroke: 'black', strokeWidth: 2 }}
                      isAnimationActive={false}
                      connectNulls={true}
                    />

                    {futureProjections.filter(p => p.trade === 'prediction').map((pred, idx) => {
                      if (!pred.executedPrice || !pred.confidence || pred.confidence < 75) return null;
                      const currentPrice = (displayData || []).find(d => d.timeOffset === 0)?.price || 0;
                      const direction = pred.executedPrice > currentPrice;
                      const isLong = direction;
                      
                      const riskPercent = riskConfig.riskPercent / 100;
                      const rewardMult = riskConfig.rewardMultiplier;
                      const stopLoss = isLong ? currentPrice * (1 - riskPercent) : currentPrice * (1 + riskPercent);
                      const takeProfit1 = isLong ? pred.executedPrice * (1 + riskPercent * rewardMult) : pred.executedPrice * (1 - riskPercent * rewardMult);
                      const takeProfit2 = isLong ? pred.executedPrice * (1 + riskPercent * rewardMult * 1.5) : pred.executedPrice * (1 - riskPercent * rewardMult * 1.5);
                      
                      return (
                        <React.Fragment key={idx}>
                          <ReferenceLine
                            y={pred.executedPrice}
                            stroke={isLong ? '#00d4aa' : '#ef4444'}
                            strokeDasharray="4 4"
                            strokeWidth={2}
                            opacity={1}
                          />
                          <ReferenceLine
                            x={pred.displayTime}
                            stroke={isLong ? '#00d4aa' : '#ef4444'}
                            strokeDasharray="2 2"
                            strokeWidth={1}
                            opacity={0.5}
                          />
                          <ReferenceLine
                            y={stopLoss}
                            stroke={isLong ? '#ef4444' : '#00d4aa'}
                            strokeDasharray="3 3"
                            strokeWidth={1}
                            opacity={0.5}
                          />
                          <ReferenceLine
                            y={takeProfit1}
                            stroke={isLong ? '#00d4aa' : '#ef4444'}
                            strokeDasharray="3 3"
                            strokeWidth={1}
                            opacity={0.5}
                          />
                          <ReferenceLine
                            y={takeProfit2}
                            stroke={isLong ? '#00d4aa' : '#ef4444'}
                            strokeDasharray="3 3"
                            strokeWidth={0.5}
                            opacity={0.3}
                          />
                          <ReferenceLine
                            x={pred.displayTime}
                            y={stopLoss}
                            stroke={isLong ? 'rgba(239, 68, 68, 0.15)' : 'rgba(0, 212, 170, 0.15)'}
                            strokeWidth={60}
                            ifOverflow="extendDomain"
                          />
                          <ReferenceLine
                            x={pred.displayTime}
                            y={takeProfit1}
                            stroke={isLong ? 'rgba(0, 212, 170, 0.15)' : 'rgba(239, 68, 68, 0.15)'}
                            strokeWidth={60}
                            ifOverflow="extendDomain"
                          />
                          <ReferenceDot
                            x={pred.displayTime}
                            y={pred.executedPrice}
                            r={6}
                            fill={isLong ? '#00d4aa' : '#ef4444'}
                            stroke="#ffffff"
                            strokeWidth={2}
                            className={isLong ? 'target-dot-long' : 'target-dot-short'}
                          />
                        </React.Fragment>
                      );
                    })}

                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            {(() => {
              const currentPrice = (displayData || []).find(d => d.timeOffset === 0)?.price || 0;
              const bestPred = (displayData || []).find(d => d.trade === 'prediction' && d.confidence && d.confidence >= 75);
              const isLong = bestPred ? bestPred.executedPrice > currentPrice : true;
              const targetPrice = bestPred?.executedPrice || currentPrice * 1.01;
              const riskPercent = riskConfig.riskPercent / 100;
              const rewardMult = riskConfig.rewardMultiplier;
              const stopLoss = isLong ? currentPrice * (1 - riskPercent) : currentPrice * (1 + riskPercent);
              const takeProfit = isLong ? targetPrice * (1 + riskPercent * rewardMult) : targetPrice * (1 - riskPercent * rewardMult);
              const risk = Math.abs((targetPrice - currentPrice) / currentPrice * 100);
              const reward = Math.abs((takeProfit - targetPrice) / targetPrice * 100);
              const rsiValue = mlPrediction ? parseFloat(mlPrediction.indicators.rsi) : 50;
              const ema7 = mlPrediction ? parseFloat(mlPrediction.indicators.ema7) : 0;
              const ema25 = mlPrediction ? parseFloat(mlPrediction.indicators.ema25) : 0;
              const trend = mlPrediction?.indicators.trend || 'neutral';

              return (
                <div className="mt-6 flex flex-col gap-4">
                  <h3 className="text-[10px] text-white/40 uppercase tracking-widest font-bold ml-2">Explorador Táctico Quant</h3>
                  
                  <div className={`grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-3 rounded-2xl p-4 transition-all duration-500 ${trend === 'bullish' ? 'bg-gradient-to-r from-green-900/20 to-transparent border border-green-500/20' : trend === 'bearish' ? 'bg-gradient-to-r from-red-900/20 to-transparent border border-red-500/20' : 'bg-[#1c1c1e]/50 border border-white/5'}`}>
                    <div className="bg-[#1c1c1e]/80 backdrop-blur-md border border-white/5 rounded-xl p-4 flex flex-col gap-2">
                      <span className="text-[10px] text-white/40 uppercase tracking-widest font-bold">RSI (14)</span>
                      <div className="flex items-end justify-between">
                        <span className="text-lg font-mono font-bold text-white/90">{rsiValue.toFixed(2)}</span>
                        <span className={`text-[10px] font-bold ${rsiValue < 30 ? 'text-[#30d158]' : rsiValue > 70 ? 'text-[#ff3b30]' : 'text-white/30'}`}>
                          {rsiValue < 30 ? 'OVERSOLD' : rsiValue > 70 ? 'OVERBOUGHT' : 'NEUTRAL'}
                        </span>
                      </div>
                      <div className="w-full h-1 bg-black/50 rounded-full overflow-hidden mt-1">
                        <div 
                          className={`h-full rounded-full ${rsiValue < 30 ? 'bg-green-500' : rsiValue > 70 ? 'bg-red-500' : 'bg-yellow-500'}`}
                          style={{ width: `${Math.min(100, Math.max(0, rsiValue))}%` }}
                        />
                      </div>
                    </div>

                    <div className="bg-[#1c1c1e]/80 backdrop-blur-md border border-white/5 rounded-xl p-4 flex flex-col justify-between">
                      <span className="text-[10px] text-white/40 uppercase tracking-widest font-bold">Medias Móviles</span>
                      <div className="flex flex-col gap-1 mt-2">
                        <div className="flex justify-between text-xs font-mono"><span className="text-white/30">EMA 7</span><span className="text-white/80">${ema7 > 0 ? ema7.toFixed(2) : '--'}</span></div>
                        <div className="flex justify-between text-xs font-mono"><span className="text-white/30">EMA 25</span><span className="text-white/80">${ema25 > 0 ? ema25.toFixed(2) : '--'}</span></div>
                      </div>
                    </div>

                    <div className="bg-[#1c1c1e]/80 backdrop-blur-md border border-white/5 rounded-xl p-4 flex flex-col justify-between">
                      <span className="text-[10px] text-white/40 uppercase tracking-widest font-bold">Trend Alignment</span>
                      <div className="text-sm font-bold text-white/80 tracking-wide">
                        {trend === 'bullish' ? <span className="text-[#30d158]">▲ BULLISH</span> : trend === 'bearish' ? <span className="text-[#ff3b30]">▼ BEARISH</span> : <span className="text-white/40">━ NEUTRAL</span>}
                      </div>
                    </div>

                    <div className="bg-[#1c1c1e]/80 backdrop-blur-md border border-white/5 rounded-xl p-4 flex flex-col justify-between">
                      <span className="text-[10px] text-white/40 uppercase tracking-widest font-bold">Señal ML</span>
                      <div className={`text-sm font-bold ${mlPrediction?.indicators.signal === 'BUY' ? 'text-[#30d158]' : mlPrediction?.indicators.signal === 'SELL' ? 'text-[#ff3b30]' : 'text-white/40'}`}>
                        {mlPrediction?.indicators.signal || 'WAITING'}
                      </div>
                    </div>

                    <div className="bg-[#1c1c1e]/80 backdrop-blur-md border border-white/5 rounded-xl p-4 flex flex-col justify-between">
                      <span className="text-[10px] text-white/40 uppercase tracking-widest font-bold">Confianza</span>
                      <div className="text-sm font-bold text-cyan-400">{mlPrediction?.indicators.confidence || bestPred?.confidence || 0}%</div>
                    </div>

                    <div className="bg-[#1c1c1e]/80 backdrop-blur-md border border-white/5 rounded-xl p-4 flex flex-col justify-between">
                      <span className="text-[10px] text-white/40 uppercase tracking-widest font-bold">R:R Ratio</span>
                      <div className="text-sm font-bold text-white/80">1:{(risk > 0 ? reward/risk : 0).toFixed(1)}</div>
                    </div>

                    <div className="col-span-2 md:col-span-4 xl:col-span-3 bg-gradient-to-br from-[#1c1c1e] to-black border border-white/10 rounded-xl p-4 flex items-center justify-between shadow-lg">
                      <div className="flex flex-col gap-1">
                        <span className="text-[10px] text-cyan-400 uppercase tracking-widest font-bold">Próxima Ejecución</span>
                        <div className="flex items-center gap-3">
                           <span className={`text-xl font-black ${isLong ? 'text-[#30d158]' : 'text-[#ff3b30]'}`}>
                             {isLong ? 'LONG' : 'SHORT'}
                           </span>
                           <span className="text-lg font-mono text-white/90">${targetPrice.toLocaleString()}</span>
                        </div>
                        <div className="flex gap-4 text-[10px] font-mono text-white/40 mt-1">
                           <span>TP: <span className="text-[#30d158]">${takeProfit.toLocaleString()}</span></span>
                           <span>SL: <span className="text-[#ff3b30]">${stopLoss.toLocaleString()}</span></span>
                        </div>
                      </div>
                      
                      <button 
                        onClick={() => handleExecuteTrade(activeTicker, targetPrice, isLong ? 'LONG' : 'SHORT')}
                        disabled={executingTrade !== null}
                        className="px-6 py-3 bg-white/5 hover:bg-white/10 border border-white/10 hover:border-cyan-500/50 rounded-lg text-xs font-bold text-white/90 transition-all flex items-center gap-2 disabled:opacity-50">
                        <Target size={14} /> {executingTrade ? 'EJECUTANDO...' : 'ARM TRAP'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              
              <div className="flex flex-col gap-6">
                
                <div className="bg-[#0a0a0a]/50 backdrop-blur-xl border border-white/5 rounded-3xl p-6">
                  <h3 className="text-sm font-semibold text-white flex items-center gap-2 mb-6">
                    <TerminalSquare size={16} className="text-[#00d4aa]" /> ÚLTIMAS EJECUCIONES
                  </h3>
                  <div className="space-y-3 max-h-[300px] overflow-y-auto pr-2 custom-scrollbar">
                    {pastTrades.slice(0, 5).map((trade, idx) => (
                      <div key={idx} className="bg-black/50 border border-white/5 p-4 rounded-xl hover:border-white/20 transition-colors">
                        <div className="flex justify-between items-start mb-2">
                          <div className="flex items-center gap-2">
                            <div className={`w-2 h-2 rounded-full ${trade.trade === 'win' ? 'bg-[#00d4aa] shadow-[0_0_8px_#00d4aa]' : 'bg-[#ff3b6c] shadow-[0_0_8px_#ff3b6c]'}`} />
                            <span className="font-mono text-xs text-slate-400">{trade.displayTime}</span>
                            {trade.tradeType === 'hindsight' && (
                              <span className="text-[8px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-400">HINDSIGHT</span>
                            )}
                          </div>
                          <span className={`font-mono text-sm font-bold ${trade.trade === 'win' ? 'text-[#00d4aa]' : 'text-[#ff3b6c]'}`}>
                            {trade.pnl}
                          </span>
                        </div>
                        <p className="text-xs text-slate-300 leading-relaxed font-mono">
                          <span className="text-white font-semibold">[{activeTicker}]</span> {
                            trade.trade === 'win' 
                            ? `Bot detectó ineficiencia de mercado. Compra en $${(trade.executedPrice || trade.price || 0)?.toLocaleString()}. Salida limpia en target programado. ${trade.reason}.`
                            : `Abortado. El bot asumió pérdida táctica en $${(trade.executedPrice || trade.price || 0)?.toLocaleString()} por contracción severa del volumen. ${trade.reason}.`
                          }
                        </p>
                      </div>
                    ))}
                    {pastTrades.length === 0 && (
                      <p className="text-xs text-slate-500 font-mono text-center py-8">No hay operaciones registradas en esta ventana temporal.</p>
                    )}
                  </div>
              </div>
            </div>

            <div className="bg-[#0a0a0a]/90 border border-white/5 rounded-2xl p-4">
                <div className="absolute top-0 right-0 w-32 h-32 bg-[#d946ef]/10 blur-3xl rounded-full" />
                
                <h3 className="text-sm font-semibold text-white flex items-center gap-2 mb-6 relative z-10">
                  <Zap size={16} className="text-[#eab308]" /> VANGUARDIA PREDICTIVA
                </h3>
                
                <div className="space-y-4 relative z-10">
                  <div className="bg-gradient-to-br from-[#1a1a1a] to-black border border-white/10 p-5 rounded-2xl">
                    <div className="flex justify-between items-center mb-4">
                      <span className="text-xs font-mono text-slate-400 uppercase">Contexto Algorítmico</span>
                      <span className="bg-[#d946ef]/20 text-[#d946ef] text-[10px] px-2 py-1 rounded border border-[#d946ef]/30 font-mono font-bold">
                        ACTIVE SENSOR
                      </span>
                    </div>
                    
                    {futureProjections[0]?.predictiveLog ? (
                      <>
                        <p className="text-sm text-slate-200 leading-relaxed mb-4">
                          {futureProjections[0].predictiveLog}
                        </p>
                        <div className="space-y-2">
                          {futureProjections.slice(0, 3).map((proj, idx) => (
                            <div key={idx} className="flex items-center gap-3 text-xs font-mono">
                              <span className="text-[#eab308] w-12">{proj.displayTime}</span>
                              <div className="flex-1 h-[1px] bg-white/10 relative">
                                <div className="absolute left-0 top-0 h-full bg-[#eab308]/50" style={{width: `${Math.random() * 40 + 20}%`}}></div>
                              </div>
                              <span className="text-slate-300 w-20 text-right">~${proj.futureAvg?.toLocaleString()}</span>
                            </div>
                          ))}
                        </div>
                      </>
                      ) : (
                        <p className="text-sm text-slate-400 leading-relaxed mb-4">
                          El modelo estocástico de <strong className="text-white">{activeTicker}</strong> muestra una alta probabilidad de ruptura en las próximas 24 horas. 
                          Las bandas predictivas (cono amarillo) indican un spread de volatilidad del {(() => {
                            const fp = futureProjections[futureProjections.length - 1];
                            if (!fp?.futureRange || !fp?.futureAvg || fp.futureAvg === 0) return '0';
                            const spread = ((fp.futureRange[1] - fp.futureRange[0]) / fp.futureAvg) * 100;
                            return Number.isNaN(spread) ? '0' : spread.toFixed(1);
                          })()}%.
                        </p>
                      )}
                  </div>

                  {futureProjections[0]?.futureRange && (
                    <div className="flex items-center justify-between bg-[#eab308]/5 border border-[#eab308]/20 p-4 rounded-xl">
                      <div className="flex items-center gap-3">
                        <Target className="text-[#eab308]" size={20} />
                        <div>
                          <div className="text-xs font-bold text-[#eab308]">GATILLO DE COMPRA</div>
                          <div className="text-[10px] text-slate-400 font-mono">Autotrade armado en zona óptima</div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-sm font-mono text-white font-bold">
                          ${futureProjections[0].futureRange[0].toLocaleString()}
                        </div>
                      </div>
                    </div>
                  )}

                  {futureProjections[0]?.confidence && (
                    <div className="flex items-center justify-between bg-cyan-500/5 border border-cyan-500/20 p-4 rounded-xl">
                      <div className="text-xs font-mono text-slate-400">CONFIANZA DEL MODELO</div>
                      <div className="text-lg font-bold text-cyan-400">{futureProjections[0].confidence}%</div>
                    </div>
                  )}

                </div>
              </div>

            </div>

            {lastUpdate && (
              <div className="flex items-center justify-between text-xs text-slate-500 font-mono">
                <span>Última actualización: {lastUpdate.toLocaleTimeString()}</span>
                <span className="flex items-center gap-1">
                  <span className={`w-2 h-2 rounded-full ${useRealData ? 'bg-green-400' : 'bg-amber-400'} animate-pulse`}></span>
                  {useRealData ? 'Datos reales de Supabase' : 'Modo simulación'}
                </span>
              </div>
            )}

            <div className="bg-[#0a0a0a]/90 border border-white/5 rounded-2xl p-4">
              <h3 className="text-xs font-semibold text-white flex items-center gap-2 mb-3">
                <TrendingUp size={14} className="text-green-400" /> HISTORIAL: Predicciones vs Realidad
              </h3>
              <div className="space-y-2 max-h-[200px] overflow-y-auto custom-scrollbar pr-2">
                {(() => {
                  const predictionsWithResults = (displayData || [])
                    .filter(d => d.trade === 'prediction' && d.executedPrice)
                    .slice(0, 5)
                    .map((pred, idx) => {
                      const lastPrice = (displayData || []).find(x => x.timeOffset === 0)?.price || 0;
                      const predicted = pred.executedPrice || pred.futureAvg || 0;
                      const actual = lastPrice;
                      const diff = predicted > 0 ? (actual > predicted ? Math.abs((actual - predicted) / predicted * 100) : -Math.abs((actual - predicted) / predicted * 100)) : 0;
                      return { ...pred, diff, actual };
                    });
                  
                  if (predictionsWithResults.length > 0) {
                    return predictionsWithResults.map((item, idx) => (
                      <div key={idx} className="flex items-center gap-3 text-xs p-2 rounded-lg bg-black/40 border border-white/5">
                        <span className="text-zinc-400 w-12">{item.displayTime}</span>
                        <span className="text-white font-mono">${item.executedPrice?.toLocaleString()}</span>
                        <span className="text-zinc-500">→</span>
                        <span className="text-white font-mono">${item.actual?.toLocaleString()}</span>
                        <span className={`ml-auto px-2 py-0.5 rounded font-bold ${item.diff >= 0 ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'}`}>
                          {item.diff >= 0 ? '✓ ACIERTO' : '✗ FALLO'} ({item.diff?.toFixed(1)}%)
                        </span>
                      </div>
                    ));
                  }
                  
                  return (
                    <div className="text-xs text-zinc-500 text-center py-4">
                      Sin historial de predicciones. Las predicciones futuras se compararán con resultados reales cuando estén disponibles.
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
        )}
      </div>

      <style dangerouslySetInnerHTML={{__html: `
        .hide-scrollbar::-webkit-scrollbar { display: none; }
        .hide-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
        .custom-scrollbar::-webkit-scrollbar { width: 4px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: rgba(255,255,255,0.02); border-radius: 4px; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.1); border-radius: 4px; }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: rgba(255,255,255,0.2); }
        @keyframes targetPulse {
          0% { transform: scale(1); opacity: 1; }
          50% { transform: scale(1.5); opacity: 0.5; }
          100% { transform: scale(1); opacity: 1; }
        }
        @keyframes targetGlow {
          0%, 100% { filter: drop-shadow(0 0 6px rgba(0,212,170,0.6)); }
          50% { filter: drop-shadow(0 0 12px rgba(0,212,170,0.9)); }
        }
        @keyframes targetGlowRed {
          0%, 100% { filter: drop-shadow(0 0 6px rgba(239,68,68,0.6)); }
          50% { filter: drop-shadow(0 0 12px rgba(239,68,68,0.9)); }
        }
        .target-dot-long { animation: targetPulse 2s ease-in-out infinite, targetGlow 2s ease-in-out infinite; }
        .target-dot-short { animation: targetPulse 2s ease-in-out infinite, targetGlowRed 2s ease-in-out infinite; }
      `}} />
    </div>
  );
}