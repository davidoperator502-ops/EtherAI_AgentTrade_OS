import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Activity, TrendingUp, BarChart3, List, Briefcase, Settings, DollarSign, Radio, ShieldCheck, Clock, Zap, AlertTriangle, Play, RefreshCw, Target, Sparkles, ArrowUpRight, ArrowDownRight, Layers, Crosshair } from 'lucide-react';
import { Line, Bar } from 'react-chartjs-2';
import { Chart, CategoryScale, LinearScale, PointElement, LineElement, Tooltip, BarElement } from 'chart.js';
import io, { Socket } from 'socket.io-client';
import SniperScopeView from './SniperScopeView';
import { toast } from 'sonner';

Chart.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, BarElement);

const getApiBase = () => import.meta.env.VITE_API_URL || 'http://158.180.47.254:3001';

interface PredictionData {
  symbol: string;
  direction: 'BUY' | 'SELL';
  confidence: number;
  estimatedTime: string;
  targetPrice: number;
  reason: string;
  regime: string;
  targetDate?: number;
}

interface UpcomingTrade extends PredictionData {
  id: string;
  timeLeft: string;
  isImminent: boolean;
}

interface ShadowState {
  equity: number;
  unrealizedPnl: number;
  balance: number;
  openTrades: Array<{
    id: string;
    symbol: string;
    type: 'LONG' | 'SHORT';
    entryPrice: number;
    currentPrice: number;
    size: number;
    pnl: number;
    leverage: number;
    sl: number | null;
    tp: number | null;
  }>;
  history?: Array<any>;
  prices: Record<string, number>;
  totalRealizedPnl: number;
  timestamp: number;
}

const MAX_EQUITY_POINTS = 120;

function CircularEquityBuffer(maxSize: number) {
  const buffer: Array<{ time: string; equity: number } | undefined> = new Array(maxSize);
  let head = 0;
  let count = 0;

  return {
    push(item: { time: string; equity: number }) {
      buffer[head] = item;
      head = (head + 1) % maxSize;
      if (count < maxSize) count++;
    },
    toArray(): Array<{ time: string; equity: number }> {
      const result: Array<{ time: string; equity: number }> = [];
      const start = count < maxSize ? 0 : head;
      for (let i = 0; i < count; i++) {
        const idx = (start + i) % maxSize;
        if (buffer[idx]) result.push(buffer[idx]!);
      }
      return result;
    }
  };
}

function EquityChart({ equityData }: { equityData: Array<{ time: string; equity: number }> }) {
  const chartConfig = {
    labels: equityData.map(p => p.time),
    datasets: [{
      label: 'Equity',
      data: equityData.map(p => p.equity),
      borderColor: '#00d4aa',
      backgroundColor: (context: any) => {
        const chart = context.chart;
        const {ctx, chartArea} = chart;
        if (!chartArea) return 'rgba(0, 212, 170, 0.05)';
        const gradient = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
        gradient.addColorStop(0, 'rgba(0, 212, 170, 0.2)');
        gradient.addColorStop(1, 'rgba(0, 212, 170, 0)');
        return gradient;
      },
      tension: 0.4,
      pointRadius: 0,
      borderWidth: 2,
      fill: true
    }]
  };

  return (
    <Line 
      data={chartConfig} 
      options={{ 
        responsive: true, 
        maintainAspectRatio: false, 
        animation: false,
        plugins: { legend: { display: false } },
        scales: { 
          y: { 
            grid: { color: 'rgba(255,255,255,0.03)' }, 
            ticks: { color: '#666', font: { size: 9 } } 
          }, 
          x: { 
            grid: { display: false }, 
            ticks: { display: false } 
          } 
        } 
      }} 
    />
  );
}

function TradesHistoryChart({ trades }: { trades: Array<{ id: string; symbol: string; pnl?: number; realizedPnl?: number; exitTime?: string; time?: number }> }) {
  const pnlData = trades.map(t => t.pnl || t.realizedPnl || 0);
  const labels = trades.map(t => {
    const time = t.exitTime || t.time;
    return time ? new Date(time).toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' }) : '---';
  });

  const chartConfig = {
    labels,
    datasets: [{
      label: 'PnL',
      data: pnlData,
      backgroundColor: pnlData.map(p => p >= 0 ? 'rgba(0, 212, 170, 0.6)' : 'rgba(255, 59, 108, 0.6)'),
      borderRadius: 2,
      barThickness: 8
    }]
  };

  return (
    <Bar 
      data={chartConfig} 
      options={{ 
        responsive: true, 
        maintainAspectRatio: false, 
        animation: false,
        plugins: { legend: { display: false } },
        scales: { 
          y: { 
            grid: { color: 'rgba(255,255,255,0.03)' }, 
            ticks: { color: '#666', font: { size: 9 } } 
          }, 
          x: { 
            grid: { display: false }, 
            ticks: { display: false } 
          } 
        } 
      }} 
    />
  );
}

function useShadowState() {
  const [shadowState, setShadowState] = useState<ShadowState | null>(null);
  const equityBufferRef = useRef(CircularEquityBuffer(MAX_EQUITY_POINTS));
  const lastUpdateRef = useRef<number>(0);
  const socketRef = useRef<ReturnType<typeof io> | null>(null);

  useEffect(() => {
    if (socketRef.current) {
      return;
    }
    
    const socket = io(getApiBase(), {
      reconnectionAttempts: Infinity,
      reconnectionDelay: 2000,
      reconnectionDelayMax: 10000,
      transports: ['polling']
    });
    socketRef.current = socket;
    
    socket.on('shadowState', (data: ShadowState) => {
      const now = Date.now();
      if (now - lastUpdateRef.current < 1000) return;
      lastUpdateRef.current = now;
      
      let correctedData = { ...data };
      
      const BASE_CAPITAL = 1000;
      const totalRealizedPnl = correctedData.totalRealizedPnl || 0;
      const baseEquity = BASE_CAPITAL + totalRealizedPnl;
      const unrealizedPnl = correctedData.openTrades?.reduce((sum: number, pos: any) => sum + (pos.pnl || pos.unrealizedPnl || 0), 0) || 0;
      
      correctedData.equity = baseEquity + unrealizedPnl;
      correctedData.balance = baseEquity;
      correctedData.unrealizedPnl = unrealizedPnl;
      
      if (correctedData.equity) {
        equityBufferRef.current.push({
          time: new Date().toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' }),
          equity: correctedData.equity
        });
      }
      setShadowState(correctedData);
    });

    socket.on('omni_state_update', (data: { positions: any[]; balance: number; realizedPnl: number }) => {
      setShadowState(prev => {
        const BASE_CAPITAL = 1000;
        const totalRealizedPnl = data.realizedPnl || 0;
        const unrealizedPnl = data.positions?.reduce((sum, p) => sum + (p.unrealizedPnl || 0), 0) || 0;
        const baseEquity = BASE_CAPITAL + totalRealizedPnl;
        
        return {
          ...prev!,
          openTrades: data.positions?.map(p => ({
            id: p.id,
            symbol: p.symbol,
            type: p.side === 'buy' || p.side === 'LONG' ? 'LONG' : 'SHORT',
            entryPrice: p.entryPrice,
            currentPrice: p.currentPrice,
            size: p.size,
            pnl: p.unrealizedPnl || 0,
            leverage: 10,
            sl: p.slPrice || null,
            tp: p.tpPrice || null
          })) || [],
          balance: baseEquity,
          equity: baseEquity + unrealizedPnl,
          unrealizedPnl: unrealizedPnl,
          totalRealizedPnl: totalRealizedPnl
        };
      });
    });
    
    return () => {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
    };
  }, []);

  const closeTrade = (tradeId: string) => {
    const adminKey = localStorage.getItem('adminKey') || '0000';
    fetch(`${getApiBase()}/api/shadow/close`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
      body: JSON.stringify({ tradeId })
    });
  };

  return { shadowState, closeTrade, equityBuffer: equityBufferRef.current };
}

const calculateTimeLeft = (targetDate: number): string => {
  const difference = targetDate - new Date().getTime();
  if (difference <= 0) return "00:00:00";
  
  const h = Math.floor((difference / (1000 * 60 * 60)) % 24).toString().padStart(2, '0');
  const m = Math.floor((difference / 1000 / 60) % 60).toString().padStart(2, '0');
  const s = Math.floor((difference / 1000) % 60).toString().padStart(2, '0');
  
  return `${h}:${m}:${s}`;
};

const parseEstimatedTime = (eta: string): number => {
  const now = Date.now();
  
  const hourMatch = eta.match(/(\d+)h/);
  if (hourMatch) {
    return now + parseInt(hourMatch[1]) * 60 * 60 * 1000;
  }
  
  const minuteMatch = eta.match(/(\d+)m/);
  if (minuteMatch) {
    return now + parseInt(minuteMatch[1]) * 60 * 1000;
  }
  
  const timestamp = Date.parse(eta);
  if (!isNaN(timestamp)) {
    return timestamp;
  }
  
  return now + 4 * 60 * 60 * 1000;
};

const SYMBOLS = ['BTC', 'ETH', 'BNB', 'SOL'];

type TabType = 'quantum_logs' | 'shadow_positions' | 'operations' | 'countdown';

export const StreamHUDView = () => {
  const [activeTab, setActiveTab] = useState<TabType>('countdown');
  const [selectedSymbol, setSelectedSymbol] = useState('BTC');
  const [price, setPrice] = useState<number>(0);
  const [prevPrice, setPrevPrice] = useState<number>(0);
  const [logs, setLogs] = useState<{ time: string; message: string; type: string }[]>([]);
  const [sessionPnL, setSessionPnL] = useState<number>(0);
  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const [scoutStatus, setScoutStatus] = useState<'connecting' | 'active' | 'inactive'>('inactive');
  const [operatorStatus, setOperatorStatus] = useState<'connecting' | 'active' | 'inactive'>('inactive');
  const [tickerData, setTickerData] = useState<any>(null);
  const [positions, setPositions] = useState<any[]>([]);
  const [balance, setBalance] = useState<any>(null);
  const [health, setHealth] = useState<any>(null);
  const [autoPilotStatus, setAutoPilotStatus] = useState<any>(null);
  const [klines, setKlines] = useState<any[]>([]);
  const [tradeHistory, setTradeHistory] = useState<any[]>([]);
  const [currentRegime, setCurrentRegime] = useState<string>('LATERAL');
  const [activeStrategy, setActiveStrategy] = useState<string>('PRECOG_V70');
  const [mlConfidence, setMlConfidence] = useState<number>(51);
  const logsEndRef = useRef<HTMLDivElement>(null);
  const [equityData, setEquityData] = useState<Array<{ time: string; equity: number }>>([]);
  const [hotTargets, setHotTargets] = useState<any[]>([]);
  const quantumSocketRef = useRef<ReturnType<typeof io> | null>(null);
  const mainSocketRef = useRef<ReturnType<typeof io> | null>(null);
  const omniSocketRef = useRef<ReturnType<typeof io> | null>(null);
  
  const [upcomingTrades, setUpcomingTrades] = useState<UpcomingTrade[]>([]);
  const [overridingTrade, setOverridingTrade] = useState<string | null>(null);

  const { shadowState, closeTrade } = useShadowState();

  const BASE_CAPITAL = 1000;
  const realizedPnL = shadowState?.totalRealizedPnl || 0; 
  const openPositions = shadowState?.openTrades || [];
  const unrealizedPnL = openPositions.reduce((sum: number, pos: any) => sum + (pos.pnl || pos.unrealizedPnl || 0), 0);
  const totalEquity = BASE_CAPITAL + realizedPnL + unrealizedPnL;

  const usedMargin = openPositions.reduce((sum: number, pos: any) => sum + (pos.margin || ((pos.size * pos.entryPrice) / (pos.leverage || 10)) || 0), 0);
  const freeBalance = totalEquity - usedMargin;

  const CONFIDENCE_THRESHOLD = 50;

const fetchPredictions = useCallback(async () => {
    try {
      const response = await fetch(`${getApiBase()}/api/reports/predictive-outlook`);
      if (!response.ok) return;
      const data = await response.json();
      
      if (data.predictions && Array.isArray(data.predictions)) {
        const highConfidencePredictions: UpcomingTrade[] = data.predictions
          .filter((pred: any) => pred.confidence >= CONFIDENCE_THRESHOLD)
          .map((pred: any, index: number) => {
            const targetDate = parseEstimatedTime(pred.estimatedTime || '+4h');
            return {
              id: `pred_${index}_${Date.now()}`,
              symbol: pred.asset || pred.symbol || 'BTC',
              direction: pred.direction === 'SELL' ? 'SELL' : 'BUY',
              confidence: pred.confidence || 80,
              estimatedTime: pred.estimatedTime || '+4h',
              targetPrice: parseFloat(pred.target || pred.suggestedEntry) || 0,
              reason: pred.message || pred.predictive_log || 'High confidence signal',
              regime: pred.regime || 'NEUTRAL',
              targetDate,
              timeLeft: calculateTimeLeft(targetDate),
              isImminent: targetDate - Date.now() < 300000
            };
          });
        
        setUpcomingTrades(highConfidencePredictions);
      }
    } catch (err) {
      console.error('[Countdown] Error fetching predictions:', err);
    }
  }, []);

  const fetchMLPredictions = useCallback(async () => {
    try {
      for (const sym of SYMBOLS) {
        const response = await fetch(`${getApiBase()}/api/ml/predict/${sym}`);
        if (!response.ok) continue;
        const data = await response.json();
        
        if (data.prediction && data.indicators) {
          const confStr = data.indicators.confidence?.toString() || '0';
          const confidence = parseFloat(confStr.replace('%', '')) || 0;
          if (confidence >= CONFIDENCE_THRESHOLD) {
            const targetDate = Date.now() + 2 * 60 * 60 * 1000;
            const newTrade: UpcomingTrade = {
              id: `ml_${sym}_${Date.now()}`,
              symbol: sym,
              direction: data.prediction.direction === 'SHORT' || data.prediction.direction === 'DOWN' || data.prediction.direction === 'SELL' ? 'SELL' : 'BUY',
              confidence,
              estimatedTime: '+2h',
              targetPrice: parseFloat(data.prediction.price) || data.currentPrice || 0,
              reason: `ML: ${data.signal?.action} | RSI: ${data.indicators.rsi} | EMA: ${data.indicators.ema7}/${data.indicators.ema25} | Trend: ${data.signal?.trend}`,
              regime: data.signal?.trend || 'NEUTRAL',
              targetDate,
              timeLeft: calculateTimeLeft(targetDate),
              isImminent: targetDate - Date.now() < 300000
            };
            
            setUpcomingTrades(prev => {
              const filtered = prev.filter(p => !p.id.startsWith(`ml_${sym}_`));
              return [...filtered, newTrade].slice(0, 10);
            });
          }
        }
      }
    } catch (err) {
      console.error('[Countdown] Error fetching ML predictions:', err);
    }
  }, []);

  useEffect(() => {
    fetchPredictions();
    fetchMLPredictions();
    
    const interval = setInterval(() => {
      fetchPredictions();
      fetchMLPredictions();
    }, 30000);
    
    return () => clearInterval(interval);
  }, [fetchPredictions, fetchMLPredictions]);

  useEffect(() => {
    const interval = setInterval(() => {
      setUpcomingTrades(prev => 
        prev.map(trade => {
          if (!trade.targetDate) return trade;
          const newTimeLeft = calculateTimeLeft(trade.targetDate);
          return {
            ...trade,
            timeLeft: newTimeLeft,
            isImminent: trade.targetDate - Date.now() < 300000
          };
        })
      );
    }, 1000);
    
    return () => clearInterval(interval);
  }, []);

  const handleForceEntry = async (trade: UpcomingTrade) => {
    setOverridingTrade(trade.id);
    try {
      const adminKey = localStorage.getItem('adminKey') || '0000';
      const response = await fetch(`${getApiBase()}/api/phalanx/force-entry`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'x-admin-key': adminKey
        },
        body: JSON.stringify({
          symbol: `${trade.symbol}USDT`,
          direction: trade.direction,
          targetPrice: trade.targetPrice,
          amount: 50,
          reason: `FORCE OVERRIDE: ${trade.reason}`
        })
      });
      
      const data = await response.json();
      if (data.success) {
        toast.success(`⚡ ORDEN FORZADA: ${trade.direction} ${trade.symbol} @ $${trade.targetPrice}`, {
          description: `Ejecutada manualmente via Override`,
          duration: 5000
        });
        setLogs(prev => [...prev.slice(-80), {
          time: new Date().toLocaleTimeString('en-US', { hour12: false }),
          message: `[OVERRIDE] ${trade.direction} ${trade.symbol} @ $${trade.targetPrice} - FORZADA`,
          type: 'order_placed'
        }]);
      } else {
        toast.error(`Error: ${data.error || 'Unknown error'}`);
      }
    } catch (err) {
      toast.error('Error conectando al servidor de force entry');
    } finally {
      setOverridingTrade(null);
    }
  };

  useEffect(() => {
    logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  useEffect(() => {
    if (quantumSocketRef.current) return;
    
    const quantumSocket = io(getApiBase());
    quantumSocketRef.current = quantumSocket;
    
    quantumSocket.on('quantumLog', (newLog: any) => {
      if (
        newLog.text?.includes('Calculando Funding Rate') || 
        newLog.text?.includes('Analizando whale orders') ||
        newLog.text?.includes('Datos on-chain') || 
        newLog.text?.includes('Datos macro') || 
        newLog.text?.includes('reiniciado automáticamente') || 
        newLog.text?.includes('LEAK HUNTER') || 
        newLog.text?.includes('Ghost Node connected') ||
        newLog.text?.includes('Ghost Node disconnected') ||
        newLog.text?.includes('Autopilot reiniciado') ||
        newLog.text?.includes('WebSocket reiniciado')
      ) return;
      
      if (newLog.text?.includes('SCOUT') || newLog.text?.includes('Analizando sector')) {
        const now = new Date().toLocaleTimeString('en-US', { hour12: false });
        setLogs(prev => [...prev.slice(-80), { time: now, message: newLog.text, type: 'ai_thought' }]);
        return;
      }
      
      const now = new Date().toLocaleTimeString('en-US', { hour12: false });
      setLogs(prev => [...prev.slice(-80), { time: now, message: `[QUANT] ${newLog.text}`, type: newLog.level === 'TRADE' ? 'order_placed' : newLog.level === 'WARN' ? 'alert' : 'ai_thought' }]);
    });

    quantumSocket.on('quant_log', (message: string) => {
      if (
        message?.includes('LEAK HUNTER') ||
        message?.includes('Ghost Node connected') ||
        message?.includes('Ghost Node disconnected') ||
        message?.includes('Autopilot reiniciado') ||
        message?.includes('Datos on-chain') ||
        message?.includes('Datos macro') ||
        message?.includes('WebSocket reiniciado')
      ) return;
      
      const now = new Date().toLocaleTimeString('en-US', { hour12: false });
      setLogs(prev => [...prev.slice(-80), { time: now, message: message, type: 'ai_thought' }]);
      if (message.includes('[SCOUT]')) setScoutStatus('active');
      else if (message.includes('[OPERATOR]')) setOperatorStatus('active');
    });
    
    setWsConnected(true);
     
    return () => {
      if (quantumSocketRef.current) {
        quantumSocketRef.current.disconnect();
        quantumSocketRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    async function fetchAutoPilotStatus() {
      try {
        const res = await fetch(`${getApiBase()}/api/autopilot/status`);
        if (res.ok) {
          const data = await res.json();
          setAutoPilotStatus(data);
        }
      } catch (err) {}
    }
    fetchAutoPilotStatus();
    const interval = setInterval(fetchAutoPilotStatus, 5000);
    return () => clearInterval(interval);
  }, []);

  const startAutoPilot = async () => {
    const adminKey = localStorage.getItem('adminKey') || '0000';
    try {
      const res = await fetch(`${getApiBase()}/api/autopilot/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey }
      });
      const data = await res.json();
      if (data.success) {
        setLogs(prev => [...prev.slice(-80), { time: new Date().toLocaleTimeString('en-US', { hour12: false }), message: '[AUTO-PILOT] Ghost in the Machine ACTIVADO', type: 'system' }]);
      }
    } catch (err) {}
  };

  const stopAutoPilot = async () => {
    const adminKey = localStorage.getItem('adminKey') || '0000';
    try {
      const res = await fetch(`${getApiBase()}/api/autopilot/stop`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey }
      });
      const data = await res.json();
      if (data.success) {
        setLogs(prev => [...prev.slice(-80), { time: new Date().toLocaleTimeString('en-US', { hour12: false }), message: '[AUTO-PILOT] Piloto Automático DETENIDO', type: 'system' }]);
      }
    } catch (err) {}
  };

  useEffect(() => {
    if (mainSocketRef.current) return;
    
    const backendUrl = getApiBase();
    const socket = io(backendUrl, {
      reconnectionAttempts: Infinity,
      reconnectionDelay: 2000,
      reconnectionDelayMax: 10000,
      randomizationFactor: 0.5,
      timeout: 20000,
      transports: ['polling']
    });
    mainSocketRef.current = socket;

    socket.on('connect', () => {
      setWsConnected(true);
      fetch(`${backendUrl}/api/balance`).then(r => r.json()).then(setBalance).catch(() => {});
    });

    socket.on('disconnect', (reason) => {
      setWsConnected(false);
      if (reason === 'io server disconnect') socket.connect();
    });

    socket.on('trade_executed', (data) => {
      try {
        const audio = new Audio('https://actions.google.com/sounds/v1/alarms/beep_short.ogg');
        audio.play();
      } catch (e) {}
      const now = new Date().toLocaleTimeString('en-US', { hour12: false });
      setLogs(prev => [...prev.slice(-80), { time: now, message: `[TRADE] ${data.message || 'Orden ejecutada'}`, type: 'order_placed' }]);
    });

    socket.on('hft_radar_update', (data) => {
      if (data && data.targets) {
        setHotTargets(data.targets);
        setScoutStatus('active');
        if (data.targets.length > 0) {
          toast.success(`🔥 ${data.targets.length} HOT TARGETS detected!`, {
            description: `Top: ${data.targets[0].symbol} @ ${data.targets[0].hotScore?.toFixed(0)}`,
            duration: 3000,
          });
        }
      }
    });

    socket.on('position_opened', (data) => {
      try {
        const audio = new Audio('https://actions.google.com/sounds/v1/alarms/beep_short.ogg');
        audio.play();
      } catch (e) {}
      const now = new Date().toLocaleTimeString('en-US', { hour12: false });
      setLogs(prev => [...prev.slice(-80), { time: now, message: `[POSITION] ${data.side?.toUpperCase()} ${data.size} @ $${data.entryPrice?.toFixed(2)}`, type: 'order_placed' }]);
    });

    socket.on('order_placed', (data) => {
      const now = new Date().toLocaleTimeString('en-US', { hour12: false });
      setLogs(prev => [...prev.slice(-80), { time: now, message: `[ORDER] ${data.side?.toUpperCase()} ${data.size} @ $${data.price?.toFixed(2)} | RSI: ${data.rsi?.toFixed(1)}`, type: 'order_placed' }]);
    });

    socket.on('ai_thought', (data) => {
      const now = new Date().toLocaleTimeString('en-US', { hour12: false });
      setLogs(prev => [...prev.slice(-80), { time: now, message: `[QUANT] ${data.message}`, type: 'ai_thought' }]);
    });

    socket.on('real_pnl_update', (data) => {
      setSessionPnL(data.pnl);
      if (data.hasPosition) {
        const now = new Date().toLocaleTimeString('en-US', { hour12: false });
        setLogs(prev => [...prev.slice(-80), { time: now, message: `[PnL] $${data.pnl >= 0 ? '+' : ''}${data.pnl.toFixed(2)} | ${data.side?.toUpperCase()} ${data.size} | Entry: $${data.entryPrice?.toFixed(2)}`, type: 'real_pnl' }]);
      }
    });

    socket.on('health_update', (data) => setHealth(data));

    socket.on('system_alert', (data) => {
      if (
        data?.message?.includes('LEAK HUNTER') ||
        data?.message?.includes('Autopilot reiniciado') ||
        data?.message?.includes('WebSocket reiniciado')
      ) return;
      const now = new Date().toLocaleTimeString('en-US', { hour12: false });
      setLogs(prev => [...prev.slice(-80), { time: now, message: `[ALERT] ${data.message}`, type: 'system' }]);
    });

    socket.on('omega_hft_alert', (data: any) => {
      toast.error(`⚡ PROTOCOLO OMEGA: ${data.zombie} liquidado.`, {
        description: `Desplegando ${data.sniper} (Score: ${data.sniperScore || 'N/A'}) | Zombie PnL: ${data.zombiePnL || '0'}%`,
        duration: 6000,
        icon: '☠️',
        style: { backgroundColor: '#1a0505', color: '#ff3b6c', border: '1px solid #ff3b6c' }
      });
      setLogs(prev => [...prev.slice(-80), { time: new Date().toLocaleTimeString('en-US', { hour12: false }), message: `[OMEGA HFT] ${data.zombie} → ${data.sniper} | PnL: ${data.zombiePnL}% → Score: ${data.sniperScore}`, type: 'system_alert' }]);
    });

    socket.on('NEW_TRADE_AUDIT', (data: any) => {
      const { stats, message } = data;
      toast.success(message, {
        description: `Trades: ${stats.trades} | Hindsight: ${stats.hindsight} | Predictions: ${stats.predictions}`,
        duration: 8000,
        icon: '✨',
        style: { backgroundColor: '#051a05', color: '#00d4aa', border: '1px solid #00d4aa' }
      });
      setLogs(prev => [...prev.slice(-80), { time: new Date().toLocaleTimeString('en-US', { hour12: false }), message: `✨ AUDITORÍA CHRONOS: ${stats.trades} trades injectados, ${stats.hindsight} hindsight, ${stats.predictions} predictions`, type: 'success' }]);
    });

    socket.on('positions_updated', (data: { positions: any[] }) => {
      if (data.positions) {
        const activeSymbols = new Set(data.positions.map((p: any) => p.symbol));
        console.log('[WS] Posiciones actualizadas:', Array.from(activeSymbols));
      }
    });

    return () => {
      if (mainSocketRef.current) {
        mainSocketRef.current.disconnect();
        mainSocketRef.current = null;
      }
    };
  }, []);

  const binanceWsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    const symbolMap: Record<string, string> = { BTC: 'btcusdt', ETH: 'ethusdt', BNB: 'bnbusdt', SOL: 'solusdt' };

    const connectBinance = () => {
      const streams = SYMBOLS.map(s => `${symbolMap[s]}@trade`).join('/');
      const wsUrl = `wss://stream.binance.com:9443/stream?streams=${streams}`;
      
      if (binanceWsRef.current && binanceWsRef.current.readyState === WebSocket.OPEN) return;
      
      const ws = new WebSocket(wsUrl);
      binanceWsRef.current = ws;

      ws.onopen = () => console.log('✅ Binance WS conectado');

      ws.onmessage = (event) => {
        try {
          const wrapper = JSON.parse(event.data);
          const data = wrapper.data;
          if (data.s && data.p) {
            const sym = Object.keys(symbolMap).find(k => symbolMap[k] === data.s.toLowerCase());
            if (sym === selectedSymbol) {
              const p = parseFloat(data.p);
              setPrevPrice(prev => prev || p);
              setPrice(p);
            }
          }
        } catch {}
      };

      ws.onclose = () => {
        console.log('🔄 Binance WS cerrado, reconectando en 3s...');
        reconnectTimeoutRef.current = setTimeout(connectBinance, 3000);
      };

      ws.onerror = () => ws.close();
    };

    connectBinance();

    return () => {
      if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
      if (binanceWsRef.current) {
        const ws = binanceWsRef.current;
        if (ws.readyState === WebSocket.CONNECTING) ws.onopen = () => ws.close();
        else if (ws.readyState === WebSocket.OPEN) ws.close();
        binanceWsRef.current = null;
      }
    };
  }, [selectedSymbol]);

  useEffect(() => {
    async function fetchTicker() {
      try {
        const res = await fetch(`${getApiBase()}/api/ticker/${selectedSymbol}`);
        if (res.ok) {
          const data = await res.json();
          setTickerData(data);
        }
      } catch {}
    }
    fetchTicker();
    const interval = setInterval(fetchTicker, 10000);
    return () => clearInterval(interval);
  }, [selectedSymbol]);

  useEffect(() => {
    if (omniSocketRef.current) return;
    
    const socket = io(getApiBase());
    omniSocketRef.current = socket;
    
    socket.on('omni_state_update', (data: { positions: any[]; balance: number; realizedPnl: number }) => {
      if (data && Array.isArray(data.positions)) {
        setPositions(data.positions.map(p => ({
          symbol: p.symbol,
          side: p.side === 'buy' || p.side === 'LONG' ? 'long' : 'short',
          size: p.size,
          entryPrice: p.entryPrice,
          unrealizedPnl: p.unrealizedPnl || 0
        })));
      } else {
        setPositions([]);
      }
    });
    
    async function fetchPositions() {
      try {
        const res = await fetch(`${getApiBase()}/api/positions`);
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data)) setPositions(data);
        }
      } catch {}
    }
    fetchPositions();
    const interval = setInterval(fetchPositions, 5000);
    
    return () => {
      clearInterval(interval);
      if (omniSocketRef.current) {
        omniSocketRef.current.disconnect();
        omniSocketRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    async function fetchKlines() {
      try {
        const res = await fetch(`${getApiBase()}/api/ohlcv/${selectedSymbol}?timeframe=1m&limit=200`);
        if (res.ok) {
          const data = await res.json();
          setKlines(data);
        }
      } catch {}
    }
    fetchKlines();
    const interval = setInterval(fetchKlines, 30000);
    return () => clearInterval(interval);
  }, [selectedSymbol]);

  useEffect(() => {
    async function fetchTrades() {
      try {
        const res = await fetch(`${getApiBase()}/api/shadow/trades`);
        if (res.ok) {
          const data = await res.json();
          if (data && data.length > 0) setTradeHistory(data.slice(-50));
        }
      } catch {}
    }
    fetchTrades();
    const interval = setInterval(fetchTrades, 10000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    async function fetchRegime() {
      try {
        const res = await fetch(`${getApiBase()}/api/regime/current`);
        if (res.ok) {
          const data = await res.json();
          setCurrentRegime(data.regime || 'LATERAL');
          setMlConfidence(data.confidence || 51);
        }
      } catch {}
    }
    fetchRegime();
    const interval = setInterval(fetchRegime, 15000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    async function fetchStrategy() {
      try {
        const res = await fetch(`${getApiBase()}/api/strategy/current`);
        if (res.ok) {
          const data = await res.json();
          setActiveStrategy(data.name || data.strategy || 'PRECOG_V70');
        }
      } catch {}
    }
    fetchStrategy();
    const interval = setInterval(fetchStrategy, 30000);
    return () => clearInterval(interval);
  }, []);

  const formatPrice = (p: number | undefined | null, decimals = 2) => {
    if (!p) return '---';
    return p.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  };

  const getRSIColor = (rsi: number) => {
    if (rsi > 70) return 'text-[#ff3b6c]';
    if (rsi < 30) return 'text-[#00d4aa]';
    return 'text-[#fbbf24]';
  };

  const getRSILabel = (rsi: number) => {
    if (rsi > 70) return 'OVERBOUGHT';
    if (rsi < 30) return 'OVERSOLD';
    return 'NEUTRAL';
  };

  return (
    <div className="h-screen w-screen bg-[#050505] flex flex-col overflow-hidden text-gray-300 font-sans">
      <header className="h-14 shrink-0 bg-[#0a0a0a] border-b border-[#1a1a1a] flex items-center px-4">
        <div className="flex items-center gap-2">
          <div className={`w-2 h-2 rounded-full ${wsConnected ? 'bg-[#00d4aa] animate-pulse' : 'bg-[#ff3b6c]'}`} />
          <span className="text-xs text-gray-500 uppercase tracking-wider">{wsConnected ? 'LIVE' : 'OFFLINE'}</span>
        </div>
        
        <div className="w-px h-5 bg-[#1a1a1a] mx-4" />
        
        <div className="flex items-center gap-1.5" title="Scout Agent">
          <Radio className={`w-3 h-3 ${scoutStatus === 'active' ? 'text-[#00d4aa]' : scoutStatus === 'connecting' ? 'text-yellow-500 animate-pulse' : 'text-gray-600'}`} />
          <span className={`text-[10px] ${scoutStatus === 'active' ? 'text-[#00d4aa]' : 'text-gray-600'}`}>SCOUT</span>
        </div>
        
        <div className="w-px h-5 bg-[#1a1a1a] mx-2" />
        
        <div className="flex items-center gap-1.5" title="Operator Agent">
          <Radio className={`w-3 h-3 ${operatorStatus === 'active' ? 'text-[#00d4aa]' : operatorStatus === 'connecting' ? 'text-yellow-500 animate-pulse' : 'text-gray-600'}`} />
          <span className={`text-[10px] ${operatorStatus === 'active' ? 'text-[#00d4aa]' : 'text-gray-600'}`}>OPERATOR</span>
        </div>
        
        <div className="w-px h-5 bg-[#1a1a1a] mx-4" />
        
        <span className="text-xs font-bold tracking-wider text-gray-300">
          <span className="text-[#00d4aa]">BTC</span>/USDT <span className="text-gray-500 font-normal">• BINANCE FUTURES</span>
        </span>

        <div className="w-px h-5 bg-[#1a1a1a] mx-4" />

        <div className="flex items-center gap-2">
          {SYMBOLS.map(sym => (
            <button
              key={sym}
              onClick={() => setSelectedSymbol(sym)}
              className={`px-3 py-1 text-xs font-bold rounded transition-colors ${
                selectedSymbol === sym ? 'bg-[#1a1a1a] text-white' : 'text-gray-500 hover:text-gray-300'
              }`}
            >
              {sym}
            </button>
          ))}
        </div>

        <div className="flex-1" />

        <div className="flex items-center gap-4 text-xs">
          <div className="flex items-center gap-4 text-xs font-mono">
            <div className="flex items-center gap-1">
              <span className="text-gray-500">EQUITY:</span>
              <span className="text-white">${totalEquity.toFixed(2)}</span>
            </div>
            <div className="flex items-center gap-1">
              <span className="text-gray-500">AVAILABLE:</span>
              <span className="text-[#00d4aa]">${freeBalance.toFixed(2)}</span>
            </div>
            <div className="flex items-center gap-1">
              <span className="text-gray-500">MARGIN:</span>
              <span className="text-[#ff3b6c]">${usedMargin.toFixed(2)}</span>
            </div>
            <div className="flex items-center gap-1">
              <span className="text-gray-500">POS:</span>
              <span className="text-white">{openPositions.length}/10</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-gray-500">RSI:</span>
            <span className={getRSIColor(tickerData?.rsi || 50)}>{(tickerData?.rsi || 50).toFixed(1)}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-gray-500">STRATEGY:</span>
            <span className="text-[#00d4aa]">{activeStrategy}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-gray-500">REGIME:</span>
            <span className="text-yellow-500">{currentRegime}</span>
          </div>
          {autoPilotStatus && (
            <button
              onClick={autoPilotStatus.isActive ? stopAutoPilot : startAutoPilot}
              className={`flex items-center gap-2 px-3 py-1.5 rounded text-xs font-bold transition-all ${
                autoPilotStatus.isActive ? 'bg-[#ff3b6c]/20 text-[#ff3b6c] border border-[#ff3b6c]/30' : 'bg-[#00d4aa]/20 text-[#00d4aa] border border-[#00d4aa]/30'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${autoPilotStatus.isActive ? 'bg-[#ff3b6c] animate-pulse' : 'bg-[#00d4aa]'}`} />
              {autoPilotStatus.isActive ? 'AUTO-PILOT ON' : 'AUTO-PILOT OFF'}
            </button>
          )}
        </div>
      </header>

      <div className="flex-1 w-full min-h-0 flex flex-col lg:flex-row">
        <div className="flex-1 relative min-h-0 flex flex-col bg-[#080808]">
          <div className="h-10 shrink-0 flex items-center px-4 border-b border-[#111]">
            <span className="text-xs text-gray-500">{selectedSymbol}/USDT • BINANCE FUTURES</span>
            <div className="flex-1" />
            <span className="text-xs text-yellow-500">EMA 9</span>
            <span className="mx-2 text-gray-700">•</span>
            <span className="text-xs text-orange-500">EMA 21</span>
          </div>
          
          <div className="flex-1 relative min-h-0">
            <div className="absolute inset-0">
              <SniperScopeView 
                klines={klines} 
                trades={tradeHistory} 
                currentRegime={currentRegime}
                activeStrategy={activeStrategy}
                mlConfidence={mlConfidence}
                symbol={selectedSymbol}
                timeframe="1m"
              />
            </div>
          </div>
        </div>

        <div className="w-full lg:w-[320px] shrink-0 bg-[#0a0a0a] border-l border-[#1a1a1a] p-4 overflow-y-auto">
          <div className="bg-[#111] rounded-md p-3 mb-3">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs text-gray-500 uppercase">{selectedSymbol}/USDT</span>
              {tickerData && (
                <span className={`text-xs px-1.5 py-0.5 rounded ${tickerData.change24h >= 0 ? 'bg-[#00d4aa]/20 text-[#00d4aa]' : 'bg-[#ff3b6c]/20 text-[#ff3b6c]'}`}>
                  {tickerData.change24h >= 0 ? '+' : ''}{tickerData.change24h?.toFixed(2)}%
                </span>
              )}
            </div>
            <div className="flex items-baseline gap-2">
              <span className={`text-2xl font-bold font-mono ${
                price > prevPrice ? 'text-[#00d4aa]' : price < prevPrice ? 'text-[#ff3b6c]' : 'text-white'
              }`}>
                ${formatPrice(price)}
              </span>
            </div>
          </div>

          <div className="bg-[#111] rounded-md p-3 mb-3">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs text-gray-500 uppercase">RSI (14)</span>
              <BarChart3 className="w-3 h-3 text-gray-500" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className={`text-xl font-bold font-mono ${getRSIColor(tickerData?.rsi || 50)}`}>
                {(tickerData?.rsi || 50).toFixed(1)}
              </span>
              <span className={`text-xs px-1.5 py-0.5 rounded ${(tickerData?.rsi || 50) > 70 ? 'bg-[#ff3b6c]/20 text-[#ff3b6c]' : (tickerData?.rsi || 50) < 30 ? 'bg-[#00d4aa]/20 text-[#00d4aa]' : 'bg-yellow-500/20 text-yellow-500'}`}>
                {getRSILabel(tickerData?.rsi || 50)}
              </span>
            </div>
          </div>

          <div className="bg-[#111] rounded-md p-3 mb-3">
            <span className="text-xs text-gray-500 uppercase block mb-2">Moving Averages</span>
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-yellow-500">EMA 9</span>
                <span className="text-gray-400 font-mono">${formatPrice(tickerData?.ema9 || price * 0.9995)}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-orange-500">EMA 21</span>
                <span className="text-gray-400 font-mono">${formatPrice(tickerData?.ema21 || price * 0.998)}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-[#00d4aa]">EMA 50</span>
                <span className="text-gray-400 font-mono">${formatPrice(tickerData?.ema50 || price * 0.995)}</span>
              </div>
            </div>
          </div>

          <div className="bg-[#111] rounded-md p-3 mb-3">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-gray-500 uppercase">Shadow Equity</span>
              <span className="text-xs text-[#00d4aa] font-mono">${totalEquity.toFixed(2)}</span>
            </div>
            <div className="h-16">
              <EquityChart equityData={equityData} />
            </div>
          </div>

          <div className="bg-[#111] rounded-md p-3 mb-3">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs text-gray-500 uppercase flex items-center gap-1">
                <TrendingUp className="w-3 h-3" /> Unrealized PnL
              </span>
            </div>
            <div className="flex items-baseline gap-2">
              <span className={`text-xl font-bold font-mono ${
                unrealizedPnL >= 0 ? 'text-[#00d4aa]' : 'text-[#ff3b6c]'
              }`}>
                {unrealizedPnL >= 0 ? '+' : ''}${unrealizedPnL.toFixed(2)}
              </span>
            </div>
          </div>

          <div className="bg-[#0a0a0a] border border-[#00d4aa]/30 rounded-md p-3 mb-3">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-[#00d4aa] uppercase font-bold tracking-wider">⚡ LIVE HFT RADAR</span>
              <div className="w-2 h-2 rounded-full bg-[#00d4aa] animate-pulse" />
            </div>
            {hotTargets.length === 0 ? (
              <div className="flex flex-col gap-1">
                <div className="text-xs text-[#00d4aa] font-mono animate-pulse">&gt; CONECTADO AL MULTIPLEX BINANCE</div>
                <div className="text-[10px] text-gray-500 font-mono">&gt; ESCANEANDO 315 CONTRATOS PERPETUOS</div>
                <div className="text-[10px] text-gray-500 font-mono">&gt; CALCULANDO MOMENTUM DELTA Y VOLUMEN...</div>
                <div className="text-[10px] text-yellow-500/70 font-mono">&gt; ESPERANDO RUPTURA ATR PARA DISPARAR...</div>
              </div>
            ) : (
              <div className="space-y-2">
                {hotTargets.slice(0, 5).map((target, i) => (
                  <div key={i} className="flex justify-between items-center bg-[#111] rounded px-2 py-1.5">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-white">{target.symbol || target.pair || '---'}</span>
                      {target.hotScore && (
                        <span className={`text-xs px-1 rounded ${target.hotScore >= 80 ? 'bg-[#00d4aa]/20 text-[#00d4aa]' : 'bg-yellow-500/20 text-yellow-500'}`}>
                          {target.hotScore.toFixed(0)}
                        </span>
                      )}
                    </div>
                    <span className="text-xs text-gray-400 font-mono">${formatPrice(target.price)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="h-48 shrink-0 bg-[#000000] border-t border-[#1a1a1a] flex flex-col">
        <div className="h-10 shrink-0 bg-[#0a0a0a] border-b border-[#1a1a1a] flex">
          <button
            onClick={() => setActiveTab('countdown')}
            className={`flex items-center gap-2 px-4 h-full border-r border-[#1a1a1a] transition-colors ${
              activeTab === 'countdown' ? 'bg-[#1a1a1a] text-white' : 'text-gray-500 hover:text-gray-300'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span className="text-xs">T-MINUS COUNTDOWN</span>
          </button>
          <button
            onClick={() => setActiveTab('quantum_logs')}
            className={`flex items-center gap-2 px-4 h-full border-r border-[#1a1a1a] transition-colors ${
              activeTab === 'quantum_logs' ? 'bg-[#1a1a1a] text-white' : 'text-gray-500 hover:text-gray-300'
            }`}
          >
            <List className="w-3.5 h-3.5" />
            <span className="text-xs">Quantum Logs</span>
          </button>
          <button
            onClick={() => setActiveTab('shadow_positions')}
            className={`flex items-center gap-2 px-4 h-full border-r border-[#1a1a1a] transition-colors ${
              activeTab === 'shadow_positions' ? 'bg-[#1a1a1a] text-white' : 'text-gray-500 hover:text-gray-300'
            }`}
          >
            <Briefcase className="w-3.5 h-3.5" />
            <span className="text-xs">Shadow Positions</span>
          </button>
          <button
            onClick={() => setActiveTab('operations')}
            className={`flex items-center gap-2 px-4 h-full transition-colors ${
              activeTab === 'operations' ? 'bg-[#1a1a1a] text-white' : 'text-gray-500 hover:text-gray-300'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
            <span className="text-xs">Operations</span>
          </button>
          
          <div className="flex-1" />
          
          {activeTab === 'quantum_logs' && logs.length > 0 && (
            <div className="flex items-center px-3 overflow-hidden">
              <span className="text-xs text-[#00d4aa] font-mono">{logs[logs.length - 1].message}</span>
            </div>
          )}
          
          {activeTab === 'countdown' && (
            <div className="flex items-center gap-2 px-3">
              <button
                onClick={() => { fetchPredictions(); fetchMLPredictions(); }}
                className="flex items-center gap-1 text-xs text-gray-500 hover:text-[#00d4aa] transition-colors"
              >
                <RefreshCw className="w-3 h-3" />
                REFRESH
              </button>
            </div>
          )}
        </div>

        <div className="flex-1 overflow-hidden">
          {activeTab === 'countdown' && (
            <div className="h-full overflow-y-auto p-3">
              {upcomingTrades.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-gray-600">
                  <Clock className="w-8 h-8 mb-2 opacity-30" />
                  <span className="text-xs">Esperando predicciones de alta confianza...</span>
                  <span className="text-[10px] text-gray-700 mt-1">Conectando a endpoints predictivos...</span>
                </div>
              ) : (
                <div className="space-y-2">
                  {upcomingTrades.map((trade) => {
                    const isLong = trade.direction === 'BUY';
                    const isImminent = trade.isImminent;
                    const isZero = trade.timeLeft === "00:00:00";
                    
                    return (
                      <div 
                        key={trade.id} 
                        className={`bg-[#111] rounded-lg p-3 flex items-center gap-4 border ${
                          isImminent ? 'border-[#d946ef]/50 bg-[#1a051a]' : isZero ? 'border-[#ff3b6c]/50 bg-[#1a0505]' : 'border-[#1a1a1a]'
                        }`}
                      >
                        <div className="flex flex-col items-center min-w-[60px]">
                          <span className="text-xs font-bold text-white">{trade.symbol}/USDT</span>
                          <span className={`text-xs font-bold mt-1 ${isLong ? 'text-[#00d4aa]' : 'text-[#ef4444]'}`}>
                            {isLong ? 'LONG' : 'SHORT'}
                          </span>
                        </div>
                        
                        <div className="flex flex-col flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <span className={`text-xs px-1.5 py-0.5 rounded ${
                              trade.confidence >= 90 ? 'bg-[#00d4aa]/20 text-[#00d4aa]' :
                              trade.confidence >= 80 ? 'bg-yellow-500/20 text-yellow-500' : 'bg-gray-500/20 text-gray-500'
                            }`}>
                              {trade.confidence.toFixed(0)}% CONF
                            </span>
                            <span className="text-[10px] text-gray-500 uppercase">{trade.regime}</span>
                          </div>
                          <div className="text-[10px] text-gray-400 truncate font-mono">{trade.reason}</div>
                          <div className="text-[10px] text-gray-500 mt-0.5">
                            Target: ${formatPrice(trade.targetPrice)} | ETA: {trade.estimatedTime}
                          </div>
                        </div>
                        
                        <div className="flex flex-col items-center min-w-[100px]">
                          <div className={`text-lg font-bold font-mono tracking-widest ${
                            isZero ? 'text-[#ff3b6c] animate-pulse' :
                            isImminent ? 'text-[#d946ef]' : 'text-[#fbbf24]'
                          }`}>
                            {isZero ? '🔥 EXEC' : `-T ${trade.timeLeft}`}
                          </div>
                          <span className="text-[10px] text-gray-500 uppercase">
                            {isZero ? 'EJECUCIÓN' : isImminent ? 'INMINENTE' : 'COUNTDOWN'}
                          </span>
                        </div>
                        
                        <button
                          onClick={() => handleForceEntry(trade)}
                          disabled={overridingTrade === trade.id}
                          className={`flex items-center gap-1 px-3 py-1.5 rounded text-xs font-bold transition-all ${
                            isZero ? 'bg-[#ff3b6c]/20 text-[#ff3b6c] border border-[#ff3b6c]/30' :
                            'bg-[#d946ef]/20 text-[#d946ef] border border-[#d946ef]/30 hover:bg-[#d946ef]/30'
                          } disabled:opacity-50 disabled:cursor-not-allowed`}
                        >
                          {overridingTrade === trade.id ? (
                            <RefreshCw className="w-3 h-3 animate-spin" />
                          ) : (
                            <Play className="w-3 h-3" />
                          )}
                          OVERRIDE
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
              
              <div className="mt-3 pt-3 border-t border-[#1a1a1a]">
                <div className="flex items-center gap-2 mb-2">
                  <Zap className="w-3 h-3 text-[#d946ef]" />
                  <span className="text-xs text-[#d946ef] font-bold uppercase">MATRIX LOG (PREDICTIONS)</span>
                </div>
                <div className="space-y-1 max-h-24 overflow-y-auto">
                  {upcomingTrades.slice(0, 5).map((trade, i) => (
                    <div key={i} className="text-[10px] font-mono text-gray-500">
                      <span className="text-[#d946ef]">[PRED]</span> ALTA CONFIANZA: {trade.direction} en {trade.symbol} ({trade.confidence.toFixed(0)}%)
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'quantum_logs' && (
            <div className="h-full overflow-y-auto p-3 space-y-1">
              {logs.length === 0 ? (
                <div className="text-gray-600 italic text-xs">Awaiting quantum engine initialization...</div>
              ) : (
                logs.slice(-50).map((log, i) => {
                  let textColor = 'text-gray-500';
                  if (log.message?.includes('ORDER') || log.type === 'order_placed') textColor = 'text-[#00d4aa]';
                  if (log.message?.includes('WARN') || log.message?.includes('ERROR')) textColor = 'text-[#ff3b6c]';
                  if (log.message?.includes('GATILLO')) textColor = 'text-[#00d4aa] font-bold';
                  
                  return (
                    <div key={i} className="flex gap-2 text-xs hover:bg-[#0a0a0a] px-2 py-1 rounded">
                      <span className="text-gray-600 shrink-0">[{log.time}]</span>
                      <span className={textColor}>{log.message}</span>
                    </div>
                  );
                })
              )}
              <div ref={logsEndRef} />
            </div>
          )}

          {activeTab === 'shadow_positions' && (
            <div className="h-full overflow-y-auto p-3 space-y-2">
              {(!shadowState?.openTrades || shadowState.openTrades.length === 0) ? (
                <div className="flex flex-col items-center justify-center h-full text-gray-600">
                  <Activity className="w-8 h-8 mb-2 opacity-30" />
                  <span className="text-xs">No active positions</span>
                </div>
              ) : (
                shadowState.openTrades.map((trade) => {
                  const isLong = trade.type === 'LONG';
                  const isProfit = trade.pnl >= 0;
                  
                  return (
                    <div key={trade.id} className="bg-[#111] rounded-md p-3 flex justify-between items-center">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className={`text-xs font-bold ${isLong ? 'text-[#00d4aa]' : 'text-yellow-500'}`}>
                            {trade.type}
                          </span>
                          <span className="text-xs text-white">{trade.symbol}</span>
                          <span className="text-xs text-gray-500 bg-[#1a1a1a] px-1.5 py-0.5 rounded">
                            {trade.leverage}x
                          </span>
                        </div>
                        <div className="text-xs text-gray-500 mt-1">
                          Entry: ${trade.entryPrice?.toFixed(2)} | Size: {trade.size}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className={`text-sm font-bold font-mono ${isProfit ? 'text-[#00d4aa]' : 'text-[#ff3b6c]'}`}>
                          {isProfit ? '+' : ''}${trade.pnl?.toFixed(2)}
                        </div>
                        <button 
                          onClick={() => closeTrade(trade.id)}
                          className="text-xs text-gray-500 hover:text-[#ff3b6c] mt-1"
                        >
                          CLOSE
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {activeTab === 'operations' && (
            <div className="h-full overflow-y-auto p-3">
              <div className="mb-3 px-2 py-2 bg-amber-500/10 border border-amber-500/30 rounded-lg">
                <div className="flex items-center gap-2 text-amber-500 text-xs font-mono">
                  <ShieldCheck className="w-3 h-3" />
                  <span>EQUITY SIMULADA (TESTNET)</span>
                </div>
                <span className="text-[10px] text-neutral-500 block mt-1">Capital Real Protegido. Ninguna orden es enviada al exchange.</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="bg-[#111] rounded-md p-3">
                  <span className="text-xs text-gray-500 uppercase block mb-1">Equity</span>
                  <span className="text-lg font-bold text-[#00d4aa] font-mono">${shadowState?.equity?.toFixed(2) || '0.00'}</span>
                </div>
                <div className="bg-[#111] rounded-md p-3">
                  <span className="text-xs text-gray-500 uppercase block mb-1">Balance</span>
                  <span className="text-lg font-bold text-white font-mono">${shadowState?.balance?.toFixed(2) || balance?.usdt?.total?.toFixed(2) || '0.00'}</span>
                </div>
                <div className="bg-[#111] rounded-md p-3">
                  <span className="text-xs text-gray-500 uppercase block mb-1">Unrealized PnL</span>
                  <span className={`text-lg font-bold font-mono ${(shadowState?.unrealizedPnl || sessionPnL || 0) >= 0 ? 'text-[#00d4aa]' : 'text-[#ff3b6c]'}`}>
                    ${(shadowState?.unrealizedPnl || sessionPnL || 0).toFixed(2)}
                  </span>
                </div>
                <div className="bg-[#111] rounded-md p-3">
                  <span className="text-xs text-gray-500 uppercase block mb-1">Realized PnL</span>
                  <span className={`text-lg font-bold font-mono ${(shadowState?.totalRealizedPnl || 0) >= 0 ? 'text-[#00d4aa]' : 'text-[#ff3b6c]'}`}>
                    ${(shadowState?.totalRealizedPnl || 0).toFixed(2)}
                  </span>
                </div>
                <div className="bg-[#111] rounded-md p-3">
                  <span className="text-xs text-gray-500 uppercase block mb-1">Open Positions</span>
                  <span className="text-lg font-bold text-white font-mono">{shadowState?.openTrades?.length || 0}</span>
                </div>
                <div className="bg-[#111] rounded-md p-3">
                  <span className="text-xs text-gray-500 uppercase block mb-1">Total Trades</span>
                  <span className="text-lg font-bold text-white font-mono">{health?.totalOrders || shadowState?.history?.length || 0}</span>
                </div>
              </div>
              
              {shadowState?.history && shadowState.history.length > 0 && (
                <div className="mt-3 bg-[#111] rounded-md p-3">
                  <span className="text-xs text-gray-500 uppercase block mb-2">PnL History</span>
                  <div className="h-24">
                    <TradesHistoryChart trades={shadowState.history.slice(-20)} />
                  </div>
                </div>
              )}
              
              {shadowState?.openTrades && shadowState.openTrades.length > 0 && (
                <div className="mt-3">
                  <span className="text-xs text-gray-500 uppercase block mb-2">Active Positions</span>
                  <div className="space-y-1">
                    {shadowState.openTrades.map((trade) => (
                      <div key={trade.id} className="bg-[#111] rounded px-2 py-1.5 flex justify-between text-xs">
                        <span className="text-white">{trade.symbol}</span>
                        <span className={trade.pnl >= 0 ? 'text-[#00d4aa]' : 'text-[#ff3b6c]'}>
                          {trade.pnl >= 0 ? '+' : ''}{trade.pnl?.toFixed(2) || '0.00'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
