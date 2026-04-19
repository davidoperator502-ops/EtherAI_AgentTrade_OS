import React, { useState, useEffect } from 'react';
import { ShieldAlert, Server, Activity, Power, Lock, Cpu, Radar, Video, Users, TrendingUp, Loader2, AlertCircle, Zap, AlertTriangle, Terminal, DollarSign, TrendingDown, BarChart3, CreditCard, Clock, Settings, Play, Target } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import TradingViewChart from './TradingViewChart';
import FleetControlWidgetUltimate from './FleetControlWidgetUltimate';
import PortfolioMatrixWidget from './PortfolioMatrixWidget';
import HedgeFund3DView from './HedgeFund3DView';

interface ForceOrder {
  id: string;
  side: string;
  size: number;
  symbol: string;
  timestamp: number;
  success: boolean;
}

export const AdminPanelView = () => {
  const navigate = useNavigate();
  const [nodeMode, setNodeMode] = useState<'TESTNET' | 'LIVE' | 'OFFLINE'>('OFFLINE');
  const [autoPilot, setAutoPilot] = useState(false);
  const [streamMode, setStreamMode] = useState(false);
  const [isProcessingEnv, setIsProcessingEnv] = useState(false);
  const [isProcessingPilot, setIsProcessingPilot] = useState(false);
  const [isProcessingStream, setIsProcessingStream] = useState(false);
  const [isRestarting, setIsRestarting] = useState(false);
  const [adminPassword, setAdminPassword] = useState(import.meta.env.VITE_ADMIN_KEY || localStorage.getItem('adminKey') || '0000');
  const [isAuthenticated, setIsAuthenticated] = useState(() => (import.meta.env.VITE_ADMIN_KEY || localStorage.getItem('adminKey') === '0000') ? true : false);
  const [leads, setLeads] = useState<Array<{ email: string; ref: string; timestamp: number; status: string }>>([]);
  const [leadsLoading, setLeadsLoading] = useState(false);
  const [leadsError, setLeadsError] = useState<string | null>(null);
  const [conversionRate, setConversionRate] = useState(0);
  
  // Force Trade Suite
  const [forceHistory, setForceHistory] = useState<ForceOrder[]>([]);
  const [confirmRequired, setConfirmRequired] = useState(true);
  const [isExecuting, setIsExecuting] = useState(false);
  
  // Institutional Metrics Dashboard
  const [metrics, setMetrics] = useState<any>(null);
  
  // Multi-Symbol Live Prices
  const [livePrices, setLivePrices] = useState<Record<string, number>>({
    'BTCUSDT': 0,
    'ETHUSDT': 0,
    'SOLUSDT': 0,
    'BNBUSDT': 0,
    'ADAUSDT': 0,
    'XRPUSDT': 0
  });
  const [selectedSymbol, setSelectedSymbol] = useState<string>('BTCUSDT');
  
  const availableSymbols = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'ADAUSDT', 'XRPUSDT'];
  
  // Price Alerts System
  const [alerts, setAlerts] = useState<Array<{
    id: string;
    symbol: string;
    targetPrice: number;
    direction: string;
    createdAt: number;
    triggered: boolean;
  }>>([]);
  const [newAlertPrice, setNewAlertPrice] = useState<string>('');
  const [newAlertDirection, setNewAlertDirection] = useState<'above' | 'below'>('above');
  const [isCreatingAlert, setIsCreatingAlert] = useState(false);
  
  // Machine Learning Signals
  const [mlSignals, setMlSignals] = useState<Array<{
    symbol: string;
    price: number;
    rsi: string;
    action: string;
    trend: string;
    error?: boolean;
  }>>([]);

  // Backtesting Engine
  const [backtestParams, setBacktestParams] = useState({
    symbol: 'BTC/USDT',
    days: 30,
    initialBalance: 10000,
    riskPercent: 2
  });
  const [backtestResults, setBacktestResults] = useState<any>(null);
  const [isBacktesting, setIsBacktesting] = useState(false);
  const [optimizationResult, setOptimizationResult] = useState<any>(null);
  const [isOptimizing, setIsOptimizing] = useState(false);
  const [isDeploying, setIsDeploying] = useState(false);
  const [skynetStatus, setSkynetStatus] = useState<any>(null);

  const runBacktest = async () => {
    setIsBacktesting(true);
    try {
      const res = await fetch('http://158.180.47.254:3001/api/backtest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(backtestParams)
      });
      const data = await res.json();
      if (data.summary) setBacktestResults(data.summary);
    } catch (e) {
      console.error(e);
    } finally {
      setIsBacktesting(false);
    }
  };

  const runOptimization = async () => {
    setIsOptimizing(true);
    setOptimizationResult(null);
    try {
      const res = await fetch('http://158.180.47.254:3001/api/optimize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          symbol: backtestParams.symbol, 
          days: backtestParams.days, 
          initialBalance: backtestParams.initialBalance 
        })
      });
      const data = await res.json();
      if (data.success && data.optimization) {
        setOptimizationResult(data.optimization);
      }
    } catch (e) {
      console.error("Error optimizando:", e);
    } finally {
      setIsOptimizing(false);
    }
  };

  const applyStrategyToAutoPilot = async () => {
    if (!optimizationResult?.topStrategy) return;
    setIsDeploying(true);
    try {
      const strategy = {
        emaShort: optimizationResult.topStrategy.emaShort,
        emaLong: optimizationResult.topStrategy.emaLong,
        rsiBuyThreshold: optimizationResult.topStrategy.rsiBuyThreshold,
        rsiSellThreshold: optimizationResult.topStrategy.rsiSellThreshold,
        slPercent: parseFloat(optimizationResult.topStrategy.slPercent) / 100,
        tpPercent: parseFloat(optimizationResult.topStrategy.tpPercent) / 100,
        tradeSize: 0.001
      };
      
      const res = await fetch('http://158.180.47.254:3001/api/strategy/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': adminPassword },
        body: JSON.stringify({ strategy })
      });
      const data = await res.json();
      if (data.success) {
        setSkynetStatus(data.activeStrategy);
        alert(`🦸‍♂️ SUERO INYECTADO!\n\nSkynet v${data.activeStrategy.version} ARMADO\n\nEMA(${strategy.emaShort}/${strategy.emaLong})\nRSI(${strategy.rsiBuyThreshold}/${strategy.rsiSellThreshold})\n\nEl Auto-Pilot ahora opera con tu estrategia óptima.`);
      } else {
        alert('❌ Error: ' + (data.error || 'Desconocido'));
      }
    } catch (e) {
      console.error("Error deployando estrategia:", e);
      alert('❌ Error de conexión con el servidor.');
    } finally {
      setIsDeploying(false);
    }
  };

  const disableSkynet = async () => {
    try {
      await fetch('http://158.180.47.254:3001/api/strategy/disable', { method: 'POST' });
      setSkynetStatus({ enabled: false });
      alert('⛔ Skynet 2.0 DESACTIVADO');
    } catch (e) {
      console.error("Error:", e);
    }
  };

  useEffect(() => {
    if (!isAuthenticated) return;

    const checkStatus = async () => {
      try {
        const res = await fetch('http://158.180.47.254:3001/api/admin/status');
        const data = await res.json();
        setNodeMode(data.mode);
        setAutoPilot(data.autoPilot);
        setStreamMode(data.streamMode);
      } catch (error) {
        setNodeMode('OFFLINE');
        console.error("Ghost Node Inalcanzable.");
      }
    };
    
    const fetchLeads = async () => {
      setLeadsLoading(true);
      setLeadsError(null);
      try {
        const res = await fetch('http://158.180.47.254:3001/api/admin/leads', {
          headers: { 'x-admin-key': adminPassword }
        });
        if (!res.ok) throw new Error('Unauthorized');
        const data = await res.json();
        setLeads(data.leads);
        setConversionRate(parseFloat(data.conversionRate));
      } catch (error) {
        setLeadsError('Sin conexión al servidor de leads');
      } finally {
        setLeadsLoading(false);
      }
    };
    
    checkStatus();
    fetchLeads();
    
    const leadsInterval = setInterval(fetchLeads, 10000);
    
    const fetchMetrics = async () => {
      try {
        const res = await fetch('http://158.180.47.254:3001/api/metrics/institutional');
        const data = await res.json();
        setMetrics(data);
      } catch (error) {
        console.error("Ghost Node Metrics Inalcanzable.");
      }
    };
    
    fetchMetrics();
    const metricsInterval = setInterval(fetchMetrics, 3000);
    
    const fetchLivePrices = async () => {
      try {
        const prices: Record<string, number> = {};
        for (const sym of availableSymbols) {
          try {
            const res = await fetch(`/api/ticker/${sym.replace('USDT', '').replace('BNB', 'BNB').replace('ADA', 'ADA').replace('XRP', 'XRP')}`);
            const data = await res.json();
            prices[sym] = data.price || 0;
          } catch (e) {
            prices[sym] = 0;
          }
        }
        setLivePrices(prices);
      } catch (error) {
        console.error("Error fetching live prices:", error);
      }
    };
    
    fetchLivePrices();
    const pricesInterval = setInterval(fetchLivePrices, 2000);
    
    const fetchAlerts = async () => {
      try {
        const res = await fetch('http://158.180.47.254:3001/api/alerts/price');
        const data = await res.json();
        setAlerts(data.alerts || []);
      } catch (error) {
        console.error("Error fetching alerts:", error);
      }
    };
    
    fetchAlerts();
    const alertsInterval = setInterval(fetchAlerts, 5000);
    
    const fetchMLSignals = async () => {
      try {
        const res = await fetch('http://158.180.47.254:3001/api/ml/signals');
        const data = await res.json();
        setMlSignals(data.signals || []);
      } catch (error) {
        console.error("Error fetching ML signals:", error);
      }
    };
    
    fetchMLSignals();
    const mlSignalsInterval = setInterval(fetchMLSignals, 5000);
    
    return () => {
      clearInterval(leadsInterval);
      clearInterval(metricsInterval);
      clearInterval(pricesInterval);
      clearInterval(alertsInterval);
      clearInterval(mlSignalsInterval);
    };
  }, [isAuthenticated, adminPassword]);

  const createAlert = async () => {
    if (!newAlertPrice || parseFloat(newAlertPrice) <= 0) {
      alert('Ingresa un precio válido');
      return;
    }
    setIsCreatingAlert(true);
    try {
      const res = await fetch('http://158.180.47.254:3001/api/alerts/price', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol: selectedSymbol,
          targetPrice: parseFloat(newAlertPrice),
          direction: newAlertDirection
        })
      });
      const data = await res.json();
      if (data.success) {
        setAlerts(prev => [...prev, data.alert]);
        setNewAlertPrice('');
        window.dispatchEvent(new CustomEvent('marcusNarrate', { 
          detail: `🔔 Alerta creada: ${selectedSymbol.replace('USDT', '')} ${newAlertDirection === 'above' ? '>' : '<'} $${newAlertPrice}` 
        }));
      }
    } catch (error) {
      alert('Error al crear alerta');
    } finally {
      setIsCreatingAlert(false);
    }
  };

  const deleteAlert = async (id: string) => {
    try {
      await fetch(`/api/alerts/price/${id}`, { method: 'DELETE' });
      setAlerts(prev => prev.filter(a => a.id !== id));
    } catch (error) {
      console.error("Error deleting alert:", error);
    }
  };

  const toggleEnvironment = async () => {
    setIsProcessingEnv(true);
    const newMode = nodeMode === 'TESTNET' ? 'LIVE' : 'TESTNET';
    
    try {
      const res = await fetch('http://158.180.47.254:3001/api/admin/toggle-mode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': adminPassword },
        body: JSON.stringify({ newMode })
      });
      
      const data = await res.json();
      if (res.ok && data.success) {
        setNodeMode(data.mode);
        window.dispatchEvent(new CustomEvent('marcusNarrate', { detail: `Entorno operativo cambiado a ${data.mode}.` }));
      }
    } catch (error) {
      alert("Error de conexión con Ghost Node.");
    } finally {
      setIsProcessingEnv(false);
    }
  };

  const toggleAutoPilot = async () => {
    setIsProcessingPilot(true);
    const newState = !autoPilot;
    
    try {
      const res = await fetch('http://158.180.47.254:3001/api/toggle-autopilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': adminPassword },
        body: JSON.stringify({ enabled: newState })
      });
      
      const data = await res.json();
      if (res.ok && data.success) {
        setAutoPilot(newState);
        window.dispatchEvent(new CustomEvent('marcusNarrate', { 
          detail: newState 
            ? "Auto-Pilot enganchado. Iniciando monitoreo de posiciones en milisegundos. Riesgo custodiado." 
            : "Auto-Pilot desenganchado. Control devuelto a manual." 
        }));
      }
    } catch (error) {
      alert("Error conectando al motor autonomo.");
    } finally {
      setIsProcessingPilot(false);
    }
  };

  const toggleStreamMode = async () => {
    setIsProcessingStream(true);
    const newState = !streamMode;
    
    try {
      const res = await fetch('http://158.180.47.254:3001/api/toggle-stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': adminPassword },
        body: JSON.stringify({ enabled: newState })
      });
      
      const data = await res.json();
      if (res.ok && data.success) {
        setStreamMode(newState);
        window.dispatchEvent(new CustomEvent('marcusNarrate', { 
          detail: newState ? "Motor de transmision activado. Alimentando datos al HUD." : "Transmision detenida." 
        }));
      }
    } catch (error) {
      alert("Error conectando al Ghost Node.");
    } finally {
      setIsProcessingStream(false);
    }
  };

  const restartBackend = async () => {
    if (!confirm('⚠️ ¿REINICIAR BACKEND? Esto reiniciará el servidor.')) return;
    setIsRestarting(true);
    try {
      const res = await fetch('http://158.180.47.254:3001/api/admin/restart-backend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': adminPassword }
      });
      const data = await res.json();
      if (data.success) {
        window.dispatchEvent(new CustomEvent('marcusNarrate', { detail: 'Reiniciando backend... reconectando.' }));
        setTimeout(() => window.location.reload(), 3000);
      }
    } catch (error) {
      alert("Error al reiniciar backend.");
    } finally {
      setIsRestarting(false);
    }
  };

  const executeForceTrade = async (side: 'buy' | 'sell') => {
    const sizes: Record<string, number> = {
      'BTCUSDT': 0.0005,
      'ETHUSDT': 0.01,
      'SOLUSDT': 0.1
    };
    const size = sizes[selectedSymbol] || 0.0005;
    const symbolName = selectedSymbol.replace('USDT', '/USDT');
    
    if (confirmRequired) {
      const confirmed = window.confirm(`⚠️ CONFIRMACION DE OPERACION\n\nEstas a punto de ejecutar:\n• Tipo: ${side === 'buy' ? 'LONG' : 'SHORT'}\n• Cantidad: ${size} ${selectedSymbol.replace('USDT', '')}\n• Simbolo: ${symbolName}\n• Precio actual: $${livePrices[selectedSymbol]?.toFixed(2) || 'N/A'}\n\n¿Proceder?`);
      if (!confirmed) return;
    }

    setIsExecuting(true);
    try {
      const res = await fetch('http://158.180.47.254:3001/api/force-market', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          symbol: selectedSymbol,
          side,
          size
        })
      });
      
      const data = await res.json();
      
      const order: ForceOrder = {
        id: data.orderId || `ERR-${Date.now()}`,
        side: side.toUpperCase(),
        size: size,
        symbol: symbolName,
        timestamp: Date.now(),
        success: data.success || false
      };
      
      setForceHistory(prev => [order, ...prev].slice(0, 10));
      
      if (data.success) {
        window.dispatchEvent(new CustomEvent('marcusNarrate', { 
          detail: `🚀 FORCE ${side.toUpperCase()} ${size} ${selectedSymbol.replace('USDT', '')}\nOrden: ${order.id}` 
        }));
      } else {
        alert(`Error en force trade: ${data.error || 'Unknown error'}`);
      }
    } catch (error) {
      alert("Error conectando al servidor de force trade.");
    } finally {
      setIsExecuting(false);
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="absolute inset-0 flex items-center justify-center bg-neutral-950 p-6 z-[100]">
        <div className="w-full max-w-sm bg-black/80 border border-red-500/30 rounded-3xl p-8 flex flex-col items-center">
          <ShieldAlert className="w-12 h-12 text-red-500 mb-6 animate-pulse" />
          <h2 className="text-2xl font-black text-white uppercase tracking-widest mb-6">Master Control</h2>
          <input 
            type="password" value={adminPassword} onChange={(e) => setAdminPassword(e.target.value)}
            placeholder="Admin Secret Key"
            className="w-full bg-neutral-900 border border-white/10 rounded-xl px-4 py-3 text-center text-white font-mono mb-6 outline-none"
          />
          <button onClick={async () => {
            if (!adminPassword) return;
            const res = await fetch('http://158.180.47.254:3001/api/admin/leads', { headers: { 'x-admin-key': adminPassword }});
            if (res.ok) setIsAuthenticated(true);
          }} className="w-full py-3 bg-red-600/20 text-red-500 border border-red-500/50 rounded-xl font-bold uppercase tracking-widest">
            Authenticate
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="absolute inset-0 flex flex-col p-6 md:p-10 bg-neutral-950 overflow-y-auto">
      <div className="flex justify-between items-end border-b border-white/10 pb-6 mb-8">
        <div>
          <h2 className="text-3xl font-black text-white flex items-center gap-3">
            <Server className="w-8 h-8 text-cyan-500" /> Nexus Command
          </h2>
          <p className="text-xs text-neutral-500 uppercase tracking-widest">Ghost Node Pro 13.0</p>
        </div>
        <button onClick={() => navigate(-1)} className="text-xs text-neutral-500 hover:text-white uppercase font-mono border border-white/10 px-4 py-2 rounded-full">Cerrar</button>
      </div>

      {/* ========== SANTO GRIAL VISUAL: GRÁFICO TRADINGVIEW ========== */}
      <div className="mb-8">
        <TradingViewChart symbol="BTCUSDT" interval="1h" height={350} />
      </div>

      <div className="max-w-4xl mx-auto w-full grid gap-8">
        
        {/* ========== DASHBOARD INSTITUCIONAL (LIVE) ========== */}
        <div className="p-6 rounded-3xl bg-slate-900/50 border border-slate-700/50 backdrop-blur-sm">
          <div className="flex justify-between items-center mb-6">
            <h3 className="text-lg font-black text-white uppercase flex items-center gap-3">
              <BarChart3 className="text-emerald-400" /> 
              Métricas Institucionales (LIVE)
            </h3>
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></div>
              <span className="text-xs text-emerald-400 font-mono uppercase">Sincronizado</span>
            </div>
          </div>
          
          {metrics ? (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Card 1: Equity */}
              <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-4 backdrop-blur-sm">
                <div className="flex items-center gap-2 mb-2">
                  <DollarSign className="w-4 h-4 text-cyan-400" />
                  <span className="text-xs text-slate-400 uppercase tracking-wider">Equity</span>
                </div>
                <p className="text-2xl font-black text-white">
                  ${metrics?.summary?.equity?.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) || '0.00'}
                </p>
              </div>
              
              {/* Card 2: PnL Neto */}
              <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-4 backdrop-blur-sm">
                <div className="flex items-center gap-2 mb-2">
                  {metrics?.summary?.totalPnL >= 0 ? (
                    <TrendingUp className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <TrendingDown className="w-4 h-4 text-rose-400" />
                  )}
                  <span className="text-xs text-slate-400 uppercase tracking-wider">PnL Neto</span>
                </div>
                <p className={`text-2xl font-black ${metrics?.summary?.totalPnL >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {metrics?.summary?.totalPnL >= 0 ? '+' : ''}
                  ${metrics?.summary?.totalPnL?.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) || '0.00'}
                </p>
              </div>
              
              {/* Card 3: Trading Stats */}
              <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-4 backdrop-blur-sm">
                <div className="flex items-center gap-2 mb-2">
                  <BarChart3 className="w-4 h-4 text-purple-400" />
                  <span className="text-xs text-slate-400 uppercase tracking-wider">Trading Stats</span>
                </div>
                <div className="flex flex-col">
                  <p className="text-xl font-black text-white">{typeof metrics?.trading?.winRate === 'number' ? metrics?.trading?.winRate?.toFixed(1) : metrics?.trading?.winRate || '0.0'}%</p>
                  <p className="text-xs text-slate-500">Win Rate</p>
                </div>
                <div className="mt-2 pt-2 border-t border-slate-700">
                  <p className="text-sm text-slate-300">{metrics?.trading?.totalTrades || 0} Trades</p>
                </div>
              </div>
              
              {/* Card 4: Fees */}
              <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-4 backdrop-blur-sm">
                <div className="flex items-center gap-2 mb-2">
                  <CreditCard className="w-4 h-4 text-amber-400/80" />
                  <span className="text-xs text-slate-400 uppercase tracking-wider">Fees Pagados</span>
                </div>
                <p className="text-2xl font-black text-amber-400/80">
                  ${metrics?.fees?.totalFees?.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) || '0.00'}
                </p>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="w-6 h-6 text-emerald-400 animate-spin mr-3" />
              <span className="text-slate-400 text-sm">Sincronizando con Shadow Engine...</span>
            </div>
          )}
        </div>

        {/* ========== LIVE PRICES MULTI-SYMBOL ========== */}
        <div className="p-6 rounded-3xl bg-slate-900/50 border border-slate-700/50 backdrop-blur-sm">
          <div className="flex justify-between items-center mb-6">
            <h3 className="text-lg font-black text-white uppercase flex items-center gap-3">
              <Activity className="text-cyan-400" /> 
              Live Prices (Multi-Token)
            </h3>
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse"></div>
              <span className="text-xs text-cyan-400 font-mono uppercase">Real-Time</span>
            </div>
          </div>
          
          <div className="grid grid-cols-3 gap-4">
            {Object.entries(livePrices).map(([symbol, price]) => (
              <div 
                key={symbol}
                onClick={() => setSelectedSymbol(symbol)}
                className={`bg-slate-800/50 border rounded-xl p-4 backdrop-blur-sm cursor-pointer transition-all hover:scale-105 ${
                  selectedSymbol === symbol 
                    ? 'border-cyan-500 shadow-[0_0_20px_rgba(6,182,212,0.3)]' 
                    : 'border-slate-700 hover:border-slate-500'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs text-slate-400 uppercase tracking-wider">{symbol.replace('USDT', '')}</span>
                  <span className={`text-xs font-bold px-2 py-1 rounded ${selectedSymbol === symbol ? 'bg-cyan-500/20 text-cyan-400' : 'bg-slate-700 text-slate-500'}`}>
                    {selectedSymbol === symbol ? 'SELECTED' : 'SELECT'}
                  </span>
                </div>
                <p className="text-2xl font-black text-white">
                  ${price > 0 ? price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '---'}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* ========== MACHINE LEARNING SIGNALS ========== */}
        <div className="p-6 rounded-3xl bg-gradient-to-br from-purple-900/20 to-slate-900/50 border border-purple-500/50 backdrop-blur-sm">
          <div className="flex justify-between items-center mb-6">
            <h3 className="text-lg font-black text-white uppercase flex items-center gap-3">
              <Cpu className="text-purple-400 animate-pulse" /> 
              Cerebro Cuántico: ML Signals
            </h3>
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-purple-400 animate-pulse"></div>
              <span className="text-xs text-purple-400 font-mono uppercase">Neural Network Active</span>
            </div>
          </div>
          
          {mlSignals.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {mlSignals.map((signal, index) => {
                const borderColor = signal.action === 'BUY' || signal.action === 'STRONG_BUY' 
                  ? 'border-emerald-500' 
                  : signal.action === 'SELL' || signal.action === 'STRONG_SELL' 
                  ? 'border-rose-500' 
                  : 'border-slate-500';
                const badgeBg = signal.action === 'BUY' || signal.action === 'STRONG_BUY' 
                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/50' 
                  : signal.action === 'SELL' || signal.action === 'STRONG_SELL' 
                  ? 'bg-rose-500/20 text-rose-400 border-rose-500/50' 
                  : 'bg-slate-500/20 text-slate-400 border-slate-500/50';
                const rsiValue = parseFloat(signal.rsi || '50');
                const rsiColor = rsiValue < 30 ? 'text-emerald-400' : rsiValue > 70 ? 'text-rose-400' : 'text-cyan-400';
                
                return (
                  <div 
                    key={signal.symbol || index}
                    className={`bg-slate-800/40 border-l-4 ${borderColor} rounded-r-xl p-4 shadow-lg hover:shadow-purple-500/10 transition-all hover:scale-105`}
                  >
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-2xl font-black text-white">{signal.symbol}</span>
                      <span className={`text-xs font-bold px-3 py-1 rounded-full border ${badgeBg}`}>
                        {signal.action === 'STRONG_BUY' ? '★ BUY' : signal.action === 'STRONG_SELL' ? '★ SELL' : signal.action}
                      </span>
                    </div>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-slate-400 uppercase">RSI (14)</span>
                        <span className={`text-lg font-bold ${rsiColor}`}>{signal.rsi}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-slate-400 uppercase">Trend</span>
                        <span className={`text-sm font-semibold ${signal.trend === 'bullish' ? 'text-emerald-400' : signal.trend === 'bearish' ? 'text-rose-400' : 'text-slate-400'}`}>
                          {signal.trend === 'bullish' ? '↗ Bullish' : signal.trend === 'bearish' ? '↘ Bearish' : '→ Neutral'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between pt-2 border-t border-slate-700">
                        <span className="text-xs text-slate-400 uppercase">Price</span>
                        <span className="text-sm font-mono text-cyan-400">
                          ${signal.price?.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) || '---'}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-12">
              <div className="w-12 h-12 border-4 border-purple-500/30 border-t-purple-400 rounded-full animate-spin mb-4"></div>
              <p className="text-purple-400 text-sm font-medium animate-pulse">Calibrando modelos neuronales...</p>
              <p className="text-slate-500 text-xs mt-1">Entrenando redes cuánticas</p>
            </div>
          )}
        </div>
        {/* ========== FIN ML SIGNALS ========== */}

        {/* ========== MÁQUINA DEL TIEMPO: BACKTESTING ENGINE ========== */}
        <div className="p-6 rounded-3xl bg-slate-900/60 border border-blue-500/30 backdrop-blur-sm">
          <div className="flex justify-between items-center mb-6">
            <h3 className="text-lg font-black text-white uppercase flex items-center gap-3">
              <Clock className="text-blue-400" /> 
              Máquina del Tiempo: Backtesting Engine
            </h3>
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-blue-400 animate-pulse"></div>
              <span className="text-xs text-blue-400 font-mono uppercase">Historical Simulation</span>
            </div>
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Columna Izquierda: Parámetros */}
            <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-5">
              <h4 className="text-sm font-bold text-slate-300 uppercase mb-4 flex items-center gap-2">
                <Settings className="w-4 h-4 text-slate-400" /> Parámetros de Simulación
              </h4>
              
              <div className="space-y-4">
                <div>
                  <label className="text-xs text-slate-400 uppercase mb-1 block">Moneda</label>
                  <select
                    value={backtestParams.symbol}
                    onChange={(e) => setBacktestParams({...backtestParams, symbol: e.target.value})}
                    className="w-full bg-slate-700 border border-slate-600 text-white rounded-lg px-3 py-2 text-sm"
                  >
                    <option value="BTC/USDT">BTC/USDT</option>
                    <option value="ETH/USDT">ETH/USDT</option>
                    <option value="SOL/USDT">SOL/USDT</option>
                  </select>
                </div>
                
                <div>
                  <label className="text-xs text-slate-400 uppercase mb-1 block">Días de Simulación</label>
                  <input
                    type="number"
                    value={backtestParams.days}
                    onChange={(e) => setBacktestParams({...backtestParams, days: parseInt(e.target.value) || 30})}
                    className="w-full bg-slate-700 border border-slate-600 text-white rounded-lg px-3 py-2 text-sm"
                    min={1}
                    max={365}
                  />
                </div>
                
                <div>
                  <label className="text-xs text-slate-400 uppercase mb-1 block">Balance Inicial ($)</label>
                  <input
                    type="number"
                    value={backtestParams.initialBalance}
                    onChange={(e) => setBacktestParams({...backtestParams, initialBalance: parseFloat(e.target.value) || 10000})}
                    className="w-full bg-slate-700 border border-slate-600 text-white rounded-lg px-3 py-2 text-sm"
                    min={100}
                  />
                </div>
                
                <div>
                  <label className="text-xs text-slate-400 uppercase mb-1 block">Riesgo por Trade (%)</label>
                  <input
                    type="number"
                    value={backtestParams.riskPercent}
                    onChange={(e) => setBacktestParams({...backtestParams, riskPercent: parseFloat(e.target.value) || 2})}
                    className="w-full bg-slate-700 border border-slate-600 text-white rounded-lg px-3 py-2 text-sm"
                    min={0.1}
                    max={10}
                    step={0.1}
                  />
                </div>
                
                <button
                  onClick={runBacktest}
                  disabled={isBacktesting}
                  className="w-full mt-2 bg-blue-600 hover:bg-blue-500 disabled:bg-blue-800 text-white font-bold py-3 rounded-xl transition-all flex items-center justify-center gap-2"
                >
                  {isBacktesting ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      Simulando...
                    </>
                  ) : (
                    <>
                      <Play className="w-5 h-5" />
                      Ejecutar Simulación Histórica
                    </>
                  )}
                </button>

                {/* BOTÓN DE AUTO-OPTIMIZACIÓN IA */}
                <button
                  onClick={runOptimization}
                  disabled={isOptimizing || isBacktesting}
                  className="w-full mt-3 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 disabled:from-purple-800 disabled:to-indigo-800 text-white font-bold py-3 rounded-xl transition-all flex justify-center items-center gap-2 shadow-lg shadow-purple-500/20"
                >
                  {isOptimizing ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      🧠 Procesando 2,300+ combinaciones...
                    </>
                  ) : (
                    <>
                      ✨ Auto-Optimizar Estrategia (IA)
                    </>
                  )}
                </button>
              </div>
            </div>
            
            {/* Columna Derecha: Resultados */}
            <div className="md:col-span-2">
              {backtestResults ? (
                <div className="grid grid-cols-2 gap-4">
                  {/* Balance Final */}
                  <div className={`bg-slate-800/50 border rounded-xl p-5 ${backtestResults.finalBalance >= backtestParams.initialBalance ? 'border-emerald-500/50' : 'border-rose-500/50'}`}>
                    <div className="flex items-center gap-2 mb-2">
                      <DollarSign className={`w-4 h-4 ${backtestResults.finalBalance >= backtestParams.initialBalance ? 'text-emerald-400' : 'text-rose-400'}`} />
                      <span className="text-xs text-slate-400 uppercase">Balance Final</span>
                    </div>
                    <p className={`text-3xl font-black ${backtestResults.finalBalance >= backtestParams.initialBalance ? 'text-emerald-400' : 'text-rose-400'}`}>
                      ${backtestResults.finalBalance?.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      vs ${backtestParams.initialBalance.toLocaleString()} inicial
                    </p>
                  </div>
                  
                  {/* Total Return */}
                  <div className={`bg-slate-800/50 border rounded-xl p-5 ${backtestResults.totalReturn >= 0 ? 'border-emerald-500/50' : 'border-rose-500/50'}`}>
                    <div className="flex items-center gap-2 mb-2">
                      <TrendingUp className={`w-4 h-4 ${backtestResults.totalReturn >= 0 ? 'text-emerald-400' : 'text-rose-400'}`} />
                      <span className="text-xs text-slate-400 uppercase">Total Return</span>
                    </div>
                    <p className={`text-3xl font-black ${backtestResults.totalReturn >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {backtestResults.totalReturn >= 0 ? '+' : ''}{backtestResults.totalReturn?.toFixed(2)}%
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      En {backtestParams.days} días
                    </p>
                  </div>
                  
                  {/* Win Rate */}
                  <div className="bg-slate-800/50 border border-cyan-500/50 rounded-xl p-5">
                    <div className="flex items-center gap-2 mb-2">
                      <Target className="w-4 h-4 text-cyan-400" />
                      <span className="text-xs text-slate-400 uppercase">Win Rate</span>
                    </div>
                    <p className="text-3xl font-black text-cyan-400">
                      {backtestResults.winRate?.toFixed(1)}%
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      {backtestResults.winningTrades || 0} trades ganados de {backtestResults.totalTrades || 0}
                    </p>
                  </div>
                  
                  {/* Total Trades */}
                  <div className="bg-slate-800/50 border border-slate-600 rounded-xl p-5">
                    <div className="flex items-center gap-2 mb-2">
                      <BarChart3 className="w-4 h-4 text-slate-400" />
                      <span className="text-xs text-slate-400 uppercase">Total Trades</span>
                    </div>
                    <p className="text-3xl font-black text-slate-300">
                      {backtestResults.totalTrades || 0}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      Operaciones ejecutadas
                    </p>
                  </div>
                </div>
              ) : (
                <div className="h-full flex flex-col items-center justify-center bg-slate-800/30 border border-dashed border-slate-600 rounded-xl p-12 text-center">
                  <Clock className="w-16 h-16 text-slate-600 mb-4" />
                  <p className="text-slate-400 font-bold text-lg">Configura los parámetros</p>
                  <p className="text-slate-500 text-sm mt-2">Viaja en el tiempo para probar el algoritmo</p>
                  <p className="text-slate-600 text-xs mt-4">Presiona "Ejecutar Simulación Histórica"</p>
                </div>
              )}

              {/* TARJETA DIAMANTE: RESULTADOS DE OPTIMIZACIÓN IA */}
              {optimizationResult && (
                <div className="mt-6 bg-gradient-to-br from-purple-900/50 via-slate-900/80 to-indigo-900/50 border-2 border-purple-500/50 rounded-2xl p-6 shadow-2xl shadow-purple-500/20">
                  <div className="flex items-center gap-3 mb-4">
                    <div className="w-10 h-10 rounded-full bg-gradient-to-r from-purple-500 to-indigo-500 flex items-center justify-center">
                      <span className="text-xl">🧠</span>
                    </div>
                    <div>
                      <h4 className="text-lg font-black text-white">Estrategia Óptima Encontrada</h4>
                      <p className="text-xs text-purple-400">2,304 combinaciones probadas en {backtestParams.days} días</p>
                    </div>
                  </div>
                  
                  <div className="grid grid-cols-2 gap-4">
                    {/* EMA Parameters */}
                    <div className="bg-slate-800/70 border border-purple-500/30 rounded-xl p-4">
                      <p className="text-xs text-slate-400 uppercase mb-2">EMA Strategy</p>
                      <div className="flex items-center gap-4">
                        <div className="text-center">
                          <p className="text-xs text-purple-400">Corta</p>
                          <p className="text-2xl font-black text-emerald-400">{optimizationResult.topStrategy?.emaShort}</p>
                        </div>
                        <div className="text-slate-500 text-xl">/</div>
                        <div className="text-center">
                          <p className="text-xs text-purple-400">Larga</p>
                          <p className="text-2xl font-black text-blue-400">{optimizationResult.topStrategy?.emaLong}</p>
                        </div>
                      </div>
                    </div>

                    {/* RSI Parameters */}
                    <div className="bg-slate-800/70 border border-purple-500/30 rounded-xl p-4">
                      <p className="text-xs text-slate-400 uppercase mb-2">RSI Filters</p>
                      <div className="flex items-center gap-4">
                        <div className="text-center">
                          <p className="text-xs text-emerald-400">Buy RSI &lt;</p>
                          <p className="text-2xl font-black text-emerald-400">{optimizationResult.topStrategy?.rsiBuyThreshold}</p>
                        </div>
                        <div className="text-slate-500 text-xl">/</div>
                        <div className="text-center">
                          <p className="text-xs text-rose-400">Sell RSI &gt;</p>
                          <p className="text-2xl font-black text-rose-400">{optimizationResult.topStrategy?.rsiSellThreshold}</p>
                        </div>
                      </div>
                    </div>

                    {/* Win Rate */}
                    <div className="bg-slate-800/70 border border-purple-500/30 rounded-xl p-4">
                      <p className="text-xs text-slate-400 uppercase mb-1">Win Rate</p>
                      <p className={`text-3xl font-black ${optimizationResult.topStrategy?.winRate >= 50 ? 'text-emerald-400' : 'text-amber-400'}`}>
                        {optimizationResult.topStrategy?.winRate}%
                      </p>
                      <p className="text-xs text-slate-500 mt-1">
                        {optimizationResult.topStrategy?.wins}W / {optimizationResult.topStrategy?.losses}L
                      </p>
                    </div>

                    {/* Total Return */}
                    <div className="bg-slate-800/70 border border-purple-500/30 rounded-xl p-4">
                      <p className="text-xs text-slate-400 uppercase mb-1">Retorno Simulado</p>
                      <p className={`text-3xl font-black ${optimizationResult.topStrategy?.totalReturn >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {optimizationResult.topStrategy?.totalReturn >= 0 ? '+' : ''}{optimizationResult.topStrategy?.totalReturn}%
                      </p>
                      <p className="text-xs text-slate-500 mt-1">
                        Balance: ${optimizationResult.topStrategy?.finalBalance?.toLocaleString()}
                      </p>
                    </div>
                  </div>

                  {/* SL/TP Info */}
                  <div className="mt-4 flex items-center justify-center gap-6 text-xs">
                    <span className="text-slate-400">SL: <span className="text-rose-400 font-bold">{optimizationResult.topStrategy?.slPercent}</span></span>
                    <span className="text-slate-400">|</span>
                    <span className="text-slate-400">TP: <span className="text-emerald-400 font-bold">{optimizationResult.topStrategy?.tpPercent}</span></span>
                    <span className="text-slate-400">|</span>
                    <span className="text-slate-400">Trades: <span className="text-cyan-400 font-bold">{optimizationResult.topStrategy?.totalTrades}</span></span>
                  </div>

                  {/* 🦸‍♂️ BOTÓN ÉPICO: INYECTAR SUERO */}
                  <button 
                    onClick={applyStrategyToAutoPilot}
                    disabled={isDeploying || isOptimizing}
                    className="w-full mt-6 bg-gradient-to-r from-emerald-600 to-cyan-500 hover:from-emerald-500 hover:to-cyan-400 disabled:from-gray-600 disabled:to-gray-500 text-white font-black py-4 rounded-2xl shadow-lg border-2 border-white/30 uppercase tracking-[3px] transition-all flex items-center justify-center gap-3 animate-pulse hover:animate-none"
                  >
                    {isDeploying ? (
                      <>
                        <Loader2 className="w-6 h-6 animate-spin" />
                        🔄 Inyectando Suero...
                      </>
                    ) : (
                      <>
                        <span className="text-2xl">🦸‍♂️</span>
                        INYECTAR SUERO DEL CAPITÁN AMÉRICA QUANT
                      </>
                    )}
                  </button>

                  {/* Estado de Skynet */}
                  {skynetStatus?.enabled && (
                    <div className="mt-4 bg-emerald-500/20 border border-emerald-500/50 rounded-xl p-3 text-center">
                      <p className="text-emerald-400 font-bold text-sm">⚡ SKYNET 2.0 ARMADO</p>
                      <p className="text-emerald-300/70 text-xs">v{skynetStatus.version} | EMA({skynetStatus.emaShort}/{skynetStatus.emaLong})</p>
                      <button 
                        onClick={disableSkynet}
                        className="mt-2 text-xs text-rose-400 hover:text-rose-300 underline"
                      >
                        Desactivar Auto-Pilot IA
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
        {/* ========== FIN BACKTESTING ENGINE ========== */}

        {/* ========== PRICE ALERTS SYSTEM ========== */}
        <div className="p-6 rounded-3xl bg-slate-900/50 border border-amber-500/50 backdrop-blur-sm">
          <div className="flex justify-between items-center mb-6">
            <h3 className="text-lg font-black text-white uppercase flex items-center gap-3">
              <AlertCircle className="text-amber-400" /> 
              Price Alerts
            </h3>
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-amber-400 animate-pulse"></div>
              <span className="text-xs text-amber-400 font-mono uppercase">{alerts.length} Active</span>
            </div>
          </div>
          
          {/* Create Alert Form */}
          <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-4 mb-4">
            <div className="grid grid-cols-4 gap-3">
              <select 
                value={selectedSymbol}
                onChange={(e) => setSelectedSymbol(e.target.value)}
                className="bg-slate-700 border border-slate-600 text-white rounded-lg px-3 py-2 text-sm"
              >
                <option value="BTCUSDT">BTC</option>
                <option value="ETHUSDT">ETH</option>
                <option value="SOLUSDT">SOL</option>
                <option value="BNBUSDT">BNB</option>
                <option value="ADAUSDT">ADA</option>
                <option value="XRPUSDT">XRP</option>
              </select>
              <select 
                value={newAlertDirection}
                onChange={(e) => setNewAlertDirection(e.target.value as 'above' | 'below')}
                className="bg-slate-700 border border-slate-600 text-white rounded-lg px-3 py-2 text-sm"
              >
                <option value="above">↑ Above</option>
                <option value="below">↓ Below</option>
              </select>
              <input
                type="number"
                value={newAlertPrice}
                onChange={(e) => setNewAlertPrice(e.target.value)}
                placeholder={`Target price (${livePrices[selectedSymbol]?.toFixed(2) || '---'})`}
                className="bg-slate-700 border border-slate-600 text-white rounded-lg px-3 py-2 text-sm"
              />
              <button
                onClick={createAlert}
                disabled={isCreatingAlert}
                className="bg-amber-500 hover:bg-amber-400 text-black font-bold rounded-lg px-4 py-2 text-sm transition-colors disabled:opacity-50"
              >
                {isCreatingAlert ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : 'Create Alert'}
              </button>
            </div>
          </div>
          
          {/* Alerts List */}
          {alerts.length > 0 ? (
            <div className="space-y-2">
              {alerts.map((alert) => (
                <div 
                  key={alert.id}
                  className={`bg-slate-800/50 border rounded-xl p-3 flex items-center justify-between ${
                    alert.triggered ? 'border-emerald-500/50' : 'border-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className={`w-2 h-2 rounded-full ${alert.triggered ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'}`}></span>
                    <span className="text-white font-bold">{alert.symbol.replace('USDT', '')}</span>
                    <span className={`text-sm ${alert.direction === 'above' ? 'text-emerald-400' : 'text-red-400'}`}>
                      {alert.direction === 'above' ? '↑' : '↓'} ${alert.targetPrice.toLocaleString()}
                    </span>
                    {alert.triggered && (
                      <span className="text-xs bg-emerald-500/20 text-emerald-400 px-2 py-1 rounded">TRIGGERED</span>
                    )}
                  </div>
                  <button
                    onClick={() => deleteAlert(alert.id)}
                    className="text-slate-500 hover:text-red-400 transition-colors"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-6 text-slate-500">
              <AlertCircle className="w-8 h-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No active alerts</p>
            </div>
          )}
        </div>
        {/* ========== FIN PRICE ALERTS ========== */}

        <div className={`p-8 rounded-3xl border transition-all ${nodeMode === 'LIVE' ? 'bg-red-900/10 border-red-500/50' : 'bg-cyan-900/10 border-cyan-500/50'}`}>
          <div className="flex justify-between mb-8">
            <h3 className="text-2xl font-black text-white uppercase flex items-center gap-3">
              <Activity className={nodeMode === 'LIVE' ? 'text-red-500' : 'text-cyan-500'} /> System Environment
            </h3>
            <div className={`px-4 py-2 rounded-full border text-xs font-black uppercase flex items-center gap-2 ${nodeMode === 'LIVE' ? 'border-red-500 text-red-500 animate-pulse' : 'border-cyan-500 text-cyan-400'}`}>
              {nodeMode === 'LIVE' ? 'REAL FUNDS' : nodeMode}
            </div>
          </div>
          <div className="flex items-center gap-6 bg-black/50 p-6 rounded-2xl border border-white/5">
            <div className="flex-1">
              <p className="text-white font-bold">Modo Producción (LIVE)</p>
              <p className="text-xs text-neutral-500">Las órdenes usarán capital real de Binance.</p>
            </div>
            <button onClick={toggleEnvironment} disabled={isProcessingEnv} className={`relative w-16 h-8 rounded-full transition-colors ${nodeMode === 'LIVE' ? 'bg-red-600' : 'bg-neutral-700'}`}>
              <div className={`absolute top-1 left-1 w-6 h-6 rounded-full bg-white transition-transform ${nodeMode === 'LIVE' ? 'translate-x-8' : ''}`} />
            </button>
          </div>
        </div>

        <div className={`p-8 rounded-3xl border transition-all ${autoPilot ? 'bg-purple-900/10 border-purple-500/50 shadow-[0_0_40px_rgba(168,85,247,0.15)]' : 'bg-neutral-900/50 border-white/5'}`}>
          <div className="flex justify-between mb-8">
            <h3 className="text-2xl font-black text-white uppercase flex items-center gap-3">
              <Cpu className={autoPilot ? 'text-purple-400 animate-pulse' : 'text-neutral-500'} /> 
              Cerebro Cuantico
            </h3>
            <div className={`px-4 py-2 rounded-full border text-xs font-black uppercase flex items-center gap-2 ${autoPilot ? 'bg-purple-500/20 border-purple-500 text-purple-300 animate-pulse' : 'bg-neutral-800 border-neutral-600 text-neutral-500'}`}>
               {autoPilot && <Radar className="w-3 h-3 animate-spin" />}
               {autoPilot ? 'WATCHER ACTIVE' : 'MANUAL'}
            </div>
          </div>
          <div className="flex items-center gap-6 bg-black/50 p-6 rounded-2xl border border-white/5">
            <div className="flex-1">
              <p className="text-white font-bold">Activar Auto-Pilot Mode</p>
              <p className="text-xs text-neutral-500">El Ghost Node vigilara posiciones cada 3 segundos, cerrara en Take Profit y aplicara Stop Loss segun tu Risk Twin. Alertas directas a Telegram.</p>
            </div>
            <button onClick={toggleAutoPilot} disabled={isProcessingPilot} className={`relative w-16 h-8 rounded-full transition-colors ${autoPilot ? 'bg-purple-600' : 'bg-neutral-700'}`}>
              <div className={`absolute top-1 left-1 w-6 h-6 rounded-full bg-white transition-transform ${autoPilot ? 'translate-x-8' : ''}`} />
            </button>
          </div>
        </div>

        <div className={`p-8 rounded-3xl border transition-all ${streamMode ? 'bg-emerald-900/10 border-emerald-500/50 shadow-[0_0_40px_rgba(16,185,129,0.15)]' : 'bg-neutral-900/50 border-white/5'}`}>
          <div className="flex justify-between mb-8">
            <h3 className="text-2xl font-black text-white uppercase flex items-center gap-3">
              <Video className={streamMode ? 'text-emerald-400 animate-pulse' : 'text-neutral-500'} /> 
              Transmision 24/7
            </h3>
            <div className={`px-4 py-2 rounded-full border text-xs font-black uppercase flex items-center gap-2 ${streamMode ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300 animate-pulse' : 'bg-neutral-800 border-neutral-600 text-neutral-500'}`}>
               <div className={`w-2 h-2 rounded-full ${streamMode ? 'bg-emerald-400 animate-pulse' : 'bg-neutral-500'}`}></div>
               {streamMode ? 'ON AIR' : 'OFFLINE'}
            </div>
          </div>
          <div className="flex items-center gap-6 bg-black/50 p-6 rounded-2xl border border-white/5">
            <div className="flex-1">
              <p className="text-white font-bold">Activar Stream Node</p>
              <p className="text-xs text-neutral-500">Inicia el motor asincrono que alimenta la vista `/stream-hud` con datos, PnL y "pensamientos" para la captura en OBS Studio.</p>
            </div>
            <button onClick={toggleStreamMode} disabled={isProcessingStream} className={`relative w-16 h-8 rounded-full transition-colors ${streamMode ? 'bg-emerald-600' : 'bg-neutral-700'}`}>
              <div className={`absolute top-1 left-1 w-6 h-6 rounded-full bg-white transition-transform ${streamMode ? 'translate-x-8' : ''}`} />
            </button>
          </div>
        </div>

        {/* ========== BOTÓN DE REINICIO ========== */}
        <div className="p-8 rounded-3xl border border-red-500/30 bg-red-900/5 shadow-[0_0_30px_rgba(239,68,68,0.1)]">
          <div className="flex justify-between mb-8">
            <h3 className="text-2xl font-black text-white uppercase flex items-center gap-3">
              <Server className="text-red-500" /> 
              Control del Sistema
            </h3>
            <div className="px-4 py-2 rounded-full border border-red-500/50 bg-red-500/10 text-xs font-black uppercase text-red-400 flex items-center gap-2">
               <AlertTriangle className="w-3 h-3" />
               PELIGRO
            </div>
          </div>
          <div className="flex items-center gap-6 bg-black/50 p-6 rounded-2xl border border-white/5">
            <div className="flex-1">
              <p className="text-white font-bold">Reiniciar Backend</p>
              <p className="text-xs text-neutral-500">Detiene y reinicia el servidor. Útil cuando hay procesos pegados en los puertos 3001/3002.</p>
            </div>
            <button 
              onClick={restartBackend} 
              disabled={isRestarting}
              className="px-6 py-3 bg-red-600 hover:bg-red-700 disabled:bg-neutral-700 text-white font-bold rounded-xl transition-all flex items-center gap-2"
            >
              {isRestarting ? <Loader2 className="w-5 h-5 animate-spin" /> : <Power className="w-5 h-5" />}
              {isRestarting ? 'REINICIANDO...' : 'REINICIAR'}
            </button>
          </div>
        </div>

        {/* ========== FLEET COMMAND ULTIMATE ========== */}
        <div className="rounded-3xl">
          <FleetControlWidgetUltimate />
        </div>

        {/* ========== HEDGE FUND MATRIX V92.1 ========== */}
        <div className="rounded-3xl">
          <PortfolioMatrixWidget />
        </div>

        {/* ========== HEDGE FUND 3D VIEW ========== */}
        <div className="rounded-3xl">
          <HedgeFund3DView />
        </div>

        {/* ========== ZONA CALIENTE: EJECUCION TACTICA ========== */}
        <div className="p-8 rounded-3xl border border-orange-500/30 bg-orange-900/5 shadow-[0_0_30px_rgba(249,115,22,0.1)]">
          <div className="flex justify-between mb-8">
            <h3 className="text-2xl font-black text-white uppercase flex items-center gap-3">
              <Zap className="text-orange-500" /> 
              Ejecucion Tactica (Demo Only)
            </h3>
            <div className="px-4 py-2 rounded-full border border-orange-500/50 bg-orange-500/10 text-xs font-black uppercase text-orange-400 flex items-center gap-2">
               <AlertTriangle className="w-3 h-3" />
               DEMO TRADING
            </div>
          </div>
          
          {/* Switch de confirmacion */}
          <div className="flex items-center gap-4 mb-8 bg-black/50 p-4 rounded-xl border border-orange-500/20">
            <div className="flex items-center gap-3">
              <Lock className="w-5 h-5 text-orange-400" />
              <span className="text-white font-bold">Confirmacion Obligatoria</span>
            </div>
            <button 
              onClick={() => setConfirmRequired(!confirmRequired)} 
              className={`relative w-14 h-7 rounded-full transition-colors ml-auto ${confirmRequired ? 'bg-orange-600' : 'bg-neutral-700'}`}
            >
              <div className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white transition-transform ${confirmRequired ? 'translate-x-7' : ''}`} />
            </button>
          </div>

          {/* Botones de Force Trade */}
          <div className="grid grid-cols-2 gap-4 mb-8">
            <button
              onClick={() => executeForceTrade('buy')}
              disabled={isExecuting || nodeMode === 'LIVE'}
              className="group relative overflow-hidden p-6 rounded-2xl bg-gradient-to-r from-emerald-600 to-cyan-600 border border-emerald-400/50 hover:border-emerald-300 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <div className="absolute inset-0 bg-gradient-to-r from-emerald-500/20 to-cyan-500/20 opacity-0 group-hover:opacity-100 transition-opacity" />
              <div className="relative">
                <p className="text-3xl mb-2">🚀</p>
                <p className="text-white font-black text-xl uppercase">FORCE LONG</p>
                <p className="text-emerald-200 text-sm font-mono">
                  {selectedSymbol === 'BTCUSDT' ? '0.0005 BTC' : selectedSymbol === 'ETHUSDT' ? '0.01 ETH' : '0.1 SOL'}
                </p>
              </div>
            </button>
            
            <button
              onClick={() => executeForceTrade('sell')}
              disabled={isExecuting || nodeMode === 'LIVE'}
              className="group relative overflow-hidden p-6 rounded-2xl bg-gradient-to-r from-red-600 to-orange-600 border border-red-400/50 hover:border-red-300 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <div className="absolute inset-0 bg-gradient-to-r from-red-500/20 to-orange-500/20 opacity-0 group-hover:opacity-100 transition-opacity" />
              <div className="relative">
                <p className="text-3xl mb-2">🩸</p>
                <p className="text-white font-black text-xl uppercase">FORCE SHORT</p>
                <p className="text-red-200 text-sm font-mono">
                  {selectedSymbol === 'BTCUSDT' ? '0.0005 BTC' : selectedSymbol === 'ETHUSDT' ? '0.01 ETH' : '0.1 SOL'}
                </p>
              </div>
            </button>
          </div>

          {/* Historial de Force Trades */}
          {forceHistory.length > 0 && (
            <div className="bg-black/50 rounded-2xl border border-orange-500/20 overflow-hidden">
              <div className="flex items-center gap-3 px-6 py-4 border-b border-orange-500/20">
                <Terminal className="w-4 h-4 text-orange-400" />
                <span className="text-orange-400 text-xs font-black uppercase tracking-widest">Historial de Tacticas</span>
              </div>
              <div className="max-h-48 overflow-y-auto">
                {forceHistory.map((order, index) => (
                  <div 
                    key={`${order.id}-${index}`} 
                    className={`flex items-center justify-between px-6 py-3 border-b border-white/5 ${index % 2 === 0 ? 'bg-neutral-900/30' : ''}`}
                  >
                    <div className="flex items-center gap-4">
                      <span className={`text-xs font-bold px-2 py-1 rounded ${order.side === 'BUY' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-red-500/20 text-red-400'}`}>
                        {order.side}
                      </span>
                      <span className="text-neutral-400 text-sm font-mono">{order.size} BTC</span>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className="text-neutral-500 text-xs font-mono">{order.id}</span>
                      <span className="text-neutral-600 text-xs">
                        {new Date(order.timestamp).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {nodeMode === 'LIVE' && (
            <div className="mt-4 p-4 rounded-xl bg-red-900/20 border border-red-500/30 flex items-center gap-3">
              <AlertTriangle className="w-5 h-5 text-red-500" />
              <p className="text-red-400 text-sm">Modo LIVE activo. Los botones de Force Trade estan deshabilitados para proteger tu capital real.</p>
            </div>
          )}
        </div>
        {/* ========== FIN ZONA CALIENTE ========== */}

        <div className="p-8 rounded-3xl bg-neutral-900/50 border border-white/5">
          <div className="flex justify-between mb-8">
            <h3 className="text-2xl font-black text-white uppercase flex items-center gap-3">
              <Users className="text-cyan-400" />
              Embudo de Adquisicion (Leads)
            </h3>
            <div className="px-4 py-2 rounded-full border border-cyan-500/50 bg-cyan-500/10 text-xs font-black uppercase text-cyan-400 flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse"></div>
              LIVE SYNC
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 mb-8">
            <div className="bg-black/50 border border-white/5 rounded-2xl p-6">
              <div className="flex items-center gap-3 mb-3">
                <Users className="w-5 h-5 text-cyan-400" />
                <span className="text-xs text-neutral-500 uppercase tracking-widest">Total de Leads</span>
              </div>
              <p className="text-4xl font-black text-cyan-400">{leads.length}</p>
            </div>
            <div className="bg-black/50 border border-white/5 rounded-2xl p-6">
              <div className="flex items-center gap-3 mb-3">
                <TrendingUp className="w-5 h-5 text-emerald-400" />
                <span className="text-xs text-neutral-500 uppercase tracking-widest">Tasa de Conversion</span>
              </div>
              <p className="text-4xl font-black text-emerald-400">{conversionRate}%</p>
            </div>
          </div>

          {leadsLoading && leads.length === 0 ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="w-8 h-8 text-cyan-400 animate-spin mr-3" />
              <span className="text-neutral-400">Sincronizando leads...</span>
            </div>
          ) : leadsError && leads.length === 0 ? (
            <div className="flex items-center justify-center py-12 bg-red-900/10 rounded-2xl border border-red-500/20">
              <AlertCircle className="w-8 h-8 text-red-400 mr-3" />
              <span className="text-red-400">{leadsError}</span>
            </div>
          ) : leads.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <Users className="w-12 h-12 text-neutral-700 mb-4" />
              <p className="text-neutral-500">No hay leads capturados</p>
              <p className="text-xs text-neutral-600 mt-1">Los leads de la Landing Vortex apareceran aqui</p>
            </div>
          ) : (
            <div className="bg-black/50 rounded-2xl border border-white/5 overflow-hidden">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-white/5">
                    <th className="px-6 py-4 text-left text-xs font-black text-neutral-500 uppercase tracking-widest">Email</th>
                    <th className="px-6 py-4 text-left text-xs font-black text-neutral-500 uppercase tracking-widest">Fecha / Hora</th>
                    <th className="px-6 py-4 text-left text-xs font-black text-neutral-500 uppercase tracking-widest">Origen</th>
                    <th className="px-6 py-4 text-left text-xs font-black text-neutral-500 uppercase tracking-widest">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {leads.slice(0, 10).map((lead, index) => (
                    <tr key={`${lead.email}-${lead.timestamp}`} className={`border-b border-white/5 ${index % 2 === 0 ? 'bg-neutral-900/30' : ''}`}>
                      <td className="px-6 py-4 text-white font-mono text-sm">{lead.email}</td>
                      <td className="px-6 py-4 text-neutral-400 text-sm">
                        {new Date(lead.timestamp).toLocaleDateString('es-ES', { 
                          day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
                        })}
                      </td>
                      <td className="px-6 py-4">
                        <span className="px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 text-xs font-bold uppercase">
                          {lead.ref || 'direct'}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <span className="px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-bold uppercase">
                          Nuevo Lead
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {leads.length > 10 && (
                <div className="px-6 py-3 bg-neutral-900/50 text-center text-xs text-neutral-500">
                  Mostrando 10 de {leads.length} leads
                </div>
              )}
            </div>
          )}
        </div>

      </div>
    </div>
  );
};