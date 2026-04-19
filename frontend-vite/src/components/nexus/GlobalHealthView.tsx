import React, { useState, useEffect, useRef } from 'react';
import { Activity, Server, Database, Radio, CheckCircle, AlertTriangle, ShieldCheck, Cpu, HardDrive, Terminal, Bell, Download, Zap } from 'lucide-react';
import { io } from 'socket.io-client';

interface Props {
  playVoice?: (audioId: string) => void;
  currentSystemVoice?: string | null;
}

export default function GlobalHealthView({ playVoice, currentSystemVoice }: Props) {
  const [healthData, setHealthData] = useState<any>(null);
  const [logs, setLogs] = useState<{time: string, msg: string, type: 'info' | 'error'}[]>([]);
  const [isCriticalError, setIsCriticalError] = useState(false);
  const [isHunting, setIsHunting] = useState(true);
  const [wsLatency, setWsLatency] = useState<number | null>(null);
  const [socketLatency, setSocketLatency] = useState<number | null>(null);
  const [pingTimestamp, setPingTimestamp] = useState<number | null>(null);
  const [showAuditModal, setShowAuditModal] = useState(false);
  const [auditData, setAuditData] = useState<any>(null);
  const [isLoadingAudit, setIsLoadingAudit] = useState(false);
  const [latencyHistory, setLatencyHistory] = useState<{time: number, value: number}[]>([]);
  const [thresholds, setThresholds] = useState({ apiWarning: 500, socketWarning: 100, memoryWarning: 80 });
  const [showSettings, setShowSettings] = useState(false);
  const [alerts, setAlerts] = useState<{id: number, time: string, message: string, type: 'warning' | 'critical'}[]>([]);
  const [showAlertsPanel, setShowAlertsPanel] = useState(false);
  const [metricsHistory, setMetricsHistory] = useState<{timestamp: number, cpu: number, memory: number, latency: number}[]>([]);
  const alertIdRef = useRef(0);

  const addLog = (msg: string, type: 'info' | 'error' = 'info') => {
    setLogs(prev => {
      const newLogs = [{ time: new Date().toLocaleTimeString('es-CO'), msg, type }, ...prev].slice(0, 50);
      return newLogs;
    });
  };

  useEffect(() => {
    const socket = io('');

    socket.on('connect', () => {
        addLog(`✅ [SOCKET] Enlace con Cerebro Central restablecido`, 'info');
        setIsCriticalError(false);
    });

    socket.on('connect_error', (err) => {
        setIsCriticalError(true);
        addLog(`🔌 [SOCKET] Error de conexión: ${err.message}`, 'error');
    });

    socket.on('disconnect', (reason) => {
        setIsCriticalError(true);
        addLog(`🔌 [SOCKET] Desconectado: ${reason}`, 'error');
    });

    socket.on('system_critical_failure', (data) => {
      setIsCriticalError(true);
      addLog(`CRÍTICO: ${data.reasons.join(', ')}`, 'error');
      if (playVoice) playVoice('system_critical_failure');
    });
    socket.on('system_alert', (data) => {
      addLog(data.message, 'info');
    });
    socket.on('reconnect', () => {
      setIsCriticalError(false);
      addLog('Socket reconectado', 'info');
    });
    return () => {
      socket.off('connect_error');
      socket.off('disconnect');
      socket.off('connect');
      socket.disconnect();
    };
  }, [playVoice]);

  useEffect(() => {
    const fetchHealth = async () => {
      try {
        const res = await fetch('http://158.180.47.254:3001/api/system/health');
        if (!res.ok) throw new Error(`HTTP Error ${res.status}`);
        const data = await res.json();
        setHealthData(data);
        setIsCriticalError(false); // Reset on successful fetch if we are just polling

        // Check internal status
        let critical = false;
        if (data.services?.redis !== 'ONLINE' || data.services?.binance_ws !== 'ONLINE') critical = true;
        if (data.swarm) {
          Object.values(data.swarm).forEach((s: any) => {
             if (s.status !== 'ONLINE') critical = true;
          });
        }
        setIsCriticalError(critical);

      } catch (err: any) {
        setIsCriticalError(true);
        addLog(`🚨 [CRÍTICO] BACKEND 3001 CAÍDO: ${err.message}`, 'error');
        setHealthData((prev: any) => ({
           ...prev,
           status: 'CRITICAL',
           services: { redis: 'OFFLINE', supabase: 'OFFLINE', binance_ws: 'OFFLINE', backend_core: 'OFFLINE' },
           swarm: {
               scout: { status: 'OFFLINE', lastLog: 'Conexión perdida con el Centro de Mando.' },
               operator: { status: 'OFFLINE', lastLog: 'Conexión perdida con el Centro de Mando.' },
               riskManager: { status: 'OFFLINE', lastLog: 'Conexión perdida con el Centro de Mando.' },
               foresight: { status: 'OFFLINE', lastLog: 'Conexión perdida con el Centro de Mando.' }
           }
        }));
      }
    };

    fetchHealth();
    const interval = setInterval(fetchHealth, 5000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const fetchHuntStatus = async () => {
      try {
        const res = await fetch('http://158.180.47.254:3001/api/system/hunt-status');
        const data = await res.json();
        setIsHunting(data.hunting);
      } catch (err) {
        console.error('Error fetching hunt status:', err);
      }
    };

    fetchHuntStatus();
    const interval = setInterval(fetchHuntStatus, 5000);
    
    const socket = io('');
    socket.on('hunt_status_changed', (data: { hunting: boolean }) => {
      setIsHunting(data.hunting);
      addLog(data.hunting ? '🎛️ Sistema ARMADO - Cazando...' : '🎛️ Sistema STANDBY - Pausado', 'info');
    });

    return () => {
      clearInterval(interval);
      socket.off('hunt_status_changed');
      socket.disconnect();
    };
  }, []);

  useEffect(() => {
    const measureLatency = () => {
      const start = Date.now();
      fetch('http://158.180.47.254:3001/health')
        .then(() => {
          setWsLatency(Date.now() - start);
          setPingTimestamp(Date.now());
        })
        .catch(() => {
          setWsLatency(null);
        });
    };
    measureLatency();
    const interval = setInterval(measureLatency, 3000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const socket = io('', { transports: ['websocket'] });
    let pingInterval: NodeJS.Timeout;
    
    socket.on('connect', () => {
      pingInterval = setInterval(() => {
        const start = Date.now();
        socket.emit('ping_client', start);
      }, 2000);
    });
    
    socket.on('pong_server', (data: { clientTimestamp: number; serverTimestamp: number }) => {
      const latency = Date.now() - data.clientTimestamp;
      setSocketLatency(latency);
      setLatencyHistory(prev => {
        const newHistory = [...prev, { time: Date.now(), value: latency }];
        return newHistory.slice(-30);
      });
    });
    
    return () => {
      clearInterval(pingInterval);
      socket.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!healthData) return;
    
    const memoryPct = healthData?.memory?.pct || 0;
    if (memoryPct > thresholds.memoryWarning) {
      const newAlert = {
        id: ++alertIdRef.current,
        time: new Date().toLocaleTimeString(),
        message: `Memory usage high: ${memoryPct.toFixed(1)}%`,
        type: 'warning' as const
      };
      setAlerts(prev => [newAlert, ...prev].slice(0, 20));
    }
  }, [healthData, thresholds.memoryWarning]);

  useEffect(() => {
    if (socketLatency && socketLatency > thresholds.socketWarning) {
      const newAlert = {
        id: ++alertIdRef.current,
        time: new Date().toLocaleTimeString(),
        message: `Socket latency high: ${socketLatency}ms`,
        type: socketLatency > thresholds.socketWarning * 2 ? 'critical' as const : 'warning' as const
      };
      setAlerts(prev => [newAlert, ...prev].slice(0, 20));
    }
  }, [socketLatency, thresholds.socketWarning]);

  useEffect(() => {
    if (wsLatency && wsLatency > thresholds.apiWarning) {
      const newAlert = {
        id: ++alertIdRef.current,
        time: new Date().toLocaleTimeString(),
        message: `API latency high: ${wsLatency}ms`,
        type: 'warning' as const
      };
      setAlerts(prev => [newAlert, ...prev].slice(0, 20));
    }
  }, [wsLatency, thresholds.apiWarning]);

  useEffect(() => {
    if (healthData || socketLatency) {
      setMetricsHistory(prev => {
        const newMetrics = {
          timestamp: Date.now(),
          cpu: healthData?.pm2?.[0]?.cpu || 0,
          memory: healthData?.memory?.pct || 0,
          latency: socketLatency || 0
        };
        return [...prev, newMetrics].slice(-100);
      });
    }
  }, [healthData, socketLatency]);

  const exportMetricsCSV = () => {
    const headers = 'timestamp,cpu,memory,latency\n';
    const rows = metricsHistory.map(m => 
      `${new Date(m.timestamp).toISOString()},${m.cpu},${m.memory},${m.latency}`
    ).join('\n');
    
    const blob = new Blob([headers + rows], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `metrics_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    addLog('📁 Métricas exportadas a CSV', 'info');
  };

  const toggleHuntStatus = async () => {
    try {
      const newStatus = !isHunting;
      addLog(`🎛️ Enviando comando: ${newStatus ? 'ARMAR' : 'PAUSAR'}...`, 'info');
      const res = await fetch('http://158.180.47.254:3001/api/system/hunt-toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hunting: newStatus })
      });
      const data = await res.json();
      if (data.success) {
        setIsHunting(data.hunting);
        addLog(`🎛️ Sistema ahora en modo: ${data.hunting ? 'ARMADO (CAZANDO)' : 'STANDBY (PAUSADO)'}`, 'info');
      }
    } catch (err: any) {
      addLog(`❌ Error al cambiar estado: ${err.message}`, 'error');
    }
  };

  const generateAuditReport = async () => {
    setIsLoadingAudit(true);
    setShowAuditModal(true);
    try {
      const res = await fetch('http://158.180.47.254:3001/api/reports/omni-audit');
      const data = await res.json();
      setAuditData(data);
      addLog('📊 Omni-Audit generado correctamente', 'info');
    } catch (err: any) {
      addLog(`❌ Error generando audit: ${err.message}`, 'error');
      setAuditData({ error: err.message });
    } finally {
      setIsLoadingAudit(false);
    }
  };

  const restartProcess = async (pm2Name: string) => {
    try {
      addLog(`[SYS] Solicitando reinicio manual de ${pm2Name}...`, 'info');
      const res = await fetch('http://158.180.47.254:3001/api/system/pm2/restart', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ processName: pm2Name })
      });
      const data = await res.json();
      if (data.success) {
        addLog(`✅ ${data.message}`, 'info');
      } else {
        throw new Error(data.error);
      }
    } catch (err: any) {
      addLog(`❌ Falla al reiniciar ${pm2Name}: ${err.message}`, 'error');
    }
  };

  const CircularProgress = ({ value, label, color }: { value: number, label: string, color: string }) => {
    const radius = 35;
    const circumference = 2 * Math.PI * radius;
    const strokeDashoffset = circumference - (value / 100) * circumference;
    return (
      <div className="flex flex-col items-center justify-center p-4 bg-black/40 rounded-2xl border border-white/5">
         <div className="relative w-24 h-24 flex items-center justify-center mb-2">
            <svg className="w-full h-full transform -rotate-90">
                <circle cx="48" cy="48" r={radius} className="stroke-white/10" strokeWidth="8" fill="transparent" />
                <circle 
                    cx="48" cy="48" r={radius} 
                    className={`transition-all duration-1000 ease-out`}
                    strokeWidth="8" fill="transparent"
                    strokeDasharray={circumference}
                    strokeDashoffset={strokeDashoffset}
                    stroke={color}
                    style={{ filter: `drop-shadow(0 0 8px ${color})` }}
                />
            </svg>
            <div className="absolute flex flex-col items-center justify-center">
                <span className="text-xl font-bold text-white font-mono">{Math.round(value)}%</span>
            </div>
         </div>
         <span className="text-[10px] uppercase tracking-widest text-neutral-400 font-bold">{label}</span>
      </div>
    );
  };

  const Semaphoro = ({ label, status, icon: Icon }: { label: string, status: string, icon: any }) => {
    const isOnline = status === 'ONLINE' || status === 'HEALTHY';
    const colorClass = isOnline ? 'text-[#00d4aa] border-[#00d4aa]/30 bg-[#00d4aa]/10' : 'text-[#ff3b6c] border-[#ff3b6c]/50 bg-[#ff3b6c]/20 animate-pulse shadow-[0_0_15px_rgba(255,59,108,0.5)]';
    const dotColor = isOnline ? 'bg-[#00d4aa] shadow-[0_0_8px_rgba(0,212,170,0.8)]' : 'bg-[#ff3b6c] shadow-[0_0_12px_rgba(255,59,108,1)]';

    return (
      <div className={`flex items-center justify-between p-4 rounded-2xl border ${colorClass} backdrop-blur-md transition-all duration-500`}>
         <div className="flex items-center gap-3">
             <div className={`p-2 rounded-lg bg-black/40`}>
                 <Icon className="w-5 h-5" />
             </div>
             <span className="font-bold tracking-widest uppercase text-xs">{label}</span>
         </div>
         <div className="flex items-center gap-2">
             <span className="text-[10px] font-black tracking-widest font-mono">{status}</span>
             <div className={`w-2 h-2 rounded-full ${dotColor}`} />
         </div>
      </div>
    );
  };

  const AgentCard = ({ label, agentData, pm2Name, icon: Icon }: { label: string, agentData: any, pm2Name: string, icon: any }) => {
    const isOnline = agentData?.status === 'ONLINE' || agentData?.status === 'HEALTHY';
    const isStale = agentData?.status === 'STALE';
    const colorClass = isOnline ? 'border-[#00d4aa]/50 bg-[#00d4aa]/10' : (isStale ? 'border-red-500 bg-red-900/20' : 'border-neutral-700 bg-neutral-900/50');
    
    return (
      <div className={`p-4 rounded-2xl border ${colorClass} backdrop-blur-md transition-all duration-500 flex flex-col justify-between min-h-[140px]`}>
          <div className="flex justify-between items-center mb-2">
              <div className="flex items-center gap-2">
                  <Icon className={`w-4 h-4 ${isOnline ? 'text-[#00d4aa]' : 'text-red-500'}`} />
                  <h4 className="text-white font-mono text-sm tracking-widest uppercase font-black">{label}</h4>
              </div>
              <span className={`text-[10px] font-black tracking-widest font-mono ${isStale ? 'text-red-500 animate-pulse' : 'text-[#00d4aa]'}`}>
                  {agentData?.status || 'OFFLINE'}
              </span>
          </div>
          <div className="flex-1 flex items-center">
            <p className="text-neutral-400 text-[10px] font-mono leading-relaxed line-clamp-2">
                {">"} {agentData?.lastLog || 'Initializing telemetry...'}
            </p>
          </div>
          <button 
              onClick={() => restartProcess(pm2Name)}
              className="mt-3 w-full py-2 text-[10px] uppercase tracking-widest font-black font-mono bg-[#111] hover:bg-neutral-800 border border-white/10 hover:border-red-500/50 hover:text-red-400 text-neutral-500 rounded-xl transition-all"
          >
              ↻ FORCE REBOOT
          </button>
      </div>
    );
  };

  const formatUptime = (seconds: number) => {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    return `${hours}h ${minutes}m ${secs}s`;
  };

  return (
    <div className="flex flex-col h-full overflow-hidden p-6 animate-in fade-in duration-700 bg-[#0a0a0a]">
        
        {/* Top Bar */}
        <div className="flex items-center justify-between mb-8 pb-4 border-b border-white/10 shrink-0">
            <div className="flex items-center gap-3">
                <div className="p-3 bg-gradient-to-br from-cyan-500/20 to-purple-500/20 rounded-xl border border-white/10">
                    <Activity className="w-6 h-6 text-cyan-400" />
                </div>
                <div>
                    <h1 className="text-2xl font-black text-white tracking-tight">ETHERAI NEURAL CORE</h1>
                    <p className="text-xs font-bold text-cyan-400/80 tracking-widest uppercase">System Health Matrix V263.0</p>
                </div>
            </div>
            
            {isCriticalError ? (
                <div className="flex items-center gap-2 px-4 py-2 bg-red-500/20 border border-red-500/50 rounded-full animate-pulse">
                    <AlertTriangle className="w-4 h-4 text-red-500" />
                    <span className="text-red-500 font-bold tracking-widest text-xs uppercase">Brecha de Seguridad / Caída Crítica</span>
                </div>
            ) : (
                <div className="flex items-center gap-2 px-4 py-2 bg-green-500/10 border border-green-500/20 rounded-full">
                    <CheckCircle className="w-4 h-4 text-[#00d4aa]" />
                    <span className="text-[#00d4aa] font-bold tracking-widest text-xs uppercase">Sistemas Nominales</span>
                </div>
            )}
        </div>

        {/* MASTER KILL-SWITCH PANEL V265.0 */}
        <div className="mb-6 p-4 rounded-2xl border backdrop-blur-md transition-all duration-500"
             style={{
               background: isHunting 
                 ? 'linear-gradient(135deg, rgba(0,212,170,0.15) 0%, rgba(0,100,80,0.2) 100%)' 
                 : 'linear-gradient(135deg, rgba(100,100,100,0.2) 0%, rgba(50,50,50,0.3) 100%)',
               borderColor: isHunting ? 'rgba(0,212,170,0.4)' : 'rgba(150,150,150,0.3)'
             }}>
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                    <div className={`relative w-16 h-8 rounded-full cursor-pointer transition-all duration-300 ${isHunting ? 'bg-[#00d4aa]' : 'bg-neutral-600'}`}
                         onClick={toggleHuntStatus}>
                        <div className={`absolute top-1 w-6 h-6 rounded-full bg-white shadow-lg transition-all duration-300 ${isHunting ? 'left-9' : 'left-1'}`} 
                             style={{ boxShadow: isHunting ? '0 0 15px rgba(0,212,170,0.8)' : '0 0 5px rgba(0,0,0,0.5)' }} />
                    </div>
                    <div>
                        <h3 className="text-sm font-black uppercase tracking-widest" style={{ color: isHunting ? '#00d4aa' : '#888' }}>
                            {isHunting ? 'SISTEMA ARMADO (CAZANDO)' : 'SISTEMA EN STANDBY (PAUSADO)'}
                        </h3>
                        <p className="text-[10px] text-neutral-400 font-mono mt-1">
                            Master Kill-Switch • Scout + Operator controlados
                        </p>
                    </div>
                </div>
                <div className="flex items-center gap-4">
                    <div className="text-right">
                        <div className="text-[10px] text-neutral-500 uppercase tracking-widest">API Latency</div>
                        <div className={`text-lg font-mono font-black ${
                            wsLatency === null ? 'text-neutral-500' :
                            wsLatency < 200 ? 'text-[#00d4aa]' :
                            wsLatency < 500 ? 'text-yellow-500' :
                            'text-red-500'
                        }`}>
                            {wsLatency !== null ? `${wsLatency}ms` : '--'}
                        </div>
                    </div>
                    <div className="text-right">
                        <div className="text-[10px] text-neutral-500 uppercase tracking-widest">Socket</div>
                        <div className={`text-lg font-mono font-black ${
                            socketLatency === null ? 'text-neutral-500' :
                            socketLatency < 50 ? 'text-[#00d4aa]' :
                            socketLatency < 100 ? 'text-yellow-500' :
                            'text-red-500'
                        }`}>
                            {socketLatency !== null ? `${socketLatency}ms` : '--'}
                        </div>
                    </div>
                    <div className="text-right">
                        <div className="text-[10px] text-neutral-500 uppercase tracking-widest">Redis</div>
                        <div className={`text-lg font-mono font-black ${
                            healthData?.services?.redis === 'ONLINE' ? 'text-[#00d4aa]' :
                            healthData?.services?.redis === 'STALE' ? 'text-yellow-500' :
                            'text-red-500'
                        }`}>
                            {healthData?.services?.redis === 'ONLINE' ? 'OK' : 
                             healthData?.services?.redis === 'STALE' ? 'LAG' : 'OFF'}
                        </div>
                    </div>
                    <div className="text-right">
                        <div className="text-[10px] text-neutral-500 uppercase tracking-widest">Last Ping</div>
                        <div className="text-xs font-mono text-neutral-400">
                            {pingTimestamp ? new Date(pingTimestamp).toLocaleTimeString() : '--'}
                        </div>
                    </div>
                    <button
                        onClick={() => setShowAlertsPanel(!showAlertsPanel)}
                        className={`px-3 py-2 bg-[#111] hover:bg-neutral-800 border border-white/10 text-neutral-400 text-[10px] uppercase tracking-widest font-bold rounded-xl transition-all relative ${
                            alerts.length > 0 ? 'animate-pulse border-yellow-500/50' : ''
                        }`}
                    >
                        🔔 ALERTS {alerts.length > 0 && <span className="text-yellow-500">({alerts.length})</span>}
                    </button>
                    <button
                        onClick={exportMetricsCSV}
                        disabled={metricsHistory.length === 0}
                        className="px-3 py-2 bg-[#111] hover:bg-neutral-800 border border-white/10 hover:border-green-500/50 text-neutral-400 hover:text-green-400 text-[10px] uppercase tracking-widest font-bold rounded-xl transition-all disabled:opacity-50"
                    >
                        📁 EXPORT
                    </button>
                    <button
                        onClick={generateAuditReport}
                        disabled={isLoadingAudit}
                        className="px-4 py-2 bg-[#111] hover:bg-neutral-800 border border-white/10 hover:border-cyan-500/50 text-neutral-400 hover:text-cyan-400 text-[10px] uppercase tracking-widest font-bold rounded-xl transition-all disabled:opacity-50"
                    >
                        {isLoadingAudit ? '⏳ Generando...' : '⚙️ OMNI-AUDIT'}
                    </button>
                </div>
            </div>
        </div>

        {/* Alerts Panel */}
        {showAlertsPanel && (
            <div className="mb-4 bg-black/60 border border-yellow-500/30 rounded-2xl p-4 backdrop-blur-md">
                <div className="flex justify-between items-center mb-3">
                    <h3 className="text-xs font-bold text-yellow-500 uppercase tracking-widest flex items-center gap-2">
                        <Bell className="w-4 h-4" /> Threshold Alerts
                    </h3>
                    <button onClick={() => setAlerts([])} className="text-neutral-500 hover:text-white text-xs">
                        Clear All
                    </button>
                </div>
                {alerts.length === 0 ? (
                    <div className="text-neutral-500 text-xs">No alerts triggered</div>
                ) : (
                    <div className="space-y-2 max-h-32 overflow-y-auto">
                        {alerts.map((alert) => (
                            <div key={alert.id} className={`flex items-center gap-3 p-2 rounded text-xs font-mono ${
                                alert.type === 'critical' ? 'bg-red-500/20 border border-red-500/50' : 'bg-yellow-500/10 border border-yellow-500/30'
                            }`}>
                                <span className="text-neutral-500">[{alert.time}]</span>
                                <span className={alert.type === 'critical' ? 'text-red-400' : 'text-yellow-400'}>{alert.message}</span>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        )}

        {isCriticalError && (
            <div className="w-full bg-red-900/40 border border-red-500/50 p-4 rounded-xl mb-6 flex justify-between items-center animate-in slide-in-from-top-4 shrink-0">
                <div className="flex gap-4 items-center">
                    <div className="p-3 bg-red-500/20 rounded-full animate-pulse">
                        <AlertTriangle className="w-6 h-6 text-red-500" />
                    </div>
                    <div>
                        <h2 className="text-red-500 font-bold tracking-widest text-sm uppercase">⚠️ Alerta: Cerebro Central Inaccesible (Puerto 3001)</h2>
                        <p className="text-xs text-neutral-400 font-mono mt-1">El sistema HFT no puede comunicarse con el servidor. Datos congelados.</p>
                    </div>
                </div>
                <button 
                    onClick={() => window.location.reload()} 
                    className="bg-red-600/20 hover:bg-red-500 text-red-100 border border-red-500 font-mono font-black tracking-widest text-[10px] uppercase px-6 py-3 rounded-xl transition-all"
                >
                    ↻ FORZAR RECONEXIÓN GLOBAL
                </button>
            </div>
        )}

        <div className="flex-1 overflow-y-auto hide-scrollbar-mobile flex flex-col gap-8">
            {/* Grid de Semáforos */}
            <div>
                <h2 className="text-xs font-bold text-neutral-500 uppercase tracking-widest mb-4 flex items-center gap-2">
                    <ShieldCheck className="w-3 h-3" /> Estado de Nodos y Servicios
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                    <Semaphoro label="Backend Core" status={healthData ? healthData.status : 'OFFLINE'} icon={Server} />
                    <Semaphoro label="Redis" status={healthData?.services?.redis || 'OFFLINE'} icon={Database} />
                    <Semaphoro label="Supabase" status={healthData?.services?.supabase || 'OFFLINE'} icon={Database} />
                    <Semaphoro label="Binance WS" status={healthData?.services?.binance_ws || 'OFFLINE'} icon={Radio} />
                    
                    <AgentCard label="Scout Agent" agentData={healthData?.swarm?.scout} pm2Name="EtherAI-Scout" icon={Activity} />
                    <AgentCard label="Operator Agent" agentData={healthData?.swarm?.operator} pm2Name="EtherAI-Operator" icon={Activity} />
                    <AgentCard label="Risk Manager" agentData={healthData?.swarm?.riskManager} pm2Name="EtherAI-RiskManager" icon={Activity} />
                    <AgentCard label="Foresight IA" agentData={healthData?.swarm?.foresight} pm2Name="EtherAI-Foresight" icon={Activity} />
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 mb-8">
                {/* Physical Metrics */}
                <div className="lg:col-span-1 bg-black/40 border border-white/5 rounded-3xl p-6 backdrop-blur-md">
                    <h2 className="text-xs font-bold text-neutral-500 uppercase tracking-widest mb-6 flex items-center gap-2">
                        <HardDrive className="w-3 h-3" /> Carga Física del Servidor
                    </h2>
                    <div className="grid grid-cols-2 gap-4">
                        <CircularProgress 
                            value={healthData?.memory?.pct || 0} 
                            label={`RAM (${healthData?.memory?.used || '0MB'})`} 
                            color="#b829ff" 
                        />
                        <CircularProgress 
                            value={healthData?.pm2?.[0]?.cpu || 0} 
                            label="CPU GLOBAL" 
                            color="#00d4aa" 
                        />
                    </div>
                    {healthData?.pm2 && (
                        <div className="mt-6 pt-4 border-t border-white/10 space-y-2">
                            <span className="text-[9px] uppercase tracking-widest text-neutral-500 font-bold block mb-2">PM2 Processes</span>
                            {healthData.pm2.map((p: any, i: number) => (
                                <div key={i} className="flex items-center justify-between text-xs font-mono">
                                    <span className="text-white">{p.name || 'API'}</span>
                                    <div className="flex gap-3 text-neutral-400">
                                        <span className={parseFloat(p.cpu) > 80 ? 'text-red-400' : ''}>{p.cpu || 0}%</span>
                                        <span>{p.memory || '0MB'}</span>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {/* Latency History Chart */}
                <div className="lg:col-span-1 bg-black/40 border border-white/5 rounded-3xl p-6 backdrop-blur-md">
                    <div className="flex justify-between items-center mb-4">
                        <h2 className="text-xs font-bold text-neutral-500 uppercase tracking-widest flex items-center gap-2">
                            <Activity className="w-3 h-3" /> Socket Latency History
                        </h2>
                        <button 
                            onClick={() => setShowSettings(!showSettings)}
                            className="text-neutral-500 hover:text-cyan-400 text-xs"
                        >
                            ⚙️
                        </button>
                    </div>
                    
                    {showSettings && (
                        <div className="mb-4 p-3 bg-neutral-900/50 rounded-lg space-y-2">
                            <div className="flex items-center justify-between">
                                <span className="text-[10px] text-neutral-400">API Warning (ms)</span>
                                <input 
                                    type="number" 
                                    value={thresholds.apiWarning}
                                    onChange={(e) => setThresholds({...thresholds, apiWarning: parseInt(e.target.value)})}
                                    className="w-16 bg-black border border-white/10 text-xs text-white px-2 py-1 rounded"
                                />
                            </div>
                            <div className="flex items-center justify-between">
                                <span className="text-[10px] text-neutral-400">Socket Warning (ms)</span>
                                <input 
                                    type="number" 
                                    value={thresholds.socketWarning}
                                    onChange={(e) => setThresholds({...thresholds, socketWarning: parseInt(e.target.value)})}
                                    className="w-16 bg-black border border-white/10 text-xs text-white px-2 py-1 rounded"
                                />
                            </div>
                            <div className="flex items-center justify-between">
                                <span className="text-[10px] text-neutral-400">Memory Warning (%)</span>
                                <input 
                                    type="number" 
                                    value={thresholds.memoryWarning}
                                    onChange={(e) => setThresholds({...thresholds, memoryWarning: parseInt(e.target.value)})}
                                    className="w-16 bg-black border border-white/10 text-xs text-white px-2 py-1 rounded"
                                />
                            </div>
                        </div>
                    )}
                    
                    <div className="h-32 flex items-end gap-1">
                        {latencyHistory.length === 0 && (
                            <div className="w-full text-center text-neutral-600 text-xs">Collecting data...</div>
                        )}
                        {latencyHistory.map((point, i) => {
                            const height = Math.min(100, (point.value / (thresholds.socketWarning * 2)) * 100);
                            const color = point.value > thresholds.socketWarning ? 'bg-red-500' : 
                                         point.value > thresholds.socketWarning * 0.7 ? 'bg-yellow-500' : 'bg-cyan-500';
                            return (
                                <div 
                                    key={i} 
                                    className={`flex-1 ${color} rounded-t transition-all`}
                                    style={{ height: `${Math.max(4, height)}%` }}
                                    title={`${point.value.toFixed(0)}ms`}
                                />
                            );
                        })}
                    </div>
                    <div className="flex justify-between mt-2 text-[9px] text-neutral-500">
                        <span>30s ago</span>
                        <span>now</span>
                    </div>
                    
                    <div className="mt-4 grid grid-cols-2 gap-2 text-[10px]">
                        <div className="bg-black/40 p-2 rounded">
                            <div className="text-neutral-500">Avg</div>
                            <div className="font-mono text-white">
                                {latencyHistory.length > 0 
                                    ? (latencyHistory.reduce((a, b) => a + b.value, 0) / latencyHistory.length).toFixed(0) + 'ms'
                                    : '--'}
                            </div>
                        </div>
                        <div className="bg-black/40 p-2 rounded">
                            <div className="text-neutral-500">Max</div>
                            <div className="font-mono text-white">
                                {latencyHistory.length > 0 
                                    ? Math.max(...latencyHistory.map(p => p.value)).toFixed(0) + 'ms'
                                    : '--'}
                            </div>
                        </div>
                    </div>
                </div>

                {/* Uptime Widget */}
                <div className="lg:col-span-1 bg-black/40 border border-white/5 rounded-3xl p-6 backdrop-blur-md">
                    <h2 className="text-xs font-bold text-neutral-500 uppercase tracking-widest mb-4 flex items-center gap-2">
                        <Zap className="w-3 h-3" /> System Uptime
                    </h2>
                    <div className="space-y-3">
                        <div className="flex items-center justify-between p-3 bg-black/40 rounded-lg">
                            <span className="text-[10px] text-neutral-500 uppercase">Backend</span>
                            <span className="text-sm font-mono text-[#00d4aa]">
                                {healthData?.uptime ? formatUptime(healthData.uptime) : '--'}
                            </span>
                        </div>
                        <div className="flex items-center justify-between p-3 bg-black/40 rounded-lg">
                            <span className="text-[10px] text-neutral-500 uppercase">Scout</span>
                            <span className={`text-sm font-mono ${
                                healthData?.swarm?.scout?.status === 'ONLINE' ? 'text-[#00d4aa]' : 'text-red-400'
                            }`}>
                                {healthData?.swarm?.scout?.status || 'OFFLINE'}
                            </span>
                        </div>
                        <div className="flex items-center justify-between p-3 bg-black/40 rounded-lg">
                            <span className="text-[10px] text-neutral-500 uppercase">Operator</span>
                            <span className={`text-sm font-mono ${
                                healthData?.swarm?.operator?.status === 'ONLINE' ? 'text-[#00d4aa]' : 'text-red-400'
                            }`}>
                                {healthData?.swarm?.operator?.status || 'OFFLINE'}
                            </span>
                        </div>
                        <div className="flex items-center justify-between p-3 bg-black/40 rounded-lg">
                            <span className="text-[10px] text-neutral-500 uppercase">Risk Manager</span>
                            <span className={`text-sm font-mono ${
                                healthData?.swarm?.riskManager?.status === 'ONLINE' ? 'text-[#00d4aa]' : 'text-red-400'
                            }`}>
                                {healthData?.swarm?.riskManager?.status || 'OFFLINE'}
                            </span>
                        </div>
                    </div>
                    <div className="mt-4 pt-4 border-t border-white/10">
                        <div className="flex items-center justify-between text-[10px]">
                            <span className="text-neutral-500">Last Heartbeat</span>
                            <span className="text-neutral-400 font-mono">
                                {healthData?.swarm?.scout?.lastHeartbeat 
                                    ? new Date(healthData.swarm.scout.lastHeartbeat).toLocaleTimeString() 
                                    : '--'}
                            </span>
                        </div>
                    </div>
                </div>

                {/* Alerts Panel */}
                <div className="lg:col-span-2 bg-black/60 border border-white/5 rounded-3xl p-0 backdrop-blur-md flex flex-col overflow-hidden">
                    <div className="px-6 py-4 border-b border-white/5 bg-white/[0.02]">
                        <h2 className="text-xs font-bold text-neutral-500 uppercase tracking-widest flex items-center gap-2">
                            <Terminal className="w-4 h-4" /> Consola Neural de Eventos
                        </h2>
                    </div>
                    <div className="flex-1 p-6 overflow-y-auto space-y-2 max-h-[300px] font-mono whitespace-pre-wrap">
                        {logs.length === 0 && <div className="text-neutral-600 text-[11px]">Inicializando log de telemetría... ESPERANDO EVENTOS.</div>}
                        {logs.map((log, i) => (
                            <div key={i} className={`text-[11px] leading-relaxed flex gap-3 ${log.type === 'error' ? 'text-red-400' : 'text-cyan-400'}`}>
                                <span className="text-neutral-500 shrink-0">[{log.time}]</span>
                                <span>{log.msg}</span>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        </div>

        {/* OMNI-AUDIT MODAL */}
        {showAuditModal && (
            <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                <div className="bg-[#0a0a0a] border border-cyan-500/30 rounded-2xl p-6 max-w-2xl w-full max-h-[80vh] overflow-y-auto">
                    <div className="flex justify-between items-center mb-6">
                        <h2 className="text-xl font-black text-cyan-400 tracking-widest uppercase">⚙️ OMNI-AUDIT DE DIAGNÓSTICO</h2>
                        <button 
                            onClick={() => setShowAuditModal(false)}
                            className="text-neutral-500 hover:text-white text-2xl"
                        >
                            ×
                        </button>
                    </div>
                    
                            {isLoadingAudit ? (
                        <div className="text-center py-12">
                            <div className="animate-spin w-12 h-12 border-4 border-cyan-500 border-t-transparent rounded-full mx-auto mb-4"></div>
                            <p className="text-neutral-400 font-mono">Ejecutando auditoría forense...</p>
                        </div>
                    ) : auditData ? (
                        <div className="space-y-4 font-mono text-xs">
                            <div className="flex items-center justify-between p-3 bg-green-500/10 border border-green-500/30 rounded-lg">
                                <span className="text-neutral-400">Estado:</span>
                                <span className="text-green-400 font-bold">
                                    {auditData.status || 'OPERATIVO'}
                                </span>
                            </div>
                            
                            <div className="grid grid-cols-2 gap-4">
                                <div className="p-3 bg-black/40 border border-white/5 rounded-lg">
                                    <div className="text-neutral-500 mb-1">Hit Rate</div>
                                    <div className="text-xl font-black text-cyan-400">{auditData.metrics?.hitRate || auditData.hitRate || 0}%</div>
                                </div>
                                <div className="p-3 bg-black/40 border border-white/5 rounded-lg">
                                    <div className="text-neutral-500 mb-1">Net P&L</div>
                                    <div className={`text-xl font-black ${(auditData.metrics?.netPnL || auditData.netPnL || 0) >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                                        ${(auditData.metrics?.netPnL || auditData.netPnL || 0).toFixed(2)}
                                    </div>
                                </div>
                                <div className="p-3 bg-black/40 border border-white/5 rounded-lg">
                                    <div className="text-neutral-500 mb-1">Posiciones</div>
                                    <div className="text-xl font-black text-white">{auditData.metrics?.totalTrades || auditData.totalTrades || 0}</div>
                                </div>
                                <div className="p-3 bg-black/40 border border-white/5 rounded-lg">
                                    <div className="text-neutral-500 mb-1">Drawdown</div>
                                    <div className="text-xl font-black text-yellow-400">{auditData.executionHeatmap?.drawdownPct || auditData.drawdownPct || 0}%</div>
                                </div>
                            </div>

                            {auditData.executionHeatmap && (
                                <div className="p-3 bg-black/40 border border-white/5 rounded-lg">
                                    <div className="text-neutral-500 mb-2 uppercase tracking-widest">Execution Heatmap</div>
                                    <div className="grid grid-cols-2 gap-2">
                                        <div><span className="text-neutral-500">Mode:</span> <span className="text-white">{auditData.executionHeatmap.execMode}</span></div>
                                        <div><span className="text-neutral-500">Equity:</span> <span className="text-white">${auditData.executionHeatmap.equity}</span></div>
                                        <div><span className="text-neutral-500">Peak:</span> <span className="text-white">${auditData.executionHeatmap.peakEquity}</span></div>
                                        <div><span className="text-neutral-500">WS:</span> <span className={auditData.executionHeatmap.wsConnected ? 'text-green-400' : 'text-red-400'}>{auditData.executionHeatmap.wsConnected ? 'CONNECTED' : 'DISCONNECTED'}</span></div>
                                    </div>
                                </div>
                            )}

                            {auditData.diagnostics && auditData.diagnostics.length > 0 && (
                                <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-lg">
                                    <div className="text-red-400 mb-2 uppercase tracking-widest">Blockers Activos</div>
                                    {auditData.diagnostics.map((d: any, i: number) => (
                                        <div key={i} className="text-neutral-300 py-1">
                                            • {d.blocker}
                                        </div>
                                    ))}
                                </div>
                            )}

                            <div className="text-center pt-4">
                                <button 
                                    onClick={() => setShowAuditModal(false)}
                                    className="px-6 py-2 bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/50 text-cyan-400 text-xs uppercase tracking-widest font-bold rounded-xl transition-all"
                                >
                                    CERRAR
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div className="text-center py-8 text-red-400">
                            Error al cargar datos de auditoría
                        </div>
                    )}
                </div>
            </div>
        )}

    </div>
  );
}
