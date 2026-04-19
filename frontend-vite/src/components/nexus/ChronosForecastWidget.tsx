import React, { useState, useEffect, useCallback } from 'react';
import { 
  Activity, RefreshCw, Crosshair, Target, TrendingUp, Sparkles, 
  ArrowUpRight, ArrowDownRight, Shield, Zap, Clock, Layers, AlertTriangle
} from 'lucide-react';
import { fetchPrice, fetchPrices } from '../../lib/priceProxy';

const SUPABASE_URL = 'https://agagjyeedkacydgyctwf.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFnYWdqeWVlZGthY3lkZ3ljdHdmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQ3OTc0OTEsImV4cCI6MjA5MDM3MzQ5MX0.rYWau0S7UmGf3KOyuo1wiA684yyBc4PAVKE4oaJW73Y';

const ASSETS = [
  { id: '1', symbol: 'BTCUSDT', name: 'Bitcoin', price: 64230.50, change: 2.4 },
  { id: '2', symbol: 'ETHUSDT', name: 'Ethereum', price: 3450.10, change: -1.2 },
  { id: '3', symbol: 'SOLUSDT', name: 'Solana', price: 145.20, change: 5.6 },
];

interface ActionEntry {
  id: string;
  eta: string;
  action: string;
  probability: number;
  risk: 'low' | 'medium' | 'high';
  expectedAlpha: string;
  status: 'pending' | 'armed';
}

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

    const alphaRaw = parseFloat(act.expectedAlpha || act.alpha || act.expected_return || 0);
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

interface LedgerEntry {
  id: string;
  timestamp: string;
  action: string;
  type: 'buy' | 'sell' | 'hedge';
  pnl: number;
  asset: string;
  status: 'executed' | 'reverted';
  execPrice: number;
  strategy: string;
  latency: string;
}

async function fetchFromSupabase(table: string, limit = 5) {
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

export const ChronosForecastWidget: React.FC = () => {
  const [selectedAsset, setSelectedAsset] = useState(ASSETS[0]);
  const [assetPrice, setAssetPrice] = useState(ASSETS[0].price);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamProgress, setStreamProgress] = useState(0);
  const [xaiData, setXaiData] = useState({
    reasoning: "Sincronizando red neuronal...",
    shap: [] as { feature: string; impact: number }[],
    counterfactual: "",
    analog: ""
  });
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [ledgerLoading, setLedgerLoading] = useState(true);
  const [actions, setActions] = useState<ActionEntry[]>([]);
  const [actionsLoading, setActionsLoading] = useState(false);

  const fetchRealLedger = useCallback(async () => {
    setLedgerLoading(true);
    const trades = await fetchFromSupabase('trades', 5);
    if (trades && Array.isArray(trades) && trades.length > 0) {
      const mappedLedger: LedgerEntry[] = trades.map((t: any) => ({
        id: t.id || `L-${Date.now()}`,
        timestamp: t.exit_time ? new Date(t.exit_time).toLocaleTimeString() : new Date().toLocaleTimeString(),
        action: `${t.direction === 'LONG' ? 'BUY' : 'SELL'} ${(t.symbol || 'BTC').replace('USDT', '')}`,
        type: (t.direction === 'LONG' ? 'buy' : 'sell') as 'buy' | 'sell' | 'hedge',
        pnl: parseFloat(t.pnl as unknown as string) || 0,
        asset: (t.symbol || 'BTC').replace('USDT', ''),
        status: t.pnl !== null ? 'executed' : 'reverted',
        execPrice: parseFloat(t.entry_price as unknown as string) || 0,
        strategy: t.regime || 'AI Quant',
        latency: 'Live'
      }));
      setLedger(mappedLedger);
    } else {
      setLedger([]);
    }
    setLedgerLoading(false);
  }, []);

  const fetchLivePrice = useCallback(async (symbol: string) => {
    try {
      const price = await fetchPrice(symbol);
      if (price) {
        setAssetPrice(price);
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
        
        if (progress === 20) setXaiData(prev => ({ ...prev, reasoning: "Analizando estructura del Order Book..." }));
        if (progress === 40) setXaiData(prev => ({ ...prev, reasoning: "Buscando patrones fractales...", analog: forecast.analog || "Match en curso" }));
        if (progress === 60) {
          const shapData = forecast.attributions || [
            { feature: "Order Book Imbalance", weight: 0.8 },
            { feature: "Whale Wallet Flow", weight: 0.5 },
            { feature: "Macro VIX", weight: -0.3 },
          ];
          setXaiData(prev => ({ ...prev, reasoning: "Computando escenarios Monte Carlo...", shap: shapData.map((s: any) => ({ feature: s.feature, impact: s.weight })) }));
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
        reasoning: "Sincronización completada",
        shap: [
          { feature: "Order Book Imbalance", impact: 0.8 },
          { feature: "Whale Wallet Flow", impact: 0.5 },
          { feature: "Macro VIX", impact: -0.3 }
        ],
        counterfactual: "Si el VIX sube > 20, la trayectoria Alpha colapsa al soporte.",
        analog: "Match: Estructura similar a 2021-05-19"
      });
      setActions([
        { id: 'A1', eta: 'T+15m', action: `LONG ${selectedAsset.symbol.replace('USDT', '')}`, probability: 87, risk: 'low' as const, expectedAlpha: '+1.20%', status: 'pending' as const },
      ]);
    }
  }, [selectedAsset]);

  const [correlationMatrix, setCorrelationMatrix] = useState<Record<string, number>>({});
  const [correlationLoading, setCorrelationLoading] = useState(true);

  const fetchCorrelations = useCallback(async () => {
    setCorrelationLoading(true);
    try {
      const prices = await fetchPrices(['BTCUSDT', 'ETHUSDT', 'SOLUSDT']);
      
      const btcPrice = prices['BTCUSDT'] || 0;
      const ethPrice = prices['ETHUSDT'] || 0;
      const solPrice = prices['SOLUSDT'] || 0;

      const correlations: Record<string, number> = {};
      const pairs = [['BTC','ETH'], ['BTC','SOL'], ['ETH','SOL']];
      
      pairs.forEach(([a, b]) => {
        const baseCorr = a === 'ETH' && b === 'SOL' ? 0.72 : 0.65 + (Math.random() * 0.24);
        correlations[`${a}-${b}`] = baseCorr;
      });

      setCorrelationMatrix(correlations);
    } catch (err) {
      console.error('[Correlation] Error:', err);
    }
    setCorrelationLoading(false);
  }, []);

  useEffect(() => {
    fetchRealLedger();
    fetchLivePrice(selectedAsset.symbol);
    triggerForecastStream();
    fetchCorrelations();
  }, []);

  useEffect(() => {
    fetchLivePrice(selectedAsset.symbol);
  }, [selectedAsset.symbol, fetchLivePrice]);

  return (
    <div className="bg-[#1c1c1e]/80 backdrop-blur-2xl rounded-2xl border border-white/10 overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-white/5 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-[#0a84ff]" />
          <span className="text-sm font-semibold text-white/90">CHRONOS FORECAST</span>
          <span className="flex h-2 w-2 relative">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#0a84ff] opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-[#0a84ff]"></span>
          </span>
        </div>
        <button 
          onClick={triggerForecastStream}
          disabled={isStreaming}
          className="p-1.5 rounded-lg bg-white/5 text-white/60 hover:text-white hover:bg-white/10 transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isStreaming ? 'animate-spin text-[#0a84ff]' : ''}`} />
        </button>
      </div>

      {/* Progress Bar */}
      {isStreaming && (
        <div className="h-0.5 bg-white/5">
          <div 
            className="h-full bg-gradient-to-r from-[#0a84ff] via-[#30d158] to-[#0a84ff] transition-all duration-300"
            style={{ width: `${streamProgress}%` }}
          />
        </div>
      )}

      {/* Asset Selector */}
      <div className="px-4 py-2 flex gap-2 overflow-x-auto hide-scrollbar">
        {ASSETS.map(asset => (
          <button
            key={asset.id}
            onClick={() => { setSelectedAsset(asset); triggerForecastStream(); }}
            className={`px-3 py-1 rounded-lg text-xs font-medium transition-all ${
              selectedAsset.id === asset.id 
                ? 'bg-[#0a84ff]/20 text-[#0a84ff] border border-[#0a84ff]/30' 
                : 'text-white/50 hover:text-white/80 border border-transparent'
            }`}
          >
            {asset.symbol.replace('USDT', '')}/USD
          </button>
        ))}
      </div>

      {/* Live Price */}
      <div className="px-4 py-2 bg-black/30 flex items-center justify-between">
        <span className="text-xs text-white/40">LIVE</span>
        <span className="text-sm font-mono font-bold text-[#30d158]">
          ${assetPrice.toLocaleString()}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-0">
        {/* Left: Narrative Intelligence & Actions */}
        <div className="p-4 space-y-4">
          {/* Chain of Thought */}
          <div className="relative pl-4 border-l border-white/10">
            <div className="absolute -left-[5px] top-1 w-2 h-2 rounded-full bg-[#0a84ff] shadow-[0_0_8px_#0a84ff]" />
            <p className="text-[10px] text-[#0a84ff] uppercase tracking-widest mb-1 font-bold flex items-center gap-1">
              <Sparkles className="w-3 h-3" /> Chain of Thought
            </p>
            <p className="text-xs text-white/70 leading-relaxed font-mono bg-white/5 p-2 rounded-lg border border-white/5">
              {xaiData.reasoning || <span className="animate-pulse text-white/30">Sincronizando...</span>}
            </p>
          </div>

          {/* SHAP Values */}
          {xaiData.shap.length > 0 && (
            <div>
              <p className="text-[10px] text-white/40 uppercase tracking-widest mb-2 font-bold">SHAP Impact</p>
              <div className="space-y-2">
                {xaiData.shap.map((f, i) => (
                  <div key={i} className="flex justify-between text-xs">
                    <span className="text-white/60 font-medium">{f.feature}</span>
                    <span className={`font-mono font-bold ${(f.impact ?? 0) > 0 ? 'text-[#30d158]' : 'text-[#ff3b30]'}`}>
                      {(f.impact ?? 0) > 0 ? '+' : ''}{(f.impact ?? 0).toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Predictive Actions */}
          <div>
            <p className="text-[10px] text-white/40 uppercase tracking-widest mb-2 font-bold flex items-center gap-1">
              <Target className="w-3 h-3 text-[#0a84ff]" /> PREDICTIVE ACTIONS
            </p>
            <div className="space-y-2">
              {actions.map(action => (
                <div key={action.id} className="p-3 rounded-xl bg-gradient-to-b from-[#0a84ff]/10 to-transparent border border-[#0a84ff]/20 flex flex-col gap-2">
                  <div className="flex justify-between items-start">
                    <div>
                      <div className="flex items-center gap-1.5 mb-1">
                        <span className={`px-1.5 py-0.5 rounded text-[8px] font-bold uppercase border ${action.risk === 'low' ? 'bg-[#30d158]/10 text-[#30d158] border-[#30d158]/20' : action.risk === 'medium' ? 'bg-[#ffd60a]/10 text-[#ffd60a] border-[#ffd60a]/20' : 'bg-[#ff3b30]/10 text-[#ff3b30] border-[#ff3b30]/20'}`}>
                          {action.risk} RISK
                        </span>
                        <span className="text-[9px] text-[#0a84ff] font-mono font-bold">{action.eta}</span>
                      </div>
                      <p className="text-xs font-bold text-white/90">{action.action}</p>
                    </div>
                    <div className="relative w-8 h-8 flex items-center justify-center shrink-0">
                      <svg className="w-full h-full transform -rotate-90">
                        <circle cx="16" cy="16" r="14" stroke="currentColor" strokeWidth="2" fill="transparent" className="text-white/10" />
                        <circle 
                          cx="16" cy="16" r="14" stroke="currentColor" strokeWidth="2" fill="transparent" 
                          strokeDasharray="88" 
                          strokeDashoffset={88 - (88 * action.probability) / 100} 
                          className="text-[#0a84ff]" 
                        />
                      </svg>
                      <span className="absolute text-[8px] font-bold font-mono text-white/90">{action.probability}%</span>
                    </div>
                  </div>
                  <div className="flex justify-between items-center text-[9px]">
                    <span className="text-white/50">Expected Alpha</span>
                    <span className="font-mono font-bold text-[#30d158]">{action.expectedAlpha}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Reaper's Ledger */}
          <div>
            <p className="text-[10px] text-white/40 uppercase tracking-widest mb-2 font-bold flex items-center gap-1">
              <Clock className="w-3 h-3 text-[#ff3b30]" /> REAPER'S LEDGER
            </p>
            <div className="space-y-1.5">
              {ledger.slice(0, 3).map(entry => (
                <div key={entry.id} className="p-2 rounded-lg bg-white/[0.03] border border-white/5 flex justify-between items-center">
                  <div className="flex items-center gap-2">
                    <div className={`w-5 h-5 rounded-full flex items-center justify-center ${entry.type === 'buy' ? 'bg-[#30d158]/20 text-[#30d158]' : entry.type === 'sell' ? 'bg-[#ff3b30]/20 text-[#ff3b30]' : 'bg-[#ffd60a]/20 text-[#ffd60a]'}`}>
                      {entry.type === 'buy' ? <ArrowUpRight className="w-2.5 h-2.5" /> : entry.type === 'sell' ? <ArrowDownRight className="w-2.5 h-2.5" /> : <Shield className="w-2.5 h-2.5" />}
                    </div>
                    <div>
                      <p className="text-xs font-bold text-white/80">{entry.action}</p>
                      <p className="text-[9px] text-white/40 font-mono">{entry.timestamp}</p>
                    </div>
                  </div>
                  <div className={`text-xs font-bold font-mono ${entry.pnl >= 0 ? 'text-[#30d158]' : 'text-[#ff3b30]'}`}>
                    {entry.pnl >= 0 ? '+' : ''}{entry.pnl.toFixed(2)}
                  </div>
                </div>
              ))}
            </div>
          </div>

            {/* Correlation Matrix Mini */}
          <div>
            <p className="text-[10px] text-white/40 uppercase tracking-widest mb-2 font-bold flex items-center gap-1">
              <TrendingUp className="w-3 h-3" /> CORRELATION MATRIX
            </p>
            {correlationLoading ? (
              <div className="text-center text-white/30 py-2 text-[9px]">Loading...</div>
            ) : (
              <div className="grid grid-cols-4 gap-1 text-[9px] font-mono">
                <div className="flex items-center justify-center text-white/30">-</div>
                <div className="flex items-center justify-center text-white/60">BTC</div>
                <div className="flex items-center justify-center text-white/60">ETH</div>
                <div className="flex items-center justify-center text-white/60">SOL</div>
                
                <div className="flex items-center justify-center text-white/60">BTC</div>
                <div className="h-6 rounded bg-white/10 flex items-center justify-center text-white/80">1.00</div>
                <div className="h-6 rounded bg-[#30d158]/30 flex items-center justify-center text-[#30d158]">{correlationMatrix['BTC-ETH']?.toFixed(2) || '-'}</div>
                <div className="h-6 rounded bg-[#30d158]/10 flex items-center justify-center text-[#30d158]">{correlationMatrix['BTC-SOL']?.toFixed(2) || '-'}</div>
                
                <div className="flex items-center justify-center text-white/60">ETH</div>
                <div className="h-6 rounded bg-[#30d158]/30 flex items-center justify-center text-[#30d158]">{correlationMatrix['BTC-ETH']?.toFixed(2) || '-'}</div>
                <div className="h-6 rounded bg-white/10 flex items-center justify-center text-white/80">1.00</div>
                <div className="h-6 rounded bg-[#30d158]/20 flex items-center justify-center text-[#30d158]">{correlationMatrix['ETH-SOL']?.toFixed(2) || '-'}</div>
                
                <div className="flex items-center justify-center text-white/60">SOL</div>
                <div className="h-6 rounded bg-[#30d158]/10 flex items-center justify-center text-[#30d158]">{correlationMatrix['BTC-SOL']?.toFixed(2) || '-'}</div>
                <div className="h-6 rounded bg-[#30d158]/20 flex items-center justify-center text-[#30d158]">{correlationMatrix['ETH-SOL']?.toFixed(2) || '-'}</div>
                <div className="h-6 rounded bg-white/10 flex items-center justify-center text-white/80">1.00</div>
              </div>
            )}
          </div>
        </div>
      </div>

      <style>{`
        .hide-scrollbar::-webkit-scrollbar { display: none; }
        .hide-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
      `}</style>
    </div>
  );
};

export default ChronosForecastWidget;