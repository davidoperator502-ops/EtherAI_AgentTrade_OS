import React, { useState, useEffect, useCallback } from 'react';
import { 
    Server, HardDrive, ShieldAlert, Cpu, Copy, CheckCircle2, Terminal, 
    Play, Square, Activity, Wifi, RefreshCw, Download, Upload, 
    Trash2, Eye, AlertCircle, CheckCircle, XCircle, Loader2,
    HardDriveDownload, Database, Monitor
} from 'lucide-react';

interface ContainerInfo {
    name: string;
    status: string;
    image: string;
}

interface BackupInfo {
    name: string;
    size: string;
    created: string;
}

export default function SysOpsControlView() {
    const [health, setHealth] = useState<any>(null);
    const [containers, setContainers] = useState<ContainerInfo[]>([]);
    const [metrics, setMetrics] = useState<string>('');
    const [tailscaleIP, setTailscaleIP] = useState<string>('');
    const [logs, setLogs] = useState<string>('');
    const [backups, setBackups] = useState<BackupInfo[]>([]);
    const [loading, setLoading] = useState<{ [key: string]: boolean }>({});
    const [status, setStatus] = useState<{ [key: string]: string }>({});
    const [copied, setCopied] = useState<string>('');
    const [activeTab, setActiveTab] = useState<'main' | 'logs' | 'backups'>('main');

    const BACKEND_URL = 'http://158.180.47.254:3001';

    const fetchHealth = useCallback(async () => {
        try {
            const res = await fetch(`${BACKEND_URL}/api/sysops/health`);
            const data = await res.json();
            if (data.success) setHealth(data.health);
        } catch (e) { /* Backend offline */ }
    }, []);

    const fetchStatus = useCallback(async () => {
        setLoading(prev => ({ ...prev, status: true }));
        try {
            const res = await fetch(`${BACKEND_URL}/api/sysops/status`);
            const data = await res.json();
            if (data.success) {
                setContainers(data.containers.output.split('\n').filter((l: string) => l.trim()).map((l: string) => {
                    const parts = l.split('|');
                    return { name: parts[0] || '', status: parts[1] || '', image: parts[2] || '' };
                }));
                setMetrics(data.metrics.metrics || '');
            }
        } catch (e) { setStatus(prev => ({ ...prev, status: '❌ Error de conexión' })); }
        setLoading(prev => ({ ...prev, status: false }));
    }, []);

    const fetchTailscaleIP = useCallback(async () => {
        try {
            const res = await fetch(`${BACKEND_URL}/api/sysops/remote`);
            const data = await res.json();
            if (data.success) setTailscaleIP(data.output.trim());
        } catch (e) { setTailscaleIP('No disponible'); }
    }, []);

    const fetchLogs = useCallback(async (lines = 100) => {
        setLoading(prev => ({ ...prev, logs: true }));
        try {
            const res = await fetch(`${BACKEND_URL}/api/sysops/logs?lines=${lines}`);
            const data = await res.json();
            setLogs(data.output || data.message || '');
        } catch (e) { setLogs('Error al cargar logs'); }
        setLoading(prev => ({ ...prev, logs: false }));
    }, []);

    const fetchBackups = useCallback(async () => {
        try {
            const res = await fetch(`${BACKEND_URL}/api/sysops/backups`);
            const data = await res.json();
            if (data.success) setBackups(data.backups);
        } catch (e) { /* ignore */ }
    }, []);

    useEffect(() => {
        fetchHealth();
        fetchStatus();
        fetchTailscaleIP();
        const interval = setInterval(fetchHealth, 30000);
        return () => clearInterval(interval);
    }, [fetchHealth, fetchStatus, fetchTailscaleIP]);

    const executeAction = async (action: string, endpoint: string, confirmMsg?: string) => {
        if (confirmMsg && !window.confirm(confirmMsg)) return;
        
        setLoading(prev => ({ ...prev, [action]: true }));
        setStatus(prev => ({ ...prev, [action]: '⏳ Ejecutando...' }));
        
        try {
            const res = await fetch(`${BACKEND_URL}${endpoint}`, { method: 'POST' });
            const data = await res.json();
            
            if (data.success) {
                setStatus(prev => ({ ...prev, [action]: `✅ ${data.message || data.output || 'Completado'}` }));
                if (action === 'start') { setTimeout(fetchStatus, 2000); }
                if (action === 'stop') { setTimeout(fetchStatus, 2000); }
                if (action === 'backup') { fetchBackups(); }
            } else {
                setStatus(prev => ({ ...prev, [action]: `⚠️ ${data.message || data.output || 'Advertencia'}` }));
            }
        } catch (e) {
            setStatus(prev => ({ ...prev, [action]: '❌ Error de conexión con el motor' }));
        }
        
        setLoading(prev => ({ ...prev, [action]: false }));
        setTimeout(() => setStatus(prev => ({ ...prev, [action]: '' })), 10000);
    };

    const restoreBackup = async (backupName: string) => {
        if (!window.confirm(`¿Restaurar ${backupName}? Esto sobrescribirá los datos actuales.`)) return;
        
        setLoading(prev => ({ ...prev, restore: true }));
        try {
            const res = await fetch(`${BACKEND_URL}/api/sysops/restore`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ backupName })
            });
            const data = await res.json();
            setStatus(prev => ({ ...prev, restore: data.success ? `✅ ${data.message}` : `❌ ${data.message}` }));
        } catch (e) {
            setStatus(prev => ({ ...prev, restore: '❌ Error' }));
        }
        setLoading(prev => ({ ...prev, restore: false }));
    };

    const copyToClipboard = (text: string, id: string) => {
        navigator.clipboard.writeText(text);
        setCopied(id);
        setTimeout(() => setCopied(''), 2000);
    };

    const formatBytes = (bytes: number) => (bytes / 1024 / 1024).toFixed(2) + ' MB';
    const formatUptime = (seconds: number) => {
        const h = Math.floor(seconds / 3600);
        const m = Math.floor((seconds % 3600) / 60);
        return `${h}h ${m}m`;
    };

    const emergencyCommands = [
        { id: 'start', name: '🟢 ENCENDER MOTOR', cmd: 'sstart', desc: 'Levanta todos los contenedores Docker', icon: Play, color: 'green' },
        { id: 'stop', name: '🛑 APAGAR MOTOR', cmd: 'sstop', desc: 'Detiene todos los contenedores Docker', icon: Square, color: 'red' },
        { id: 'restart', name: '🔄 REINICIAR', cmd: 'sudo docker compose restart', desc: 'Reinicia el motor sin reconstruir', icon: RefreshCw, color: 'yellow' },
        { id: 'kill3001', name: '⚡ LIBERAR 3001', cmd: 'sudo lsof -ti:3001 | xargs -r sudo kill -9', desc: 'Libera el puerto 3001', icon: AlertCircle, color: 'orange' },
        { id: 'kill8080', name: '⚡ LIBERAR 8080', cmd: 'sudo lsof -ti:8080 | xargs -r sudo kill -9', desc: 'Libera el puerto 8080', icon: AlertCircle, color: 'orange' },
        { id: 'rebuild', name: '🔨 REBUILD COMPLETO', cmd: 'sudo docker compose up -d --build', desc: 'Reconstruye e inicia el sistema', icon: Database, color: 'purple' },
    ];

    return (
        <div className="p-4 md:p-6 flex-1 text-white font-mono overflow-y-auto">
            <div className="flex flex-col md:flex-row items-start md:items-center gap-3 border-b-2 border-[#333] pb-4 mb-6">
                <div className="flex items-center gap-3">
                    <Server size={32} className="text-[#ffea00]" />
                    <h1 className="text-2xl md:text-3xl font-bold text-[#ffea00] tracking-widest">SYSOPS COMMAND CENTER</h1>
                </div>
                <div className="flex gap-2 mt-2 md:mt-0 md:ml-auto">
                    <button onClick={() => setActiveTab('main')} className={`px-3 py-1 rounded text-xs ${activeTab === 'main' ? 'bg-[#ffea00] text-black' : 'bg-[#222] text-gray-400'}`}>PANEL</button>
                    <button onClick={() => { setActiveTab('logs'); fetchLogs(); }} className={`px-3 py-1 rounded text-xs ${activeTab === 'logs' ? 'bg-[#00e5ff] text-black' : 'bg-[#222] text-gray-400'}`}>📜 LOGS</button>
                    <button onClick={() => { setActiveTab('backups'); fetchBackups(); }} className={`px-3 py-1 rounded text-xs ${activeTab === 'backups' ? 'bg-[#00ff41] text-black' : 'bg-[#222] text-gray-400'}`}>💾 BACKUPS</button>
                </div>
            </div>

            {activeTab === 'main' && (
                <>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
                        <div className="bg-[#111] p-5 rounded-lg border border-[#333] shadow-lg">
                            <div className="flex items-center justify-between mb-4">
                                <h2 className="text-[#00e5ff] font-bold text-sm flex items-center gap-2"><Cpu size={18}/> TELEMETRÍA DEL NÚCLEO</h2>
                                <button onClick={fetchHealth} className="text-gray-500 hover:text-[#00e5ff]"><RefreshCw size={14}/></button>
                            </div>
                            {health ? (
                                <div className="space-y-2 text-xs">
                                    <div className="flex justify-between"><span className="text-gray-400">Estado:</span><span className="text-[#00ff41] font-bold">🟢 ONLINE</span></div>
                                    <div className="flex justify-between"><span className="text-gray-400">Uptime:</span><span className="text-white">{formatUptime(health.uptime)}</span></div>
                                    <div className="flex justify-between"><span className="text-gray-400">Memoria RAM:</span><span className="text-[#ffea00]">{formatBytes(health.memory.rss)}</span></div>
                                    <div className="flex justify-between"><span className="text-gray-400">Node:</span><span className="text-white">{health.nodeVersion}</span></div>
                                    <div className="flex justify-between"><span className="text-gray-400">PID:</span><span className="text-gray-500">{health.pid}</span></div>
                                </div>
                            ) : (
                                <div className="text-gray-500 animate-pulse">Consultando...</div>
                            )}
                        </div>

                        <div className="bg-[#111] p-5 rounded-lg border border-[#333] shadow-lg">
                            <div className="flex items-center justify-between mb-4">
                                <h2 className="text-[#00ff41] font-bold text-sm flex items-center gap-2"><Activity size={18}/> ESTADO DOCKER</h2>
                                <button onClick={fetchStatus} disabled={loading.status} className="text-gray-500 hover:text-[#00ff41]">
                                    {loading.status ? <Loader2 size={14} className="animate-spin"/> : <RefreshCw size={14}/>}
                                </button>
                            </div>
                            {containers.length > 0 ? (
                                <div className="space-y-2">
                                    {containers.map((c, i) => (
                                        <div key={i} className="flex items-center justify-between bg-black/40 p-2 rounded border border-[#222]">
                                            <span className="text-xs text-white truncate flex-1">{c.name}</span>
                                            <span className={`text-[10px] ml-2 px-2 py-0.5 rounded ${c.status.includes('Up') ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'}`}>
                                                {c.status.includes('Up') ? <CheckCircle size={10} className="inline mr-1"/> : <XCircle size={10} className="inline mr-1"/>}
                                                {c.status.substring(0, 15)}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div className="text-gray-500 text-xs">Sin contenedores activos</div>
                            )}
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
                        <button 
                            onClick={() => executeAction('start', '/api/sysops/start')}
                            disabled={loading.start}
                            className="bg-[#00ff41]/10 border-2 border-[#00ff41] text-[#00ff41] hover:bg-[#00ff41]/20 p-4 rounded-lg transition-all flex flex-col items-center gap-2 disabled:opacity-50"
                        >
                            {loading.start ? <Loader2 size={24} className="animate-spin"/> : <Play size={24}/>}
                            <span className="font-bold text-sm">SSTART</span>
                            <span className="text-xs opacity-70">Encender Motor</span>
                            {status.start && <span className="text-[10px] mt-1">{status.start}</span>}
                        </button>

                        <button 
                            onClick={() => executeAction('stop', '/api/sysops/stop', '¿Detener el motor Docker?')}
                            disabled={loading.stop}
                            className="bg-[#ff3333]/10 border-2 border-[#ff3333] text-[#ff3333] hover:bg-[#ff3333]/20 p-4 rounded-lg transition-all flex flex-col items-center gap-2 disabled:opacity-50"
                        >
                            {loading.stop ? <Loader2 size={24} className="animate-spin"/> : <Square size={24}/>}
                            <span className="font-bold text-sm">SSTOP</span>
                            <span className="text-xs opacity-70">Apagar Motor</span>
                            {status.stop && <span className="text-[10px] mt-1">{status.stop}</span>}
                        </button>

                        <button 
                            onClick={() => executeAction('backup', '/api/sysops/backup')}
                            disabled={loading.backup}
                            className="bg-[#00e5ff]/10 border-2 border-[#00e5ff] text-[#00e5ff] hover:bg-[#00e5ff]/20 p-4 rounded-lg transition-all flex flex-col items-center gap-2 disabled:opacity-50"
                        >
                            {loading.backup ? <Loader2 size={24} className="animate-spin"/> : <HardDrive size={24}/>}
                            <span className="font-bold text-sm">SBACKUP</span>
                            <span className="text-xs opacity-70">Respaldar /data</span>
                            {status.backup && <span className="text-[10px] mt-1">{status.backup}</span>}
                        </button>

                        <button 
                            onClick={() => setActiveTab('logs')}
                            className="bg-[#ffea00]/10 border-2 border-[#ffea00] text-[#ffea00] hover:bg-[#ffea00]/20 p-4 rounded-lg transition-all flex flex-col items-center gap-2"
                        >
                            <Eye size={24}/>
                            <span className="font-bold text-sm">SLOGS</span>
                            <span className="text-xs opacity-70">Ver Logs</span>
                        </button>

                        <button 
                            onClick={() => executeAction('status', '/api/sysops/status')}
                            disabled={loading.status}
                            className="bg-[#a855f7]/10 border-2 border-[#a855f7] text-[#a855f7] hover:bg-[#a855f7]/20 p-4 rounded-lg transition-all flex flex-col items-center gap-2 disabled:opacity-50"
                        >
                            {loading.status ? <Loader2 size={24} className="animate-spin"/> : <Activity size={24}/>}
                            <span className="font-bold text-sm">SSTATUS</span>
                            <span className="text-xs opacity-70">Ver Estado</span>
                        </button>

                        <button 
                            onClick={fetchTailscaleIP}
                            className="bg-[#22d3ee]/10 border-2 border-[#22d3ee] text-[#22d3ee] hover:bg-[#22d3ee]/20 p-4 rounded-lg transition-all flex flex-col items-center gap-2"
                        >
                            <Wifi size={24}/>
                            <span className="font-bold text-sm">SREMOTE</span>
                            <span className="text-xs opacity-70">{tailscaleIP || 'Ver IP VPN'}</span>
                        </button>
                    </div>

                    <div className="bg-[#111] p-5 rounded-lg border border-[#ff3333]/30 shadow-lg mb-6">
                        <h2 className="text-[#ff3333] font-bold text-sm mb-4 flex items-center gap-2"><ShieldAlert size={18}/> PROTOCOLOS DE EMERGENCIA</h2>
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                            {emergencyCommands.map(action => {
                                const Icon = action.icon;
                                return (
                                    <div key={action.id} className="bg-black p-3 rounded border border-[#222] hover:border-[#ffea00]/50 transition-colors">
                                        <div className="flex items-center justify-between mb-2">
                                            <div className="flex items-center gap-2">
                                                <Icon size={14} className={`text-${action.color}-400`}/>
                                                <span className="text-white text-xs font-bold">{action.name}</span>
                                            </div>
                                            <button onClick={() => copyToClipboard(action.cmd, action.id)} className="text-gray-500 hover:text-[#00e5ff]">
                                                {copied === action.id ? <CheckCircle2 size={14} className="text-[#00ff41]"/> : <Copy size={14}/>}
                                            </button>
                                        </div>
                                        <div className="bg-[#1a1a1a] p-2 rounded text-[#ffea00] font-mono text-[10px] flex items-center gap-1 mb-1">
                                            <Terminal size={10}/> {action.cmd}
                                        </div>
                                        <span className="text-gray-500 text-[10px]">{action.desc}</span>
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    <div className="bg-[#111] p-5 rounded-lg border border-[#333] shadow-lg">
                        <h2 className="text-gray-400 font-bold text-sm mb-3 flex items-center gap-2"><Monitor size={18}/> MÉTRICAS DEL SISTEMA</h2>
                        <pre className="text-[10px] text-gray-500 bg-black/40 p-3 rounded overflow-x-auto whitespace-pre">{metrics || 'Cargando...'}</pre>
                    </div>
                </>
            )}

            {activeTab === 'logs' && (
                <div className="bg-[#111] p-5 rounded-lg border border-[#333] shadow-lg">
                    <div className="flex items-center justify-between mb-4">
                        <h2 className="text-[#ffea00] font-bold text-sm flex items-center gap-2"><Terminal size={18}/> LOGS DEL MOTOR</h2>
                        <div className="flex gap-2">
                            <button onClick={() => fetchLogs(50)} className="text-xs bg-[#222] px-2 py-1 rounded text-gray-400 hover:text-white">50</button>
                            <button onClick={() => fetchLogs(100)} className="text-xs bg-[#222] px-2 py-1 rounded text-gray-400 hover:text-white">100</button>
                            <button onClick={() => fetchLogs(200)} className="text-xs bg-[#222] px-2 py-1 rounded text-gray-400 hover:text-white">200</button>
                            <button onClick={() => fetchLogs()} disabled={loading.logs} className="text-gray-500 hover:text-[#ffea00]">
                                {loading.logs ? <Loader2 size={14} className="animate-spin"/> : <RefreshCw size={14}/>}
                            </button>
                        </div>
                    </div>
                    <pre className="text-[10px] text-[#00ff41] bg-black/60 p-4 rounded border border-[#222] h-[60vh] overflow-auto whitespace-pre-wrap font-mono leading-relaxed">
                        {loading.logs ? 'Cargando logs...' : (logs || 'Sin logs disponibles')}
                    </pre>
                </div>
            )}

            {activeTab === 'backups' && (
                <div className="bg-[#111] p-5 rounded-lg border border-[#333] shadow-lg">
                    <div className="flex items-center justify-between mb-4">
                        <h2 className="text-[#00ff41] font-bold text-sm flex items-center gap-2"><HardDriveDownload size={18}/> RESPALDOS GUARDADOS</h2>
                        <div className="flex gap-2">
                            <button onClick={() => executeAction('backup', '/api/sysops/backup')} disabled={loading.backup} className="text-xs bg-[#00ff41]/20 px-3 py-1 rounded text-[#00ff41] hover:bg-[#00ff41]/30 flex items-center gap-1">
                                {loading.backup ? <Loader2 size={10} className="animate-spin"/> : <Download size={10}/>}
                                NUEVO BACKUP
                            </button>
                            <button onClick={fetchBackups} className="text-gray-500 hover:text-[#00ff41]"><RefreshCw size={14}/></button>
                        </div>
                    </div>
                    {status.backup && <div className="mb-3 p-2 bg-black/40 rounded text-xs text-[#00e5ff]">{status.backup}</div>}
                    {backups.length > 0 ? (
                        <div className="space-y-2">
                            {backups.map((b, i) => (
                                <div key={i} className="flex items-center justify-between bg-black/40 p-3 rounded border border-[#222]">
                                    <div>
                                        <span className="text-xs text-white font-mono">{b.name}</span>
                                        <div className="text-[10px] text-gray-500">{b.size} • {new Date(b.created).toLocaleString()}</div>
                                    </div>
                                    <button onClick={() => restoreBackup(b.name)} disabled={loading.restore} className="text-xs bg-[#ffea00]/20 px-2 py-1 rounded text-[#ffea00] hover:bg-[#ffea00]/30 flex items-center gap-1">
                                        {loading.restore ? <Loader2 size={10} className="animate-spin"/> : <Upload size={10}/>}
                                        Restaurar
                                    </button>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <div className="text-gray-500 text-sm text-center py-8">No hay backups disponibles</div>
                    )}
                    {status.restore && <div className="mt-3 p-2 bg-black/40 rounded text-xs text-[#00e5ff]">{status.restore}</div>}
                </div>
            )}
        </div>
    );
}
