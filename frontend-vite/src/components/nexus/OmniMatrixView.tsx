import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Activity, RefreshCw, Crosshair, Target, TrendingUp, Sparkles,
  ArrowUpRight, ArrowDownRight, Shield, Zap, Clock, Layers, AlertTriangle,
  Wifi, WifiOff
} from 'lucide-react';
import { socketManager } from '@/lib/BinanceSocketManager';
import { io, Socket } from 'socket.io-client';
import { toast } from 'sonner';

const SUPABASE_URL = 'https://agagjyeedkacydgyctwf.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFnYWdqeWVlZGthY3lkZ3ljdHdmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQ3OTc0OTEsImV4cCI6MjA5MDM3MzQ5MX0.rYWau0S7UmGf3KOyuo1wiA684yyBc4PAVKE4oaJW73Y';

interface ActionEntry {
  id: string;
  eta: string;
  action: string;
  probability: number;
  risk: 'low' | 'medium' | 'high';
  expectedAlpha: string;
  status: 'pending' | 'armed';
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

interface AssetData {
  price: number;
  prevPrice: number;
  isUp: boolean;
  forecast: ActionEntry[];
  ledger: LedgerEntry[];
  reasoning: string;
  shap: { feature: string; impact: number }[];
  connectionStatus: 'CONNECTING' | 'LIVE' | 'OFFLINE';
  sparkline: number[];
}

interface MatrixData {
  BTC: AssetData;
  ETH: AssetData;
  SOL: AssetData;
  BNB: AssetData;
  XRP: AssetData;
  ADA: AssetData;
  DOGE: AssetData;
}

interface ArmedTrap {
  asset: string;
  action: string;
  probability: number;
  timestamp: number;
}

const ASSET_CONFIG: Record<string, { symbol: string; name: string; color: string; bg: string; border: string }> = {
  BTC: { symbol: 'BTCUSDT', name: 'Bitcoin', color: 'text-orange-400', bg: 'bg-orange-500/10', border: 'border-orange-500/20' },
  ETH: { symbol: 'ETHUSDT', name: 'Ethereum', color: 'text-purple-400', bg: 'bg-purple-500/10', border: 'border-purple-500/20' },
  SOL: { symbol: 'SOLUSDT', name: 'Solana', color: 'text-cyan-400', bg: 'bg-cyan-500/10', border: 'border-cyan-500/20' },
  BNB: { symbol: 'BNBUSDT', name: 'BNB', color: 'text-yellow-400', bg: 'bg-yellow-500/10', border: 'border-yellow-500/20' },
  XRP: { symbol: 'XRPUSDT', name: 'Ripple', color: 'text-gray-400', bg: 'bg-gray-500/10', border: 'border-gray-500/20' },
  ADA: { symbol: 'ADAUSDT', name: 'Cardano', color: 'text-blue-400', bg: 'bg-blue-500/10', border: 'border-blue-500/20' },
  DOGE: { symbol: 'DOGEUSDT', name: 'Dogecoin', color: 'text-yellow-300', bg: 'bg-yellow-300/10', border: 'border-yellow-300/20' },
};

const VISIBLE_ASSETS = ['BTC', 'ETH', 'SOL', 'BNB'] as const;
const ALL_ASSETS = ['BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'ADA', 'DOGE'] as const;
type AssetKey = typeof ALL_ASSETS[number];
const REFRESH_INTERVAL = 30000;
const HIGH_PROBABILITY_THRESHOLD = 85;

function safeToFixed(value: unknown, decimals = 2): string {
  const num = typeof value === 'number' ? value : parseFloat(String(value || 0));
  return (Number.isNaN(num) ? 0 : num).toFixed(decimals);
}

function safeNumber(value: unknown): number {
  const num = typeof value === 'number' ? value : parseFloat(String(value || 0));
  return Number.isNaN(num) ? 0 : num;
}

const Sparkline: React.FC<{ data: number[]; width?: number; height?: number }> = ({ data, width = 80, height = 24 }) => {
  if (!data || data.length === 0) {
    return <div className={`w-[${width}px] h-[${height}px] bg-white/5 rounded animate-pulse`} />;
  }

  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;

  const points = data.map((price, index) => {
    const x = (index / (data.length - 1)) * width;
    const y = height - ((price - min) / range) * height;
    return `${x},${y}`;
  }).join(' L ');

  const isUp = data[data.length - 1] >= data[0];
  const color = isUp ? '#30d158' : '#ff3b30';
  const gradientId = `gradient-${Math.random().toString(36).substr(2, 9)}`;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible">
      <defs>
        <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.25" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path
        d={`M 0,${height} L 0,${height - ((data[0] - min) / range) * height} L ${points} L ${width},${height} Z`}
        fill={`url(#${gradientId})`}
        stroke="none"
      />
      <path
        d={`M ${points}`}
        fill="none"
        stroke={color}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

function safeTimestamp(value: unknown): string {
  if (!value) return new Date().toLocaleTimeString();
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return new Date().toLocaleTimeString();
  return date.toLocaleTimeString();
}

function parseEta(etaRaw: unknown): string {
  const etaStr = String(etaRaw || '15m').toUpperCase();
  if (etaStr.startsWith('T+')) return etaStr;
  
  const numMatch = etaStr.match(/(\d+)/);
  if (numMatch) {
    const num = parseInt(numMatch[1], 10);
    if (num > 100) {
      return `T+${Math.round(num / 60)}h`;
    }
    return `T+${num}m`;
  }
  return 'T+15m';
}

function normalizePredictiveActions(rawActions: unknown[], currentSymbol: string): ActionEntry[] {
  if (!rawActions || !Array.isArray(rawActions)) return [];
  
  const symbolName = currentSymbol.replace('USDT', '');
  
  return rawActions.map((act: Record<string, unknown>, index: number) => {
    const probRaw = parseFloat(String(act.probability || act.confidence || act.prob || 0));
    const prob = probRaw <= 1 ? Math.round(probRaw * 100) : Math.round(probRaw);

    let actionText = String(act.action || act.type || act.signal || 'EXECUTE').toUpperCase();
    if (actionText.includes('COMPRA') || actionText.includes('LONG') || actionText === 'BUY') {
      actionText = `LONG ${symbolName}`;
    } else if (actionText.includes('VENTA') || actionText.includes('SHORT') || actionText === 'SELL') {
      actionText = `SHORT ${symbolName}`;
    } else if (!actionText.includes('LONG') && !actionText.includes('SHORT')) {
      actionText = `EXECUTE ${symbolName}`;
    }

    const etaRaw = act.eta || act.timeframe || act.time || '15m';
    const etaText = parseEta(etaRaw);

    const riskRaw = String(act.risk || (prob > 75 ? 'LOW' : prob > 50 ? 'MEDIUM' : 'HIGH'));
    let riskLevel = riskRaw.toUpperCase();
    if (!riskLevel.includes('LOW') && !riskLevel.includes('MEDIUM') && !riskLevel.includes('HIGH')) {
      const rNum = parseFloat(riskRaw);
      if (!isNaN(rNum)) {
        riskLevel = rNum < 0.4 ? 'LOW' : rNum < 0.7 ? 'MEDIUM' : 'HIGH';
      } else {
        riskLevel = 'MEDIUM';
      }
    }

    const alphaRaw = parseFloat(String(act.expectedAlpha || act.alpha || act.expected_return || 0));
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

async function fetchFromSupabase(table: string, symbolFilter: string, limit = 5): Promise<unknown[]> {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/${table}?symbol=eq.${symbolFilter}&limit=${limit}&order=created_at.desc`,
      {
        headers: {
          'apikey': SUPABASE_ANON_KEY,
          'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json'
        }
      }
    );
    if (!res.ok) {
      console.warn(`[Supabase] HTTP ${res.status} fetching ${table}`);
      return [];
    }
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  } catch (err) {
    console.error(`[Supabase] Error fetching ${table}:`, err);
    return [];
  }
}

async function fetchLivePrice(symbol: string): Promise<number> {
  try {
    const res = await fetch(`https://api.binance.com/api/v3/ticker/price?symbol=${symbol}`);
    if (res.ok) {
      const data = await res.json();
      return safeNumber(data.price);
    }
    return 0;
  } catch (err) {
    console.error('[Price] Error:', err);
    return 0;
  }
}

async function fetchSparklineData(symbol: string): Promise<number[]> {
  try {
    const res = await fetch(`https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=1h&limit=24`);
    if (res.ok) {
      const data = await res.json();
      return data.map((d: unknown[]) => parseFloat(d[4] as string));
    }
    return [];
  } catch (err) {
    console.error('[Sparkline] Error:', err);
    return [];
  }
}

async function fetchLocalForecast(asset: string, currentPrice?: number, sparkline?: number[]): Promise<{
  actions?: unknown[];
  reasoning?: string;
  attributions?: { feature: string; impact: number }[];
} | null> {
  if (!currentPrice || !sparkline || sparkline.length < 14) {
    return {
      reasoning: "Sin datos suficientes para análisis cuantitativo.",
      actions: [],
      attributions: []
    };
  }

  const localSignals = calculateLocalQuantSignal(asset, currentPrice, sparkline);
  
  return {
    reasoning: localSignals.length > 0 
      ? `[ALGORITMO LOCAL] RSI Extremo detectado. Condición de reversión a la media.` 
      : `[ALGORITMO LOCAL] Mercado en rango neutral (RSI 30-70). Sin señales.`,
    actions: localSignals,
    attributions: [
      { feature: "RSI Local (14)", impact: localSignals.length > 0 ? 0.9 : 0.1 }
    ]
  };
}

// MOTOR CUANTITIVO LOCAL (Cerebro Único)
// Autonomía total sin dependencia de IA externa
function calculateLocalQuantSignal(assetSymbol: string, currentPrice: number, sparkline: number[]): { action: string; probability: number; eta: string; risk: 'low' | 'medium' | 'high'; expectedAlpha: string }[] {
  if (!sparkline || sparkline.length < 14) {
    return [];
  }

  const prices = sparkline.slice(-15);
  let gains = 0, losses = 0;

  for (let i = 1; i < prices.length; i++) {
    const diff = prices[i] - prices[i - 1];
    if (diff > 0) gains += diff;
    else losses -= diff;
  }

  const avgGain = gains / 14;
  const avgLoss = losses / 14;
  const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
  const rsi = 100 - (100 / (1 + rs));

  let action = null;
  let probability = 0;
  let risk: 'low' | 'medium' | 'high' = 'medium';

  if (rsi <= 30) {
    action = `LONG ${assetSymbol}`;
    probability = Math.min(85 + (30 - rsi), 95);
    risk = probability > 90 ? 'low' : 'medium';
  } else if (rsi >= 70) {
    action = `SHORT ${assetSymbol}`;
    probability = Math.min(85 + (rsi - 70), 95);
    risk = probability > 90 ? 'low' : 'medium';
  } else {
    return [];
  }

  if (probability >= 85) {
    return [{
      action,
      probability: Math.round(probability),
      eta: 'T+15m',
      risk,
      expectedAlpha: '1.50'
    }];
  }

  return [];
}

const SkeletonLoader: React.FC<{ type: 'price' | 'forecast' | 'ledger' }> = ({ type }) => {
  if (type === 'price') {
    return (
      <div className="px-4 py-3 bg-black/30 flex items-center justify-between border-b border-white/5">
        <div className="flex items-center gap-2">
          <Activity className="w-3 h-3 text-white/40" />
          <span className="text-[10px] text-white/40 uppercase tracking-widest">LIVE PRICE</span>
        </div>
        <div className="h-6 w-24 bg-white/10 rounded animate-pulse" />
      </div>
    );
  }
  
  if (type === 'forecast') {
    return (
      <div className="p-3 rounded-xl bg-gradient-to-b from-[#0a84ff]/10 to-transparent border border-[#0a84ff]/20">
        <div className="flex justify-between items-start">
          <div>
            <div className="flex items-center gap-1.5 mb-1">
              <div className="h-4 w-12 bg-white/10 rounded animate-pulse" />
              <div className="h-3 w-10 bg-white/10 rounded animate-pulse" />
            </div>
            <div className="h-4 w-20 bg-white/10 rounded animate-pulse" />
          </div>
          <div className="w-8 h-8 rounded-full border-2 border-white/10 flex items-center justify-center">
            <div className="h-4 w-4 bg-white/10 rounded-full animate-pulse" />
          </div>
        </div>
        <div className="flex justify-between items-center mt-2">
          <div className="h-3 w-16 bg-white/10 rounded animate-pulse" />
          <div className="h-3 w-12 bg-white/10 rounded animate-pulse" />
        </div>
        <div className="w-full h-6 mt-2 bg-white/10 rounded animate-pulse" />
      </div>
    );
  }
  
  return (
    <div className="space-y-1">
      {[1, 2, 3].map(i => (
        <div key={i} className="p-2 rounded-lg bg-white/[0.03] border border-white/5 flex justify-between items-center">
          <div className="flex items-center gap-2">
            <div className="w-5 h-5 bg-white/10 rounded-full animate-pulse" />
            <div>
              <div className="h-3 w-16 bg-white/10 rounded animate-pulse" />
              <div className="h-2 w-12 bg-white/10 rounded animate-pulse mt-1" />
            </div>
          </div>
          <div className="h-3 w-10 bg-white/10 rounded animate-pulse" />
        </div>
      ))}
    </div>
  );
};

const AssetColumn = React.memo<{
  asset: 'BTC' | 'ETH' | 'SOL' | 'BNB' | 'XRP' | 'ADA' | 'DOGE';
  data: AssetData;
  isLoading: boolean;
  armedTraps: ArmedTrap[];
  executingAssets: Set<string>;
  activePositions: Set<string>;
  onRefresh: () => void;
  onArmTrap: (action: ActionEntry) => void;
}>(({ asset, data, isLoading, armedTraps, executingAssets, activePositions, onRefresh, onArmTrap }) => {
  const config = ASSET_CONFIG[asset];
  const armedTrap = armedTraps.find(t => t.asset === asset);
  const isExecuting = executingAssets.has(asset);
  const hasActivePosition = activePositions.has(config.symbol);
  
  return (
    <div className={`flex flex-col h-full bg-[#1c1c1e]/60 backdrop-blur-2xl rounded-2xl border overflow-hidden transition-all duration-500 ${hasActivePosition ? 'border-green-400 shadow-[0_0_20px_rgba(74,222,128,0.3)]' : isExecuting ? 'border-green-400 shadow-[0_0_30px_rgba(74,222,128,0.5)] shadow-lg' : 'border-white/10'}`}>
      <div className={`px-4 py-3 border-b border-white/5 flex items-center justify-between ${config.bg}`}>
        <div className="flex items-center gap-2">
          <div className={`w-3 h-3 rounded-full ${asset === 'BTC' ? 'bg-orange-400' : asset === 'ETH' ? 'bg-purple-400' : 'bg-cyan-400'} shadow-[0_0_10px_currentColor]`} />
          <span className={`text-sm font-bold ${config.color}`}>{asset}</span>
          <span className="text-xs text-white/40 font-mono">{config.name}</span>
          {hasActivePosition && (
            <span className="px-1.5 py-0.5 rounded text-[8px] font-bold uppercase bg-green-500/20 text-green-400 border border-green-500/30">
              ACTIVE
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          {data.connectionStatus === 'LIVE' ? (
            <Wifi className="w-3 h-3 text-[#30d158]" />
          ) : data.connectionStatus === 'CONNECTING' ? (
            <RefreshCw className="w-3 h-3 text-[#ffd60a] animate-spin" />
          ) : (
            <WifiOff className="w-3 h-3 text-[#ff3b30]" />
          )}
          <button onClick={onRefresh} disabled={isLoading} className="p-1.5 rounded-lg bg-white/5 text-white/60 hover:text-white hover:bg-white/10 transition-colors">
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-[#0a84ff]' : ''}`} />
          </button>
        </div>
      </div>

      {isLoading ? (
        <SkeletonLoader type="price" />
      ) : (
        <div className="px-4 py-3 bg-black/30 flex items-center justify-between border-b border-white/5">
          <div className="flex items-center gap-2">
            <Activity className="w-3 h-3 text-white/40" />
            <span className="text-[10px] text-white/40 uppercase tracking-widest">LIVE PRICE</span>
          </div>
          <div className="flex items-center gap-3">
            {data.sparkline && data.sparkline.length > 0 && (
              <Sparkline data={data.sparkline} width={60} height={20} />
            )}
            <div className="flex items-center gap-2">
              {data.prevPrice > 0 && (
                <span className={`text-xs ${data.isUp ? 'text-[#30d158]' : 'text-[#ff3b30]'}`}>
                  {data.isUp ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
                </span>
              )}
              <span className={`text-lg font-mono font-bold ${data.isUp ? 'text-[#30d158]' : safeNumber(data.price) < safeNumber(data.prevPrice) ? 'text-[#ff3b30]' : 'text-white'}`}>
                ${safeNumber(data.price) > 0 ? safeNumber(data.price).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '---'}
              </span>
            </div>
          </div>
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar">
        <div className="relative pl-4 border-l border-white/10">
          <div className="absolute -left-[5px] top-1 w-2 h-2 rounded-full bg-[#0a84ff] shadow-[0_0_8px_#0a84ff]" />
          <p className="text-[10px] text-[#0a84ff] uppercase tracking-widest mb-1 font-bold flex items-center gap-1">
            <Sparkles className="w-3 h-3" /> XAI Chain of Thought
          </p>
          {isLoading ? (
            <div className="h-16 bg-white/5 rounded-lg animate-pulse" />
          ) : (
            <p className="text-xs text-white/70 leading-relaxed font-mono bg-white/5 p-2 rounded-lg border border-white/5">
              {data.reasoning || <span className="animate-pulse text-white/30">Sincronizando red neuronal...</span>}
            </p>
          )}
        </div>

        {isLoading ? (
          <SkeletonLoader type="forecast" />
        ) : data.shap.length > 0 && (
          <div>
            <p className="text-[10px] text-white/40 uppercase tracking-widest mb-2 font-bold">SHAP Impact</p>
            <div className="space-y-1">
              {data.shap.map((f, i) => (
                <div key={i} className="flex justify-between text-xs">
                  <span className="text-white/60 font-medium truncate max-w-[120px]">{f.feature}</span>
                  <span className={`font-mono font-bold ${safeNumber(f.impact) > 0 ? 'text-[#30d158]' : 'text-[#ff3b30]'}`}>
                    {safeNumber(f.impact) > 0 ? '+' : ''}{safeToFixed(f.impact, 2)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div>
          <p className="text-[10px] text-white/40 uppercase tracking-widest mb-2 font-bold flex items-center gap-1">
            <Target className="w-3 h-3 text-[#0a84ff]" /> PREDICTIVE FEED
          </p>
          <div className="space-y-2">
            {isLoading ? (
              <SkeletonLoader type="forecast" />
            ) : data.forecast.length > 0 ? (
              data.forecast.map(action => {
                const isArmed = armedTrap && armedTrap.action === action.action;
                const isHighProbability = action.probability >= 85;
                return (
                  <div key={action.id} className={`p-3 rounded-xl bg-gradient-to-b from-[#0a84ff]/10 to-transparent border flex flex-col gap-2 ${isArmed ? 'ring-2 ring-[#30d158] ring-opacity-50' : isHighProbability ? 'border-[#ff3b30]/40 bg-gradient-to-b from-[#ff3b30]/10 to-transparent' : 'border-[#0a84ff]/20'}`}>
                    <div className="flex justify-between items-start">
                      <div>
                        <div className="flex items-center gap-1.5 mb-1">
                          {isHighProbability && (
                            <span className="px-1.5 py-0.5 rounded text-[8px] font-bold uppercase bg-[#ff3b30]/20 text-[#ff3b30] border border-[#ff3b30]/30 animate-pulse">
                              ⚠️ HIGH
                            </span>
                          )}
                          <span className={`px-1.5 py-0.5 rounded text-[8px] font-bold uppercase border ${action.risk === 'low' ? 'bg-[#30d158]/10 text-[#30d158] border-[#30d158]/20' : action.risk === 'medium' ? 'bg-[#ffd60a]/10 text-[#ffd60a] border-[#ffd60a]/20' : 'bg-[#ff3b30]/10 text-[#ff3b30] border-[#ff3b30]/20'}`}>
                            {action.risk}
                          </span>
                          <span className="text-[9px] text-[#0a84ff] font-mono font-bold">{action.eta}</span>
                          {isArmed && <span className="text-[8px] text-[#30d158] font-bold">ARMED</span>}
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
                            className={isHighProbability ? 'text-[#ff3b30]' : 'text-[#0a84ff]'} 
                          />
                        </svg>
                        <span className={`absolute text-[8px] font-bold font-mono ${isHighProbability ? 'text-[#ff3b30]' : 'text-white/90'}`}>{action.probability}%</span>
                      </div>
                    </div>
                    <div className="flex justify-between items-center text-[9px]">
                      <span className="text-white/50">Expected Alpha</span>
                      <span className="font-mono font-bold text-[#30d158]">{action.expectedAlpha}</span>
                    </div>
                    <button 
                      onClick={() => onArmTrap(action)}
                      disabled={isArmed}
                      className={`w-full py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-colors border ${
                        isArmed 
                          ? 'bg-[#30d158]/20 text-[#30d158] border-[#30d158]/30 cursor-default'
                          : 'bg-[#0a84ff]/20 text-[#0a84ff] border-[#0a84ff]/30 hover:bg-[#0a84ff]/30'
                      }`}
                    >
                      {isArmed ? '✓ TRAP ARMED' : 'ARM TRAP'}
                    </button>
                  </div>
                );
              })
            ) : (
              <div className="text-center text-white/30 py-4 text-xs">Sin señales activas</div>
            )}
          </div>
        </div>

        <div>
          <p className="text-[10px] text-white/40 uppercase tracking-widest mb-2 font-bold flex items-center gap-1">
            <Clock className="w-3 h-3 text-[#ff3b30]" /> REAPER'S LEDGER
          </p>
          {isLoading ? (
            <SkeletonLoader type="ledger" />
          ) : data.ledger.length > 0 ? (
            <div className="space-y-1">
              {data.ledger.slice(0, 5).map(entry => (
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
                  <div className={`text-xs font-bold font-mono ${safeNumber(entry.pnl) >= 0 ? 'text-[#30d158]' : 'text-[#ff3b30]'}`}>
                    {safeNumber(entry.pnl) >= 0 ? '+' : ''}{safeToFixed(entry.pnl, 2)}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center text-white/30 py-2 text-[9px]">Sin operaciones</div>
          )}
        </div>
      </div>

      <style>{`
        .custom-scrollbar::-webkit-scrollbar { width: 4px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.1); border-radius: 2px; }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: rgba(255,255,255,0.2); }
      `}</style>
    </div>
  );
});

export default function OmniMatrixView() {
  const emptyAssetData = { price: 0, prevPrice: 0, isUp: true, forecast: [] as ActionEntry[], ledger: [] as LedgerEntry[], reasoning: '', shap: [] as { feature: string; impact: number }[], connectionStatus: 'CONNECTING' as const, sparkline: [] as number[] };
  const [matrixData, setMatrixData] = useState<MatrixData>({
    BTC: { ...emptyAssetData },
    ETH: { ...emptyAssetData },
    SOL: { ...emptyAssetData },
    BNB: { ...emptyAssetData },
    XRP: { ...emptyAssetData },
    ADA: { ...emptyAssetData },
    DOGE: { ...emptyAssetData },
  });
  const [isLoading, setIsLoading] = useState(true);
  const [loadingAssets, setLoadingAssets] = useState<Record<string, boolean>>({
    BTC: false, ETH: false, SOL: false, BNB: false, XRP: false, ADA: false, DOGE: false
  });
  const [armedTraps, setArmedTraps] = useState<ArmedTrap[]>([]);
  const [executingAssets, setExecutingAssets] = useState<Set<string>>(new Set());
  const [activePositions, setActivePositions] = useState<Set<string>>(new Set());
  const [blockMetrics, setBlockMetrics] = useState(() => {
    const saved = localStorage.getItem('blockMetrics');
    return saved ? JSON.parse(saved) : { blocked: 0, executed: 0, totalSignals: 0 };
  });
  const [livePositions, setLivePositions] = useState<{ symbol: string; side: string; entry_price: number; entry_time: string }[]>([]);
  const wsCleanupRef = useRef<(() => void)[]>([]);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);
  const activePositionsRef = useRef<Set<string>>(new Set());
  const snipedOrdersRef = useRef<Set<string>>(new Set());
  const mutedLogsRef = useRef<Set<string>>(new Set());
  const lastSignalRef = useRef<Record<string, number>>({});
  const lastProcessedRef = useRef<Set<string>>(new Set());
  const processedKeyRef = useRef<string>('');
  const lastEvaluatedRef = useRef<Record<string, number>>({}); // MASTER THROTTLE - 5 segundos

  const fetchActivePositions = useCallback(async () => {
    try {
      const res = await fetch('http://158.180.47.254:3001/api/positions/active');
      const data = await res.json();
      if (data.success && data.positions) {
        const activeSymbols = new Set<string>(data.positions.map((p: { symbol: string }) => p.symbol));
        setActivePositions(activeSymbols);
        activePositionsRef.current = activeSymbols;
        setLivePositions(data.positions);
      }
    } catch {
      // Silent
    }
  }, []);

  useEffect(() => {
    localStorage.setItem('blockMetrics', JSON.stringify(blockMetrics));
  }, [blockMetrics]);

  const resetBlockMetrics = useCallback(() => {
    setBlockMetrics({ blocked: 0, executed: 0, totalSignals: 0 });
    localStorage.removeItem('blockMetrics');
  }, []);

  useEffect(() => {
    fetchActivePositions();
    const pollInterval = setInterval(fetchActivePositions, 30000);
    return () => clearInterval(pollInterval);
  }, [fetchActivePositions]);

  useEffect(() => {
    const backendUrl = import.meta.env.VITE_API_URL || 'http://158.180.47.254:3001';
    const socket: Socket = io(backendUrl, {
      transports: ['polling'],
      reconnectionAttempts: 3
    });

    socket.on('connect', () => {
      // Silent - solo para debugging si es necesario
    });

    socket.on('positions_updated', (data: { positions: any[] }) => {
      if (data.positions) {
        const activeSymbols = new Set<string>(data.positions.map((p: any) => p.symbol));
        setActivePositions(activeSymbols);
        activePositionsRef.current = activeSymbols;
      }
    });

    socket.on('disconnect', () => {
      // Silent reconnect
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  useEffect(() => {
    const backendUrl = import.meta.env.VITE_API_URL || 'http://158.180.47.254:3001';
    const socket: Socket = io(backendUrl, {
      transports: ['polling'],
      reconnectionAttempts: 3
    });

    socket.on('connect', () => {
      // Silent
    });

    socket.on('positions_updated', (data: { positions: any[] }) => {
      if (data.positions) {
        const activeSymbols = new Set<string>(data.positions.map((p: any) => p.symbol));
        setActivePositions(activeSymbols);
        activePositionsRef.current = activeSymbols;
      }
    });

    socket.on('disconnect', () => {
      // Silent
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  useEffect(() => {
    const savedTraps = localStorage.getItem('armed_traps');
    if (savedTraps) {
      try {
        setArmedTraps(JSON.parse(savedTraps));
      } catch {
        console.warn('[Matrix] Error parsing saved traps');
      }
    }
  }, []);

  useEffect(() => {
    localStorage.setItem('armed_traps', JSON.stringify(armedTraps));
  }, [armedTraps]);

  useEffect(() => {
    const fetchArmedTraps = async () => {
      try {
        const res = await fetch('http://158.180.47.254:3001/api/armed-traps');
        const data = await res.json();
        if (data.success && data.traps) {
          const backendTraps = data.traps
            .filter((t: Record<string, unknown>) => t.status === 'ARMED')
            .map((t: Record<string, unknown>) => ({
              asset: String(t.symbol)?.replace('USDT', '') || 'BTC',
              action: `${t.action} ${t.symbol}`,
              probability: Number(t.probability) || 0,
              timestamp: new Date(String(t.created_at)).getTime(),
            }));
          if (backendTraps.length > 0) {
            setArmedTraps(prev => {
              const merged = [...prev];
              backendTraps.forEach((bt: ArmedTrap) => {
                if (!merged.find(m => m.asset === bt.asset)) {
                  merged.push(bt);
                }
              });
              return merged;
            });
          }
        }
      } catch {
        // Silent
      }
    };
    fetchArmedTraps();
  }, []);

  useEffect(() => {
    fetchActivePositions();
    const pollInterval = setInterval(fetchActivePositions, 10000);
    return () => clearInterval(pollInterval);
  }, [fetchActivePositions]);

  const handleArmTrap = useCallback(async (action: ActionEntry) => {
    const assetKey = action.action.includes('BTC') ? 'BTC' : action.action.includes('ETH') ? 'ETH' : 'SOL';
    const config = ASSET_CONFIG[assetKey];
    const currentPrice = matrixData[assetKey].price;
    const existingIndex = armedTraps.findIndex(t => t.asset === assetKey);
    
    const newTrap: ArmedTrap = {
      asset: assetKey,
      action: action.action,
      probability: action.probability,
      timestamp: Date.now(),
    };
    
    setArmedTraps(prev => {
      const updated = [...prev];
      if (existingIndex >= 0) {
        updated[existingIndex] = newTrap;
      } else {
        updated.push(newTrap);
      }
      return updated;
    });
    
    try {
      const response = await fetch('http://158.180.47.254:3001/api/execute/arm-trap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol: config.symbol,
          action: action.action.replace(assetKey, '').trim(),
          price: currentPrice,
          probability: action.probability,
          eta: action.eta,
          reasoning: matrixData[assetKey].reasoning,
          fromOmniMatrix: true
        })
      });
      
      const result = await response.json();
      if (result.success) {
        alert(`✅ EJECUCIÓN ${result.mode} CONFIRMADA: ${action.action}\nEntry: $${result.entryPrice?.toFixed(2)}\nTP: $${result.tpPrice?.toFixed(2)}\nOrder ID: ${result.order?.id}`);
      } else {
        alert(`🔴 FALLO DE EJECUCIÓN: ${result.error}`);
      }
    } catch {
      // Silent error
    }
  }, [armedTraps, matrixData]);

  const playSniperSound = useCallback(() => {
    try {
      const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextClass) return;
      
      const ctx = new AudioContextClass();
      if (ctx.state === 'suspended') {
        ctx.close();
        return;
      }
      
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = 1200;
      osc.type = 'sine';
      gain.gain.setValueAtTime(0.3, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.15);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.15);
      
      setTimeout(() => ctx.close(), 200);
    } catch {
      // Silently ignore autoplay policy errors
    }
  }, []);

  const triggerUIGlow = useCallback((assetKey: string) => {
    setExecutingAssets(prev => new Set(prev).add(assetKey));
    setTimeout(() => {
      setExecutingAssets(prev => {
        const next = new Set(prev);
        next.delete(assetKey);
        return next;
      });
    }, 2000);
  }, []);

  const fireAutoSniper = useCallback(async (assetKey: string, action: ActionEntry, price: number) => {
    const config = ASSET_CONFIG[assetKey];
    const signalHash = `${assetKey}-${action.action}-${Math.floor(Date.now() / 60000)}`;
    
    // BLOQUEO SÍNCRONO - useRef es instantáneo
    if (snipedOrdersRef.current.has(signalHash)) {
      return; // Silent - already processed
    }
    
    // Inmediatamente bloquear para evitar race conditions
    snipedOrdersRef.current.add(signalHash);

    playSniperSound();
    triggerUIGlow(assetKey);

    try {
      fetch('http://158.180.47.254:3001/api/execute/arm-trap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol: config.symbol,
          action: action.action.replace(assetKey, '').trim(),
          price: price,
          probability: action.probability,
          eta: action.eta,
          reasoning: matrixData[assetKey].reasoning,
          fromOmniMatrix: true,
          autoSniper: true
        })
      }).catch(() => {}); // Silent catch
    } catch {
      // Silent
    }
  }, [matrixData, playSniperSound, triggerUIGlow]);

  useEffect(() => {
    const newDataHash = JSON.stringify(matrixData);
    if (newDataHash === processedKeyRef.current) {
      return;
    }
    processedKeyRef.current = newDataHash;

    const now = Date.now();
    const THROTTLE_MS = 5000; // 5 segundos entre evaluaciones

    Object.entries(matrixData).forEach(([assetKey, data]) => {
      // MASTER THROTTLE: Solo evaluar 1 vez cada 5 segundos por activo
      const lastEval = lastEvaluatedRef.current[assetKey] || 0;
      if (now - lastEval < THROTTLE_MS) return;
      lastEvaluatedRef.current[assetKey] = now;

      if (!data.forecast || data.forecast.length === 0) return;
      const asset = assetKey as keyof MatrixData;
      const config = ASSET_CONFIG[asset];
      
      data.forecast.forEach(action => {
        const probability = safeNumber(action.probability);
        const symbol = config.symbol;
        
        if (probability >= 85) {
          if (activePositionsRef.current.has(symbol)) {
            return; // Silencio absoluto
          }

          const current15mCandle = Math.floor(now / (15 * 60000));
          const signalHash = `${symbol}-${action.action}-${current15mCandle}`;
          
          if (snipedOrdersRef.current.has(signalHash)) {
            return; // Silencio absoluto
          }

          // DISPARO ÚNICO
          snipedOrdersRef.current.add(signalHash);
          activePositionsRef.current.add(symbol);
          
          toast.success(`⚡ Ejecutando: ${action.action}`, { 
            duration: 3000, 
            id: signalHash,
            style: { backgroundColor: '#051a05', color: '#00d4aa', border: '1px solid #00d4aa' }
          });
          setBlockMetrics(prev => ({ ...prev, executed: prev.executed + 1, totalSignals: prev.totalSignals + 1 }));
          fireAutoSniper(asset, action, data.price);
        }
      });
    });
  }, [matrixData, fireAutoSniper]);

  const fetchAssetData = useCallback(async (asset: 'BTC' | 'ETH' | 'SOL' | 'BNB' | 'XRP' | 'ADA' | 'DOGE', isInitial = false) => {
    const config = ASSET_CONFIG[asset];
    if (!isInitial) setLoadingAssets(prev => ({ ...prev, [asset]: true }));
    
    try {
      const [ledgerRaw, price, sparklineData] = await Promise.all([
        fetchFromSupabase('trades', config.symbol, 5),
        fetchLivePrice(config.symbol),
        fetchSparklineData(config.symbol)
      ]);

      const currentPrice = safeNumber(price);
      
      const forecast = await fetchLocalForecast(config.symbol, currentPrice, sparklineData);

      const ledger: LedgerEntry[] = Array.isArray(ledgerRaw) && ledgerRaw.length > 0
        ? ledgerRaw.map((t: Record<string, unknown>) => ({
            id: String(t.id) || `L-${Date.now()}`,
            timestamp: safeTimestamp(t.exit_time || t.created_at || t.timestamp),
            action: `${t.direction === 'LONG' ? 'BUY' : 'SELL'} ${asset}`,
            type: (t.direction === 'LONG' ? 'buy' : 'sell') as 'buy' | 'sell' | 'hedge',
            pnl: safeNumber(t.pnl),
            asset,
            status: t.pnl !== null && t.pnl !== undefined ? 'executed' : 'reverted',
            execPrice: safeNumber(t.entry_price),
            strategy: String(t.regime || t.strategy || 'AI Quant'),
            latency: 'Live'
          }))
        : [];

      const forecastActions = forecast && Array.isArray(forecast.actions) && forecast.actions.length > 0
        ? normalizePredictiveActions(forecast.actions, config.symbol)
        : forecast
          ? [{ id: 'A1', eta: 'T+15m', action: `LONG ${asset}`, probability: 87, risk: 'low' as const, expectedAlpha: '+1.20%', status: 'pending' as const }]
          : [];

      const reasoning = forecast?.reasoning || "Sincronización completada. Esperando nueva data...";
      const shap = forecast?.attributions || [
        { feature: "Order Book Imbalance", impact: 0.8 },
        { feature: "Whale Wallet Flow", impact: 0.5 },
        { feature: "Macro VIX", impact: -0.3 }
      ];

      const prevPrice = matrixData[asset]?.price || 0;

      setMatrixData(prev => ({
        ...prev,
        [asset]: { 
          ...prev[asset], 
          price: currentPrice,
          prevPrice: prevPrice > 0 ? prevPrice : currentPrice,
          isUp: currentPrice >= prevPrice,
          forecast: forecastActions, 
          ledger, 
          reasoning, 
          shap,
          sparkline: sparklineData,
          connectionStatus: currentPrice > 0 ? 'LIVE' : 'OFFLINE' as const
        }
      }));
    } catch (error) {
      console.error(`[Matrix] Error fetching ${asset}:`, error);
    } finally {
      if (!isInitial) setLoadingAssets(prev => ({ ...prev, [asset]: false }));
    }
  }, []);

  const fetchAllData = useCallback(async (isInitial = false) => {
    setIsLoading(true);
    await Promise.all([
      fetchAssetData('BTC', isInitial),
      fetchAssetData('ETH', isInitial),
      fetchAssetData('SOL', isInitial),
    ]);
    setIsLoading(false);
  }, [fetchAssetData]);

  useEffect(() => {
    const pricePromises = VISIBLE_ASSETS.map(async (asset) => {
      const config = ASSET_CONFIG[asset];
      const initialPrice = await fetchLivePrice(config.symbol);
      
      setMatrixData(prev => ({
        ...prev,
        [asset]: { ...prev[asset], price: initialPrice, prevPrice: initialPrice, connectionStatus: 'CONNECTING' }
      }));

      const handleTrade = (data: Record<string, string>) => {
        const currentPrice = parseFloat(data.p);
        setMatrixData(prev => {
          const prevPrice = prev[asset].price;
          return {
            ...prev,
            [asset]: {
              ...prev[asset],
              price: currentPrice,
              prevPrice: prevPrice || currentPrice,
              isUp: currentPrice >= prevPrice,
              connectionStatus: 'LIVE'
            }
          };
        });
      };

      const unsubscribe = socketManager.subscribe(config.symbol.toLowerCase(), 'trade', handleTrade);
      return unsubscribe;
    });

    Promise.all(pricePromises).then(cleanups => {
      wsCleanupRef.current = cleanups;
    });

    fetchAllData(true);

    intervalRef.current = setInterval(() => {
      fetchAllData(false);
    }, REFRESH_INTERVAL);

    return () => {
      wsCleanupRef.current.forEach(cleanup => cleanup());
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, []);

  const isAnyLoading = isLoading || Object.values(loadingAssets).some(v => v);

  return (
    <div className="h-full flex flex-col animate-in fade-in duration-700">
      <div className="px-6 py-4 border-b border-white/5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-[#0a84ff]/10 border border-[#0a84ff]/20">
            <Layers className="w-5 h-5 text-[#0a84ff]" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white tracking-tight">OMNI-MATRIX COMMAND CENTER</h2>
            <p className="text-xs text-white/40">Conciencia situacional BTC | ETH | SOL | BNB</p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          {blockMetrics.totalSignals > 0 && (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/5 border border-white/10">
              <div className="flex items-center gap-1.5">
                <Shield className="w-3 h-3 text-[#ff3b30]" />
                <span className="text-[10px] text-[#ff3b30] font-bold">{blockMetrics.blocked}</span>
              </div>
              <div className="w-px h-3 bg-white/20" />
              <div className="flex items-center gap-1.5">
                <Zap className="w-3 h-3 text-[#30d158]" />
                <span className="text-[10px] text-[#30d158] font-bold">{blockMetrics.executed}</span>
              </div>
              <div className="w-px h-3 bg-white/20" />
              <div className="flex items-center gap-1.5">
                <Activity className="w-3 h-3 text-[#0a84ff]" />
                <span className="text-[10px] text-white/60 font-bold">{blockMetrics.totalSignals}</span>
              </div>
              <div className="w-px h-3 bg-white/20" />
              <button
                onClick={resetBlockMetrics}
                className="p-1 rounded hover:bg-white/10 text-white/40 hover:text-white/60 transition-colors"
                title="Reset métricas"
              >
                <RefreshCw className="w-3 h-3" />
              </button>
            </div>
          )}
          {armedTraps.length > 0 && (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#30d158]/10 border border-[#30d158]/20">
              <Target className="w-3 h-3 text-[#30d158]" />
              <span className="text-[10px] text-[#30d158] font-bold">{armedTraps.length} TRAP{armedTraps.length > 1 ? 'S' : ''} ARMED</span>
            </div>
          )}
          {livePositions.length > 0 && (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-green-500/10 border border-green-500/20">
              <Crosshair className="w-3 h-3 text-green-400" />
              <div className="flex items-center gap-1.5">
                {livePositions.slice(0, 3).map((pos, i) => (
                  <span key={i} className="text-[10px] text-green-400 font-bold font-mono">
                    {pos.symbol.replace('USDT', '')} {pos.side === 'LONG' ? '↑' : '↓'}
                  </span>
                ))}
                <span className="text-[10px] text-white/40">({livePositions.length})</span>
              </div>
            </div>
          )}
          <div className="flex items-center gap-2">
            <span className="flex h-2 w-2 relative">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#0a84ff] opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-[#0a84ff]"></span>
            </span>
            <span className="text-[10px] text-[#0a84ff] font-mono uppercase tracking-widest">LIVE</span>
          </div>
        </div>
      </div>

      <div className="flex-1 p-6 overflow-hidden">
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 h-full">
          {VISIBLE_ASSETS.map(asset => (
            <AssetColumn 
              key={asset}
              asset={asset as 'BTC' | 'ETH' | 'SOL' | 'BNB' | 'XRP' | 'ADA' | 'DOGE'}
              data={matrixData[asset]}
              isLoading={isLoading || !!loadingAssets[asset]}
              armedTraps={armedTraps}
              executingAssets={executingAssets}
              activePositions={activePositions}
              onRefresh={() => fetchAssetData(asset as 'BTC' | 'ETH' | 'SOL', false)}
              onArmTrap={handleArmTrap}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
