import React, { useEffect, useState, useRef } from 'react';
import { Line } from 'react-chartjs-2';
import { Chart as ChartJS, CategoryScale, LinearScale, PointElement, LineElement, Title, Tooltip, Filler, Legend } from 'chart.js';
import { RefreshCw, RotateCcw, Power, PowerOff, Mail } from 'lucide-react';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Title, Tooltip, Filler, Legend);

const BACKEND_URL = 'http://158.180.47.254:3001';

export default function MacroForecastView() {
    const [data, setData] = useState<any>(null);
    const [loading, setLoading] = useState(false);
    const [igniting, setIgniting] = useState(false);
    const [isSendingReport, setIsSendingReport] = useState(false);
    const [isTradingActive, setIsTradingActive] = useState(false);
    const wsRef = useRef<WebSocket | null>(null);

    const fetchForecast = () => {
        setLoading(true);
        fetch(`${BACKEND_URL}/api/macro-forecast`)
            .then(res => res.json())
            .then(res => { 
                if (res.success) {
                    setData(res);
                    setIsTradingActive(res.isTradingActive);
                }
            })
            .catch(err => console.error("Error fetching forecast:", err))
            .finally(() => setLoading(false));
    };

    const handleIgnite = async () => {
        setIgniting(true);
        try {
            const endpoint = isTradingActive ? `${BACKEND_URL}/api/system/shutdown` : `${BACKEND_URL}/api/system/ignite`;
            const res = await fetch(endpoint, { method: 'POST' });
            const result = await res.json();
            if (result.success) {
                setIsTradingActive(!isTradingActive);
            }
        } catch (e) {
            console.error("Ignite error:", e);
        } finally {
            setIgniting(false);
        }
    };

    const handleReset = async () => {
        try {
            await fetch(`${BACKEND_URL}/api/paper/reset`, { method: 'POST' });
            fetchForecast();
        } catch (e) { console.error("Reset error:", e); }
    };

    const requestForecastReport = async () => {
        setIsSendingReport(true);
        try {
            const res = await fetch(`${BACKEND_URL}/api/system/send-forecast`, { method: 'POST' });
            const result = await res.json();
            alert(result.message);
        } catch (e) {
            console.error("Error solicitando reporte:", e);
            alert("Fallo al contactar el motor cuántico.");
        } finally {
            setIsSendingReport(false);
        }
    };

    useEffect(() => {
        fetchForecast();
        
        const ws = new WebSocket('ws://localhost:3002');
        wsRef.current = ws;
        
        ws.onmessage = (event) => {
            try {
                const msg = JSON.parse(event.data);
                if (msg.type === 'forecast_update') {
                    setData({ projection: msg.projection, omniData: msg.omniData });
                } else if (msg.type === 'system_ignited') {
                    setIsTradingActive(true);
                } else if (msg.type === 'system_shutdown') {
                    setIsTradingActive(false);
                }
            } catch {}
        };
        
        return () => { if (ws.readyState === 1) ws.close(); };
    }, []);

    if (!data) return <div className="text-[#00ff41] p-10 text-center font-mono animate-pulse">Iniciando Oráculo Cuántico...</div>;

    const { projection, omniData } = data;
    const { monthly, weeklyOutlook } = projection;

    const chartConfig = {
        labels: monthly.chartData.map((d: any) => `Día ${d.day}`),
        datasets: [{
            fill: true,
            label: 'Proyección P50 (Valor Esperado)',
            data: monthly.chartData.map((d: any) => d.balance),
            borderColor: '#00ff41',
            backgroundColor: 'rgba(0, 255, 65, 0.1)',
            tension: 0.4
        }]
    };

    return (
        <div className="p-6 flex-1 text-white font-mono overflow-y-auto pb-24">
            <div className="flex justify-between items-center border-b-2 border-[#00ff41] pb-4 mb-8">
                <h1 className="text-3xl font-bold text-[#00ff41] tracking-widest">
                    🔭 ETHERAI FORESIGHT v14.0
                </h1>
                <div className="flex gap-2">
                    <button
                        onClick={handleIgnite}
                        disabled={igniting}
                        className={`flex items-center gap-2 px-6 py-3 rounded-lg font-bold text-lg transition-all ${
                            isTradingActive
                                ? 'bg-red-600/30 hover:bg-red-600/50 border border-red-500 text-red-400'
                                : 'bg-[#00ff41]/20 hover:bg-[#00ff41]/40 border border-[#00ff41] text-[#00ff41]'
                        }`}
                    >
                        {isTradingActive ? (
                            <>
                                <PowerOff className="w-5 h-5" />
                                🛑 APAGAR
                            </>
                        ) : (
                            <>
                                <Power className="w-5 h-5" />
                                🚀 IGNICIÓN
                            </>
                        )}
                    </button>
                    <button onClick={handleReset} className="flex items-center gap-2 px-4 py-2 bg-red-600/20 hover:bg-red-600/30 border border-red-600 rounded-lg text-red-400 text-sm transition-colors">
                        <RotateCcw className="w-4 h-4" />
                        Reset
                    </button>
                    <button onClick={fetchForecast} disabled={loading} className="flex items-center gap-2 px-4 py-2 bg-[#00ff41]/20 hover:bg-[#00ff41]/30 border border-[#00ff41] rounded-lg text-[#00ff41] text-sm transition-colors disabled:opacity-50">
                        <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                    </button>
                    <button 
                        onClick={requestForecastReport}
                        disabled={isSendingReport}
                        className="flex items-center gap-2 px-4 py-2 bg-[#00e5ff]/20 hover:bg-[#00e5ff]/30 border border-[#00e5ff] rounded-lg text-[#00e5ff] text-sm transition-colors disabled:opacity-50 animate-pulse"
                    >
                        <Mail className={`w-4 h-4 ${isSendingReport ? 'animate-spin' : ''}`} />
                        {isSendingReport ? 'ENVIANDO...' : '📧 DOSSIER'}
                    </button>
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
                <div className="bg-[#111] p-6 rounded-xl border border-[#333] shadow-[0_0_15px_rgba(0,255,65,0.1)]">
                    <h3 className="text-gray-400 text-sm mb-2">OBJETIVO 30 DÍAS (P50)</h3>
                    <p className="text-4xl font-bold text-[#00e5ff]">${monthly.p50.toFixed(2)}</p>
                    <p className="text-xs text-gray-500 mt-2">P90 (Optimista): ${monthly.p90.toFixed(2)}</p>
                </div>
                <div className="bg-[#111] p-6 rounded-xl border border-[#333]">
                    <h3 className="text-gray-400 text-sm mb-2">MULTIPLICADOR OMNI</h3>
                    <p className="text-4xl font-bold text-[#ffea00]">{omniData.globalMultiplier.toFixed(2)}x</p>
                    <p className="text-xs text-gray-500 mt-2">Nasdaq: {omniData.nasdaq.toFixed(2)}% | Oil: ${omniData.oil.toFixed(2)}</p>
                </div>
                <div className="bg-[#111] p-6 rounded-xl border border-red-900/30">
                    <h3 className="text-gray-400 text-sm mb-2">RIESGO DE RUINA (&lt; $80)</h3>
                    <p className="text-4xl font-bold text-[#ff3333]">{monthly.ruinProb.toFixed(1)}%</p>
                    <p className="text-xs text-gray-500 mt-2">Basado en 1000 simulaciones Monte Carlo</p>
                </div>
                <div className="bg-[#111] p-6 rounded-xl border border-purple-500/30">
                    <h3 className="text-gray-400 text-sm mb-2">SHARPE RATIO</h3>
                    <p className="text-4xl font-bold text-[#a855f7]">{monthly.sharpeRatio}</p>
                    <p className="text-xs text-gray-500 mt-2">Expected Return: {monthly.expectedReturn}%</p>
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
                <div className="bg-[#111] p-4 rounded-xl border border-[#333]">
                    <h3 className="text-gray-400 text-xs mb-1">EXPECTED TRADES</h3>
                    <p className="text-2xl font-bold text-white">{monthly.expectedTrades}</p>
                </div>
                <div className="bg-[#111] p-4 rounded-xl border border-[#333]">
                    <h3 className="text-gray-400 text-xs mb-1">MAX DRAWDOWN</h3>
                    <p className="text-2xl font-bold text-orange-400">{monthly.maxDrawdown}%</p>
                </div>
                <div className="bg-[#111] p-4 rounded-xl border border-[#333]">
                    <h3 className="text-gray-400 text-xs mb-1">VOLATILIDAD ANUAL</h3>
                    <p className="text-2xl font-bold text-yellow-400">{monthly.volatility}%</p>
                </div>
            </div>

            <div className="bg-[#111] p-6 rounded-xl border border-[#333] mb-8">
                <h3 className="text-[#00ff41] mb-4 font-bold">📈 EQUITY CURVE (30 DÍAS)</h3>
                <div className="h-[300px] w-full">
                    <Line data={chartConfig} options={{ responsive: true, maintainAspectRatio: false }} />
                </div>
            </div>

            <h3 className="text-[#00e5ff] mb-4 font-bold">🗓️ RADAR DE ACTIVIDAD SEMANAL</h3>
            <div className="grid grid-cols-2 md:grid-cols-7 gap-4">
                {weeklyOutlook.map((day: any, i: number) => (
                    <div key={i} className={`p-4 rounded-lg text-center border ${day.probability > 60 ? 'border-[#00ff41] bg-[#00ff41]/10' : 'border-[#333] bg-[#1a1a1a]'}`}>
                        <p className="font-bold mb-2">{day.day}</p>
                        <p className={`text-2xl ${day.probability > 60 ? 'text-[#00ff41]' : 'text-gray-400'}`}>{day.probability}%</p>
                        <p className="text-xs text-gray-500 mt-1">Prob. Trade</p>
                    </div>
                ))}
            </div>
        </div>
    );
}