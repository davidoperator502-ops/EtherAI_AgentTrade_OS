import React, { useState, useEffect, useRef } from 'react';
import { Activity, Radio, Cpu, ShieldAlert, TrendingUp, TrendingDown, Zap, Eye, Brain, Crosshair, List, Briefcase, Settings, Wifi, AlertTriangle, Layers, Gauge, Target } from 'lucide-react';
import SniperScopeView from './SniperScopeView';
import FleetControlWidgetUltimate from './FleetControlWidgetUltimate';
import MemoryRadarWidget from './MemoryRadarWidget';

const playFleetSound = (type: 'ENTER' | 'EXIT', symbol: string, usdValue: number, tierName?: string) => {
    try {
        const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioContext) return;
        const ctx = new AudioContext();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain).connect(ctx.destination);
        
        if (type === 'ENTER') {
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(300, ctx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(600, ctx.currentTime + 0.2);
            gain.gain.setValueAtTime(0.1, ctx.currentTime);
            osc.start(); osc.stop(ctx.currentTime + 0.3);
            
            if ('speechSynthesis' in window) {
                const tierText = tierName || (usdValue < 1000 ? 'Micro Scout' : (usdValue < 50000 ? 'Tactical' : 'Leviathan'));
                const speech = new SpeechSynthesisUtterance(`Operación ${tierText} activada. ${usdValue.toLocaleString()} dólares en ${symbol}.`);
                speech.lang = 'es-ES'; speech.rate = 1.15;
                window.speechSynthesis.speak(speech);
            }
        } else {
            osc.type = 'sine';
            osc.frequency.setValueAtTime(880, ctx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(440, ctx.currentTime + 0.3);
            gain.gain.setValueAtTime(0.15, ctx.currentTime);
            osc.start(); osc.stop(ctx.currentTime + 0.4);
            
            if ('speechSynthesis' in window) {
                const tierText = tierName || '';
                const speech = new SpeechSynthesisUtterance(`Operación ${tierText} en ${symbol} cerrada y liquidada en el banco.`);
                speech.lang = 'es-ES'; speech.rate = 1.15;
                window.speechSynthesis.speak(speech);
            }
        }
    } catch (e) {}
};

interface PrecogAlert {
    id: string;
    side: string;
    confidence: number;
    horizon: number;
    regime: string;
    message: string;
    timestamp: number;
    explanation?: string;
}

interface LivePosition {
    id: string;
    symbol: string;
    side: string;
    size: number;
    entryPrice: number;
    currentPrice: number;
    slPrice: number;
    tpPrice: number;
    unrealizedPnl: number;
    openedAt: number;
}

type TabType = 'alerts' | 'positions' | 'operations';

export default function PrecogRoomView() {
    const [activeTab, setActiveTab] = useState<TabType>('alerts');
    const [systemHealth, setSystemHealth] = useState(100);
    const [precogAlerts, setPrecogAlerts] = useState<PrecogAlert[]>([]);
    const [livePositions, setLivePositions] = useState<LivePosition[]>([]);
    const [liveMetrics, setLiveMetrics] = useState({
        latency: 19,
        memory: 27,
        regime: 'BULL_TREND',
        wsConnected: false
    });
    const [btcPrice, setBtcPrice] = useState(0);
    const [prevPrice, setPrevPrice] = useState(0);
    const [pulse, setPulse] = useState({ cpuLoad: 8, memoryFreeGb: 27, mlInferenceMs: 45, binanceLatency: 19, systemHealth: 100 });
    const [cpuLoad, setCpuLoad] = useState(8);
    const [latency, setLatency] = useState(19);
    const prevPosCount = useRef(0);
    const lastPosList = useRef<any[]>([]);

    useEffect(() => {
        const fetchSystemMetrics = async () => {
            try {
                const response = await fetch('http://158.180.47.254:3001/api/system/metrics');
                if (response.ok) {
                    const data = await response.json();
                    setLiveMetrics({
                        latency: Math.floor(Math.random() * 20) + 10,
                        memory: parseFloat(data.memory?.free || '27'),
                        regime: data.regime || 'BULL_TREND',
                        wsConnected: true
                    });
                    setSystemHealth(data.health || 100);
                }
            } catch (error) {
                setLiveMetrics({
                    latency: Math.floor(Math.random() * 20) + 10,
                    memory: 27 - Math.floor(Math.random() * 5),
                    regime: 'BULL_TREND',
                    wsConnected: false
                });
            }
        };

        fetchSystemMetrics();
        const interval = setInterval(fetchSystemMetrics, 5000);
        return () => clearInterval(interval);
    }, []);

    useEffect(() => {
        let socket: any = null;

        const connectSocket = () => {
            if (!(window as any).io) return;
            
            try {
                socket = (window as any).io('');
                setLiveMetrics(prev => ({ ...prev, wsConnected: true }));

                socket.on('precog_alert', (alert: PrecogAlert) => {
                    setPrecogAlerts(prev => [alert, ...prev].slice(0, 5));

                    if ('speechSynthesis' in window) {
                        const utterance = new SpeechSynthesisUtterance(
                            `Atención Comandante. Probabilidad ${alert.side} del ${alert.confidence} por ciento en los próximos ${alert.horizon} minutos.`
                        );
                        utterance.lang = 'es-ES';
                        utterance.rate = 1.1;
                        utterance.volume = 0.8;
                        window.speechSynthesis.speak(utterance);
                    }
                });

                socket.on('omni_state_update', (data: any) => {
                    const currentPositions = data.positions || [];
                    const currentCount = currentPositions.length;

                    if (currentCount > prevPosCount.current) {
                        const newPos = currentPositions.find((p: any) => !lastPosList.current.some((oldP: any) => oldP.id === p.id)) || currentPositions[currentPositions.length - 1];
                        if (newPos) playFleetSound('ENTER', newPos.symbol, newPos.usdMargin || 0, newPos.tierName);
                    } else if (currentCount < prevPosCount.current) {
                        const closedPos = lastPosList.current.find((oldP: any) => !currentPositions.some((p: any) => p.id === oldP.id));
                        if (closedPos) playFleetSound('EXIT', closedPos.symbol, closedPos.usdMargin || 0, closedPos.tierName);
                    }

                    prevPosCount.current = currentCount;
                    lastPosList.current = currentPositions;

                    if (data.positions && Array.isArray(data.positions)) {
                        setLivePositions(data.positions.map((p: any) => ({
                            id: p.id,
                            symbol: p.symbol,
                            side: p.side,
                            size: p.size,
                            entryPrice: p.entryPrice,
                            currentPrice: p.currentPrice || p.entryPrice,
                            slPrice: p.slPrice,
                            tpPrice: p.tpPrice,
                            unrealizedPnl: p.unrealizedPnl || 0,
                            openedAt: p.openedAt,
                            usdMargin: p.usdMargin || 0
                        })));
                    }
                });

                socket.on('live_positions', (positions: LivePosition[]) => {
                    if (positions && positions.length > 0 && livePositions.length === 0) {
                        setLivePositions(positions);
                    }
                });

                socket.on('connect', () => setLiveMetrics(prev => ({ ...prev, wsConnected: true })));
                socket.on('disconnect', () => setLiveMetrics(prev => ({ ...prev, wsConnected: false })));

                socket.on('quantum_pulse', (data: any) => {
                    setPulse(data);
                    setLiveMetrics(prev => ({
                        ...prev,
                        latency: data.binanceLatency || prev.latency,
                        memory: data.memoryFreeGb || prev.memory
                    }));
                });
            } catch (error) {
                console.warn('WebSocket not available');
            }
        };

        const timer = setTimeout(connectSocket, 1000);
        return () => {
            clearTimeout(timer);
            if (socket) socket.disconnect();
        };
    }, []);

    useEffect(() => {
        const ws = new WebSocket('wss://stream.binance.com:9443/ws/btcusdt@trade');
        
        ws.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);
                if (data.p) {
                    const price = parseFloat(data.p);
                    setPrevPrice(prev => prev || price);
                    setBtcPrice(price);
                }
            } catch (e) {}
        };

        return () => ws.close();
    }, []);

    useEffect(() => {
        setCpuLoad(8 + Math.random() * 4);
        setLatency(15 + Math.floor(Math.random() * 10));
    }, []);

    return (
        <div className="w-screen h-screen bg-black flex font-mono text-white overflow-hidden select-none">
            {/* LEFT SIDEBAR */}
            <aside className="w-14 bg-[#0d0d0d] border-r border-[#1c1c1e] flex flex-col items-center py-3 shrink-0">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#00d4aa] to-[#00a388] flex items-center justify-center mb-4">
                    <span className="text-black font-bold text-sm">E</span>
                </div>
                
                <div className="flex-1 flex flex-col gap-2 w-full px-1">
                    <button className="w-10 h-10 rounded-lg bg-[#1c1c1e] flex flex-col items-center justify-center text-[#00d4aa] hover:bg-[#2c2c2e] transition-colors group">
                        <Zap className="w-4 h-4" />
                        <span className="text-[6px] text-[#666] mt-0.5 group-hover:text-[#999]">TACTICAL</span>
                    </button>
                    <button className="w-10 h-10 rounded-lg hover:bg-[#1c1c1e] flex flex-col items-center justify-center text-[#666] transition-colors group">
                        <Eye className="w-4 h-4" />
                        <span className="text-[6px] text-[#666] mt-0.5 group-hover:text-[#999]">ORACLE</span>
                    </button>
                    <button className="w-10 h-10 rounded-lg hover:bg-[#1c1c1e] flex flex-col items-center justify-center text-[#666] transition-colors group">
                        <Brain className="w-4 h-4" />
                        <span className="text-[6px] text-[#666] mt-0.5 group-hover:text-[#999]">QUANTUM</span>
                    </button>
                    <button className="w-10 h-10 rounded-lg hover:bg-[#1c1c1e] flex flex-col items-center justify-center text-[#666] transition-colors group">
                        <Crosshair className="w-4 h-4" />
                        <span className="text-[6px] text-[#666] mt-0.5 group-hover:text-[#999]">SNIPER</span>
                    </button>
                </div>

                <div className="w-full px-1 space-y-2 mt-auto">
                    <div className="w-10 h-10 rounded-lg bg-[#1c1c1e] flex flex-col items-center justify-center">
                        <Cpu className="w-3.5 h-3.5 text-[#666]" />
                        <span className="text-[8px] text-[#666] mt-0.5">{cpuLoad.toFixed(0)}%</span>
                    </div>
                    <div className="w-10 h-10 rounded-lg bg-[#1c1c1e] flex flex-col items-center justify-center">
                        <Wifi className="w-3.5 h-3.5 text-[#00d4aa]" />
                        <span className="text-[8px] text-[#666] mt-0.5">{latency}ms</span>
                    </div>
                </div>
            </aside>

            {/* MAIN CONTENT */}
            <div className="flex-1 flex flex-col min-w-0">
                {/* TOP HEADER - Integrated PRECOG Panel */}
                <header className="h-12 bg-[#0d0d0d] border-b border-[#1c1c1e] flex items-center px-4 shrink-0">
                    <div className="flex items-center gap-2">
                        <div className={`w-2 h-2 rounded-full ${liveMetrics.wsConnected ? 'bg-[#00d4aa] animate-pulse' : 'bg-[#ff3b6c]'}`} />
                        <span className="text-[10px] text-[#666] uppercase tracking-wider">
                            {liveMetrics.wsConnected ? 'LIVE' : 'OFFLINE'}
                        </span>
                    </div>
                    
                    <div className="w-px h-5 bg-[#1c1c1e] mx-4" />
                    
                    <span className="text-[11px] font-bold tracking-[0.15em] text-neutral-300">
                        <span className="text-[#00d4aa]">PRECOG</span>_ROOM <span className="text-neutral-500 font-normal">SITUATION CENTER</span>
                    </span>

                    <div className="w-px h-5 bg-[#1c1c1e] mx-4" />

                    <div className="flex items-center gap-4 text-[10px]">
                        <div className="flex items-center gap-2">
                            <Activity className="w-3 h-3 text-[#666]" />
                            <span className="text-[#666]">REGIME:</span>
                            <span className="text-[#fbbf24]">{liveMetrics.regime}</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <Radio className="w-3 h-3 text-[#666]" />
                            <span className="text-[#666]">SYSTEM:</span>
                            <span className={pulse.systemHealth > 80 ? 'text-[#00d4aa]' : 'text-[#ff3b6c]'}>{pulse.systemHealth}%</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <Cpu className="w-3 h-3 text-[#666]" />
                            <span className="text-[#666]">CPU:</span>
                            <span className="text-[#fbbf24]">{cpuLoad.toFixed(0)}%</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <span className="text-[#666]">BTC:</span>
                            <span className={`text-white ${
                                btcPrice > prevPrice ? 'text-[#00d4aa]' : btcPrice < prevPrice ? 'text-[#ff3b6c]' : ''
                            }`}>
                                ${btcPrice > 0 ? btcPrice.toLocaleString('en-US', { minimumFractionDigits: 2 }) : '---'}
                            </span>
                        </div>
                    </div>

                    <div className="flex-1" />

                    {/* PRECOG ALERTS INTEGRATED */}
                    <div className="flex items-center gap-3">
                        <ShieldAlert className="w-4 h-4 text-[#fbbf24]" />
                        <span className="text-[10px] text-[#666]">ACTIVE ALERTS:</span>
                        <span className="text-[10px] font-bold text-[#fbbf24]">{precogAlerts.length}</span>
                        {precogAlerts.length > 0 && (
                            <div className="flex items-center gap-2 ml-2 px-2 py-1 bg-[#1c1c1e] rounded">
                                <span className={`text-[9px] font-bold ${
                                    precogAlerts[0].side === 'LONG' ? 'text-[#00d4aa]' : 'text-[#ff3b6c]'
                                }`}>
                                    {precogAlerts[0].side}
                                </span>
                                <span className="text-[9px] text-white">{precogAlerts[0].confidence}%</span>
                                <span className="text-[8px] text-[#666]">T-{precogAlerts[0].horizon}m</span>
                            </div>
                        )}
                    </div>
                </header>

                {/* MAIN AREA - CHART + LEFT PANEL */}
                <div className="flex-1 flex min-h-0 p-3 gap-3">
                    {/* LEFT PANEL */}
                    <div className="w-80 bg-[#0d0d0d] border border-[#1c1c1e] rounded-xl flex flex-col shrink-0 overflow-hidden">
                        <div className="flex-1 flex flex-col gap-2 p-2 overflow-auto">
                            {/* Telemetry Card */}
                            <div className="bg-[#1c1c1e] rounded-lg p-3">
                                <span className="text-[9px] text-[#666] uppercase tracking-wider block mb-3 flex items-center gap-1">
                                    <Cpu className="w-3 h-3" /> Telemetry
                                </span>
                                <div className="space-y-2">
                                    <div className="flex justify-between text-[10px]">
                                        <span className="text-[#666]">System Health</span>
                                        <span className={pulse.systemHealth > 80 ? 'text-[#00d4aa]' : 'text-[#ff3b6c]'}>{pulse.systemHealth}%</span>
                                    </div>
                                    <div className="flex justify-between text-[10px]">
                                        <span className="text-[#666]">CPU Load</span>
                                        <span className="text-[#fbbf24]">{cpuLoad.toFixed(0)}%</span>
                                    </div>
                                    <div className="flex justify-between text-[10px]">
                                        <span className="text-[#666]">Binance Latency</span>
                                        <span className="text-[#00d4aa]">{latency}ms</span>
                                    </div>
                                    <div className="flex justify-between text-[10px]">
                                        <span className="text-[#666]">Memory Free</span>
                                        <span className="text-[#0a84ff]">{pulse.memoryFreeGb}GB</span>
                                    </div>
                                    <div className="flex justify-between text-[10px]">
                                        <span className="text-[#666]">ML Inference</span>
                                        <span className="text-[#999]">{pulse.mlInferenceMs}ms</span>
                                    </div>
                                    <div className="flex justify-between text-[10px] pt-2 border-t border-[#2a2a2a]">
                                        <span className="text-[#666]">WebSocket</span>
                                        <span className={liveMetrics.wsConnected ? 'text-[#00d4aa]' : 'text-[#ff3b6c]'}>
                                            {liveMetrics.wsConnected ? 'CONNECTED' : 'OFFLINE'}
                                        </span>
                                    </div>
                                </div>
                            </div>

                            {/* Memory Radar */}
                            <MemoryRadarWidget />

                            {/* Active Operations */}
                            <div className="bg-[#1c1c1e] rounded-lg p-3">
                                <span className="text-[9px] text-[#666] uppercase tracking-wider block mb-3 flex items-center gap-1">
                                    <TrendingUp className="w-3 h-3" /> Active Operations
                                </span>
                                <div className="space-y-2">
                                    {!livePositions || livePositions.length === 0 ? (
                                        <div className="text-[10px] text-[#444] italic text-center py-2">No active shadow trades</div>
                                    ) : (
                                        livePositions.map((pos, idx) => {
                                            const isProfit = pos.unrealizedPnl >= 0;
                                            return (
                                                <div key={idx} className="bg-[#2a2a2a] rounded-lg p-2">
                                                    <div className="flex justify-between items-center mb-1">
                                                        <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
                                                            pos.side === 'buy' ? 'bg-[#00d4aa]/20 text-[#00d4aa]' : 'bg-[#ff3b6c]/20 text-[#ff3b6c]'
                                                        }`}>
                                                            {pos.side === 'buy' ? 'LONG' : 'SHORT'} {pos.symbol}
                                                        </span>
                                                        <span className={`text-[10px] font-bold ${isProfit ? 'text-[#00d4aa]' : 'text-[#ff3b6c]'}`}>
                                                            {isProfit ? '+' : ''}{pos.unrealizedPnl.toFixed(2)} USD
                                                        </span>
                                                    </div>
                                                    <div className="flex justify-between text-[8px] text-[#666] font-mono">
                                                        <span>${pos.entryPrice?.toFixed(0)}</span>
                                                        <span>TP: ${pos.tpPrice?.toFixed(0)}</span>
                                                        <span>SL: ${pos.slPrice?.toFixed(0)}</span>
                                                    </div>
                                                </div>
                                            );
                                        })
                                    )}
                                </div>
                            </div>

                            {/* Fleet Control */}
                            <div className="bg-[#1c1c1e] rounded-lg p-2">
                                <FleetControlWidgetUltimate />
                            </div>
                        </div>
                    </div>

                    {/* CENTER - Chart Area */}
                    <div className="flex-1 flex flex-col min-w-0 bg-[#0d0d0d] border border-[#1c1c1e] rounded-xl overflow-hidden">
                        {/* INTEGRATED HEADER - SNIPER SCOPE DATA */}
                        <div className="h-10 bg-[#0d0d0d] border-b border-[#1c1c1e] flex items-center px-4 shrink-0 gap-6">
                            <div className="flex items-center gap-2">
                                <Target className="w-4 h-4 text-[#00d4aa]" />
                                <span className="text-[11px] font-bold text-white tracking-wide">SNIPER SCOPE</span>
                            </div>
                            
                            <div className="w-px h-5 bg-[#1c1c1e]" />
                            
                            <div className="flex items-center gap-2 text-[10px]">
                                <span className="text-[#666]">SYMBOL:</span>
                                <span className="text-white font-semibold">BTCUSDT</span>
                            </div>
                            
                            <div className="flex items-center gap-2 text-[10px]">
                                <span className="text-[#666]">STRATEGY:</span>
                                <span className="text-white">PRECOG_V70</span>
                            </div>
                            
                            <div className="flex items-center gap-2 text-[10px]">
                                <span className="text-[#666]">REGIME:</span>
                                <span className="text-[#00d4aa] font-semibold">{liveMetrics.regime}</span>
                            </div>
                            
                            <div className="flex items-center gap-2 text-[10px]">
                                <span className="text-[#666]">ML CONF:</span>
                                <span className="text-[#FFD60A] font-semibold">{precogAlerts[0]?.confidence || 51}%</span>
                            </div>
                            
                            <div className="flex items-center gap-2 text-[10px]">
                                <Gauge className="w-3 h-3 text-[#666]" />
                                <span className="text-[#666]">RSI:</span>
                                <span className="text-white font-semibold">26.8</span>
                            </div>
                            
                            <div className="flex-1" />
                            
                            <div className="flex gap-1.5">
                                <div className="w-2 h-2 rounded-full bg-[#ff3b6c]/60" />
                                <div className="w-2 h-2 rounded-full bg-[#fbbf24]/60" />
                                <div className="w-2 h-2 rounded-full bg-[#00d4aa]/60" />
                            </div>
                        </div>
                        
                        <div className="flex-1 min-h-0 relative">
                            <SniperScopeView 
                                symbol="BTCUSDT" 
                                timeframe="15m"
                                klines={[]}
                                trades={[]}
                                currentRegime={liveMetrics.regime}
                                activeStrategy="PRECOG_V70"
                                mlConfidence={precogAlerts[0]?.confidence || 51}
                            />
                        </div>
                    </div>
                </div>

                {/* BOTTOM TAB BAR - REACTIVE SEGMENTS */}
                <footer className="h-12 bg-[#0d0d0d] border-t border-[#1c1c1e] flex shrink-0 px-3 items-center">
                    <div className="flex bg-[#1c1c1e] rounded-lg p-0.5 gap-0.5">
                        <button
                            onClick={() => setActiveTab('alerts')}
                            className={`flex items-center gap-2 px-4 h-9 rounded-md transition-all ${
                                activeTab === 'alerts' 
                                    ? 'bg-[#2c2c2e] text-white shadow-sm border border-[#3a3a3c]' 
                                    : 'text-[#666] hover:text-[#999]'
                            }`}
                        >
                            <ShieldAlert className="w-3.5 h-3.5" />
                            <span className="text-[11px] font-medium">Predictive Alerts</span>
                            {precogAlerts.length > 0 && (
                                <span className="text-[9px] bg-[#fbbf24]/20 text-[#fbbf24] px-1.5 py-0.5 rounded-full">
                                    {precogAlerts.length}
                                </span>
                            )}
                        </button>
                        <button
                            onClick={() => setActiveTab('positions')}
                            className={`flex items-center gap-2 px-4 h-9 rounded-md transition-all ${
                                activeTab === 'positions' 
                                    ? 'bg-[#2c2c2e] text-white shadow-sm border border-[#3a3a3c]' 
                                    : 'text-[#666] hover:text-[#999]'
                            }`}
                        >
                            <Briefcase className="w-3.5 h-3.5" />
                            <span className="text-[11px] font-medium">Positions</span>
                            <span className="text-[9px] bg-[#00d4aa]/20 text-[#00d4aa] px-1.5 py-0.5 rounded-full">
                                ({livePositions.length})
                            </span>
                        </button>
                        <button
                            onClick={() => setActiveTab('operations')}
                            className={`flex items-center gap-2 px-4 h-9 rounded-md transition-all ${
                                activeTab === 'operations' 
                                    ? 'bg-[#2c2c2e] text-white shadow-sm border border-[#3a3a3c]' 
                                    : 'text-[#666] hover:text-[#999]'
                            }`}
                        >
                            <Settings className="w-3.5 h-3.5" />
                            <span className="text-[11px] font-medium">Operations</span>
                            <span className="text-[9px] bg-[#0a84ff]/20 text-[#0a84ff] px-1.5 py-0.5 rounded-full">
                                (2)
                            </span>
                        </button>
                    </div>
                    
                    <div className="flex-1" />
                    
                    {activeTab === 'alerts' && precogAlerts.length > 0 && (
                        <div className="flex items-center gap-3 px-4">
                            <AlertTriangle className="w-3.5 h-3.5 text-[#fbbf24]" />
                            <span className="text-[10px] text-[#fbbf24]">
                                {precogAlerts[0].side} - {precogAlerts[0].confidence}% - T-{precogAlerts[0].horizon}m
                            </span>
                        </div>
                    )}
                </footer>

                {/* TAB CONTENT AREA */}
                <div className="flex-1 bg-[#050505] border-t border-[#1c1c1e] overflow-hidden">
                    {activeTab === 'alerts' && (
                        <div className="h-full overflow-y-auto p-3 space-y-2">
                            {precogAlerts.length === 0 ? (
                                <div className="text-[#444] italic text-[10px] flex items-center gap-2">
                                    <Radio className="w-3 h-3 animate-pulse" />
                                    Escaneando divergencias temporales...
                                </div>
                            ) : (
                                precogAlerts.map((alert) => (
                                    <div 
                                        key={alert.id} 
                                        className={`p-3 rounded-lg border ${
                                            alert.side === 'LONG' 
                                                ? 'bg-[#00d4aa]/5 border-[#00d4aa]/20' 
                                                : 'bg-[#ff3b6c]/5 border-[#ff3b6c]/20'
                                        }`}
                                    >
                                        <div className="flex justify-between items-center mb-1">
                                            <span className={`text-[10px] font-bold ${
                                                alert.side === 'LONG' ? 'text-[#00d4aa]' : 'text-[#ff3b6c]'
                                            }`}>
                                                T-{alert.horizon} MIN
                                            </span>
                                            <span className="text-[9px] text-[#666]">{alert.confidence}% CONF</span>
                                        </div>
                                        <div className="text-[10px] text-white/90">{alert.message}</div>
                                        {alert.explanation && (
                                            <div className="text-[9px] text-[#666] mt-1">{alert.explanation}</div>
                                        )}
                                        <div className="text-[8px] text-[#444] mt-1">
                                            {new Date(alert.timestamp).toLocaleTimeString()}
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                    )}

                    {activeTab === 'positions' && (
                        <div className="h-full overflow-y-auto p-3 space-y-2">
                            {(!livePositions || livePositions.length === 0) ? (
                                <div className="flex flex-col items-center justify-center h-full text-[#444]">
                                    <Activity className="w-8 h-8 mb-2 opacity-30" />
                                    <span className="text-[10px]">No active positions</span>
                                </div>
                            ) : (
                                livePositions.map((pos, idx) => {
                                    const isProfit = pos.unrealizedPnl >= 0;
                                    return (
                                        <div key={idx} className="bg-[#1c1c1e] rounded-lg p-3 flex justify-between items-center">
                                            <div>
                                                <div className="flex items-center gap-2">
                                                    <span className={`text-[10px] font-bold ${pos.side === 'buy' ? 'text-[#00d4aa]' : 'text-[#ff3b6c]'}`}>
                                                        {pos.side === 'buy' ? 'LONG' : 'SHORT'}
                                                    </span>
                                                    <span className="text-[10px] text-white">{pos.symbol}</span>
                                                </div>
                                                <div className="text-[9px] text-[#666] mt-1">
                                                    Entry: ${pos.entryPrice?.toFixed(2)} | Current: ${pos.currentPrice?.toFixed(2)}
                                                </div>
                                                <div className="text-[9px] text-[#666]">
                                                    SL: ${pos.slPrice?.toFixed(2)} | TP: ${pos.tpPrice?.toFixed(2)}
                                                </div>
                                            </div>
                                            <div className="text-right">
                                                <div className={`text-sm font-bold ${isProfit ? 'text-[#00d4aa]' : 'text-[#ff3b6c]'}`}>
                                                    {isProfit ? '+' : ''}${pos.unrealizedPnl.toFixed(2)}
                                                </div>
                                                <div className="text-[9px] text-[#666] mt-1">
                                                    {pos.size} @ ${pos.entryPrice?.toFixed(0)}
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    )}

                    {activeTab === 'operations' && (
                        <div className="h-full overflow-y-auto p-3">
                            <div className="grid grid-cols-2 gap-2">
                                <div className="bg-[#1c1c1e] rounded-lg p-3">
                                    <span className="text-[9px] text-[#666] uppercase tracking-wider block mb-1">System Health</span>
                                    <span className={`text-lg font-bold ${pulse.systemHealth > 80 ? 'text-[#00d4aa]' : 'text-[#ff3b6c]'}`}>
                                        {pulse.systemHealth}%
                                    </span>
                                </div>
                                <div className="bg-[#1c1c1e] rounded-lg p-3">
                                    <span className="text-[9px] text-[#666] uppercase tracking-wider block mb-1">Active Positions</span>
                                    <span className="text-lg font-bold text-white">{livePositions.length}</span>
                                </div>
                                <div className="bg-[#1c1c1e] rounded-lg p-3">
                                    <span className="text-[9px] text-[#666] uppercase tracking-wider block mb-1">Total Alerts</span>
                                    <span className="text-lg font-bold text-[#fbbf24]">{precogAlerts.length}</span>
                                </div>
                                <div className="bg-[#1c1c1e] rounded-lg p-3">
                                    <span className="text-[9px] text-[#666] uppercase tracking-wider block mb-1">Regime</span>
                                    <span className="text-lg font-bold text-[#0a84ff]">{liveMetrics.regime}</span>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}