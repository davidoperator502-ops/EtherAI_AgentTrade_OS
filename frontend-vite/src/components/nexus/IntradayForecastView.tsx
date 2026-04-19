import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { ArrowLeft, Clock, Activity, Target, TrendingUp, TrendingDown, Zap, RefreshCw, Globe, History } from 'lucide-react';
import { Bar } from 'react-chartjs-2';
import { Chart as ChartJS, CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend } from 'chart.js';

ChartJS.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend);

const AUTH_TOKEN = localStorage.getItem('authToken') || localStorage.getItem('token');

const SYMBOLS = [
    { value: 'BTCUSDT', label: 'BTC', name: 'Bitcoin' },
    { value: 'ETHUSDT', label: 'ETH', name: 'Ethereum' },
    { value: 'SOLUSDT', label: 'SOL', name: 'Solana' },
    { value: 'BNBUSDT', label: 'BNB', name: 'Binance Coin' },
    { value: 'XRPUSDT', label: 'XRP', name: 'Ripple' },
    { value: 'ADAUSDT', label: 'ADA', name: 'Cardano' },
    { value: 'DOGEUSDT', label: 'DOGE', name: 'Dogecoin' }
];

const TIMEFRAMES = [
    { value: '1h', label: '1H', desc: '1 Hora' },
    { value: '4h', label: '4H', desc: '4 Horas' },
    { value: '1d', label: '1D', desc: '1 Día' }
];

export default function IntradayForecastView() {
    const navigate = useNavigate();
    const location = useLocation();
    const [data, setData] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [selectedSymbol, setSelectedSymbol] = useState('BTCUSDT');
    const [selectedTimeframe, setSelectedTimeframe] = useState('1h');
    const [lastUpdate, setLastUpdate] = useState<Date | null>(null);

    const fetchData = useCallback(async () => {
        try {
            const BACKEND_URL = 'http://158.180.47.254:3001';
            const res = await fetch(
                `${BACKEND_URL}/api/intelligence/intraday/${selectedSymbol}?timeframe=${selectedTimeframe}`,
                {
                    headers: {
                        'Authorization': `Bearer ${AUTH_TOKEN}`,
                        'Content-Type': 'application/json'
                    }
                }
            );
            const json = await res.json();
            
            if (json.success) {
                setData(json);
                setError(null);
                setLastUpdate(new Date());
            } else {
                setError(json.error || 'Error desconocido');
            }
        } catch (e: any) {
            console.error("Error cargando TRUE SIGHT:", e);
            setError(e.message || 'Error de conexión');
        } finally {
            setLoading(false);
        }
    }, [selectedSymbol, selectedTimeframe]);

    useEffect(() => {
        setLoading(true);
        fetchData();
        
        const interval = setInterval(fetchData, 30000);
        return () => clearInterval(interval);
    }, [fetchData]);

    const handleSymbolChange = (sym: string) => {
        setSelectedSymbol(sym);
        setLoading(true);
        setData(null);
    };

    const handleTimeframeChange = (tf: string) => {
        setSelectedTimeframe(tf);
        setLoading(true);
        setData(null);
    };

    if (loading && !data) return (
        <div className="p-10 text-[#00e5ff] font-mono animate-pulse flex flex-col items-center">
            <RefreshCw className="animate-spin mb-4" size={32} />
            <div>TRUE SIGHT V102.2: Escaneando {SYMBOLS.find(s => s.value === selectedSymbol)?.label} en timeframe {selectedTimeframe.toUpperCase()}...</div>
        </div>
    );

    if (error && !data) return (
        <div className="p-10 text-center">
            <div className="text-red-400 mb-4 flex items-center justify-center gap-2">
                <Zap className="text-red-400" /> {error}
            </div>
            <div className="text-gray-500 text-sm mb-4">El servidor puede estar reiniciando o Binance tiene problemas temporales.</div>
            <button 
                onClick={fetchData}
                className="px-4 py-2 bg-[#00e5ff] text-black rounded font-bold hover:bg-[#00ff41] transition-colors"
            >
                Reintentar
            </button>
            <button onClick={() => navigate(-1)} className="block mx-auto mt-4 text-[#00e5ff] hover:underline">← Volver</button>
        </div>
    );

    const hourlyData = data?.hourlyMap || [];
    const baseProbability = data?.baseProbability || 50;
    const regimeColors: Record<string, string> = {
        BULL: '#00ff41',
        BEAR: '#ff3366',
        LATERAL: '#ffea00',
        SCANNING: '#888'
    };

    const currentSym = SYMBOLS.find(s => s.value === selectedSymbol);

    const chartConfig = {
        labels: hourlyData.map((h: any) => h.time),
        datasets: [{
            label: 'Volatilidad (%)',
            data: hourlyData.map((h: any) => h.volatilityPct),
            backgroundColor: hourlyData.map((h: any) => 
                h.volatilityPct > 3 ? '#ff3366' : h.volatilityPct > 2 ? '#ffea00' : h.volatilityPct > 1 ? '#00e5ff' : '#00ff41'
            ),
            borderRadius: 4
        }]
    };

    const chartOptions = {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
            y: { 
                grid: { color: '#222' }, 
                ticks: { color: '#888' }, 
                title: { display: true, text: 'Volatilidad %', color: '#666' }
            },
            x: { grid: { display: false }, ticks: { color: '#888', maxRotation: 45, minRotation: 45 } }
        },
        plugins: { legend: { display: false } }
    };

    const currentHour = data?.currentHour || {};
    const priceChange = data?.priceChange || 0;

    return (
        <div className="p-6 flex-1 text-white font-mono overflow-y-auto">
            <button onClick={() => navigate(-1)} className="flex items-center gap-2 text-[#00ff41] hover:text-[#00e5ff] mb-4 transition-colors">
                <ArrowLeft size={20}/> VOLVER AL RADAR TÁCTICO
            </button>

            <div className="flex flex-col md:flex-row items-start md:items-center gap-4 border-b-2 border-[#333] pb-4 mb-6">
                <div className="flex items-center gap-3">
                    <Zap size={32} className="text-[#00e5ff]" />
                    <h1 className="text-3xl font-bold tracking-widest text-white">
                        TRUE SIGHT <span className="text-[#00e5ff]">V102.2</span>
                    </h1>
                </div>
                
                <div className="flex flex-wrap items-center gap-3 md:ml-auto">
                    <div className="flex items-center gap-2 bg-[#111] p-2 rounded border border-[#333]">
                        <Globe size={16} className="text-[#00e5ff]" />
                        <select 
                            value={selectedSymbol} 
                            onChange={(e) => handleSymbolChange(e.target.value)}
                            className="bg-transparent text-white font-bold focus:outline-none cursor-pointer"
                        >
                            {SYMBOLS.map(s => (
                                <option key={s.value} value={s.value} className="bg-[#111]">
                                    {s.label} - {s.name}
                                </option>
                            ))}
                        </select>
                    </div>
                    
                    <div className="flex items-center gap-1 bg-[#111] p-1 rounded border border-[#333]">
                        {TIMEFRAMES.map(tf => (
                            <button
                                key={tf.value}
                                onClick={() => handleTimeframeChange(tf.value)}
                                className={`px-3 py-1 rounded text-sm font-bold transition-colors ${
                                    selectedTimeframe === tf.value 
                                    ? 'bg-[#00e5ff] text-black' 
                                    : 'text-gray-400 hover:text-white hover:bg-[#222]'
                                }`}
                            >
                                {tf.label}
                            </button>
                        ))}
                    </div>
                    
                    <button 
                        onClick={fetchData}
                        className="flex items-center gap-1 px-3 py-2 bg-[#222] rounded border border-[#333] hover:border-[#00e5ff] transition-colors"
                    >
                        <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                        <span className="text-xs text-gray-400">Actualizar</span>
                    </button>
                </div>
            </div>

            <div className="flex justify-between items-center mb-4 text-xs text-gray-500">
                <span>⏱️ Auto-refresh: 30s</span>
                {lastUpdate && <span>Última actualización: {lastUpdate.toLocaleTimeString()}</span>}
            </div>

            <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
                <div className="bg-[#111] p-4 rounded border border-[#222] border-t-2 border-t-[#00ff41]">
                    <div className="text-gray-500 text-xs mb-1">PROBABILIDAD BASE</div>
                    <div className="text-2xl font-bold text-[#00ff41]">{baseProbability}%</div>
                </div>
                <div className="bg-[#111] p-4 rounded border border-[#222] border-t-2 border-t-[#ffea00]">
                    <div className="text-gray-500 text-xs mb-1">RÉGIMEN ACTUAL</div>
                    <div className="text-2xl font-bold" style={{ color: regimeColors[data?.regime] || '#fff' }}>
                        {data?.regime || 'SCANNING'}
                    </div>
                </div>
                <div className="bg-[#111] p-4 rounded border border-[#222] border-t-2 border-t-[#00e5ff]">
                    <div className="text-gray-500 text-xs mb-1">ML CONFIDENCE</div>
                    <div className="text-2xl font-bold text-[#00e5ff]">{data?.mlConfidence || 0}%</div>
                </div>
                <div className="bg-[#111] p-4 rounded border border-[#222] border-t-2 border-t-[#ff3366]">
                    <div className="text-gray-500 text-xs mb-1">SESIÓN ACTUAL</div>
                    <div className="text-lg font-bold text-white">{currentHour.session || 'CARGANDO...'}</div>
                </div>
                <div className="bg-[#111] p-4 rounded border border-[#222] border-t-2 border-t-[#888]">
                    <div className="text-gray-500 text-xs mb-1">RIESGO</div>
                    <div className={`text-2xl font-bold ${
                        currentHour.risk === 'ALTO' ? 'text-[#ff3366]' : 
                        currentHour.risk === 'MEDIO' ? 'text-[#ffea00]' : 'text-[#00ff41]'
                    }`}>
                        {currentHour.risk || 'N/A'}
                    </div>
                </div>
            </div>

            <div className="bg-[#111] p-4 rounded border border-[#333] mb-6 flex flex-wrap justify-between items-center">
                <div className="flex items-center gap-4">
                    <div className="text-right">
                        <div className="text-3xl font-bold text-white">{currentSym?.label}/{currentSym?.value.replace('USDT', '')}</div>
                        <div className="text-xs text-gray-500">{currentSym?.name}</div>
                    </div>
                </div>
                <div className="text-right">
                    <div className="text-3xl font-bold text-white">${data?.currentPrice?.toLocaleString()}</div>
                    <div className={`text-lg font-bold ${priceChange >= 0 ? 'text-[#00ff41]' : 'text-[#ff3366]'}`}>
                        {priceChange >= 0 ? '↑' : '↓'} {Math.abs(priceChange).toFixed(2)}%
                    </div>
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
                <div className="bg-[#111] p-6 rounded-lg border border-[#333] shadow-lg">
                    <h3 className="text-[#00e5ff] font-bold mb-4 flex items-center gap-2">
                        <Activity size={18}/> VOLATILIDAD REAL ({selectedTimeframe.toUpperCase()})
                    </h3>
                    <div className="h-[200px] w-full"><Bar data={chartConfig} options={chartOptions} /></div>
                </div>
                <div className="bg-[#111] p-6 rounded-lg border border-[#333] shadow-lg">
                    <h3 className="text-[#ffea00] font-bold mb-4 flex items-center gap-2"><Target size={18}/> ANÁLISIS ACTUAL</h3>
                    <div className="space-y-3">
                        <div className="flex justify-between items-center border-b border-[#222] pb-2">
                            <span className="text-gray-400">Direction</span>
                            <span className={`font-bold ${
                                currentHour.direction === 'LONG' ? 'text-[#00ff41]' : 
                                currentHour.direction === 'SHORT' ? 'text-[#ff3366]' : 'text-gray-400'
                            }`}>
                                {currentHour.direction === 'LONG' && <><TrendingUp className="inline mr-1"/>LONG</>}
                                {currentHour.direction === 'SHORT' && <><TrendingDown className="inline mr-1"/>SHORT</>}
                                {currentHour.direction === 'NEUTRAL' && '→ NEUTRAL'}
                            </span>
                        </div>
                        <div className="flex justify-between items-center border-b border-[#222] pb-2">
                            <span className="text-gray-400">Volatilidad</span>
                            <span className="text-[#00e5ff] font-bold">{currentHour.volatility?.toFixed(2) || 0}%</span>
                        </div>
                        <div className="flex justify-between items-center border-b border-[#222] pb-2">
                            <span className="text-gray-400">Momentum</span>
                            <span className={`font-bold ${
                                currentHour.momentum > 0 ? 'text-[#00ff41]' : 
                                currentHour.momentum < 0 ? 'text-[#ff3366]' : 'text-gray-400'
                            }`}>
                                {currentHour.momentum?.toFixed(2) || 0}%
                            </span>
                        </div>
                        <div className="mt-4 p-3 bg-[#0a0a0a] rounded border border-[#333]">
                            <div className="text-gray-500 text-xs mb-2">DIRECTRIZ TÁCTICA</div>
                            <div className="text-white text-sm italic">"{currentHour.advice || 'Analizando...'}"</div>
                        </div>
                    </div>
                </div>
            </div>

            {data?.regimeHistory && data.regimeHistory.length > 0 && (
                <div className="bg-[#111] p-4 rounded-lg border border-[#333] mb-6">
                    <h3 className="text-[#ffea00] font-bold mb-3 flex items-center gap-2">
                        <History size={18}/> HISTORIAL DE CAMBIOS DE RÉGIMEN
                    </h3>
                    <div className="flex flex-wrap gap-2">
                        {data.regimeHistory.slice(0, 5).map((change: any, idx: number) => (
                            <div key={idx} className="flex items-center gap-2 bg-[#0a0a0a] px-3 py-2 rounded border border-[#222]">
                                <span className="text-gray-400 text-xs">{change.from || 'N/A'}</span>
                                <span className="text-[#00e5ff]">→</span>
                                <span className="text-white font-bold text-sm" style={{ color: regimeColors[change.to] || '#fff' }}>
                                    {change.to}
                                </span>
                                <span className="text-gray-500 text-xs">({change.timeAgo || 'ahora'})</span>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            <h3 className="text-[#00ff41] font-bold mb-4 flex items-center gap-2">
                <Clock size={18}/> DIRECTRICES POR {selectedTimeframe === '1d' ? 'DÍA' : 'HORA'} (REAL-TIME)
            </h3>
            <div className="space-y-3">
                {hourlyData.map((hour: any, idx: number) => {
                    const isHighVol = hour.volatilityPct > 2;
                    const isCurrentHour = idx === 0;
                    return (
                        <div key={idx} className={`p-4 rounded border ${
                            isCurrentHour ? 'border-[#00e5ff] bg-[#00e5ff]/10' : 
                            isHighVol ? 'border-[#ff3366]/50 bg-[#ff3366]/5' : 'border-[#222] bg-[#111]'
                        } flex flex-col md:flex-row gap-4 items-start hover:border-[#444] transition-colors`}>
                            <div className="w-24 pt-1 border-r border-[#333] pr-4">
                                <div className="text-[#00e5ff] font-bold text-xl">{hour.time}</div>
                                <div className="text-gray-500 text-xs">{hour.date}</div>
                            </div>
                            <div className="flex-1">
                                <div className="flex items-center gap-2 mb-1 flex-wrap">
                                    <span className="text-white font-bold">{hour.session}</span>
                                    <span className={`text-xs px-2 py-0.5 rounded ${
                                        hour.risk === 'ALTO' ? 'bg-[#ff3366]/20 text-[#ff3366]' : 
                                        hour.risk === 'MEDIO' ? 'bg-[#ffea00]/20 text-[#ffea00]' : 'bg-[#00ff41]/20 text-[#00ff41]'
                                    }`}>
                                        {hour.risk}
                                    </span>
                                    {hour.direction !== 'NEUTRAL' && (
                                        <span className={`text-xs px-2 py-0.5 rounded ${
                                            hour.direction === 'LONG' ? 'bg-[#00ff41]/20 text-[#00ff41]' : 'bg-[#ff3366]/20 text-[#ff3366]'
                                        }`}>
                                            {hour.direction}
                                        </span>
                                    )}
                                </div>
                                <div className="text-gray-400 text-sm"><i>" {hour.advice} "</i></div>
                            </div>
                            <div className="w-28 text-left md:text-right mt-2 md:mt-0">
                                <div className="text-xs text-gray-500 mb-1">VOLATILIDAD</div>
                                <div className={`text-2xl font-bold ${isHighVol ? 'text-[#ff3366]' : 'text-[#00e5ff]'}`}>
                                    {hour.volatilityPct?.toFixed(1) || 0}%
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}