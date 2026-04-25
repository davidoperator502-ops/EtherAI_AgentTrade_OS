import React, { useState, useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';

// ============================================================================
// 🦅 OJO DE HALCÓN — Radar Institucional de la Legión HFT
// Recibe señales de los 12 nuevos agentes via Socket.IO (HAWKEYE_SIGNAL)
// ============================================================================

interface TacticalSignal {
  id: string;
  agent: string;
  symbol: string;
  type: string;
  intensity: string | number;
  timestamp: number;
  channel: string;
}

const AGENT_MAP: Record<string, { name: string; color: string }> = {
  SMC_SIGNAL_DETECTED:    { name: 'SNIPER',  color: 'emerald' },
  WHALE_ALERT:            { name: 'WHALE',   color: 'blue' },
  TOXICITY_ALERT:         { name: 'TOX',     color: 'rose' },
  ARBITRAGE_OPPORTUNITY:  { name: 'ARB',     color: 'violet' },
  OPTIONS_FLOW_SIGNAL:    { name: 'FLOW',    color: 'amber' },
  CORRELATION_ALERT:      { name: 'CORR',    color: 'cyan' },
  VOLATILITY_REGIME:      { name: 'VOL',     color: 'orange' },
  KILL_SWITCH:            { name: 'KILL',    color: 'red' },
  REBALANCE_SIGNAL:       { name: 'REBAL',   color: 'indigo' },
  BACKTEST_METRICS:       { name: 'QBACK',   color: 'teal' },
};

const getAgentStyle = (channel: string) => {
  const agent = AGENT_MAP[channel];
  if (!agent) return 'text-gray-400 border-gray-400/30 bg-gray-400/10';
  const c = agent.color;
  return `text-${c}-400 border-${c}-400/30 bg-${c}-400/10`;
};

const getAgentName = (channel: string) => {
  return AGENT_MAP[channel]?.name || 'LEGION';
};

export const HawkEyeWidget: React.FC = () => {
  const [signals, setSignals] = useState<TacticalSignal[]>([]);
  const [neuralWeights, setNeuralWeights] = useState<Record<string, number>>({});
  const [connected, setConnected] = useState(false);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    const API_URL = import.meta.env.VITE_API_URL || 'http://158.180.47.254:3001';
    console.log(`[HAWKEYE] 🦅 Calibrando ópticas hacia: ${API_URL}`);

    const socket = io(API_URL, {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 2000,
    });

    socketRef.current = socket;

    socket.on('connect', () => {
      console.log('[HAWKEYE] 🟢 Enlace cuántico asegurado. Esperando telemetría...');
      setConnected(true);
    });

    socket.on('disconnect', () => {
      console.warn('[HAWKEYE] ⚠️ Enlace perdido. El radar está ciego.');
      setConnected(false);
    });

    // Escuchar las señales de la Legión
    socket.on('HAWKEYE_SIGNAL', (payload: { type: string; channel: string; data: any; receivedAt: number }) => {
      const { channel, data } = payload;

      const newSignal: TacticalSignal = {
        id: `${data.symbol || 'SYS'}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        agent: getAgentName(channel),
        symbol: data.symbol || data.ticker || 'SYSTEM',
        type: data.type || data.signalType || data.alertType || data.divergenceType || channel,
        intensity: data.spreadPct
          ? `${data.spreadPct}%`
          : data.fundingPct
            ? `${data.fundingPct}%`
            : data.toxicityScore
              ? `Tox: ${data.toxicityScore}`
              : data.vpin
                ? `VPIN: ${data.vpin}`
                : data.intensity
                  ? `${data.intensity}%`
                  : data.dropPercent
                    ? `${data.dropPercent.toFixed(1)}%`
                    : 'Alta',
        timestamp: data.timestamp || Date.now(),
        channel,
      };

      setSignals(prev => [newSignal, ...prev].slice(0, 80));
    });

    // Escuchar el Ledger Neuronal
    socket.on('neural_weights_update', (weights: Record<string, string>) => {
      const parsed: Record<string, number> = {};
      for (const [k, v] of Object.entries(weights)) {
        parsed[k] = parseFloat(v);
      }
      setNeuralWeights(parsed);
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  // Dynamic color classes (Tailwind needs full class names to be present in code for JIT)
  const colorMap: Record<string, string> = {
    emerald: 'text-emerald-400 border-emerald-400/30 bg-emerald-400/10',
    blue:    'text-blue-400 border-blue-400/30 bg-blue-400/10',
    rose:    'text-rose-500 border-rose-500/30 bg-rose-500/10',
    violet:  'text-violet-400 border-violet-400/30 bg-violet-400/10',
    amber:   'text-amber-400 border-amber-400/30 bg-amber-400/10',
    cyan:    'text-cyan-400 border-cyan-400/30 bg-cyan-400/10',
    orange:  'text-orange-400 border-orange-400/30 bg-orange-400/10',
    red:     'text-red-500 border-red-500/30 bg-red-500/10',
    indigo:  'text-indigo-400 border-indigo-400/30 bg-indigo-400/10',
    teal:    'text-teal-400 border-teal-400/30 bg-teal-400/10',
    gray:    'text-gray-400 border-gray-400/30 bg-gray-400/10',
  };

  const getBadgeColor = (channel: string) => {
    const agent = AGENT_MAP[channel];
    return colorMap[agent?.color || 'gray'] || colorMap.gray;
  };

  return (
    <div className="flex flex-col w-full h-full bg-black/80 backdrop-blur-md border border-white/5 rounded-2xl overflow-hidden font-sans">
      {/* HEADER TÁCTICO */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-white/5 bg-white/[0.02]">
        <div className="flex items-center gap-3">
          <div className="relative flex h-3 w-3">
            <span className={`animate-ping absolute inline-flex h-full w-full rounded-full ${connected ? 'bg-emerald-500' : 'bg-red-500'} opacity-75`}></span>
            <span className={`relative inline-flex rounded-full h-3 w-3 ${connected ? 'bg-emerald-500' : 'bg-red-500'}`}></span>
          </div>
          <h2 className="text-white font-medium tracking-wide text-sm">
            OJO DE HALCÓN
            <span className="text-gray-500 text-xs ml-2">RADAR INSTITUCIONAL</span>
          </h2>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-[10px] text-gray-600 font-mono">{signals.length} señales</span>
          <span className={`text-xs font-mono ${connected ? 'text-emerald-500' : 'text-red-500'}`}>
            {connected ? 'LIVE' : 'OFFLINE'}
          </span>
        </div>
      </div>

      {/* NEURAL RADAR - AUTO-WEIGHTING LEDGER */}
      {Object.keys(neuralWeights).length > 0 && (
        <div className="px-4 py-3 border-b border-white/5 bg-gradient-to-b from-indigo-900/10 to-transparent flex items-center gap-4 overflow-x-auto custom-scrollbar hide-scrollbar-mobile">
          {Object.entries(neuralWeights).sort((a,b)=>b[1]-a[1]).map(([agent, weight]) => {
            const pct = (weight * 100).toFixed(1);
            // Máximo permitido por diseño es 0.40 (40%)
            const barWidth = Math.min(100, (weight / 0.4) * 100);
            return (
              <div key={agent} className="flex flex-col gap-1 min-w-[70px] shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[9px] font-bold text-gray-500 tracking-wider uppercase">{agent.slice(0, 8)}</span>
                  <span className={`text-[10px] font-mono ${weight >= 0.25 ? 'text-emerald-400' : weight <= 0.1 ? 'text-rose-400' : 'text-cyan-400'}`}>
                    {pct}%
                  </span>
                </div>
                <div className="h-[3px] w-full bg-white/5 rounded-full overflow-hidden">
                  <div 
                    className={`h-full transition-all duration-1000 ${weight >= 0.25 ? 'bg-emerald-500 shadow-[0_0_10px_#10b981]' : weight <= 0.1 ? 'bg-rose-500 shadow-[0_0_8px_#f43f5e]' : 'bg-cyan-500'}`} 
                    style={{ width: `${barWidth}%` }} 
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* FEED DE SEÑALES */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2 custom-scrollbar">
        {signals.length === 0 ? (
          <div className="flex flex-col h-full items-center justify-center text-gray-600 text-sm font-mono gap-2">
            <svg className="w-6 h-6 animate-spin text-gray-700" fill="none" viewBox="0 0 24 24">
              <path stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M12 4V2m0 20v-2m8-8h2M2 12h2m13.657-6.343l1.414-1.414M4.93 19.07l1.414-1.414m13.657 0l1.414 1.414M4.93 4.93l1.414 1.414"></path>
            </svg>
            Escaneando vacíos de liquidez...
          </div>
        ) : (
          signals.map((sig) => (
            <div
              key={sig.id}
              className={`group relative flex items-center justify-between p-3 rounded-xl border border-white/5 hover:bg-white/[0.04] transition-all duration-200 ${
                sig.channel === 'KILL_SWITCH' ? 'bg-red-500/10 border-red-500/30' : 'bg-white/[0.02]'
              }`}
            >
              <div className="flex items-center gap-4">
                {/* Badge del Agente */}
                <div className={`px-2 py-1 rounded border text-[10px] font-bold tracking-wider ${getBadgeColor(sig.channel)}`}>
                  {sig.agent}
                </div>

                {/* Datos del Activo */}
                <div>
                  <div className="text-gray-200 font-semibold text-sm">{sig.symbol}</div>
                  <div className="text-gray-500 text-xs font-mono mt-0.5">{sig.type}</div>
                </div>
              </div>

              {/* Intensidad y Tiempo */}
              <div className="text-right">
                <div className="text-white font-mono text-sm">{sig.intensity}</div>
                <div className="text-gray-600 text-[10px] font-mono mt-1">
                  {new Date(sig.timestamp).toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
