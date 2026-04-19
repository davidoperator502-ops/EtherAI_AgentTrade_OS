import React, { useEffect, useState, useRef } from 'react';
import { ShieldCheck, Activity, Download, Send, Zap, BrainCircuit, Clock, Mic, Volume2, Loader2 } from 'lucide-react';
import { useQuantumWatcher } from '@/hooks/useQuantumWatcher';
import { useElevenLabs } from '@/hooks/useElevenLabs';
import TradeAutopsyModal from './TradeAutopsyModal';
import MiniSniperScope from './MiniSniperScope';
import io from 'socket.io-client';

interface TradeHistoryItem {
  id: string;
  symbol: string;
  side: string;
  entryPrice: number;
  exitPrice: number;
  size: number;
  pnl: number;
  slPrice: number;
  tpPrice: number;
  slPercent: number;
  tpPercent: number;
  reason: string;
  openedAt: number;
  closedAt: number;
  closeReason: string;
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
  history?: TradeHistoryItem[];
  prices: Record<string, number>;
  totalRealizedPnl: number;
  timestamp: number;
}

export const QuantumLedgerView = () => {
  const { trades, price, status: oracleStatus, runOraculoAnalysis, closeTrade, injectBlueprintTranches, demoForceExecution } = useQuantumWatcher('btcusdt');
  const { speak, isSpeaking, isLoading, error } = useElevenLabs();
  
  const [syncedShadowState, setSyncedShadowState] = useState<ShadowState | null>(null);
  const [livePositions, setLivePositions] = useState<any[]>([]);
  const [totalRealized, setTotalRealized] = useState<number>(0);
  const [lastNarration, setLastNarration] = useState<string>('');
  const [blueprintReceived, setBlueprintReceived] = useState(false);
  const [selectedTrade, setSelectedTrade] = useState<any>(null);
  const [tradeHistory, setTradeHistory] = useState<TradeHistoryItem[]>([]);
  const hasSpokenRef = useRef<string>('');

  useEffect(() => {
    const socket = io('', {
      reconnection: true,
      reconnectionAttempts: 5,
      reconnectionDelay: 1000
    });

    socket.on('shadowState', (data: ShadowState) => {
      setSyncedShadowState(data);
      if (data.history) {
        setTradeHistory(data.history);
      }
    });

    socket.on('omni_state_update', (data) => {
      setLivePositions(data.positions || []);
      setTotalRealized(data.realizedPnl || 0);
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  useEffect(() => {
    const handleNarration = async (e: CustomEvent) => {
      const text = e.detail;
      if (text === hasSpokenRef.current) return;
      hasSpokenRef.current = text;
      setLastNarration(text);
      console.log("🎙️ [MARCUS TEXT]:", text);
    };
    
    window.addEventListener('marcusNarrate', handleNarration as EventListener);
    return () => {
      window.removeEventListener('marcusNarrate', handleNarration as EventListener);
    };
  }, []);

  useEffect(() => {
    const handleBlueprintAuthorization = (e: CustomEvent) => {
      const { tranches, asset, confidence } = e.detail;
      console.log("📥 [LEDGER] Blueprint Autorizado Recibido:", tranches);
      
      injectBlueprintTranches(tranches, asset || 'BTC/USD', confidence || 92);
      setBlueprintReceived(true);
      
      setTimeout(() => setBlueprintReceived(false), 3000);
    };

    window.addEventListener('blueprintAuthorized', handleBlueprintAuthorization);
    return () => window.removeEventListener('blueprintAuthorized', handleBlueprintAuthorization);
  }, [injectBlueprintTranches]);

  useEffect(() => {
    const handleDemoTrigger = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === 'x') {
        e.preventDefault();
        console.log("🎬 [DEMO DIRECTOR] Forzando ejecución de mercado...");
        demoForceExecution();
      }
    };

    const handleDemoModeEvent = () => {
      console.log("🎬 [DEMO DIRECTOR] Evento recibido...");
      demoForceExecution();
    };

    const handleDemoModeExecution = () => {
      console.log("🎬 [AUTO-PILOT] Ejecutando trade desde secuencia maestra...");
      demoForceExecution();
    };

    window.addEventListener('keydown', handleDemoTrigger);
    window.addEventListener('triggerDemoMode', handleDemoModeEvent);
    window.addEventListener('triggerDemoModeExecution', handleDemoModeExecution);
    return () => {
      window.removeEventListener('keydown', handleDemoTrigger);
      window.removeEventListener('triggerDemoMode', handleDemoModeEvent);
      window.removeEventListener('triggerDemoModeExecution', handleDemoModeExecution);
    };
  }, [demoForceExecution]);

  const closedTrades = trades.filter(t => t.status === 'CLOSED');
  const totalPnLFromTable = closedTrades.reduce((acc, t) => {
    if (t.entryPrice && t.exitPrice) {
      return acc + (t.exitPrice - t.entryPrice);
    }
    return acc;
  }, 0);

  const totalLivePnl = livePositions.reduce((sum, pos) => sum + (pos.unrealizedPnl || 0), 0);

  const totalPnL = totalRealized + totalPnLFromTable;
  const livePnL = totalLivePnl;
  const livePrice = syncedShadowState?.prices?.BTCUSDT ?? price;

  return (
    <div className="absolute inset-0 flex flex-col p-6 md:p-10 bg-neutral-950 overflow-y-auto custom-scrollbar animate-in fade-in pt-safe">
      
      {/* BLUEPRINT NOTIFICATION */}
      {blueprintReceived && (
        <div className="mb-6 p-4 bg-gradient-to-r from-cyan-900/30 to-purple-900/30 border border-cyan-500/30 rounded-xl animate-pulse">
          <div className="flex items-center gap-3">
            <Zap className="w-5 h-5 text-cyan-400" />
            <p className="text-sm text-cyan-300 font-bold">Blueprint del Motor Cuántico inyectado. Órdenes PENDING añadidas al Ledger.</p>
          </div>
        </div>
      )}

      {/* HEADER */}
      <div className="flex justify-between items-end border-b border-white/10 pb-6 mb-8">
        <div>
          <h2 className="text-3xl font-black text-white tracking-tight flex items-center gap-3">
            <ShieldCheck className="w-8 h-8 text-cyan-500" /> Quantum Ledger
          </h2>
          <p className="text-xs text-neutral-500 mt-1 uppercase tracking-widest">Auditoría inmutable & Oráculo Predictivo</p>
        </div>
        <div className="flex gap-3">
            <button 
                onClick={runOraculoAnalysis}
                disabled={oracleStatus === 'analyzing' || oracleStatus === 'explaining'}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-purple-500/10 hover:bg-purple-500/20 border border-purple-500/30 text-purple-400 text-xs font-bold transition-all disabled:opacity-50 disabled:cursor-not-allowed">
                {oracleStatus === 'analyzing' ? (
                   <><BrainCircuit className="w-4 h-4 animate-pulse" /> Analizando 14.5k Fractales...</>
                ) : oracleStatus === 'explaining' ? (
                   <><Mic className="w-4 h-4 animate-pulse" /> Marcus Explicando...</>
                ) : (
                   <><Zap className="w-4 h-4" /> Análisis de Convergencia</>
                )}
            </button>
            <button className="flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 text-cyan-400 text-xs font-bold transition-all">
                <Send className="w-4 h-4" /> Auto-Broadcast VIP
            </button>
        </div>
      </div>

      {/* NARRATION BOX */}
      {lastNarration && (
        <div className="mb-6 p-4 bg-gradient-to-r from-purple-900/20 to-cyan-900/20 border border-purple-500/30 rounded-xl backdrop-blur-sm">
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs text-purple-400 font-bold uppercase tracking-widest flex items-center gap-2">
              {isLoading ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : isSpeaking ? (
                <Volume2 className="w-3 h-3 animate-pulse" />
              ) : (
                <Mic className="w-3 h-3" />
              )}
              Marcus V. Narración
            </p>
            {isSpeaking && (
              <span className="text-[10px] text-cyan-400 font-mono animate-pulse">Reproduciendo...</span>
            )}
          </div>
          <p className="text-sm text-white/90 leading-relaxed">{lastNarration}</p>
          {error && (
            <p className="text-[10px] text-red-400 mt-2">⚠️ {error}</p>
          )}
        </div>
      )}

      {/* METRICAS */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
        <div className="bg-black/40 border border-white/5 rounded-2xl p-5 backdrop-blur-md">
          <p className="text-xs text-neutral-500 uppercase mb-1">Precio Live (BTC)</p>
          <p className="text-2xl font-black text-white">${livePrice.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</p>
        </div>
        <div className="bg-black/40 border border-white/5 rounded-2xl p-5 backdrop-blur-md">
          <p className="text-xs text-neutral-500 uppercase mb-1">P/L Realizado</p>
          <p className={`text-2xl font-black ${totalRealized >= 0 ? 'text-green-400' : 'text-red-400'}`}>${totalRealized.toFixed(2)}</p>
        </div>
        <div className="bg-black/40 border border-white/5 rounded-2xl p-5 backdrop-blur-md">
          <p className="text-xs text-neutral-500 uppercase mb-1">P/L Live (Open)</p>
          <p className={`text-2xl font-black ${livePnL >= 0 ? 'text-cyan-400' : 'text-amber-400'}`}>${livePnL.toFixed(2)}</p>
        </div>
        <div className="bg-black/40 border border-white/5 rounded-2xl p-5 backdrop-blur-md">
          <p className="text-xs text-neutral-500 uppercase mb-1">Precisión Oráculo</p>
          <p className="text-2xl font-black text-purple-400">82.4%</p>
        </div>
      </div>

      {/* TABLA DE OPERACIONES */}
      <div className="flex-1 bg-black/60 border border-white/10 rounded-3xl overflow-hidden backdrop-blur-xl">
        <div className="p-4 border-b border-white/10 bg-white/5">
            <h3 className="text-sm font-bold text-white uppercase tracking-widest flex items-center gap-2">
                <Activity className="w-4 h-4 text-cyan-400" /> Execution Log (Limit & Market)
            </h3>
        </div>
        
        <div className="overflow-x-auto overflow-y-auto max-h-[70vh] scrollbar-thin scrollbar-thumb-gray-700">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/5 text-xs text-neutral-500 uppercase tracking-widest">
                <th className="p-4 font-normal w-10"></th>
                <th className="p-4 font-normal">Status</th>
                <th className="p-4 font-normal">Escuadrón</th>
                <th className="p-4 font-normal">Margen USD</th>
                <th className="p-4 font-normal">Type</th>
                <th className="p-4 font-normal">Target Entry</th>
                <th className="p-4 font-normal">Current / Executed</th>
                <th className="p-4 font-normal">Confidence</th>
                <th className="p-4 font-normal text-right">P/L Live</th>
                <th className="p-4 font-normal text-center">Action</th>
              </tr>
            </thead>
            <tbody className="text-sm">
              {trades.length === 0 && (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-neutral-600 font-mono text-xs">
                    El Oráculo está en reposo. Pulsa "Análisis de Convergencia" para backtestear el mercado.
                  </td>
                </tr>
              )}
              {trades.map((trade) => {
                const isPending = trade.status === 'PENDING';
                const isOpen = trade.status === 'OPEN';
                const isClosed = trade.status === 'CLOSED';
                
                let pnl = 0;
                if (isOpen && trade.entryPrice) {
                    pnl = price - trade.entryPrice;
                } else if (isClosed && trade.entryPrice && trade.exitPrice) {
                    pnl = trade.exitPrice - trade.entryPrice;
                }

                return (
                  <React.Fragment key={trade.id}>
                    <tr 
                      onClick={() => setSelectedTrade(trade)}
                      className="border-b border-white/5 hover:bg-white/5 transition-colors cursor-pointer"
                    >
                      <td className="p-4">
                        <Activity className="w-4 h-4 text-cyan-400" />
                      </td>
                      <td className="p-4">
                        {isPending ? (
                            <span className="flex items-center gap-1 text-amber-400 text-[10px] font-bold tracking-widest uppercase bg-amber-400/10 px-2 py-1 rounded border border-amber-400/20 w-max">
                                <Clock className="w-3 h-3" /> PENDING (LIMIT)
                            </span>
                        ) : isOpen ? (
                            <span className="flex items-center gap-1 text-cyan-400 text-[10px] font-bold tracking-widest uppercase bg-cyan-400/10 px-2 py-1 rounded border border-cyan-400/20 w-max">
                                <Activity className="w-3 h-3 animate-pulse" /> OPEN
                            </span>
                        ) : (
                            <span className="text-neutral-500 text-[10px] font-bold tracking-widest uppercase">CLOSED</span>
                        )}
                      </td>
                      <td className="p-4">
                        {trade.portfolioName ? (
                          <span className="text-blue-400 font-mono text-xs">{trade.portfolioName}</span>
                        ) : (
                          <span className="text-neutral-600 font-mono text-xs">—</span>
                        )}
                      </td>
                      <td className="p-4">
                        {trade.usdMargin > 0 ? (
                          <span className="text-yellow-400 font-mono text-xs">${trade.usdMargin.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                        ) : (
                          <span className="text-neutral-600 font-mono text-xs">—</span>
                        )}
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-1 rounded text-[10px] font-bold ${trade.direction === 'LONG' ? 'bg-green-500/10 text-green-400' : 'bg-red-500/10 text-red-400'}`}>
                          {trade.direction}
                        </span>
                      </td>
                      <td className="p-4 font-mono text-neutral-300">
                          ${trade.limitPrice.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}
                      </td>
                      <td className="p-4 font-mono text-neutral-300">
                          {isPending ? (
                              <span className="text-neutral-500">Esperando retroceso...</span>
                          ) : isOpen ? (
                              <span className="text-white">${trade.entryPrice?.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                          ) : (
                              <span className="text-neutral-500">${trade.exitPrice?.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                          )}
                      </td>
                      <td className="p-4">
                          <span className="text-xs text-purple-400 bg-purple-400/10 px-2 py-1 rounded border border-purple-400/20">{trade.confidence}%</span>
                      </td>
                      <td className={`p-4 text-right font-mono font-bold ${pnl > 0 ? 'text-green-400' : pnl < 0 ? 'text-red-400' : 'text-neutral-500'}`}>
                        {isPending ? '-' : `${pnl >= 0 ? '+' : ''}$${pnl.toFixed(2)}`}
                      </td>
                      <td className="p-4 text-center">
                          {!isClosed ? (
                              <button 
                                  onClick={(e) => { e.stopPropagation(); closeTrade(trade.id, price); }}
                                  className="text-[10px] px-3 py-1 bg-amber-500/20 hover:bg-amber-500/40 text-amber-400 rounded border border-amber-500/50 transition-all uppercase tracking-widest">
                                  Close
                              </button>
                          ) : (
                              <span className="text-[10px] text-neutral-500 uppercase tracking-widest">Settled</span>
                          )}
                      </td>
                    </tr>
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {selectedTrade && (
        <TradeAutopsyModal 
          trade={selectedTrade} 
          onClose={() => setSelectedTrade(null)} 
        />
      )}
    </div>
  );
};