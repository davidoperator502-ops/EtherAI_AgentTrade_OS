import React, { useEffect, useState, useMemo, useCallback } from 'react';
import { FlaskConical, Activity, TrendingUp, TrendingDown, Minus, Circle, Radio, MousePointer2, Camera, Wifi, WifiOff, AlertTriangle, CheckCircle, XCircle, Clock, Mail, Brain, Signal, FileText } from 'lucide-react';
import TradeAutopsyModal from './TradeAutopsyModal';

interface SystemHealth {
  status: string;
  uptime: number;
  exchangeConnected: boolean;
  isTradingActive: boolean;
  staleData: boolean;
  staleDataAgeSeconds: number;
  healthSentinel: {
    wsConnected: boolean;
    emailSystemHealthy: boolean;
    autoPilotHealthy: boolean;
    consecutiveErrors: Record<string, number>;
    isMonitoring: boolean;
    uptime: number;
  };
  shadowState: {
    balance: number;
    equity: number;
    totalRealizedPnL: number;
    positions: number;
    currentPrice: number;
  };
}

interface SystemAlert {
  type: string;
  message: string;
  timestamp: number;
}

interface FleetMember {
  symbol: string;
  status: 'ACTIVE' | 'HOLD' | 'ERROR';
  openTradesCount: number;
  netPnl: number;
  winRate: number;
  mlConfidence: number;
  regime: string;
  currentPrice: number;
  lastUpdate: number;
}

interface MockTrade {
  id: string;
  symbol: string;
  direction: 'LONG' | 'SHORT';
  status: 'OPEN' | 'CLOSED' | 'PENDING';
  entryPrice: number;
  exitPrice?: number;
  pnl?: number;
  pnlPercent?: number;
  confidence: number;
  reason: string;
  size: number;
  stopLoss: number;
  takeProfit: number;
  openedAt: number;
  closedAt?: number;
  side: string;
  type: string;
  entryTime: string;
  exitTime: string;
}

const BINANCE_FEE = 0.001;

const MOCK_PRICES: Record<string, number> = {
  BTC: 68500,
  ETH: 3450,
  SOL: 145,
  ADA: 0.58,
  BNB: 590
};

function generateMockTrades(): MockTrade[] {
  const baseDate = new Date('2026-03-28T14:22:00Z').getTime();
  const hour = 3600000;
  const day = hour * 24;
  
  const calculatePnl = (entry: number, exit: number, side: 'LONG' | 'SHORT', size: number) => {
    const percentChange = side === 'LONG' 
      ? (exit - entry) / entry 
      : (entry - exit) / entry;
    const grossPnl = size * percentChange;
    const fee = size * BINANCE_FEE * 2;
    return { pnl: grossPnl - fee, percent: percentChange * 100 };
  };

  const trades: MockTrade[] = [
    {
      id: 'ghost-btc-001',
      symbol: 'BTCUSDT',
      direction: 'LONG',
      status: 'CLOSED',
      entryPrice: 65234.50,
      exitPrice: 66789.10,
      ...calculatePnl(65234.50, 66789.10, 'LONG', 100),
      confidence: 87,
      reason: 'EMA 9/21 Golden Cross + RSI Oversold',
      size: 100,
      stopLoss: 64350,
      takeProfit: 67000,
      openedAt: baseDate,
      closedAt: baseDate + (day * 1) + (hour * 8),
      side: 'LONG',
      type: 'LONG',
      entryTime: '2026-03-28 14:22 UTC',
      exitTime: '2026-03-29 22:15 UTC'
    },
    {
      id: 'ghost-eth-001',
      symbol: 'ETHUSDT',
      direction: 'LONG',
      status: 'CLOSED',
      entryPrice: 2845.10,
      exitPrice: 2912.40,
      ...calculatePnl(2845.10, 2912.40, 'LONG', 100),
      confidence: 82,
      reason: 'Volume Spike + Breakout Resistance',
      size: 100,
      stopLoss: 2815,
      takeProfit: 2920,
      openedAt: baseDate + (day * 1) + (hour * 4),
      closedAt: baseDate + (day * 2) + (hour * 2),
      side: 'LONG',
      type: 'LONG',
      entryTime: '2026-03-29 18:30 UTC',
      exitTime: '2026-03-30 20:45 UTC'
    },
    {
      id: 'ghost-sol-001',
      symbol: 'SOLUSDT',
      direction: 'SHORT',
      status: 'CLOSED',
      entryPrice: 148.75,
      exitPrice: 143.20,
      ...calculatePnl(148.75, 143.20, 'SHORT', 100),
      confidence: 79,
      reason: 'RSI Overbought + Divergence Bearish',
      size: 100,
      stopLoss: 152,
      takeProfit: 140,
      openedAt: baseDate - (hour * 6),
      closedAt: baseDate + (hour * 4),
      side: 'SHORT',
      type: 'SHORT',
      entryTime: '2026-03-28 08:15 UTC',
      exitTime: '2026-03-28 12:30 UTC'
    },
    {
      id: 'ghost-btc-002',
      symbol: 'BTCUSDT',
      direction: 'LONG',
      status: 'CLOSED',
      entryPrice: 67200.00,
      exitPrice: 67850.00,
      ...calculatePnl(67200, 67850, 'LONG', 100),
      confidence: 71,
      reason: 'Quick scalper: Support bounce EMA 21',
      size: 100,
      stopLoss: 66800,
      takeProfit: 68000,
      openedAt: baseDate + (day * 2) + (hour * 10),
      closedAt: baseDate + (day * 2) + (hour * 14),
      side: 'LONG',
      type: 'LONG',
      entryTime: '2026-03-31 00:20 UTC',
      exitTime: '2026-03-31 14:10 UTC'
    },
    {
      id: 'ghost-ada-001',
      symbol: 'ADAUSDT',
      direction: 'LONG',
      status: 'CLOSED',
      entryPrice: 0.52,
      exitPrice: 0.56,
      ...calculatePnl(0.52, 0.56, 'LONG', 100),
      confidence: 85,
      reason: 'Bull Flag Breakout + Volume Confirmation',
      size: 100,
      stopLoss: 0.50,
      takeProfit: 0.58,
      openedAt: baseDate - (day * 1),
      closedAt: baseDate + (hour * 2),
      side: 'LONG',
      type: 'LONG',
      entryTime: '2026-03-27 14:00 UTC',
      exitTime: '2026-03-28 16:30 UTC'
    },
    {
      id: 'ghost-bnb-001',
      symbol: 'BNBUSDT',
      direction: 'SHORT',
      status: 'CLOSED',
      entryPrice: 600.00,
      exitPrice: 585.00,
      ...calculatePnl(600, 585, 'SHORT', 100),
      confidence: 76,
      reason: 'Resistance rejection + MACD cross down',
      size: 100,
      stopLoss: 610,
      takeProfit: 580,
      openedAt: baseDate + (hour * 12),
      closedAt: baseDate + (day * 1) + (hour * 6),
      side: 'SHORT',
      type: 'SHORT',
      entryTime: '2026-03-29 02:00 UTC',
      exitTime: '2026-03-29 20:30 UTC'
    },
    {
      id: 'ghost-eth-002',
      symbol: 'ETHUSDT',
      direction: 'LONG',
      status: 'CLOSED',
      entryPrice: 3380.00,
      exitPrice: 3320.00,
      ...calculatePnl(3380, 3320, 'LONG', 100),
      confidence: 68,
      reason: 'False breakout - Stop loss triggered',
      size: 100,
      stopLoss: 3320,
      takeProfit: 3500,
      openedAt: baseDate + (day * 3),
      closedAt: baseDate + (day * 3) + (hour * 1),
      side: 'LONG',
      type: 'LONG',
      entryTime: '2026-04-01 08:00 UTC',
      exitTime: '2026-04-01 09:15 UTC'
    },
    {
      id: 'ghost-sol-002',
      symbol: 'SOLUSDT',
      direction: 'LONG',
      status: 'CLOSED',
      entryPrice: 140.00,
      exitPrice: 146.50,
      ...calculatePnl(140, 146.50, 'LONG', 100),
      confidence: 83,
      reason: 'Breakout + Volume surge bullish',
      size: 100,
      stopLoss: 137,
      takeProfit: 148,
      openedAt: baseDate - (hour * 12),
      closedAt: baseDate - (hour * 2),
      side: 'LONG',
      type: 'LONG',
      entryTime: '2026-03-28 02:00 UTC',
      exitTime: '2026-03-28 12:00 UTC'
    }
  ];

  return trades;
}

export default function SwarmDashboardView() {
  const [fleetStatus, setFleetStatus] = useState<FleetMember[]>([]);
  const [autoPilotActive, setAutoPilotActive] = useState(false);
  const [totalPositions, setTotalPositions] = useState(0);
  const [lastUpdate, setLastUpdate] = useState<number>(0);
  const [selectedTrade, setSelectedTrade] = useState<MockTrade | null>(null);
  const [mockTrades] = useState<MockTrade[]>(generateMockTrades());
  const [isMockMode, setIsMockMode] = useState(false);
  const [obsMode, setObsMode] = useState(false);
  
  const [systemHealth, setSystemHealth] = useState<SystemHealth | null>(null);
  const [systemAlerts, setSystemAlerts] = useState<SystemAlert[]>([]);
  const [tradeHistory, setTradeHistory] = useState<MockTrade[]>([]);
  const [selectedHistoryTrade, setSelectedHistoryTrade] = useState<MockTrade | null>(null);
  const [filterSymbol, setFilterSymbol] = useState<string>('ALL');
  const [filterType, setFilterType] = useState<string>('ALL');
  const [filterPnL, setFilterPnL] = useState<string>('ALL');
  const [showDailyReport, setShowDailyReport] = useState(false);
  const [dailyReportTrade, setDailyReportTrade] = useState<MockTrade | null>(null);

  const mockFleetStatus: FleetMember[] = useMemo(() => {
    const symbols = ['BTC', 'ETH', 'SOL', 'ADA', 'BNB'];
    return symbols.map(symbol => {
      const symbolTrades = mockTrades.filter(t => t.symbol === `${symbol}USDT`);
      const closedTrades = symbolTrades.filter(t => t.status === 'CLOSED');
      const winningTrades = closedTrades.filter(t => (t.pnl || 0) > 0);
      const totalPnl = closedTrades.reduce((sum, t) => sum + (t.pnl || 0), 0);
      const avgConfidence = symbolTrades.length > 0 
        ? symbolTrades.reduce((sum, t) => sum + t.confidence, 0) / symbolTrades.length 
        : 75;
      
      return {
        symbol,
        status: symbol === 'BTC' || symbol === 'ETH' || symbol === 'SOL' ? 'ACTIVE' as const : 'HOLD' as const,
        openTradesCount: symbolTrades.filter(t => t.status === 'OPEN').length || 0,
        netPnl: totalPnl,
        winRate: closedTrades.length > 0 ? (winningTrades.length / closedTrades.length) * 100 : 75,
        mlConfidence: avgConfidence,
        regime: symbol === 'BTC' ? 'BULL' : symbol === 'ETH' ? 'BULL' : 'NEUTRAL',
        currentPrice: MOCK_PRICES[symbol] || 100,
        lastUpdate: Date.now()
      };
    });
  }, [mockTrades]);

  const activeFleet = isMockMode && !obsMode ? mockFleetStatus : fleetStatus;
  const activeTrades = isMockMode && !obsMode ? mockTrades : tradeHistory;
  const closedActiveTrades = activeTrades.filter(t => t.status === 'CLOSED');
  const winningActiveTrades = closedActiveTrades.filter(t => (t.pnl || 0) > 0);
  const totalActivePnl = closedActiveTrades.reduce((sum, t) => sum + (t.pnl || 0), 0);
  const totalWinRate = closedActiveTrades.length > 0 
    ? (winningActiveTrades.length / closedActiveTrades.length) * 100 
    : 0;
  const totalPnlPercent = closedActiveTrades.reduce((sum, t) => sum + (t.pnlPercent || 0), 0);

  useEffect(() => {
    async function fetchSwarmStatus() {
      try {
        const res = await fetch('http://158.180.47.254:3001/api/swarm/status');
        if (res.ok) {
          const data = await res.json();
          setFleetStatus(data.fleetStatus || []);
          setAutoPilotActive(data.active || false);
          setTotalPositions(data.currentPositions || 0);
          setLastUpdate(data.lastUpdate || Date.now());
        }
      } catch (err) {
        console.warn('Swarm status fetch error:', err);
      }
    }
    fetchSwarmStatus();
    const interval = setInterval(fetchSwarmStatus, 5000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    async function fetchSystemHealth() {
      try {
        const res = await fetch('http://158.180.47.254:3001/api/admin/health');
        if (res.ok) {
          const data = await res.json();
          setSystemHealth(data);
        }
      } catch (err) {
        console.warn('System health fetch error:', err);
      }
    }
    fetchSystemHealth();
    const healthInterval = setInterval(fetchSystemHealth, 10000);
    return () => clearInterval(healthInterval);
  }, []);

  useEffect(() => {
    async function fetchTradeHistory() {
      try {
        const res = await fetch('http://158.180.47.254:3001/api/shadow/trades');
        if (res.ok) {
          const data = await res.json();
          if (data.trades && Array.isArray(data.trades)) {
            const mappedTrades: MockTrade[] = data.trades.map((t: any) => ({
              id: t.id || `trade-${Date.now()}-${Math.random()}`,
              symbol: t.symbol || 'BTCUSDT',
              direction: (t.side === 'buy' || t.side === 'LONG') ? 'LONG' as const : 'SHORT' as const,
              status: 'CLOSED' as const,
              entryPrice: t.entryPrice || t.execPrice || 0,
              exitPrice: t.exitPrice || t.execPrice || 0,
              pnl: t.realizedPnl || t.pnl || 0,
              pnlPercent: ((t.realizedPnl || 0) / (t.entryPrice || 1)) * 100,
              confidence: t.mlConfidence || 70,
              reason: t.reason || t.closeReason || 'Estrategia automática',
              size: t.size || 0,
              stopLoss: t.slPrice || 0,
              takeProfit: t.tpPrice || 0,
              openedAt: t.openedAt || t.time || Date.now() - 86400000,
              closedAt: t.closedAt || t.time || Date.now(),
              side: t.side || 'buy',
              type: (t.side === 'buy' || t.side === 'LONG') ? 'LONG' as const : 'SHORT' as const,
              entryTime: t.openedAt ? new Date(t.openedAt).toISOString() : new Date(Date.now() - 86400000).toISOString(),
              exitTime: t.closedAt ? new Date(t.closedAt).toISOString() : new Date().toISOString()
            }));
            setTradeHistory(mappedTrades);
            if (mappedTrades.length > 0 && !selectedHistoryTrade) {
              setSelectedHistoryTrade(mappedTrades[0]);
            }
          }
        }
      } catch (err) {
        console.warn('Trade history fetch error:', err);
        setTradeHistory(mockTrades);
        if (mockTrades.length > 0) {
          setSelectedHistoryTrade(mockTrades[0]);
        }
      }
    }
    fetchTradeHistory();
    const tradeInterval = setInterval(fetchTradeHistory, 30000);
    return () => clearInterval(tradeInterval);
  }, []);

  useEffect(() => {
    const wsUrl = 'ws://localhost:3002';
    let ws: WebSocket | null = null;
    
    const connectWS = () => {
      ws = new WebSocket(wsUrl);
      
      ws.onopen = () => {
        console.log('[VITAL SIGNS] Connected to WebSocket');
      };
      
      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          
          if (data.type === 'system_alert') {
            const newAlert: SystemAlert = {
              type: data.type,
              message: data.message,
              timestamp: data.timestamp || Date.now()
            };
            setSystemAlerts(prev => [newAlert, ...prev].slice(0, 10));
          }
          
          if (data.type === 'circuit_breaker') {
            const newAlert: SystemAlert = {
              type: 'CIRCUIT_BREAKER',
              message: `Circuit ${data.oldState} → ${data.newState}`,
              timestamp: data.timestamp || Date.now()
            };
            setSystemAlerts(prev => [newAlert, ...prev].slice(0, 10));
          }
          
          if (data.type === 'health_sentinel') {
            setSystemHealth(prev => prev ? { ...prev, healthSentinel: data } : null);
          }
        } catch (err) {
          console.warn('WS message parse error:', err);
        }
      };
      
      ws.onclose = () => {
        setTimeout(connectWS, 5000);
      };
    };
    
    connectWS();
    
    return () => {
      if (ws) ws.close();
    };
  }, []);

  const handleRowClick = (symbol: string) => {
    const symbolTrades = mockTrades.filter(t => t.symbol === `${symbol}USDT`);
    if (symbolTrades.length > 0) {
      const lastTrade = symbolTrades[symbolTrades.length - 1];
      setSelectedTrade(lastTrade);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'ACTIVE': return 'text-[#00ff41]';
      case 'HOLD': return 'text-[#ffea00]';
      case 'ERROR': return 'text-[#ff3333]';
      default: return 'text-gray-400';
    }
  };

  const getStatusBg = (status: string) => {
    switch (status) {
      case 'ACTIVE': return 'bg-[#00ff41]/10 border-[#00ff41]/30';
      case 'HOLD': return 'bg-[#ffea00]/10 border-[#ffea00]/30';
      case 'ERROR': return 'bg-[#ff3333]/10 border-[#ff3333]/30';
      default: return 'bg-gray-500/10 border-gray-500/30';
    }
  };

  const getRegimeIcon = (regime: string) => {
    switch (regime) {
      case 'BULL': return <TrendingUp size={14} className="text-[#00ff41]" />;
      case 'BEAR': return <TrendingDown size={14} className="text-[#ff3333]" />;
      default: return <Minus size={14} className="text-[#ffea00]" />;
    }
  };

  const formatPrice = (price: number) => {
    if (!price) return '---';
    return price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  return (
    <div className={`p-6 flex-1 text-white font-mono overflow-y-auto pb-24 ${obsMode ? 'obs-fullscreen' : ''}`}>
      <div className="flex items-center gap-3 border-b border-[#333] pb-4 mb-6">
        <FlaskConical size={28} className="text-[#00e5ff]" />
        <h1 className="text-2xl font-bold tracking-widest text-[#00e5ff]">
          SWARM DASHBOARD <span className="text-gray-500 text-sm">/ FLEET CONTROL</span>
        </h1>
        <div className="ml-auto flex items-center gap-3">
          <button
            onClick={() => setIsMockMode(!isMockMode)}
            className={`flex items-center gap-2 px-3 py-1.5 rounded border text-xs font-bold transition-all ${
              isMockMode 
                ? 'bg-purple-500/20 border-purple-500/50 text-purple-400 hover:bg-purple-500/30' 
                : 'bg-green-500/20 border-green-500/50 text-green-400 hover:bg-green-500/30'
            }`}
          >
            {isMockMode ? <Wifi size={14} /> : <WifiOff size={14} />}
            {isMockMode ? 'MOCK MODE' : 'LIVE MODE'}
          </button>
          <button
            onClick={() => { setDailyReportTrade(null); setShowDailyReport(true); }}
            className="flex items-center gap-2 px-3 py-1.5 rounded border bg-[#8b5cf6]/20 border-[#8b5cf6]/50 text-[#8b5cf6] hover:bg-[#8b5cf6]/30 text-xs font-bold transition-all"
          >
            <FileText size={14} />
            REPORTE
          </button>
          <button
            onClick={() => setObsMode(!obsMode)}
            className={`flex items-center gap-2 px-3 py-1.5 rounded border text-xs font-bold transition-all ${
              obsMode 
                ? 'bg-orange-500/20 border-orange-500/50 text-orange-400' 
                : 'bg-[#222] border-[#333] text-gray-400 hover:text-white'
            }`}
          >
            <Camera size={14} />
            {obsMode ? 'OBS ON' : 'OBS'}
          </button>
          <div className={`flex items-center gap-2 px-3 py-1.5 rounded border ${autoPilotActive ? 'bg-green-500/10 border-green-500/30' : 'bg-red-500/10 border-red-500/30'}`}>
            <Radio size={14} className={autoPilotActive ? 'text-green-400 animate-pulse' : 'text-red-400'} />
            <span className={`text-xs font-bold ${autoPilotActive ? 'text-green-400' : 'text-red-400'}`}>
              {autoPilotActive ? 'AUTO-PILOT : ONLINE' : 'AUTO-PILOT : OFFLINE'}
            </span>
          </div>
          <div className="text-xs text-gray-500">
            {totalPositions} ACTIVE POSITIONS
          </div>
        </div>
      </div>

      {systemAlerts.length > 0 && (
        <div className="mb-4 px-4 py-3 bg-red-500/20 border border-red-500/50 rounded-lg flex items-center gap-3">
          <AlertTriangle size={18} className="text-red-400 animate-pulse" />
          <div className="flex-1">
            <span className="text-red-400 font-bold text-sm">⚠️ ALERTA DE SISTEMA: </span>
            <span className="text-red-300 text-sm">{systemAlerts[0]?.message}</span>
          </div>
          <button 
            onClick={() => setSystemAlerts([])}
            className="text-gray-400 hover:text-white text-xs"
          >
            ✕
          </button>
        </div>
      )}

      <div className="mb-6 px-4 py-3 bg-[#0a0a0a]/80 border border-[#222] rounded-xl backdrop-blur-sm">
        <div className="flex items-center justify-between mb-3">
          <span className="text-xs text-gray-500 font-bold tracking-widest uppercase">Vital Signs HUD V194.0</span>
          <div className="flex items-center gap-2">
            <Signal size={14} className={systemHealth?.healthSentinel?.isMonitoring ? 'text-green-400' : 'text-gray-500'} />
            <span className="text-xs text-gray-500">
              {systemHealth?.healthSentinel?.isMonitoring ? 'MONITORING ACTIVE' : 'MONITORING OFFLINE'}
            </span>
          </div>
        </div>
        
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="flex items-center gap-3">
            <div className={`w-3 h-3 rounded-full ${
              systemHealth?.healthSentinel?.wsConnected 
                ? 'bg-green-400 animate-pulse shadow-[0_0_10px_#00ff41]' 
                : systemHealth?.staleData 
                  ? 'bg-yellow-400 animate-pulse shadow-[0_0_10px_#ffea00]'
                  : 'bg-red-500 shadow-[0_0_10px_#ff3333]'
            }`} />
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-gray-300">
                <Wifi size={12} />
                WEBSOCKET
              </div>
              <div className={`text-xs ${
                systemHealth?.healthSentinel?.wsConnected 
                  ? 'text-green-400' 
                  : systemHealth?.staleData 
                    ? 'text-yellow-400'
                    : 'text-red-400'
              }`}>
                {systemHealth?.healthSentinel?.wsConnected 
                  ? systemHealth?.staleData 
                    ? 'STALE DATA' 
                    : 'CONNECTED'
                  : 'DISCONNECTED'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className={`w-3 h-3 rounded-full ${
              systemHealth?.healthSentinel?.autoPilotHealthy || systemHealth?.isTradingActive
                ? 'bg-green-400 animate-pulse shadow-[0_0_10px_#00ff41]' 
                : 'bg-red-500 shadow-[0_0_10px_#ff3333]'
            }`} />
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-gray-300">
                <Brain size={12} />
                AUTOPILOT
              </div>
              <div className={`text-xs ${
                systemHealth?.healthSentinel?.autoPilotHealthy || systemHealth?.isTradingActive
                  ? 'text-green-400' 
                  : 'text-red-400'
              }`}>
                {systemHealth?.healthSentinel?.autoPilotHealthy || systemHealth?.isTradingActive
                  ? 'OPERATING' 
                  : 'STOPPED'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className={`w-3 h-3 rounded-full ${
              systemHealth?.healthSentinel?.emailSystemHealthy
                ? 'bg-green-400 animate-pulse shadow-[0_0_10px_#00ff41]' 
                : 'bg-red-500 shadow-[0_0_10px_#ff3333]'
            }`} />
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-gray-300">
                <Mail size={12} />
                SITREP ENGINE
              </div>
              <div className={`text-xs ${
                systemHealth?.healthSentinel?.emailSystemHealthy
                  ? 'text-green-400' 
                  : 'text-red-400'
              }`}>
                {systemHealth?.healthSentinel?.emailSystemHealthy
                  ? 'HEALTHY' 
                  : 'FAILING'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="w-3 h-3 rounded-full bg-cyan-400 animate-pulse shadow-[0_0_10px_#00e5ff]" />
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-gray-300">
                <Clock size={12} />
                LAST UPDATE
              </div>
              <div className="text-xs text-cyan-400">
                {systemHealth?.staleDataAgeSeconds 
                  ? `${systemHealth.staleDataAgeSeconds}s ago`
                  : 'LIVE'}
              </div>
            </div>
          </div>
        </div>

        {systemHealth?.healthSentinel?.consecutiveErrors && Object.keys(systemHealth.healthSentinel.consecutiveErrors).length > 0 && (
          <div className="mt-3 pt-3 border-t border-[#222]">
            <div className="text-xs text-gray-500 mb-1">Active Errors:</div>
            <div className="flex flex-wrap gap-2">
              {Object.entries(systemHealth.healthSentinel.consecutiveErrors).map(([key, count]) => (
                count > 0 && (
                  <span key={key} className="text-xs px-2 py-0.5 bg-red-500/20 text-red-400 rounded">
                    {key}: {count}
                  </span>
                )
              ))}
            </div>
          </div>
        )}
      </div>

      {isMockMode && !obsMode && (
        <div className="mb-4 px-4 py-2 bg-purple-500/10 border border-purple-500/30 rounded-lg flex items-center justify-center gap-4">
          <span className="text-xs text-purple-400 font-bold">👻 DEMO MODE ACTIVE</span>
          <span className="text-xs text-gray-400">|</span>
          <span className="text-xs text-[#00ff41]">Win Rate: {totalWinRate.toFixed(1)}%</span>
          <span className="text-xs text-gray-400">|</span>
          <span className={`text-xs font-bold ${totalActivePnl >= 0 ? 'text-[#00ff41]' : 'text-[#ff3333]'}`}>
            Total PnL: ${totalActivePnl.toFixed(2)} ({totalPnlPercent >= 0 ? '+' : ''}{totalPnlPercent.toFixed(2)}%)
          </span>
          <span className="text-xs text-gray-400">|</span>
          <span className="text-xs text-gray-500">{closedActiveTrades.length} Trades Executed</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-5 gap-4 mb-8">
        <div className="bg-[#0a0a0a] border border-[#222] rounded-lg p-3">
          <div className="flex items-center gap-2 mb-1">
            <Activity size={14} className="text-cyan-400" />
            <h4 className="text-[10px] text-gray-500 font-mono tracking-widest uppercase">Fleet Size</h4>
          </div>
          <div className="text-2xl font-bold text-white">{activeFleet.length}</div>
          <div className="text-[10px] text-gray-500 mt-1">Symbols Monitored</div>
        </div>
        <div className="bg-[#0a0a0a] border border-[#222] rounded-lg p-3">
          <div className="flex items-center gap-2 mb-1">
            <Circle size={14} className="text-[#00ff41]" />
            <h4 className="text-[10px] text-gray-500 font-mono tracking-widest uppercase">Active</h4>
          </div>
          <div className="text-2xl font-bold text-[#00ff41]">
            {activeFleet.filter(f => f.status === 'ACTIVE').length}
          </div>
          <div className="text-[10px] text-gray-500 mt-1">Trading Now</div>
        </div>
        <div className="bg-[#0a0a0a] border border-[#222] rounded-lg p-3">
          <div className="flex items-center gap-2 mb-1">
            <Minus size={14} className="text-[#ffea00]" />
            <h4 className="text-[10px] text-gray-500 font-mono tracking-widest uppercase">Hold</h4>
          </div>
          <div className="text-2xl font-bold text-[#ffea00]">
            {activeFleet.filter(f => f.status === 'HOLD').length}
          </div>
          <div className="text-[10px] text-gray-500 mt-1">Backoff Mode</div>
        </div>
        <div className="bg-[#0a0a0a] border border-[#222] rounded-lg p-3">
          <div className="flex items-center gap-2 mb-1">
            <TrendingUp size={14} className="text-[#00e5ff]" />
            <h4 className="text-[10px] text-gray-500 font-mono tracking-widest uppercase">Total PnL</h4>
          </div>
          <div className={`text-2xl font-bold ${totalActivePnl >= 0 ? 'text-[#00ff41]' : 'text-[#ff3333]'}`}>
            ${totalActivePnl.toFixed(2)}
          </div>
          <div className="text-[10px] text-gray-500 mt-1">Net Realized (Ghost)</div>
        </div>
        <div className="bg-[#0a0a0a] border border-[#222] rounded-lg p-3">
          <div className="flex items-center gap-2 mb-1">
            <FlaskConical size={14} className="text-purple-400" />
            <h4 className="text-[10px] text-gray-500 font-mono tracking-widest uppercase">ML Avg</h4>
          </div>
          <div className="text-2xl font-bold text-purple-400">
            {activeFleet.length > 0 ? (activeFleet.reduce((sum, f) => sum + f.mlConfidence, 0) / activeFleet.length).toFixed(1) : 0}%
          </div>
          <div className="text-[10px] text-gray-500 mt-1">AI Confidence</div>
        </div>
      </div>

      <div className="bg-[#0a0a0a] border border-[#222] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#111] border-b border-[#333] text-xs text-gray-500 tracking-wider">
                <th className="p-3 font-normal">SÍMBOLO</th>
                <th className="p-3 font-normal">ESTADO</th>
                <th className="p-3 font-normal">RÉGIMEN</th>
                <th className="p-3 font-normal">TRADES</th>
                <th className="p-3 font-normal">PRECIO</th>
                <th className="p-3 font-normal">PNL INDIVIDUAL</th>
                <th className="p-3 font-normal">WIN RATE</th>
                <th className="p-3 font-normal">ML CONFIDENCE</th>
                <th className="p-3 font-normal">PRECIO</th>
              </tr>
            </thead>
            <tbody className="text-sm">
              {activeFleet.length > 0 ? activeFleet.map((fleet) => (
                <tr 
                  key={fleet.symbol} 
                  onClick={() => handleRowClick(fleet.symbol)}
                  className="border-b border-[#222] hover:bg-[#151515] transition-all cursor-pointer hover:shadow-[0_0_20px_rgba(0,229,255,0.1)] group"
                >
                  <td className="p-3">
                    <div className="flex items-center gap-2">
                      <MousePointer2 size={12} className="text-[#00e5ff] opacity-0 group-hover:opacity-100 transition-opacity" />
                      <span className="font-bold text-lg text-white">{fleet.symbol}</span>
                      <span className="text-gray-500 text-xs ml-1">USDT</span>
                    </div>
                  </td>
                  <td className="p-3">
                    <span className={`inline-flex items-center gap-1.5 px-2 py-1 rounded text-xs font-bold border ${getStatusBg(fleet.status)}`}>
                      <Circle size={8} className={getStatusColor(fleet.status)} fill="currentColor" />
                      <span className={getStatusColor(fleet.status)}>{fleet.status}</span>
                    </span>
                  </td>
                  <td className="p-3">
                    <div className="flex items-center gap-1.5">
                      {getRegimeIcon(fleet.regime)}
                      <span className={`text-xs font-bold ${
                        fleet.regime === 'BULL' ? 'text-[#00ff41]' :
                        fleet.regime === 'BEAR' ? 'text-[#ff3333]' :
                        'text-[#ffea00]'
                      }`}>
                        {fleet.regime}
                      </span>
                    </div>
                  </td>
                  <td className="p-3">
                    <span className="text-white font-mono">{fleet.openTradesCount}</span>
                  </td>
                  <td className="p-3">
                    <span className="text-gray-300 font-mono">${formatPrice(fleet.currentPrice)}</span>
                  </td>
                  <td className="p-3">
                    <span className={`font-bold font-mono ${fleet.netPnl >= 0 ? 'text-[#00ff41]' : 'text-[#ff3333]'}`}>
                      {fleet.netPnl >= 0 ? '+' : ''}${fleet.netPnl.toFixed(2)}
                    </span>
                  </td>
                  <td className="p-3">
                    <div className="flex items-center gap-2">
                      <div className="w-16 h-1.5 bg-[#222] rounded-full overflow-hidden">
                        <div 
                          className={`h-full ${fleet.winRate >= 50 ? 'bg-[#00ff41]' : 'bg-[#ff3333]'}`}
                          style={{ width: `${Math.min(fleet.winRate, 100)}%` }}
                        />
                      </div>
                      <span className={`text-xs font-mono ${fleet.winRate >= 50 ? 'text-[#00ff41]' : 'text-[#ff3333]'}`}>
                        {fleet.winRate.toFixed(1)}%
                      </span>
                    </div>
                  </td>
                  <td className="p-3">
                    <div className="flex items-center gap-2">
                      <div className="w-16 h-1.5 bg-[#222] rounded-full overflow-hidden">
                        <div 
                          className="h-full bg-purple-500"
                          style={{ width: `${fleet.mlConfidence}%` }}
                        />
                      </div>
                      <span className="text-xs font-mono text-purple-400">
                        {fleet.mlConfidence.toFixed(0)}%
                      </span>
                    </div>
                  </td>
                  <td className="p-3">
                    <span className="text-[10px] text-gray-600 font-mono">
                      {new Date(fleet.lastUpdate).toLocaleTimeString('es-CO', { hour12: false })}
                    </span>
                  </td>
                </tr>
              )) : (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-gray-500 italic">
                    <div className="flex flex-col items-center gap-2">
                      <Radio size={24} className="text-cyan-500 animate-pulse" />
                      <span>Escaneando flota... conectando con nodos swarm.</span>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="mt-6 border-t border-[#222] pt-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-gray-300 tracking-wider">
            📊 TACTICAL LEDGER V195.0 <span className="text-gray-500 font-normal">(HOY)</span>
          </h3>
          <span className="text-xs text-gray-500">
            {tradeHistory.length} operaciones
          </span>
        </div>

        <div className="flex flex-wrap gap-2 mb-3">
          <select 
            value={filterSymbol}
            onChange={(e) => setFilterSymbol(e.target.value)}
            className="bg-[#111] border border-[#333] text-xs text-gray-300 px-2 py-1 rounded focus:outline-none focus:border-[#8b5cf6]"
          >
            <option value="ALL">Todos los pares</option>
            <option value="BTC">BTC</option>
            <option value="ETH">ETH</option>
            <option value="SOL">SOL</option>
            <option value="BNB">BNB</option>
            <option value="ADA">ADA</option>
          </select>

          <select 
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="bg-[#111] border border-[#333] text-xs text-gray-300 px-2 py-1 rounded focus:outline-none focus:border-[#8b5cf6]"
          >
            <option value="ALL">Todos los tipos</option>
            <option value="LONG">LONG</option>
            <option value="SHORT">SHORT</option>
          </select>

          <select 
            value={filterPnL}
            onChange={(e) => setFilterPnL(e.target.value)}
            className="bg-[#111] border border-[#333] text-xs text-gray-300 px-2 py-1 rounded focus:outline-none focus:border-[#8b5cf6]"
          >
            <option value="ALL">Todos los PnL</option>
            <option value="WIN">Ganadoras</option>
            <option value="LOSS">Perdedoras</option>
          </select>

          {(filterSymbol !== 'ALL' || filterType !== 'ALL' || filterPnL !== 'ALL') && (
            <button 
              onClick={() => { setFilterSymbol('ALL'); setFilterType('ALL'); setFilterPnL('ALL'); }}
              className="text-xs text-[#8b5cf6] hover:text-[#a78bfa] px-2 py-1"
            >
              Limpiar filtros
            </button>
          )}
        </div>

        <div className="overflow-x-auto mt-4 max-h-[400px] overflow-y-auto">
          <table className="w-full text-sm text-left text-gray-300">
            <thead className="text-xs text-gray-500 uppercase bg-[#111] border-b border-[#222] sticky top-0">
              <tr>
                <th className="px-3 py-2">Hora</th>
                <th className="px-3 py-2">Par</th>
                <th className="px-3 py-2">Tipo</th>
                <th className="px-3 py-2">Entrada</th>
                <th className="px-3 py-2">Salida</th>
                <th className="px-3 py-2">PnL</th>
              </tr>
            </thead>
            <tbody>
              {tradeHistory.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-6 text-gray-500">
                    {isMockMode ? 'Cargando datos...' : 'Sin operaciones en el historial'}
                  </td>
                </tr>
              ) : (
                tradeHistory
                  .filter(t => filterSymbol === 'ALL' || t.symbol.includes(filterSymbol))
                  .filter(t => filterType === 'ALL' || t.direction === filterType)
                  .filter(t => {
                    if (filterPnL === 'ALL') return true;
                    if (filterPnL === 'WIN') return (t.pnl || 0) > 0;
                    if (filterPnL === 'LOSS') return (t.pnl || 0) <= 0;
                    return true;
                  })
                  .slice(0, 50)
                  .map((trade) => (
                    <tr 
                      key={trade.id} 
                      onClick={() => setSelectedHistoryTrade(trade)}
                      className={`border-b border-[#222] cursor-pointer transition-colors hover:bg-[#1a1a1a] ${selectedHistoryTrade?.id === trade.id ? 'bg-[#8b5cf6]/10 border-l-2 border-l-[#8b5cf6]' : ''}`}
                    >
                      <td className="px-3 py-2 font-mono text-xs">
                        {trade.closedAt ? new Date(trade.closedAt).toLocaleString('es-CO', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-'}
                      </td>
                      <td className="px-3 py-2 font-bold">{trade.symbol}</td>
                      <td className="px-3 py-2">
                        <span className={trade.direction === 'LONG' ? 'text-emerald-500' : 'text-rose-500'}>
                          {trade.direction === 'LONG' ? '↗ LONG' : '↘ SHORT'}
                        </span>
                      </td>
                      <td className="px-3 py-2 font-mono text-xs">${trade.entryPrice.toFixed(2)}</td>
                      <td className="px-3 py-2 font-mono text-xs">${(trade.exitPrice || 0).toFixed(2)}</td>
                      <td className={`px-3 py-2 font-mono font-bold ${(trade.pnl || 0) >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                        {(trade.pnl || 0) >= 0 ? '+' : ''}{(trade.pnl || 0).toFixed(2)} USD
                        <span className="text-xs ml-1">({(trade.pnlPercent || 0).toFixed(2)}%)</span>
                      </td>
                    </tr>
                  ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="mt-4 text-[10px] text-center text-gray-600">
        {isMockMode && (
          <span className="text-purple-400">👻 GHOST HISTORY V170.1 ACTIVE</span>
        )}
        {!isMockMode && (
          <span className="text-[#00ff41]">🔴 LIVE DATA MODE</span>
        )}
        {' | '}
        {isMockMode ? `Total Mock Trades: ${mockTrades.length}` : `Real Trades: ${totalPositions}`}
        {' | '}
        Click any row to view trade autopsy
      </div>

      <div className={`mt-2 text-[9px] text-center ${isMockMode ? 'text-yellow-600' : 'text-gray-500'}`}>
        {isMockMode ? '⚠️ DATOS DE DEMOSTRACIÓN. NO ES CONSEJO FINANCIERO. RESULTADOS PASADOS NO GARANTIZAN FUTUROS.' : 'Trading involves risk. Past performance does not guarantee future results.'}
      </div>

      {(selectedTrade || selectedHistoryTrade) && (
        <TradeAutopsyModal 
          trade={selectedHistoryTrade || selectedTrade || mockTrades[0]} 
          onClose={() => {
            setSelectedTrade(null);
            setSelectedHistoryTrade(null);
          }} 
        />
      )}

      {showDailyReport && (
        <TradeAutopsyModal
          trade={dailyReportTrade || mockTrades[0]}
          initialShowDailyReport={true}
          onClose={() => {
            setShowDailyReport(false);
            setDailyReportTrade(null);
          }}
        />
      )}
    </div>
  );
}