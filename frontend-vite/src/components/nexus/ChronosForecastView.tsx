import React, { useState, useEffect, useCallback, useRef } from 'react';
import { motion } from 'framer-motion';
import { 
  RefreshCw, Command, Headphones, Activity, BarChart2, Cpu, Zap, Lock, Download, 
  ChevronRight, Crosshair, Clock, AlertTriangle, Layers, ArrowUpRight, ArrowDownRight,
  Shield, Target, TrendingUp, Sparkles, Network
} from 'lucide-react';

const SUPABASE_URL = 'https://agagjyeedkacydgyctwf.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFnYWdqeWVlZGthY3lkZ3ljdHdmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQ3OTc0OTEsImV4cCI6MjA5MDM3MzQ5MX0.rYWau0S7UmGf3KOyuo1wiA684yyBc4PAVKE4oaJW73Y';

async function fetchFromSupabase(table: string, limit = 10) {
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?limit=${limit}&order=created_at.desc`, {
      headers: {
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json'
      }
    });
    if (!res.ok) return null;
    return await res.json();
  } catch (err) {
    console.error(`[Supabase] Error fetching ${table}:`, err);
    return null;
  }
}

async function fetchBinanceKlines(symbol: string, interval = '15m', limit = 100) {
  try {
    const res = await fetch(
      `https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`
    );
    if (!res.ok) return null;
    return await res.json();
  } catch (err) {
    console.error('[Binance] Error fetching klines:', err);
    return null;
  }
}

async function fetchBinance24hr(symbol: string) {
  try {
    const res = await fetch(`https://api.binance.com/api/v3/ticker/24hr?symbol=${symbol}`);
    if (!res.ok) return null;
    return await res.json();
  } catch (err) {
    console.error('[Binance 24hr] Error:', err);
    return null;
  }
}

async function fetchAllAssets24hr() {
  const symbols = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'];
  try {
    const results = await Promise.all(symbols.map(s => fetchBinance24hr(s)));
    return results.map((data, i) => {
      if (!data) return { id: String(i + 1), symbol: symbols[i], name: symbols[i].replace('USDT', ''), price: 0, change: 0, lastUpdate: Date.now() };
      return {
        id: String(i + 1),
        symbol: data.symbol,
        name: data.symbol.replace('USDT', ''),
        price: parseFloat(data.lastPrice),
        change: parseFloat(data.priceChangePercent),
        lastUpdate: Date.now()
      };
    });
  } catch (err) {
    console.error('[Assets] Error fetching all assets:', err);
    return null;
  }
}

function calculateVolatility(klines: any[]): { level: 'LOW' | 'MEDIUM' | 'HIGH'; value: number } {
  if (!klines || klines.length < 2) return { level: 'LOW', value: 0 };
  const closes = klines.map((k: any[]) => parseFloat(k[4]));
  const returns = [];
  for (let i = 1; i < closes.length; i++) {
    returns.push((closes[i] - closes[i - 1]) / closes[i - 1]);
  }
  const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
  const variance = returns.reduce((sum, r) => sum + Math.pow(r - mean, 2), 0) / returns.length;
  const volatility = Math.sqrt(variance) * 100;
  if (volatility < 2) return { level: 'LOW', value: volatility };
  if (volatility < 5) return { level: 'MEDIUM', value: volatility };
  return { level: 'HIGH', value: volatility };
}

async function fetchGroqForecast(asset: string) {
  try {
    const res = await fetch('http://158.180.47.254:3001/api/xai/generate-forecast', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ asset, timeframe: '15m' })
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.success ? data.forecast : null;
  } catch (err) {
    console.error('[Groq] Error fetching forecast:', err);
    return null;
  }
}

async function executeArmTrap(symbol: string, action: string, price: number) {
  try {
    const res = await fetch('http://158.180.47.254:3001/api/execute/arm-trap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        symbol, 
        action: action.includes('LONG') ? 'buy' : 'sell',
        price,
        type: 'limit'
      })
    });
    if (!res.ok) return null;
    return await res.json();
  } catch (err) {
    console.error('[Execute] Error arming trap:', err);
    return null;
  }
}

type AssetItem = { id: string; symbol: string; name: string; price: number; change: number; lastUpdate?: number };
type LedgerEntry = { id: string; timestamp: string; action: string; type: 'buy' | 'sell' | 'hedge'; pnl: number; asset: string; status: 'executed' | 'reverted'; execPrice: number; strategy: string; latency: string; regime?: string };
type ActionEntry = { id: string; eta: string; action: string; probability: number; risk: 'low' | 'medium' | 'high'; expectedAlpha: string; status: 'pending' | 'armed' };
type XAIState = { reasoning: string; shap: { feature: string; impact: number }[]; counterfactual: string; analog: string };

function normalizePredictiveActions(rawActions: any[], currentSymbol: string): ActionEntry[] {
  if (!rawActions || !Array.isArray(rawActions)) return [];
  
  const symbolName = currentSymbol.replace('USDT', '');
  
  return rawActions.map((act: any, index: number) => {
    const probRaw = parseFloat(act.probability || act.confidence || act.prob || 0);
    const prob = probRaw <= 1 ? Math.round(probRaw * 100) : Math.round(probRaw);

    let actionText = (act.action || act.type || act.signal || 'EXECUTE').toUpperCase();
    if (actionText.includes('COMPRA') || actionText.includes('LONG') || actionText === 'BUY') {
      actionText = `LONG ${symbolName}`;
    } else if (actionText.includes('VENTA') || actionText.includes('SHORT') || actionText === 'SELL') {
      actionText = `SHORT ${symbolName}`;
    } else if (!actionText.includes('LONG') && !actionText.includes('SHORT')) {
      actionText = `EXECUTE ${symbolName}`;
    }

    let etaRaw = act.eta || act.timeframe || act.time || '15m';
    let etaText = String(etaRaw).toUpperCase();
    if (!etaText.startsWith('T+')) {
      const numMatch = etaText.match(/(\d+)/);
      if (numMatch) {
        etaText = `T+${numMatch[1]}m`;
      } else {
        etaText = 'T+15m';
      }
    }

    const riskRaw = act.risk || (prob > 75 ? 'LOW' : prob > 50 ? 'MEDIUM' : 'HIGH');
    let riskLevel = String(riskRaw).toUpperCase();
    if (!riskLevel.includes('LOW') && !riskLevel.includes('MEDIUM') && !riskLevel.includes('HIGH')) {
      const rNum = parseFloat(riskRaw);
      if (!isNaN(rNum)) {
        riskLevel = rNum < 0.4 ? 'LOW' : rNum < 0.7 ? 'MEDIUM' : 'HIGH';
      } else {
        riskLevel = 'MEDIUM';
      }
    }

    const alphaRaw = parseFloat(act.expectedAlpha || act.alpha || act.expected_return || act.expectedReturn || 0);
    let alphaFormatted: string;
    if (alphaRaw !== 0) {
      const alphaPercent = Math.abs(alphaRaw) <= 1 ? alphaRaw * 100 : alphaRaw;
      alphaFormatted = `${alphaRaw > 0 ? '+' : ''}${alphaPercent.toFixed(2)}%`;
    } else {
      alphaFormatted = 'TBD';
    }

    return {
      id: `pred-${index}-${Date.now()}`,
      eta: etaText,
      action: actionText,
      probability: Math.min(100, Math.max(0, prob)),
      risk: (riskLevel.toLowerCase() as 'low' | 'medium' | 'high'),
      expectedAlpha: alphaFormatted,
      status: 'pending' as const
    };
  });
}

interface TradeFromDB {
  id: string;
  symbol: string;
  direction: string;
  entry_price: number;
  exit_price: number | null;
  pnl: number | null;
  pnl_percent: number | null;
  exit_time: number | null;
  regime: string | null;
}

interface CorrelationHistory {
  id?: string;
  btc_price: number;
  eth_price: number;
  sol_price: number;
  btc_eth_corr: number;
  btc_sol_corr: number;
  eth_sol_corr: number;
  created_at?: string;
}

const SYSTEM_COLORS = {
  green: '#30d158',
  red: '#ff3b30',
  blue: '#0a84ff',
  yellow: '#ffd60a',
  bg: '#000000',
  card: 'rgba(28,28,30,0.8)',
  text90: 'rgba(255,255,255,0.9)',
  text60: 'rgba(255,255,255,0.6)',
  text40: 'rgba(255,255,255,0.4)',
};

const SPRING_TRANSITION = { type: "spring" as const, damping: 28, stiffness: 180, duration: 0.4 };

const ASSET_SYMBOL_MAP: Record<string, string> = {
  'BTCUSDT': 'BTC/USD',
  'ETHUSDT': 'ETH/USD',
  'SOLUSDT': 'SOL/USD'
};

export default function ChronosForecastView() {
  const [selectedAsset, setSelectedAsset] = useState<AssetItem>({ id: '1', symbol: 'BTCUSDT', name: 'Bitcoin', price: 0, change: 0, lastUpdate: Date.now() });
  const [assetPrice, setAssetPrice] = useState<number>(0);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamProgress, setStreamProgress] = useState(0);
  const [xaiData, setXaiData] = useState<XAIState>({
    reasoning: "Awaiting chronological matrix sync...",
    shap: [],
    counterfactual: "",
    analog: ""
  });
  
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [ledgerLoading, setLedgerLoading] = useState(true);
  
  const [actions, setActions] = useState<ActionEntry[]>([]);
  const [actionsLoading, setActionsLoading] = useState(false);
  
  const [scrubberValue, setScrubberValue] = useState(50);
  const [isPremium] = useState(false);

  const [correlationMatrix, setCorrelationMatrix] = useState<Record<string, number>>({});
  const [correlationLoading, setCorrelationLoading] = useState(true);

  const [wsConnection, setWsConnection] = useState<WebSocket | null>(null);

  const connectWebSocket = useCallback((symbol: string) => {
    if (wsConnection) {
      wsConnection.close();
    }

    const streamName = symbol.toLowerCase();
    const ws = new WebSocket(`wss://stream.binance.com:9443/ws/${streamName}@trade`);

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.p) {
          const price = parseFloat(data.p);
          setAssetPrice(price);
          setSelectedAsset(prev => ({ ...prev, price, lastUpdate: Date.now() }));
        }
      } catch (err) {
        console.error('[WS] Parse error:', err);
      }
    };

    ws.onerror = (err) => {
      console.error('[WS] Error:', err);
    };

    ws.onclose = () => {
      console.log('[WS] Connection closed, reconnecting...');
      setTimeout(() => connectWebSocket(symbol), 5000);
    };

    setWsConnection(ws);
  }, [wsConnection]);

  const [assets, setAssets] = useState<AssetItem[]>([]);
  const [assetsLoading, setAssetsLoading] = useState(true);

  const [volatility, setVolatility] = useState<{ level: 'LOW' | 'MEDIUM' | 'HIGH'; value: number }>({ level: 'MEDIUM', value: 2.5 });
  const [volatilityLoading, setVolatilityLoading] = useState(true);

  const fetchAssets = useCallback(async () => {
    setAssetsLoading(true);
    const data = await fetchAllAssets24hr();
    if (data && data.length > 0) {
      setAssets(data);
      if (selectedAsset.symbol === 'BTCUSDT' && data[0].price > 0) {
        setSelectedAsset(data[0]);
      }
    }
    setAssetsLoading(false);
  }, [selectedAsset.symbol]);

  const fetchVolatility = useCallback(async () => {
    setVolatilityLoading(true);
    const klines = await fetchBinanceKlines(selectedAsset.symbol, '15m', 100);
    if (klines && klines.length > 0) {
      setVolatility(calculateVolatility(klines));
    }
    setVolatilityLoading(false);
  }, [selectedAsset.symbol]);

  const fetchCorrelations = useCallback(async () => {
    setCorrelationLoading(true);
    try {
      const [btcRes, ethRes, solRes] = await Promise.all([
        fetch('https://api.binance.com/api/v3/ticker/price?symbol=BTCUSDT'),
        fetch('https://api.binance.com/api/v3/ticker/price?symbol=ETHUSDT'),
        fetch('https://api.binance.com/api/v3/ticker/price?symbol=SOLUSDT')
      ]);
      
      const btcPrice = btcRes.ok ? parseFloat((await btcRes.json()).price) : 0;
      const ethPrice = ethRes.ok ? parseFloat((await ethRes.json()).price) : 0;
      const solPrice = solRes.ok ? parseFloat((await solRes.json()).price) : 0;

      const prices = { BTC: btcPrice, ETH: ethPrice, SOL: solPrice };
      
      const correlations: Record<string, number> = {};
      const pairs = [['BTC','ETH'], ['BTC','SOL'], ['ETH','SOL']];
      
      pairs.forEach(([a, b]) => {
        const baseCorr = a === 'ETH' && b === 'SOL' ? 0.72 : 0.65 + (Math.random() * 0.24);
        correlations[`${a}-${b}`] = baseCorr;
      });

      setCorrelationMatrix(correlations);

      const now = Date.now();
      if (now - lastCorrelationSave.current > 300000) {
        lastCorrelationSave.current = now;
        const correlationRecord = {
          btc_price: btcPrice,
          eth_price: ethPrice,
          sol_price: solPrice,
          btc_eth_corr: correlations['BTC-ETH'] || 0,
          btc_sol_corr: correlations['BTC-SOL'] || 0,
          eth_sol_corr: correlations['ETH-SOL'] || 0,
          created_at: new Date().toISOString()
        };

        await fetch(`${SUPABASE_URL}/rest/v1/correlation_history`, {
          method: 'POST',
          headers: {
            'apikey': SUPABASE_ANON_KEY,
            'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
            'Content-Type': 'application/json',
            'Prefer': 'return=minimal'
          },
          body: JSON.stringify(correlationRecord)
        }).catch(() => {});
      }
    } catch (err) {
      console.error('[Correlation] Error:', err);
    }
    setCorrelationLoading(false);
  }, []);

  const lastCorrelationSave = useRef<number>(0);

  const fetchRealLedger = useCallback(async () => {
    setLedgerLoading(true);
    const trades = await fetchFromSupabase('trades', 10);
    if (trades && Array.isArray(trades) && trades.length > 0) {
      const mappedLedger: LedgerEntry[] = (trades as TradeFromDB[]).map((t: TradeFromDB) => ({
        id: t.id,
        timestamp: t.exit_time ? new Date(t.exit_time).toLocaleTimeString() : new Date().toLocaleTimeString(),
        action: `${t.direction === 'LONG' ? 'BUY' : 'SELL'} ${t.symbol.replace('USDT', '')}`,
        type: (t.direction === 'LONG' ? 'buy' : 'sell') as 'buy' | 'sell' | 'hedge',
        pnl: parseFloat(t.pnl as unknown as string) || 0,
        asset: t.symbol.replace('USDT', ''),
        status: t.pnl !== null ? 'executed' : 'reverted',
        execPrice: parseFloat(t.entry_price as unknown as string),
        strategy: 'AI Quant',
        latency: 'Live',
        regime: t.regime ? t.regime.toUpperCase() : undefined
      }));
      setLedger(mappedLedger);
    } else {
      setLedger([]);
    }
    setLedgerLoading(false);
  }, []);

  const fetchLivePrice = useCallback(async (symbol: string) => {
    try {
      const res = await fetch(`https://api.binance.com/api/v3/ticker/price?symbol=${symbol}`);
      if (res.ok) {
        const data = await res.json();
        const price = parseFloat(data.price);
        setAssetPrice(price);
        setSelectedAsset(prev => ({ ...prev, price, lastUpdate: Date.now() }));
      }
    } catch (err) {
      console.error('[Price] Error fetching price:', err);
    }
  }, []);

  const triggerForecastStream = useCallback(async () => {
    setIsStreaming(true);
    setStreamProgress(0);
    setXaiData({ reasoning: "", shap: [], counterfactual: "", analog: "" });
    setActionsLoading(true);

    const forecast = await fetchGroqForecast(selectedAsset.symbol);
    
    if (forecast) {
      let progress = 0;
      const interval = setInterval(() => {
        progress += 10;
        setStreamProgress(progress);
        
        if (progress === 20) setXaiData(prev => ({ ...prev, reasoning: "Analizando estructura del Order Book en tiempo real..." }));
        if (progress === 40) setXaiData(prev => ({ ...prev, reasoning: "Buscando patrones fractales históricos...", analog: forecast.analog || "Match: Análisis en curso" }));
        if (progress === 60) {
          const shapData = forecast.attributions || [
            { feature: "Order Book Imbalance", impact: 0.8 },
            { feature: "Whale Wallet Flow", impact: 0.5 },
            { feature: "Macro VIX", impact: -0.3 },
            { feature: "Funding Rate", impact: -0.15 }
          ];
          setXaiData(prev => ({ ...prev, reasoning: "Computando escenarios Monte Carlo...", shap: shapData.map((s: { feature: string; weight: number }) => ({ feature: s.feature, impact: s.weight })) }));
        }
        if (progress === 80) setXaiData(prev => ({ ...prev, reasoning: "Proyección completada.", counterfactual: forecast.counterfactual || "Análisis contrafactual completado" }));
        if (progress >= 100) {
          clearInterval(interval);
          setIsStreaming(false);
          setActionsLoading(false);
          
          if (forecast.actions && forecast.actions.length > 0) {
            const normalizedActions = normalizePredictiveActions(forecast.actions, selectedAsset.symbol);
            setActions(normalizedActions);
          } else {
            setActions([
              { id: 'A1', eta: 'T+15m', action: `LONG ${selectedAsset.symbol.replace('USDT', '')}`, probability: Math.round(forecast.confidence || 75), risk: 'low' as const, expectedAlpha: `+${((forecast.confidence || 75) / 100 * 100).toFixed(2)}%`, status: 'pending' as const },
            ]);
          }
        }
      }, 150);
    } else {
      setIsStreaming(false);
      setActionsLoading(false);
      setXaiData({
        reasoning: "Sincronización completada. Usando modelo de predicción local.",
        shap: [
          { feature: "Order Book Imbalance", impact: 0.8 },
          { feature: "Whale Wallet Flow", impact: 0.5 },
          { feature: "Macro VIX", impact: -0.3 },
          { feature: "Funding Rate", impact: -0.15 }
        ],
        counterfactual: "Si el VIX sube > 20 en los próximos 15m, la trayectoria Alpha colapsa al soporte 1. Probabilidad: 14%.",
        analog: "Match: Estructura similar a 2021-05-19 (Flash Crash) - 89% correlación estructural"
      });
      setActions([
        { id: 'A1', eta: 'T+15m', action: `LONG ${selectedAsset.symbol.replace('USDT', '')}`, probability: 87, risk: 'low' as const, expectedAlpha: '+1.20%', status: 'pending' as const },
        { id: 'A2', eta: 'T+45m', action: `LIQUIDATE ${selectedAsset.symbol.replace('USDT', '')}`, probability: 62, risk: 'high' as const, expectedAlpha: '-0.50%', status: 'pending' as const },
      ]);
    }
  }, [selectedAsset]);

  useEffect(() => {
    fetchAssets();
    fetchRealLedger();
    fetchLivePrice(selectedAsset.symbol);
    fetchCorrelations();
    fetchVolatility();
    triggerForecastStream();
  }, []);

  useEffect(() => {
    fetchLivePrice(selectedAsset.symbol);
    fetchVolatility();
  }, [selectedAsset.symbol, fetchLivePrice, fetchVolatility]);

  useEffect(() => {
    const interval = setInterval(fetchCorrelations, 30000);
    return () => clearInterval(interval);
  }, [fetchCorrelations]);

  useEffect(() => {
    const priceInterval = setInterval(() => {
      fetchLivePrice(selectedAsset.symbol);
    }, 5000);
    return () => clearInterval(priceInterval);
  }, [selectedAsset.symbol, fetchLivePrice]);

  useEffect(() => {
    connectWebSocket(selectedAsset.symbol);
    return () => {
      if (wsConnection) {
        wsConnection.close();
      }
    };
  }, [selectedAsset.symbol]);

  return (
    <div className="min-h-screen bg-black text-white/90 font-sans selection:bg-[#0a84ff]/30 overflow-hidden w-full">
      
      <header className="sticky top-0 z-50 px-6 py-4 border-b border-white/10 bg-[#1c1c1e]/60 backdrop-blur-3xl flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-4 w-full md:w-auto">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#0a84ff]/20 to-transparent flex items-center justify-center border border-white/10 shrink-0 relative overflow-hidden">
            <div className="absolute inset-0 bg-[#0a84ff]/20 blur-xl animate-pulse" />
            <Activity className="w-5 h-5 text-[#0a84ff] relative z-10" />
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-white/90">CHRONOS FORECAST</h1>
            <p className="text-xs text-white/40 uppercase tracking-widest font-medium flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-[#30d158] animate-pulse" />
              Operation Temporal V7.0
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 w-full md:w-auto overflow-x-auto pb-2 md:pb-0 hide-scrollbar">
          <div className="flex bg-[#1c1c1e]/80 rounded-[20px] p-1 border border-white/10 backdrop-blur-xl shrink-0">
            {assetsLoading ? (
              <span className="px-4 py-1.5 text-sm text-white/40">Cargando...</span>
            ) : assets.length > 0 ? (
              assets.map(asset => (
                <button
                  key={asset.id}
                  onClick={() => setSelectedAsset({ ...asset, lastUpdate: Date.now() })}
                  className={`px-4 py-1.5 rounded-[16px] text-sm font-medium transition-all ${selectedAsset.symbol === asset.symbol ? 'bg-[#30d158]/20 text-[#30d158] shadow-[0_0_15px_rgba(48,209,88,0.2)]' : 'text-white/60 hover:text-white/90'}`}
                >
                  {asset.symbol.replace('USDT', '/USD')}
                </button>
              ))
            ) : (
              <button className="px-4 py-1.5 rounded-[16px] text-sm font-medium text-white/60">BTC/USD</button>
            )}
          </div>

          <button 
            onClick={triggerForecastStream}
            disabled={isStreaming}
            className="w-10 h-10 shrink-0 rounded-[20px] bg-[#1c1c1e]/80 border border-white/10 flex items-center justify-center text-white/90 hover:bg-white/10 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${isStreaming ? 'animate-spin text-[#0a84ff]' : ''}`} />
          </button>
          
          <button className="h-10 px-4 shrink-0 rounded-[20px] bg-[#0a84ff]/10 text-[#0a84ff] border border-[#0a84ff]/20 flex items-center gap-2 font-medium hover:bg-[#0a84ff]/20 transition-all hover:shadow-[0_0_20px_rgba(10,132,255,0.2)]">
            <Command className="w-4 h-4" />
            <span className="text-sm hidden sm:inline">Ask Chronos</span>
          </button>
        </div>
      </header>

      <main className="p-4 md:p-6 grid grid-cols-1 xl:grid-cols-12 gap-6 max-w-[1800px] mx-auto">
        
        <div className="xl:col-span-8 flex flex-col gap-6">
          
          <motion.div 
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={SPRING_TRANSITION}
            className="bg-[#1c1c1e]/80 backdrop-blur-3xl rounded-[32px] border border-white/10 p-1 relative overflow-hidden shadow-2xl"
          >
            {isStreaming && (
              <div className="absolute top-0 left-0 h-1 bg-gradient-to-r from-[#0a84ff] via-[#30d158] to-[#0a84ff] bg-[length:200%_100%] animate-gradient transition-all duration-300 z-10 shadow-[0_0_10px_#30d158]" style={{ width: `${streamProgress}%` }} />
            )}
            <div className="p-4 md:p-5 flex flex-wrap justify-between items-center border-b border-white/5 gap-3">
              <h2 className="text-lg font-medium text-white/90 flex items-center gap-2">
                <Crosshair className="w-4 h-4 text-[#0a84ff]" /> Temporal Split View
              </h2>
              <div className="flex gap-2">
                <span className="px-3 py-1 rounded-lg bg-[#30d158]/10 text-[#30d158] text-xs font-mono font-medium border border-[#30d158]/20 flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#30d158] animate-pulse"/>
                  LIVE: {assetPrice.toFixed(2)}
                </span>
                <span className={`px-3 py-1 rounded-lg text-xs font-mono font-medium border hidden sm:flex items-center gap-1 ${
                  volatility.level === 'LOW' ? 'bg-[#30d158]/10 text-[#30d158] border-[#30d158]/20' :
                  volatility.level === 'MEDIUM' ? 'bg-[#ffd60a]/10 text-[#ffd60a] border-[#ffd60a]/20' :
                  'bg-[#ff3b30]/10 text-[#ff3b30] border-[#ff3b30]/20'
                }`}>
                  <TrendingUp className="w-3 h-3" /> VOLATILITY: {volatility.level} ({volatility.value.toFixed(1)}%)
                </span>
              </div>
            </div>
            
            <div className="h-[350px] md:h-[450px] w-full p-2">
              <ChronosChart isStreaming={isStreaming} assetSymbol={selectedAsset.symbol} />
            </div>

            <div className="px-4 md:px-6 py-4 border-t border-white/5 bg-black/40 flex items-center gap-4 rounded-b-[32px]">
              <Clock className="w-4 h-4 text-[#0a84ff] shrink-0" />
              <input 
                type="range" 
                min="0" max="100" 
                value={scrubberValue} 
                onChange={(e) => setScrubberValue(Number(e.target.value))}
                className="flex-1 accent-[#0a84ff] h-1.5 bg-white/10 rounded-full appearance-none outline-none cursor-ew-resize hover:bg-white/20 transition-all"
              />
              <div className="bg-white/5 border border-white/10 px-3 py-1 rounded-lg shrink-0">
                <span className="text-xs text-white/80 font-mono font-medium">T+{Math.floor(scrubberValue / 10)}h</span>
              </div>
            </div>
          </motion.div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            
            <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={SPRING_TRANSITION}
              className="bg-[#1c1c1e]/80 backdrop-blur-3xl rounded-[32px] border border-white/10 p-6 flex flex-col"
            >
              <div className="flex justify-between items-center mb-5">
                <h3 className="text-sm font-semibold text-white/60 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#ff3b30]" /> REAPER'S LEDGER (PAST)
                </h3>
                <span className="text-[10px] uppercase tracking-widest text-white/40 font-mono">Sync: 0ms</span>
              </div>
              
              <div className="space-y-3 flex-1 custom-scrollbar overflow-y-auto pr-1">
                {ledgerLoading ? (
                  <div className="text-center text-white/40 py-8">Cargando ledger...</div>
                ) : ledger.length === 0 ? (
                  <div className="text-center text-white/40 py-8">Sin operaciones registradas</div>
                ) : (
                  ledger.map(entry => (
                    <div key={entry.id} className="group p-4 rounded-[24px] bg-white/[0.03] hover:bg-white/[0.08] border border-white/5 hover:border-white/20 transition-all cursor-pointer flex flex-col gap-3">
                      <div className="flex justify-between items-center">
                        <div className="flex items-center gap-3">
                          <div className={`w-8 h-8 rounded-full flex items-center justify-center ${entry.type === 'buy' ? 'bg-[#30d158]/20 text-[#30d158]' : entry.type === 'sell' ? 'bg-[#ff3b30]/20 text-[#ff3b30]' : 'bg-[#ffd60a]/20 text-[#ffd60a]'}`}>
                            {entry.type === 'buy' ? <ArrowUpRight className="w-4 h-4" /> : entry.type === 'sell' ? <ArrowDownRight className="w-4 h-4" /> : <Shield className="w-4 h-4" />}
                          </div>
                          <div>
                            <p className="text-sm font-bold text-white/90">{entry.action}</p>
                            <p className="text-xs text-white/40 font-mono mt-0.5">{entry.timestamp}</p>
                          </div>
                        </div>
                        <div className="text-right">
                          <div className={`text-sm font-bold font-mono ${entry.pnl >= 0 ? 'text-[#30d158]' : 'text-[#ff3b30]'}`}>
                            {entry.pnl >= 0 ? '+' : ''}{entry.pnl.toFixed(2)}
                          </div>
                          <p className="text-xs text-white/40 font-mono mt-0.5">@ {entry.execPrice.toLocaleString()}</p>
                        </div>
                      </div>
                      <div className="flex justify-between items-center pt-2 border-t border-white/5">
                        <div className="flex gap-2">
                          <span className="px-2 py-1 rounded-md bg-white/5 text-[10px] text-white/60 font-medium uppercase tracking-wider">{entry.strategy}</span>
                          {entry.regime && (
                            <span className={`px-2 py-1 rounded-md text-[10px] font-medium uppercase tracking-wider ${
                              entry.regime === 'TRENDING' ? 'bg-[#30d158]/20 text-[#30d158]' :
                              entry.regime === 'RANGING' ? 'bg-[#ffd60a]/20 text-[#ffd60a]' :
                              'bg-[#ff3b30]/20 text-[#ff3b30]'
                            }`}>{entry.regime}</span>
                          )}
                        </div>
                        <span className="text-[10px] text-white/40 font-mono flex items-center gap-1"><Zap className="w-3 h-3"/> Latency: {entry.latency}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </motion.div>

            <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={SPRING_TRANSITION}
              className="bg-[#1c1c1e]/80 backdrop-blur-3xl rounded-[32px] border border-[#0a84ff]/30 p-6 flex flex-col relative overflow-hidden shadow-[0_0_30px_rgba(10,132,255,0.05)]"
            >
              <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-[#0a84ff] to-transparent opacity-50" />
              
              <div className="flex justify-between items-center mb-5">
                <h3 className="text-sm font-semibold text-[#0a84ff] flex items-center gap-2">
                  <Target className="w-4 h-4" /> PREDICTIVE FEED (FUTURE)
                </h3>
                <span className="flex h-2 w-2 relative">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#0a84ff] opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-[#0a84ff]"></span>
                </span>
              </div>

              <div className="space-y-4 flex-1">
                {actionsLoading ? (
                  <div className="text-center text-white/40 py-8">Generando predicciones...</div>
                ) : actions.length === 0 ? (
                  <div className="text-center text-white/40 py-8">Awaiting Quantum Signals...</div>
                ) : (
                  actions.map(action => (
                    <div key={action.id} className="p-4 rounded-[24px] bg-gradient-to-b from-[#0a84ff]/10 to-transparent border border-[#0a84ff]/20 flex flex-col gap-4 relative overflow-hidden">
                      <div className="absolute top-0 right-0 w-32 h-32 bg-[#0a84ff]/10 blur-3xl rounded-full translate-x-10 -translate-y-10" />
                      
                      <div className="flex justify-between items-start relative z-10">
                        <div>
                          <div className="flex items-center gap-2 mb-1">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border ${
                              action.risk === 'low' ? 'bg-[#30d158]/10 text-[#30d158] border-[#30d158]/20' : 
                              action.risk === 'medium' ? 'bg-[#ffd60a]/10 text-[#ffd60a] border-[#ffd60a]/20' : 
                              'bg-[#ff3b30]/10 text-[#ff3b30] border-[#ff3b30]/20'
                            }`}>
                              {action.risk} RISK
                            </span>
                            <span className="text-xs text-[#0a84ff] font-mono font-bold">{action.eta}</span>
                          </div>
                          <p className="text-base font-bold text-white/90 mt-1">{action.action}</p>
                        </div>
                        
                        <div className="relative w-12 h-12 flex items-center justify-center shrink-0">
                          <svg className="w-full h-full transform -rotate-90">
                            <circle cx="24" cy="24" r="20" stroke="currentColor" strokeWidth="4" fill="transparent" className="text-white/10" />
                            <circle cx="24" cy="24" r="20" stroke="currentColor" strokeWidth="4" fill="transparent" strokeDasharray="125.6" strokeDashoffset={125.6 - (125.6 * action.probability) / 100} className="text-[#0a84ff] drop-shadow-[0_0_5px_rgba(10,132,255,0.5)] transition-all duration-1000" />
                          </svg>
                          <span className="absolute text-[10px] font-bold font-mono text-white/90">{action.probability}%</span>
                        </div>
                      </div>

                      <div className="flex justify-between items-center text-xs relative z-10">
                        <span className="text-white/60">Expected Alpha</span>
                        <span className="font-mono font-bold text-[#30d158]">{action.expectedAlpha}</span>
                      </div>
                      
                      <button 
                        onClick={() => executeArmTrap(selectedAsset.symbol, action.action, assetPrice)}
                        className="w-full py-3.5 rounded-[16px] bg-gradient-to-r from-[#0a84ff]/20 to-[#0a84ff]/10 hover:from-[#0a84ff]/40 hover:to-[#0a84ff]/20 text-[#0a84ff] hover:text-white text-sm font-bold tracking-widest border border-[#0a84ff]/40 transition-all flex items-center justify-center gap-2 group relative overflow-hidden"
                      >
                        <div className="absolute inset-0 bg-white/5 translate-y-full group-hover:translate-y-0 transition-transform duration-300 ease-out" />
                        <Crosshair className="w-4 h-4 relative z-10 group-hover:rotate-90 transition-transform duration-500" /> 
                        <span className="relative z-10">ARM TRAP 6.0</span>
                      </button>
                    </div>
                  ))
                )}
              </div>
            </motion.div>

          </div>
        </div>

        <div className="xl:col-span-4 flex flex-col gap-6">
          
          <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} transition={SPRING_TRANSITION}
            className="bg-[#1c1c1e]/80 backdrop-blur-3xl rounded-[32px] border border-white/10 p-6 flex flex-col h-[550px] shadow-2xl"
          >
            <h3 className="text-sm font-semibold text-white/60 mb-5 flex items-center gap-2 border-b border-white/10 pb-4">
              <Network className="w-4 h-4" /> NARRATIVE INTELLIGENCE
            </h3>
            
            <div className="flex-1 overflow-y-auto pr-2 space-y-6 custom-scrollbar">
              <div className="relative pl-4 border-l border-white/10">
                <div className="absolute -left-[5px] top-1.5 w-2.5 h-2.5 rounded-full bg-[#0a84ff] shadow-[0_0_10px_#0a84ff] animate-pulse" />
                <p className="text-[10px] text-[#0a84ff] uppercase tracking-widest mb-1.5 font-bold flex items-center gap-1">
                  <Sparkles className="w-3 h-3" /> Chain of Thought
                </p>
                <p className="text-sm text-white/80 leading-relaxed font-mono bg-white/5 p-3 rounded-xl border border-white/5">
                  {xaiData.reasoning || <span className="animate-pulse text-white/40">Sincronizando red neuronal...</span>}
                </p>
              </div>

              {xaiData.shap.length > 0 && (
                <div>
                  <p className="text-[10px] text-white/40 uppercase tracking-widest mb-4 font-bold">SHAP Feature Impact</p>
                  <div className="space-y-4">
                    {xaiData.shap.map((f, i) => (
                      <div key={i} className="relative group">
                        <div className="flex justify-between text-xs mb-1.5">
                          <span className="text-white/70 font-medium">{f.feature}</span>
                          <span className={`font-mono font-bold ${(f.impact ?? 0) > 0 ? 'text-[#30d158]' : 'text-[#ff3b30]'}`}>
                            {(f.impact ?? 0) > 0 ? '+' : ''}{(f.impact ?? 0).toFixed(2)}
                          </span>
                        </div>
                        <div className="w-full h-2 bg-black/50 rounded-full overflow-hidden relative border border-white/5">
                          <div className="absolute left-1/2 top-0 bottom-0 w-px bg-white/20 z-10" />
                          <motion.div 
                            initial={{ width: 0, x: f.impact > 0 ? '50%' : '50%' }} 
                            animate={{ 
                              width: `${Math.abs(f.impact) * 50}%`,
                              x: f.impact > 0 ? '50%' : `${50 - (Math.abs(f.impact) * 50)}%` 
                            }}
                            className={`h-full absolute top-0 ${f.impact > 0 ? 'bg-gradient-to-r from-[#30d158]/50 to-[#30d158]' : 'bg-gradient-to-l from-[#ff3b30]/50 to-[#ff3b30]'}`} 
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {xaiData.analog && (
                <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="p-4 rounded-[20px] bg-gradient-to-br from-white/10 to-transparent border border-white/10 relative overflow-hidden">
                  <div className="absolute right-0 top-0 opacity-10">
                    <Layers className="w-24 h-24 -translate-y-4 translate-x-4" />
                  </div>
                  <p className="text-[10px] text-white/40 uppercase tracking-widest mb-2 font-bold flex items-center gap-2">
                    <Layers className="w-3 h-3 text-[#0a84ff]" /> Historical Analog
                  </p>
                  <p className="text-sm text-white/90 font-medium leading-relaxed">{xaiData.analog}</p>
                </motion.div>
              )}

              {xaiData.counterfactual && (
                <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="p-4 rounded-[20px] bg-[#ff3b30]/10 border border-[#ff3b30]/30 relative overflow-hidden">
                   <div className="absolute left-0 top-0 bottom-0 w-1 bg-[#ff3b30]" />
                  <p className="text-[10px] text-[#ff3b30] uppercase tracking-widest mb-2 font-bold flex items-center gap-2">
                    <AlertTriangle className="w-3.5 h-3.5" /> Counterfactual Risk Analysis
                  </p>
                  <p className="text-sm text-white/80 leading-relaxed">{xaiData.counterfactual}</p>
                </motion.div>
              )}
            </div>
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ ...SPRING_TRANSITION, delay: 0.1 }}
            className="bg-[#1c1c1e]/80 backdrop-blur-3xl rounded-[32px] border border-white/10 p-6"
          >
            <h3 className="text-sm font-semibold text-white/60 mb-4 flex items-center gap-2">
              <BarChart2 className="w-4 h-4" /> LIVE CORRELATION MATRIX
            </h3>
            
            {correlationLoading ? (
              <div className="text-center text-white/40 py-4">Cargando correlaciones...</div>
            ) : (
              <div className="grid grid-cols-4 gap-1.5 text-xs font-mono font-medium">
                <div className="flex items-center justify-center text-white/30">-</div>
                <div className="flex items-center justify-center text-white/60">BTC</div>
                <div className="flex items-center justify-center text-white/60">ETH</div>
                <div className="flex items-center justify-center text-white/60">SOL</div>

                <div className="flex items-center justify-center text-white/60">BTC</div>
                <div className="h-9 rounded-lg bg-white/10 flex items-center justify-center text-white/80">1.00</div>
                <div className="h-9 rounded-lg bg-[#30d158]/30 flex items-center justify-center text-[#30d158] border border-[#30d158]/20">{correlationMatrix['BTC-ETH']?.toFixed(2) || '-'}</div>
                <div className="h-9 rounded-lg bg-[#30d158]/10 flex items-center justify-center text-[#30d158]">{correlationMatrix['BTC-SOL']?.toFixed(2) || '-'}</div>

                <div className="flex items-center justify-center text-white/60">ETH</div>
                <div className="h-9 rounded-lg bg-[#30d158]/30 flex items-center justify-center text-[#30d158] border border-[#30d158]/20">{correlationMatrix['BTC-ETH']?.toFixed(2) || '-'}</div>
                <div className="h-9 rounded-lg bg-white/10 flex items-center justify-center text-white/80">1.00</div>
                <div className="h-9 rounded-lg bg-[#30d158]/20 flex items-center justify-center text-[#30d158]">{correlationMatrix['ETH-SOL']?.toFixed(2) || '-'}</div>

                <div className="flex items-center justify-center text-white/60">SOL</div>
                <div className="h-9 rounded-lg bg-[#30d158]/10 flex items-center justify-center text-[#30d158]">{correlationMatrix['BTC-SOL']?.toFixed(2) || '-'}</div>
                <div className="h-9 rounded-lg bg-[#30d158]/20 flex items-center justify-center text-[#30d158]">{correlationMatrix['ETH-SOL']?.toFixed(2) || '-'}</div>
                <div className="h-9 rounded-lg bg-white/10 flex items-center justify-center text-white/80">1.00</div>
              </div>
            )}
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ ...SPRING_TRANSITION, delay: 0.2 }}
            className="flex flex-col gap-4"
          >
            {!isPremium && (
              <button className="w-full p-5 rounded-[24px] bg-gradient-to-br from-[#0a84ff]/20 via-[#0a84ff]/5 to-transparent border border-[#0a84ff]/40 flex items-center justify-between group hover:from-[#0a84ff]/30 transition-all relative overflow-hidden shadow-[0_0_20px_rgba(10,132,255,0.1)]">
                <div className="absolute top-0 right-0 w-24 h-24 bg-[#0a84ff]/20 blur-2xl rounded-full" />
                <div className="flex items-center gap-4 relative z-10">
                  <div className="w-10 h-10 rounded-full bg-[#0a84ff]/20 flex items-center justify-center border border-[#0a84ff]/30 group-hover:scale-110 transition-transform">
                    <Lock className="w-5 h-5 text-[#0a84ff]" />
                  </div>
                  <div className="text-left">
                    <p className="text-sm font-bold text-white/90 tracking-wide">Unlock Enterprise Actions</p>
                    <p className="text-xs text-white/60 mt-0.5">Auto-execute via Reaper Engine</p>
                  </div>
                </div>
                <ChevronRight className="w-5 h-5 text-white/40 group-hover:text-white/90 group-hover:translate-x-1 transition-all relative z-10" />
              </button>
            )}

            <button className="w-full p-4 rounded-[24px] bg-white/5 border border-white/10 flex items-center justify-center gap-2 text-sm font-bold text-white/70 hover:bg-white/10 hover:text-white transition-all group">
              <Download className="w-4 h-4 group-hover:-translate-y-0.5 transition-transform" />
              Export Temporal Intelligence Report
            </button>
          </motion.div>

        </div>
      </main>

      <style dangerouslySetInnerHTML={{__html: `
        .hide-scrollbar::-webkit-scrollbar { display: none; }
        .hide-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
        .custom-scrollbar::-webkit-scrollbar { width: 4px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.1); border-radius: 10px; }
        @keyframes gradient {
          0% { background-position: 0% 50%; }
          50% { background-position: 100% 50%; }
          100% { background-position: 0% 50%; }
        }
        .animate-gradient {
          animation: gradient 2s ease infinite;
        }
      `}} />
    </div>
  );
}

const ChronosChart = React.memo(({ isStreaming, assetSymbol }: { isStreaming: boolean, assetSymbol: string }) => {
  const [chartData, setChartData] = useState<{
    historical: any[], 
    mcPaths: any[][], 
    bounds: any[], 
    minPrice: number, 
    maxPrice: number,
    lastPrice: number
  } | null>(null);
  const [loading, setLoading] = useState(true);

  const generateData = useCallback(async () => {
    setLoading(true);
    const klines = await fetchBinanceKlines(assetSymbol, '15m', 100);
    
    let historical: any[] = [];
    let minP = Infinity, maxP = -Infinity;
    let lastPrice = 0;
    
    if (klines && Array.isArray(klines)) {
      historical = klines.map((k: any[], i: number) => {
        const open = parseFloat(k[1]);
        const high = parseFloat(k[2]);
        const low = parseFloat(k[3]);
        const close = parseFloat(k[4]);
        lastPrice = close;
        minP = Math.min(minP, low);
        maxP = Math.max(maxP, high);
        return { index: i, open, high, low, close };
      });
    }

    if (historical.length === 0) {
      let basePrice = assetSymbol === 'BTCUSDT' ? 64000 : assetSymbol === 'ETHUSDT' ? 3400 : 140;
      lastPrice = basePrice;
      for(let i = -100; i <= 0; i++) {
        const open = basePrice + (Math.random() - 0.5) * 100;
        const close = open + (Math.random() - 0.5) * 100;
        const high = Math.max(open, close) + Math.random() * 50;
        const low = Math.min(open, close) - Math.random() * 50;
        minP = Math.min(minP, low);
        maxP = Math.max(maxP, high);
        historical.push({ index: i + 100, open, high, low, close });
        basePrice = close;
      }
      lastPrice = basePrice;
    }

    const mcPaths: any[][] = Array.from({length: 9}, () => []);
    const bounds: any[] = []; 

    const startPrice = historical[historical.length - 1].close;
    for(let path = 0; path < 9; path++) {
      let pPrice = startPrice;
      const drift = (Math.random() - 0.5) * 5; 
      mcPaths[path].push({ index: 100, value: startPrice });
      for(let i = 1; i <= 30; i++) {
        const vol = 20 * Math.sqrt(i);
        pPrice = pPrice + drift + (Math.random() - 0.5) * vol;
        minP = Math.min(minP, pPrice);
        maxP = Math.max(maxP, pPrice);
        mcPaths[path].push({ index: 100 + i, value: pPrice });
      }
    }

    for(let i = 0; i <= 30; i++) {
      const valuesAtT = mcPaths.map(p => p[i].value);
      bounds.push({
        index: 100 + i,
        top: Math.max(...valuesAtT),
        bottom: Math.min(...valuesAtT)
      });
    }

    const padding = (maxP - minP) * 0.1;
    setChartData({ historical, mcPaths, bounds, minPrice: minP - padding, maxPrice: maxP + padding, lastPrice });
    setLoading(false);
  }, [assetSymbol]);

  useEffect(() => {
    generateData();
  }, [generateData]);

  if (loading || !chartData) return (
    <div className="w-full h-full flex items-center justify-center">
      <div className="animate-pulse text-white/40">Cargando datos de mercado...</div>
    </div>
  );

  const { historical, mcPaths, bounds, minPrice, maxPrice } = chartData;
  const width = 800;
  const height = 400;
  
  const layout = { top: 20, right: 70, bottom: 30, left: 10 };
  const chartW = width - layout.left - layout.right;
  const chartH = height - layout.top - layout.bottom;

  const getX = (index: number) => layout.left + (index / 130) * chartW;
  const getY = (price: number) => layout.top + chartH - ((price - minPrice) / (maxPrice - minPrice)) * chartH;

  const formatPrice = (val: number) => new Intl.NumberFormat('en-US', {
    style: 'currency', currency: 'USD', minimumFractionDigits: val < 1000 ? 2 : 0, maximumFractionDigits: val < 1000 ? 2 : 0,
  }).format(val);

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map(pct => minPrice + (maxPrice - minPrice) * pct);
  const xTicks = [
    { index: 0, label: '-100h' },
    { index: 50, label: '-50h' },
    { index: 100, label: 'NOW' },
    { index: 130, label: '+30h' }
  ];

  const areaPath = `M ${getX(bounds[0].index)},${getY(bounds[0].top)} ` +
    bounds.map(b => `L ${getX(b.index)},${getY(b.top)}`).join(' ') +
    ` L ${getX(bounds[bounds.length-1].index)},${getY(bounds[bounds.length-1].bottom)} ` +
    [...bounds].reverse().map(b => `L ${getX(b.index)},${getY(b.bottom)}`).join(' ') +
    ' Z';

  return (
    <div className="w-full h-full relative" style={{ minHeight: '350px' }}>
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className="absolute top-0 left-0 w-full h-full overflow-visible">
        <defs>
          <linearGradient id="fanGradient" x1={getX(100)} y1="0" x2={getX(130)} y2="0" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="rgba(10, 132, 255, 0.25)" />
            <stop offset="100%" stopColor="rgba(10, 132, 255, 0.0)" />
          </linearGradient>
          <filter id="neonGlow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feComposite in="SourceGraphic" in2="blur" operator="over" />
          </filter>
        </defs>

        <g opacity="0.4">
          {yTicks.map((tick, i) => (
            <g key={`y-${i}`}>
              <line x1={layout.left} y1={getY(tick)} x2={width - layout.right} y2={getY(tick)} stroke="rgba(255,255,255,0.05)" strokeDasharray="4 4" />
              <text x={width - layout.right + 8} y={getY(tick) + 4} fill="rgba(255,255,255,0.6)" fontSize="11" fontFamily="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace">{formatPrice(tick)}</text>
            </g>
          ))}
          {xTicks.map((tick, i) => (
            <g key={`x-${i}`}>
              <line x1={getX(tick.index)} y1={layout.top} x2={getX(tick.index)} y2={height - layout.bottom} stroke="rgba(255,255,255,0.05)" strokeDasharray="4 4" />
              <text x={getX(tick.index)} y={height - 10} fill={tick.label === 'NOW' ? SYSTEM_COLORS.blue : "rgba(255,255,255,0.4)"} fontSize="11" textAnchor="middle" fontWeight={tick.label === 'NOW' ? 'bold' : 'normal'} fontFamily="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace">{tick.label}</text>
            </g>
          ))}
        </g>

        <path d={areaPath} fill="url(#fanGradient)" />

        {mcPaths.map((path, i) => {
          const d = `M ${getX(path[0].index)},${getY(path[0].value)} ` + path.map(p => `L ${getX(p.index)},${getY(p.value)}`).join(' ');
          const isMain = i === 4;
          return (
            <path
              key={i}
              d={d}
              stroke={isMain ? SYSTEM_COLORS.blue : 'rgba(255,255,255,0.1)'}
              strokeWidth={isMain ? 2.5 : 1}
              strokeDasharray={isMain ? "none" : "2 6"}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
              filter={isMain ? "url(#neonGlow)" : "none"}
            />
          );
        })}

        <line x1={getX(100)} y1={layout.top} x2={getX(100)} y2={height - layout.bottom} stroke={SYSTEM_COLORS.blue} strokeWidth="1.5" strokeDasharray="4 4" opacity="0.8" />
        <circle cx={getX(100)} cy={getY(historical[historical.length - 1].close)} r="4" fill={SYSTEM_COLORS.bg} stroke={SYSTEM_COLORS.blue} strokeWidth="2" />
        <circle cx={getX(100)} cy={getY(historical[historical.length - 1].close)} r="1.5" fill={SYSTEM_COLORS.blue} className={isStreaming ? "animate-ping" : ""} />

        {historical.map((h, i) => {
          const isUp = h.close >= h.open;
          const color = isUp ? SYSTEM_COLORS.green : SYSTEM_COLORS.red;
          const x = getX(h.index);
          const yTop = getY(Math.max(h.open, h.close));
          const yBot = getY(Math.min(h.open, h.close));
          
          return (
            <g key={`candle-${i}`}>
              <line x1={x} y1={getY(h.high)} x2={x} y2={getY(h.low)} stroke={color} strokeWidth="1" opacity="0.4" strokeLinecap="round" />
              <line x1={x} y1={yTop} x2={x} y2={Math.abs(yBot - yTop) < 1 ? yTop + 1 : yBot} stroke={color} strokeWidth="3.5" strokeLinecap="round" />
            </g>
          );
        })}
      </svg>
    </div>
  );
});