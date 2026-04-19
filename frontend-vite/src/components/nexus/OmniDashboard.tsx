import React, { useState, useEffect, useRef } from 'react';
import { io } from 'socket.io-client';
import { Activity, Server, Database, Radio, CheckCircle, AlertTriangle, Shield, Cpu, Terminal, Zap, Bug, TrendingUp, TrendingDown, RefreshCw, Settings, Wifi, WifiOff } from 'lucide-react';

const SOCKET_URL = import.meta.env.VITE_BACKEND_URL || 'http://158.180.47.254:3001';

interface Props {
  playVoice?: (audioId: string) => void;
  currentSystemVoice?: string | null;
}

interface Trade {
  id: string;
  symbol: string;
  side: 'LONG' | 'SHORT';
  pnl: number;
  entryPrice: number;
  exitPrice: number;
  timestamp: string;
  status: 'EXITOSO' | 'STOP_LOSS' | 'TAKE_PROFIT';
}

interface RadarAsset {
  symbol: string;
  anomaly: string;
  score: number;
  price: number;
  change24h: number;
}

interface LogEntry {
  time: string;
  message: string;
  type: 'executor' | 'quant' | 'paper' | 'system' | 'error';
}

export default function OmniDashboard({ playVoice, currentSystemVoice }: Props) {
  const [healthStatus, setHealthStatus] = useState({
    agentsOnline: 27,
    redisKeys: 1402,
    ram: '2.1GB',
    cpu: 34,
    uptime: '15d 8h',
    resonance: 94,
  });
  
  const [threatLevel, setThreatLevel] = useState<'🟢' | '🟠' | '🔴'>('🟢');
  const socketRef = useRef<any>(null);
  
  const [tradeHistory, setTradeHistory] = useState<Trade[]>([
    { id: '1', symbol: 'BTCUSDT', side: 'LONG', pnl: 145.50, entryPrice: 67200, exitPrice: 67345.50, timestamp: '10:42 AM', status: 'EXITOSO' },
    { id: '2', symbol: 'DOGEUSDT', side: 'SHORT', pnl: 12.30, entryPrice: 0.142, exitPrice: 0.144, timestamp: '09:15 AM', status: 'EXITOSO' },
    { id: '3', symbol: 'ETHUSDT', side: 'LONG', pnl: -45.00, entryPrice: 3150, exitPrice: 3105, timestamp: '08:02 AM', status: 'STOP_LOSS' },
    { id: '4', symbol: 'SOLUSDT', side: 'LONG', pnl: 89.20, entryPrice: 141.50, exitPrice: 145.80, timestamp: '07:45 AM', status: 'TAKE_PROFIT' },
    { id: '5', symbol: 'PEPEUSDT', side: 'SHORT', pnl: 23.10, entryPrice: 0.0000075, exitPrice: 0.0000072, timestamp: '06:30 AM', status: 'EXITOSO' },
  ]);

  const [liveRadar, setLiveRadar] = useState<RadarAsset[]>([
    { symbol: 'BTCUSDT', anomaly: 'BULLISH_FVG', score: 95, price: 67432.50, change24h: 2.34 },
    { symbol: 'SOLUSDT', anomaly: 'BEARISH_FVG', score: 22, price: 142.10, change24h: -1.45 },
    { symbol: 'PEPEUSDT', anomaly: 'ORDER_BLOCK', score: 88, price: 0.0000074, change24h: 5.67 },
    { symbol: 'ETHUSDT', anomaly: 'LIQUIDITY_ZONE', score: 76, price: 3100.45, change24h: 0.89 },
    { symbol: 'AVAXUSDT', anomaly: 'MITM_PATTERN', score: 91, price: 38.20, change24h: 3.21 },
    { symbol: 'LINKUSDT', anomaly: 'BULLISH_FVG', score: 84, price: 14.56, change24h: 1.12 },
  ]);

  const [liveLogs, setLiveLogs] = useState<LogEntry[]>([
    { time: '10:44:12', message: 'Ejecutando: BTCUSDT (buy) entry: 67432.50 SL: 66500.00 TP: 69000.00', type: 'executor' },
    { time: '10:44:10', message: 'Simulando orden STOP_LOSS buy 0.05 BTC/USDT @ $67432.50', type: 'paper' },
    { time: '10:43:58', message: 'UMBRAL SUPERADO. COMPRA (LONG) PARA ETHUSDT a $3100.45', type: 'quant' },
    { time: '10:43:55', message: 'ETHUSDT: EXITOSO (intentos: 1)', type: 'executor' },
    { time: '10:43:42', message: 'Señal detectada en SOLUSDT - Score: 88/100', type: 'system' },
    { time: '10:43:30', message: 'Actualizando caché de señales SMC desde Redis', type: 'system' },
  ]);

  const [wsConnected, setWsConnected] = useState(false);
  const [socketLatency, setSocketLatency] = useState<number | null>(null);
  const logsEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const socket = io(SOCKET_URL, {
      transports: ['polling'],
      reconnectionAttempts: 5,
      reconnectionDelay: 3000,
      timeout: 20000
    });

    socketRef.current = socket;

    socket.on('connect', () => {
      setWsConnected(true);
      addLog('🦅 Puente WebSocket conectado a Frankfurt', 'system');
    });

    socket.on('disconnect', () => {
      setWsConnected(false);
      addLog('🔌 Conexión WebSocket perdida', 'error');
    });

    socket.on('health_update', (data: any) => {
      setHealthStatus(prev => ({ ...prev, ...data }));
    });

    socket.on('radar_update', (data: RadarAsset[]) => {
      setLiveRadar(data);
    });

    socket.on('trade_executed', (data: any) => {
      const newTrade: Trade = {
        id: data.id || Date.now().toString(),
        symbol: data.symbol,
        side: data.side === 'buy' ? 'LONG' : (data.side === 'sell' ? 'SHORT' : data.side),
        pnl: data.pnl || data.profitPercent || 0,
        entryPrice: data.entryPrice || data.price || 0,
        exitPrice: data.exitPrice || data.price || 0,
        timestamp: data.timestamp ? new Date(data.timestamp).toLocaleTimeString('es-CO', { hour12: false }) : new Date().toLocaleTimeString('es-CO', { hour12: false }),
        status: (data.pnl || data.profitPercent || 0) >= 0 ? 'EXITOSO' : 'STOP_LOSS'
      };
      setTradeHistory(prev => [newTrade, ...prev].slice(0, 20));
      addLog(`📊 Trade ejecutado: ${newTrade.symbol} ${newTrade.side} ${newTrade.pnl >= 0 ? '+' : ''}$${newTrade.pnl.toFixed(2)}`, 'executor');
    });

    socket.on('trade_history', (data: Trade[]) => {
      setTradeHistory(data);
    });

    socket.on('executor_log', (data: any) => {
      const logEntry: LogEntry = {
        time: data.time || new Date().toLocaleTimeString('es-CO', { hour12: false }),
        message: data.message || data.text || '',
        type: data.type || 'system'
      };
      setLiveLogs(prev => [logEntry, ...prev].slice(0, 100));
    });

    socket.on('HEALTH_UPDATE', (data: any) => {
      setHealthStatus(prev => ({
        ...prev,
        agentsOnline: data.agents || prev.agentsOnline,
        redisKeys: data.redis || prev.redisKeys,
        ram: data.ram || prev.ram,
        cpu: data.cpu || prev.cpu,
        uptime: data.uptime || prev.uptime,
        resonance: data.resonance
      }));
    });

    socket.on('THREAT_LEVEL', (level: string) => {
      setThreatLevel(level as '🟢' | '🟠' | '🔴');
    });

    socket.on('RADAR_UPDATE', (data: any[]) => {
      if (data && data.length > 0) {
        setLiveRadar(data.map(asset => ({
          symbol: asset.sym || asset.symbol,
          anomaly: asset.anomaly || 'ORDER_BLOCK',
          score: asset.score || 75,
          price: asset.price || 0,
          change24h: asset.change24h || 0
        })));
      }
    });

    socket.on('TRADE_HISTORY', (data: any[]) => {
      if (data) {
        setTradeHistory(data.map(t => ({
          id: t.id || Date.now().toString(),
          symbol: t.symbol,
          side: t.side === 'buy' ? 'LONG' : (t.side === 'sell' ? 'SHORT' : t.side),
          pnl: t.pnl || 0,
          entryPrice: t.entryPrice || 0,
          exitPrice: t.exitPrice || 0,
          timestamp: t.timestamp || new Date().toLocaleTimeString(),
          status: (t.pnl || 0) >= 0 ? 'EXITOSO' : 'STOP_LOSS'
        })));
      }
    });

    socket.on('EXECUTOR_LOG', (data: any) => {
      const logEntry: LogEntry = {
        time: data.time || new Date().toLocaleTimeString(),
        message: data.message || data.text || '',
        type: data.type || 'system'
      };
      setLiveLogs(prev => [logEntry, ...prev].slice(0, 100));
    });

    socket.on('PANIC_ACKNOWLEDGED', () => {
      addLog('🔥 PANIC CONFIRMADO - Enjambre reiniciando...', 'error');
    });

    const pingInterval = setInterval(() => {
      const start = Date.now();
      socket.emit('ping', () => {
        setSocketLatency(Date.now() - start);
      });
    }, 5000);

    return () => {
      clearInterval(pingInterval);
      socket.disconnect();
    };
  }, []);

  useEffect(() => {
    if (logsEndRef.current) {
      logsEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [liveLogs]);

  const addLog = (msg: string, type: LogEntry['type'] = 'system') => {
    const now = new Date();
    const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`;
    setLiveLogs(prev => [{ time, message: msg, type }, ...prev].slice(0, 100));
  };

  const handlePanic = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (socketRef.current?.connected) {
      socketRef.current.emit('PANIC_RESET');
      addLog('🔥 PANIC ENVIADO - Esperando confirmación...', 'error');
    } else {
      addLog('🛑 PANIC OFFLINE - No hay conexión al Dreadnought', 'error');
    }
  };

  const getLogColor = (type: LogEntry['type']) => {
    switch (type) {
      case 'executor': return 'text-emerald-400';
      case 'quant': return 'text-blue-400';
      case 'paper': return 'text-yellow-400';
      case 'system': return 'text-white/60';
      case 'error': return 'text-red-400';
      default: return 'text-white/60';
    }
  };

  const getLogPrefix = (type: LogEntry['type']) => {
    switch (type) {
      case 'executor': return '[EXECUTOR]';
      case 'quant': return '[QUANT v3.0]';
      case 'paper': return '[PAPER EXECUTION]';
      case 'system': return '[SYSTEM]';
      case 'error': return '[ERROR]';
      default: return '[LOG]';
    }
  };

  return (
    <div className="min-h-screen bg-black text-white p-4 md:p-6 font-sans selection:bg-emerald-500/30">
      <style>{`
        .custom-scrollbar::-webkit-scrollbar { width: 4px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: rgba(255,255,255,0.05); border-radius: 2px; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.2); border-radius: 2px; }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: rgba(255,255,255,0.3); }
      `}</style>

      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 border-b border-white/10 pb-4 gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-white/90">EtherAI Command Center</h1>
          <p className="text-xs text-white/40 uppercase tracking-widest mt-1 flex items-center gap-2">
            <span className={`flex h-2 w-2 rounded-full ${wsConnected ? 'bg-emerald-500 animate-pulse' : 'bg-red-500'}`}></span>
            Dreadnought Frankfurt • {wsConnected ? 'Enlace Asegurado' : 'Desconectado'}
            {socketLatency && <span className="text-white/30 ml-2">• {socketLatency}ms</span>}
          </p>
        </div>
        <button 
          onClick={handlePanic}
          className="px-4 py-2 bg-red-500/10 hover:bg-red-500/20 text-red-500 border border-red-500/20 rounded-lg text-sm transition-all duration-300 flex items-center gap-2"
        >
          <RefreshCw className="w-4 h-4" />
          REINICIO TOTAL
        </button>
      </div>

      <div className="grid grid-cols-12 gap-4 md:gap-6">
        <div className="col-span-12 lg:col-span-4 flex flex-col gap-4 md:gap-6">
          <div className="bg-white/[0.02] backdrop-blur-md border border-white/10 rounded-2xl p-5">
            <h2 className="text-sm text-white/50 mb-4 uppercase tracking-wider flex items-center gap-2">
              <Activity className="w-4 h-4" />
              Estado del Enjambre
            </h2>
            <div className="space-y-3">
              <div className="flex justify-between items-center">
                <span className="text-white/70 text-sm flex items-center gap-2">
                  <Server className="w-3 h-3 text-white/30" />
                  Agentes Activos
                </span>
                <span className="text-emerald-400 font-mono">{healthStatus.agentsOnline} / 27</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-white/70 text-sm flex items-center gap-2">
                  <Cpu className="w-3 h-3 text-white/30" />
                  Carga CPU
                </span>
                <span className={`font-mono ${healthStatus.cpu > 80 ? 'text-red-400' : 'text-white'}`}>
                  {healthStatus.cpu}%
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-white/70 text-sm flex items-center gap-2">
                  <Database className="w-3 h-3 text-white/30" />
                  Memoria RAM
                </span>
                <span className="text-white font-mono">{healthStatus.ram}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-white/70 text-sm flex items-center gap-2">
                  <Radio className="w-3 h-3 text-white/30" />
                  Señales SMC
                </span>
                <span className="text-blue-400 font-mono">{healthStatus.redisKeys.toLocaleString()}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-white/70 text-sm flex items-center gap-2">
                  <Shield className="w-3 h-3 text-white/30" />
                  Uptime
                </span>
                <span className="text-white/70 font-mono">{healthStatus.uptime}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-white/70 text-sm flex items-center gap-2">
                  <Zap className="w-3 h-3 text-amber-400" />
                  Resonancia
                </span>
                <span className={`font-mono ${(healthStatus.resonance || 94) > 90 ? 'text-emerald-400' : (healthStatus.resonance || 94) > 70 ? 'text-amber-400' : 'text-red-400'}`}>
                  {healthStatus.resonance || 94}/100
                </span>
              </div>
            </div>

            {/* SOBERANÍA MATEMÁTICA */}
            <div className="mt-4 pt-3 border-t border-emerald-500/30">
              <div className="flex justify-between items-center">
                <span className="text-emerald-400 text-sm font-medium">SOBERANÍA MATEMÁTICA</span>
                <span className="text-2xl">{threatLevel}</span>
              </div>
              <p className="text-xs text-white/40 mt-1">100% LLM-FREE • SMC PURO</p>
            </div>
          </div>

          <div className="bg-white/[0.02] backdrop-blur-md border border-white/10 rounded-2xl p-5 flex-grow">
            <h2 className="text-sm text-white/50 mb-4 uppercase tracking-wider flex items-center gap-2">
              <TrendingUp className="w-4 h-4" />
              Historial Forense
            </h2>
            <div className="overflow-y-auto max-h-[280px] pr-2 custom-scrollbar">
              {tradeHistory.map((trade) => (
                <div key={trade.id} className="flex justify-between items-center border-b border-white/5 py-2 text-sm hover:bg-white/[0.02] transition-colors">
                  <div className="flex items-center gap-2">
                    <span className={trade.side === 'LONG' ? 'text-emerald-400' : 'text-red-400'}>
                      {trade.side === 'LONG' ? '🟢' : '🔴'}
                    </span>
                    <span className="font-medium text-white/90">{trade.symbol}</span>
                  </div>
                  <div className="text-right">
                    <div className={trade.pnl >= 0 ? 'text-emerald-400 font-mono' : 'text-red-400 font-mono'}>
                      {trade.pnl >= 0 ? '+' : ''}{trade.pnl.toFixed(2)}
                    </div>
                    <div className="text-xs text-white/30">{trade.timestamp}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="col-span-12 lg:col-span-8 flex flex-col gap-4 md:gap-6">
          <div className="bg-white/[0.02] backdrop-blur-md border border-white/10 rounded-2xl p-5">
            <h2 className="text-sm text-white/50 mb-4 uppercase tracking-wider flex items-center gap-2">
              <Radio className="w-4 h-4" />
              Radar SMC • {liveRadar.length} Activos
            </h2>
            <div className="grid grid-cols-5 gap-2 mb-3 text-xs text-white/40 uppercase tracking-widest border-b border-white/5 pb-2">
              <span>Activo</span>
              <span className="col-span-2">Anomalía</span>
              <span>Score</span>
              <span className="text-right">Precio</span>
            </div>
            
            <div className="overflow-y-auto max-h-[180px] custom-scrollbar">
              {liveRadar.map((asset, i) => (
                <div key={i} className="grid grid-cols-5 gap-2 py-2 text-sm border-b border-white/[0.02] hover:bg-white/[0.02] transition-colors">
                  <span className="font-medium text-white/90">{asset.symbol}</span>
                  <span className="col-span-2 text-blue-400 text-xs">{asset.anomaly}</span>
                  <span className={`font-mono ${asset.score >= 80 ? 'text-emerald-400' : asset.score >= 50 ? 'text-yellow-400' : 'text-red-400'}`}>
                    {asset.score}/100
                  </span>
                  <span className="font-mono text-right text-white/70 flex items-center justify-end gap-1">
                    {asset.change24h >= 0 ? (
                      <TrendingUp className="w-3 h-3 text-emerald-400" />
                    ) : (
                      <TrendingDown className="w-3 h-3 text-red-400" />
                    )}
                    ${asset.price.toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-[#0a0a0a] border border-white/10 rounded-2xl p-5 flex-grow font-mono text-xs">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-white/50 uppercase tracking-wider flex items-center gap-2">
                <Terminal className="w-4 h-4" />
                Flujo de Ejecución
              </h2>
              <span className="flex items-center gap-2">
                <span className="animate-ping absolute inline-flex h-2 w-2 rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                <span className="text-emerald-400 ml-1">LIVE</span>
              </span>
            </div>
            <div className="text-white/60 space-y-1.5 h-[180px] overflow-y-auto custom-scrollbar">
              {liveLogs.map((log, i) => (
                <p key={i} className="leading-relaxed">
                  <span className="text-white/20">{log.time}</span>{' '}
                  <span className={getLogColor(log.type)}>
                    {getLogPrefix(log.type)}
                  </span>{' '}
                  <span className="text-white/70">{log.message}</span>
                </p>
              ))}
              <div ref={logsEndRef} />
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}