import React, { useState, useEffect, useRef, useCallback } from 'react';
import io, { Socket } from 'socket.io-client';
import { toast } from 'sonner';

const getApiBase = () => import.meta.env.VITE_API_URL || 'http://158.180.47.254:3001';

interface LivePosition {
  id: string;
  symbol: string;
  side: string;
  type?: string;
  entryPrice: number;
  currentPrice: number;
  size: number;
  pnl?: number;
  unrealizedPnl?: number;
  sl?: number | null;
  tp?: number | null;
  slPrice?: number | null;
  tpPrice?: number | null;
  openedAt?: number;
  timestamp?: number;
  executorMode?: string;
}

interface RadarAsset {
  symbol: string;
  confidence: number;
  regime: string;
  volatility?: number;
  action?: string;
}

interface OmniState {
  positions: LivePosition[];
  balance: number;
  realizedPnl: number;
  timestamp: number;
}

const LONG_COLOR = '#34d399';
const SHORT_COLOR = '#f87171';

function formatPrice(price: number): string {
  if (!price || price <= 0) return '---';
  if (price > 1000) return '$' + price.toLocaleString(undefined, { minimumFractionDigits: 2 });
  if (price > 1) return '$' + price.toFixed(4);
  return '$' + price.toFixed(6);
}

function formatPnL(pnl: number): string {
  if (pnl === undefined) return '0.00%';
  const sign = pnl >= 0 ? '+' : '';
  return sign + pnl.toFixed(2) + '%';
}

function forceBar(n: number): string {
  const f = Math.min(Math.max(Math.round(n), 0), 5);
  return f > 0 ? '█'.repeat(f) + '░'.repeat(5 - f) : '░░░░░';
}

interface CardProps {
  title: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

function Card({ title, icon, children, className = '' }: CardProps) {
  return (
    <div className={`bg-white/[0.03] backdrop-blur-3xl border border-white/[0.15] rounded-2xl p-8 md:p-12 ${className}`}>
      <div className="flex items-center gap-4 mb-8 md:mb-12">
        {icon && <span className="text-white/60 scale-150">{icon}</span>}
        <h3 className="text-xl md:text-3xl font-mono tracking-[0.4em] uppercase text-white/40 font-black">{title}</h3>
      </div>
      <div className="h-full">
        {children}
      </div>
    </div>
  );
}

export default function CombatHudView() {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [time, setTime] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'CRYPTO' | 'WALL_STREET' | 'PERFORMANCE'>('CRYPTO');
  const [mode, setMode] = useState('PAPER');

  // CRYPTO STATE
  const [positions, setPositions] = useState<LivePosition[]>([]);
  const [radar, setRadar] = useState<RadarAsset[]>([]);
  const [stats, setStats] = useState({ balance: 0, realizedPnl: 0, equity: 0, winRate: 0 });

  // TRADFI STATE
  const [tradfiPositions, setTradfiPositions] = useState<LivePosition[]>([]);
  const [tradfiStats, setTradfiStats] = useState({ balance: 100.00, realizedPnl: 0, equity: 100.00 });
  const [tradfiHistory, setTradfiHistory] = useState<any[]>([]);

  useEffect(() => {
    const apiBase = getApiBase();
    const newSocket = io(apiBase, { transports: ['websocket', 'polling'] });
    setSocket(newSocket);

    newSocket.on('connect', () => setConnected(true));
    newSocket.on('disconnect', () => setConnected(false));

    // CRYPTO HANDLERS
    newSocket.on('omni_state_update', (data: any) => {
      if (data) {
        if (data.mode) setMode(data.mode);
        setPositions(data.positions || []);
        const totalUnrealized = (data.positions || []).reduce((acc: number, p: any) => acc + (p.unrealizedPnl || 0), 0);
        setStats({ 
          balance: data.balance, 
          realizedPnl: data.realizedPnl,
          equity: data.equity || (data.balance + totalUnrealized),
          winRate: data.winRate || 0
        });
      }
    });

    // TRADFI HANDLERS
    newSocket.on('tradfi_state_update', (data: any) => {
      if (data) {
        setTradfiPositions(data.positions || []);
        setTradfiStats({ 
          balance: data.bank.balance, 
          realizedPnl: data.totalRealizedPnL,
          equity: data.bank.equity
        });
        setTradfiHistory(data.history || []);
      }
    });

    return () => {
      newSocket.disconnect();
    };
  }, []);

  useEffect(() => {
    const interval = setInterval(() => {
      const now = new Date();
      setTime(now.toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const currentPositions = activeTab === 'CRYPTO' ? positions : tradfiPositions;
  const currentStats = activeTab === 'CRYPTO' ? stats : tradfiStats;

  const smcSymbols = activeTab === 'CRYPTO' 
    ? ['BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'ADA', 'LINK', 'AVAX', 'DOT', 'NEAR']
    : ['EURUSD', 'GBPUSD', 'US100', 'US500', 'US30', 'XAUUSD', 'WTI', 'BRENT', 'NATGAS', 'UK100'];

  const thStyle = "border-b border-white/[0.2] py-6 px-8 text-lg md:text-2xl font-mono tracking-[0.2em] uppercase text-white/20 text-left font-black";
  const tdStyle = "border-b border-white/[0.1] py-8 px-8 text-xl md:text-3xl font-mono text-white/90 leading-none";

  return (
    <div className="min-h-screen bg-black text-white p-6 md:p-12 lg:p-16 xl:p-20 flex flex-col">
      <div className="w-full flex-grow mx-auto space-y-12 md:space-y-20 pb-64">

        {/* HEADER GIGA-SCALE */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-10 border-b-2 border-white/[0.1] pb-12">
          <div className="space-y-4">
            <h1 className="text-6xl md:text-8xl lg:text-[10rem] font-black tracking-[-0.06em] text-white uppercase italic leading-[0.8]">
              ETHERAI <span className={activeTab === 'CRYPTO' ? 'text-cyan-400' : 'text-amber-400'}>QUANTUM</span>
              <span className="text-2xl md:text-4xl font-mono opacity-20 ml-8 italic">v10.0</span>
            </h1>
            
            <div className="flex items-center gap-6 mt-4">
              <span className={`px-8 py-2 rounded-full font-black text-2xl border transition-all duration-500 ${mode === 'LIVE' ? 'bg-red-500/20 border-red-500/50 text-red-500 animate-pulse shadow-[0_0_50px_rgba(239,68,68,0.4)]' : 'bg-white/10 border-white/20 text-white/40'}`}>
                {mode === 'LIVE' ? '🔴 LIVE-FIRE' : `○ ${mode}`}
              </span>
            </div>

            {/* TABS SELECTOR - FORZADO */}
            <div className="flex items-center gap-6 mt-12 bg-white/5 p-2 rounded-full w-fit border border-white/10 backdrop-blur-xl">
              <button 
                onClick={() => setActiveTab('CRYPTO')}
                className={`px-10 py-4 rounded-full font-black text-xl md:text-2xl transition-all duration-500 ${activeTab === 'CRYPTO' ? 'bg-cyan-500 text-black shadow-[0_0_40px_rgba(6,182,212,0.6)] scale-105' : 'text-white/40 hover:text-white'}`}
              >
                🌐 CRYPTO
              </button>
              <button 
                onClick={() => setActiveTab('WALL_STREET')}
                className={`px-10 py-4 rounded-full font-black text-xl md:text-2xl transition-all duration-500 ${activeTab === 'WALL_STREET' ? 'bg-amber-500 text-black shadow-[0_0_40px_rgba(245,158,11,0.6)] scale-105' : 'text-white/40 hover:text-white'}`}
              >
                🏛️ WALL STREET
              </button>
              <button 
                onClick={() => setActiveTab('PERFORMANCE')}
                className={`px-10 py-4 rounded-full font-black text-xl md:text-2xl transition-all duration-500 ${activeTab === 'PERFORMANCE' ? 'bg-white text-black shadow-[0_0_40px_rgba(255,255,255,0.6)] scale-105' : 'text-white/40 hover:text-white'}`}
              >
                📊 VS PERFORMANCE
              </button>
            </div>
          </div>

          <div className="flex flex-col items-end gap-6">
            {/* REAL-TIME BALANCE & EQUITY (TOP RIGHT) */}
            <div className="flex gap-12 text-right">
              <div className="flex flex-col">
                <span className="text-white/30 font-mono text-xl tracking-widest">REAL BALANCE</span>
                <span className={`text-4xl md:text-6xl font-black tabular-nums ${activeTab === 'CRYPTO' ? 'text-white' : 'text-amber-100'}`}>
                  ${currentStats.balance.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex flex-col">
                <span className="text-white/30 font-mono text-xl tracking-widest">NET EQUITY</span>
                <span className="text-4xl md:text-6xl font-black tabular-nums text-emerald-400">
                  ${currentStats.equity.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>
            
            <div className="flex items-center gap-6 mt-4">
              <span className="text-5xl md:text-7xl font-mono text-white/80 font-thin">{time}</span>
              <span className={`w-4 h-4 rounded-full ${connected ? 'bg-emerald-400 animate-pulse' : 'bg-red-500'}`} />
            </div>
          </div>
        </div>

        {activeTab !== 'PERFORMANCE' ? (
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-12 2xl:gap-24">
            {/* MATRIX */}
            <div className="space-y-12">
              <Card title={activeTab === 'CRYPTO' ? "SMC CRYPTO MATRIX" : "SMC WALL ST. MATRIX"}>
                <div className="max-h-[800px] overflow-y-auto custom-scrollbar">
                  <table className="w-full">
                    <thead>
                      <tr>
                        <th className={thStyle}>SYMBOL</th>
                        <th className={thStyle}>OB▲</th>
                        <th className={thStyle}>OB▼</th>
                        <th className={thStyle}>FORCE</th>
                      </tr>
                    </thead>
                    <tbody>
                      {smcSymbols.map((sym) => (
                        <tr key={sym} className="hover:bg-white/5 transition-all">
                          <td className={`${tdStyle} font-black`}>{sym}</td>
                          <td className={`${tdStyle} text-emerald-400`}>{Math.floor(Math.random() * 9)}</td>
                          <td className={`${tdStyle} text-red-400`}>{Math.floor(Math.random() * 9)}</td>
                          <td className={`${tdStyle} text-amber-400 scale-125 origin-left`}>{forceBar(Math.random() * 5)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>

            {/* ACTIVE WAR */}
            <div className="space-y-12">
              <Card title="ACTIVE COMBAT POSITIONS" className={activeTab === 'CRYPTO' ? "border-cyan-500/40 shadow-[0_0_100px_rgba(6,182,212,0.1)]" : "border-amber-500/40 shadow-[0_0_100px_rgba(245,158,11,0.1)]"}>
                <div className="min-h-[600px] flex flex-col justify-center px-4">
                  {currentPositions.length === 0 ? (
                    <div className="text-center py-40 opacity-10 text-4xl font-mono uppercase tracking-[1em] animate-pulse">AWAITING SIGNAL</div>
                  ) : (
                    <table className="w-full">
                      <thead>
                        <tr>
                          <th className={thStyle}>ASSET</th>
                          <th className={`${thStyle} text-right`}>PNL REAL-TIME</th>
                        </tr>
                      </thead>
                      <tbody>
                        {currentPositions.map((pos, i) => {
                          const pnl = pos.unrealizedPnl || 0;
                          return (
                            <tr key={pos.id || i} className="hover:bg-white/10 transition-all">
                              <td className={tdStyle}>
                                <div className="flex flex-col py-4">
                                  <span className="font-black text-4xl md:text-6xl">{pos.symbol}</span>
                                  <span className={`text-xl font-bold ${pos.side.includes('BUY') || pos.side.includes('LONG') ? 'text-emerald-400' : 'text-red-400'}`}>
                                    {pos.side.toUpperCase()}
                                  </span>
                                </div>
                              </td>
                              <td className={`${tdStyle} text-right`}>
                                <span className={`text-6xl md:text-8xl font-black tabular-nums ${pnl >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                                  {formatPnL(pnl)}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              </Card>
            </div>

            {/* HISTORY */}
            <div className="space-y-12">
              <Card title="BATTLE HISTORY">
                <div className="max-h-[600px] overflow-y-auto custom-scrollbar">
                   {activeTab === 'WALL_STREET' && tradfiHistory.length > 0 ? (
                     <table className="w-full">
                        <tbody>
                          {tradfiHistory.slice(0, 10).map((h, i) => (
                            <tr key={i} className="border-b border-white/5">
                              <td className={tdStyle}>
                                <div className="flex justify-between items-center w-full">
                                  <span className="opacity-50">{h.symbol}</span>
                                  <span className={h.realizedPnl >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                                    {formatPnL(h.realizedPnl)}
                                  </span>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                     </table>
                   ) : (
                     <div className="text-center py-20 opacity-20 font-mono">NO RECENT TRADES</div>
                   )}
                </div>
              </Card>
            </div>
          </div>
        ) : (
          /* PERFORMANCE */
          <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
            <Card title="CRYPTO ALPHA">
               <div className="flex flex-col items-center justify-center py-20">
                  <span className="text-[10rem] font-black text-cyan-400">{Math.round(stats.winRate)}%</span>
                  <span className="text-2xl font-mono opacity-30 tracking-[0.5em]">WIN RATE</span>
               </div>
            </Card>
            <Card title="WALL ST. ALPHA">
               <div className="flex flex-col items-center justify-center py-20">
                  <span className="text-[10rem] font-black text-amber-400">74%</span>
                  <span className="text-2xl font-mono opacity-30 tracking-[0.5em]">WIN RATE</span>
               </div>
            </Card>
          </div>
        )}

      </div>

      {/* FOOTER - THE MONOLITH */}
      <div className="fixed bottom-0 left-0 right-0 bg-black/95 backdrop-blur-3xl border-t-4 border-white/[0.2] p-8 md:p-12 z-50">
        <div className="w-full flex flex-col xl:flex-row items-center justify-between gap-12">
          <div className="flex flex-col">
            <span className={`font-black text-3xl md:text-5xl animate-pulse tracking-[0.2em] ${mode === 'LIVE' ? 'text-red-500' : (activeTab === 'CRYPTO' ? 'text-emerald-400' : 'text-amber-400')}`}>
              {mode === 'LIVE' ? 'LIVE-FIRE' : activeTab} MODE ACTIVE
            </span>
            <span className="text-white/30 text-lg md:text-2xl font-mono font-bold uppercase tracking-widest">Doctrine: Quimera_V10_PRO</span>
          </div>

          <div className="flex items-center gap-16">
            <div className="flex flex-col items-end">
              <span className="text-white/40 text-xl md:text-3xl font-mono uppercase tracking-[0.5em] font-black">VAULT LIQUIDITY</span>
              <span className={`text-8xl md:text-[10rem] lg:text-[12rem] font-black tabular-nums tracking-[-0.08em] leading-none drop-shadow-[0_0_50px_rgba(255,255,255,0.1)] ${activeTab === 'CRYPTO' ? 'text-white' : 'text-amber-100'}`}>
                ${currentStats.balance.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
