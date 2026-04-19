import React, { useState, useEffect, useRef } from 'react';
import { Terminal, Trash2, Download, Activity } from 'lucide-react';

const BACKEND_URL = 'http://158.180.47.254:3001';

interface LogEntry {
    timestamp: string;
    level: string;
    decision: string;
    pair: string;
    text: string;
}

export default function DebianTerminalView() {
    const [logs, setLogs] = useState<LogEntry[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const terminalEndRef = useRef<HTMLDivElement>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const [connectionStatus, setConnectionStatus] = useState<'connected' | 'disconnected' | 'loading'>('loading');

    useEffect(() => {
        // 1. Cargar historial persistente al montar
        fetch(`${BACKEND_URL}/api/history-logs`)
            .then(res => res.json())
            .then(data => {
                if (data.success && data.history.length > 0) {
                    setLogs(data.history);
                }
                setIsLoading(false);
            })
            .catch(err => {
                console.error("[Q-AUDIT] Error cargando historial:", err);
                setIsLoading(false);
            });

        // 2. Escuchar logs en tiempo real por WebSocket
        const ws = new WebSocket('ws://localhost:3002');

        ws.onopen = () => {
            setConnectionStatus('connected');
        };

        ws.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);
                // Audit logs (Q-Audit)
                if (data.type === 'audit_log') {
                    setLogs(prev => [...prev.slice(-4999), data.data]);
                }
                // Terminal logs (continue supporting)
                else if (data.type === 'terminal_log') {
                    const entry: LogEntry = {
                        timestamp: new Date().toISOString(),
                        level: data.level,
                        decision: data.level === 'error' ? 'ERR' : data.level === 'warn' ? 'WRN' : 'INFO',
                        pair: 'SYSTEM',
                        text: data.text
                    };
                    setLogs(prev => [...prev.slice(-4999), entry]);
                }
            } catch (e) {
                console.error('[Q-AUDIT] Error parseando mensaje WS:', e);
            }
        };

        ws.onerror = () => {
            setConnectionStatus('disconnected');
        };

        ws.onclose = () => {
            setConnectionStatus('disconnected');
        };

        return () => ws.close();
    }, []);

    useEffect(() => {
        terminalEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [logs]);

    const clearLogs = () => setLogs([]);

    const downloadLogs = () => {
        const text = logs.map(l => l.text).join('\n');
        const blob = new Blob([text], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `q-audit-logs-${new Date().toISOString().slice(0, 10)}.txt`;
        a.click();
        URL.revokeObjectURL(url);
    };

    const getColor = (decision: string, level: string) => {
        if (decision === 'BUY') return { text: 'text-[#00ff41]', bg: 'bg-green-500/10' };
        if (decision === 'SELL') return { text: 'text-[#ff3333]', bg: 'bg-red-500/10' };
        if (decision === 'ERR') return { text: 'text-red-400', bg: 'bg-red-500/10' };
        if (decision === 'WRN' || level === 'warn') return { text: 'text-yellow-400', bg: 'bg-yellow-500/10' };
        if (decision === 'SKIP' || decision === 'INFO') return { text: 'text-gray-400', bg: '' };
        return { text: 'text-[#00ff41]', bg: '' };
    };

    return (
        <div className="p-4 md:p-6 flex-1 flex flex-col">
            <div className="flex items-center gap-3 border-b border-[#333] pb-4 mb-4">
                <Terminal size={28} className="text-[#00ff41]" />
                <h1 className="text-xl md:text-2xl font-bold tracking-widest text-[#00ff41]">Q-AUDIT ROOT TERMINAL</h1>
                <div className="ml-auto flex items-center gap-2">
                    <Activity size={14} className={connectionStatus === 'connected' ? 'text-green-400' : 'text-red-400'} />
                    <span className={`text-xs font-mono ${connectionStatus === 'connected' ? 'text-green-400' : 'text-red-400'}`}>
                        {connectionStatus === 'connected' ? 'LIVE' : connectionStatus === 'loading' ? 'LOADING...' : 'OFFLINE'}
                    </span>
                </div>
            </div>

            <div className="flex gap-2 mb-4 items-center">
                <button 
                    onClick={clearLogs}
                    className="flex items-center gap-2 px-3 py-1.5 bg-white/5 hover:bg-white/10 border border-white/10 rounded text-xs text-neutral-400 transition-colors"
                >
                    <Trash2 size={14} /> Clear
                </button>
                <button 
                    onClick={downloadLogs}
                    className="flex items-center gap-2 px-3 py-1.5 bg-white/5 hover:bg-white/10 border border-white/10 rounded text-xs text-neutral-400 transition-colors"
                >
                    <Download size={14} /> Export
                </button>
                <div className="ml-auto flex gap-4 text-xs font-mono text-neutral-500">
                    <span className="text-green-400">🟢 BUY: {logs.filter(l => l.decision === 'BUY').length}</span>
                    <span className="text-red-400">🔴 SELL: {logs.filter(l => l.decision === 'SELL').length}</span>
                    <span className="text-gray-500">⚪ SKIP: {logs.filter(l => l.decision === 'SKIP').length}</span>
                </div>
            </div>

            <div className="flex gap-2 mb-4 text-xs">
                <div className="px-2 py-1 rounded bg-black/40 border border-[#222] text-[#00ff41]">
                    root@skynet:~$ cat /data/audit-logs.json
                </div>
            </div>

            <div 
                ref={containerRef}
                className="flex-1 bg-black p-4 rounded-lg border border-[#222] overflow-y-auto shadow-[0_0_15px_rgba(0,255,65,0.1)]"
                style={{ minHeight: 'calc(100vh - 280px)' }}
            >
                {isLoading && (
                    <div className="text-center py-8 text-neutral-500">
                        <div className="animate-pulse mb-2">Cargando historial de auditoría...</div>
                    </div>
                )}
                
                {!isLoading && logs.length === 0 && (
                    <div className="text-center py-8 text-neutral-500">
                        <div>No hay entradas de auditoría.</div>
                        <div className="text-xs mt-2 opacity-50">Las decisiones del motor aparecerán aquí en tiempo real.</div>
                    </div>
                )}

                {logs.map((log, index) => {
                    const colors = getColor(log.decision, log.level);
                    return (
                        <div 
                            key={index} 
                            className={`mb-1 px-2 py-0.5 rounded font-mono text-sm break-all transition-colors ${colors.text} ${colors.bg}`}
                        >
                            {log.text}
                        </div>
                    );
                })}
                
                <div ref={terminalEndRef} />
                <div className="mt-2">
                    <span className="animate-pulse inline-block w-2 h-5 bg-[#00ff41]"></span>
                    <span className="ml-2 text-[#00ff41] font-mono text-sm">root@skynet:~$</span>
                </div>
            </div>
        </div>
    );
}
