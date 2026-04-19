import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Activity, Globe, Brain, Crosshair, Zap, TrendingUp, TrendingDown, AlertTriangle } from 'lucide-react';

export default function QuantumIntelligenceView() {
    const [intel, setIntel] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const navigate = useNavigate();

    const loadIntelligence = async () => {
        try {
            const BACKEND_URL = 'http://158.180.47.254:3001';
            const res = await fetch(`${BACKEND_URL}/api/macro-forecast`);
            const data = await res.json();
            if (data.success) {
                setIntel(data);
            }
        } catch (e) {
            console.error("Error cargando Inteligencia Cuántica", e);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadIntelligence();
        const interval = setInterval(loadIntelligence, 60000);
        return () => clearInterval(interval);
    }, []);

    if (loading || !intel) return <div className="p-10 text-[#00e5ff] font-mono animate-pulse">Sincronizando con la Red Neuronal V102.1...</div>;

    const { omniData, projection, regime, mlConfidence, regimeReason } = intel;
    
    const regimeColors: Record<string, string> = {
        BULL: '#00ff41',
        BEAR: '#ff3366',
        LATERAL: '#ffea00',
        SCANNING: '#888',
        INSUFFICIENT_DATA: '#666'
    };
    const regimeIcons: Record<string, any> = {
        BULL: TrendingUp,
        BEAR: TrendingDown,
        LATERAL: AlertTriangle,
        SCANNING: Brain,
        INSUFFICIENT_DATA: Brain
    };
    const RegimeIcon = regimeIcons[regime] || Brain;
    const regimeColor = regimeColors[regime] || '#888';

    return (
        <div className="p-6 flex-1 text-white font-mono overflow-y-auto">
            <div className="flex items-center gap-3 border-b-2 border-[#333] pb-4 mb-6">
                <Brain size={32} className="text-[#00e5ff]" />
                <h1 className="text-3xl font-bold text-[#00e5ff] tracking-widest">QUANTUM INTELLIGENCE HUB <span className="text-sm text-[#666]">V102.1</span></h1>
                <div className="ml-auto text-sm text-[#00ff41] flex items-center gap-2 animate-pulse">
                    <div className="w-2 h-2 rounded-full bg-[#00ff41]"></div>
                    LINK ACTIVO
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-5 gap-4 mb-6">
                <div className="bg-[#111] p-4 rounded-lg border-l-4 border-[#ffea00] shadow-lg">
                    <div className="flex items-center gap-2 text-gray-400 text-xs mb-2"><Globe size={14}/> RIESGO GLOBAL OMNI</div>
                    <div className="text-2xl font-bold text-white">{omniData.globalMultiplier.toFixed(2)}x</div>
                </div>
                <div className="bg-[#111] p-4 rounded-lg border-l-4 border-[#00e5ff] shadow-lg">
                    <div className="flex items-center gap-2 text-gray-400 text-xs mb-2"><Activity size={14}/> NASDAQ 100</div>
                    <div className={`text-2xl font-bold ${omniData.nasdaq >= 0 ? 'text-[#00ff41]' : 'text-[#ff3366]'}`}>
                        {omniData.nasdaq >= 0 ? '+' : ''}{omniData.nasdaq.toFixed(2)}%
                    </div>
                </div>
                <div className="bg-[#111] p-4 rounded-lg border-l-4 border-[#ff3333] shadow-lg">
                    <div className="flex items-center gap-2 text-gray-400 text-xs mb-2"><Zap size={14}/> WTI OIL</div>
                    <div className="text-2xl font-bold text-white">${omniData.oil.toFixed(2)}</div>
                </div>
                <div className="bg-[#111] p-4 rounded-lg border-l-4 border-[#00ff41] shadow-lg">
                    <div className="flex items-center gap-2 text-gray-400 text-xs mb-2"><Brain size={14}/> ON-CHAIN SENTIMENT</div>
                    <div className="text-2xl font-bold text-white">{omniData.onchainScore}/100</div>
                </div>
                <div className="bg-[#111] p-4 rounded-lg border-l-4 shadow-lg" style={{ borderColor: regimeColor }}>
                    <div className="flex items-center gap-2 text-gray-400 text-xs mb-2"><RegimeIcon size={14} style={{ color: regimeColor }}/> RÉGIMEN MERCADO</div>
                    <div className="text-2xl font-bold" style={{ color: regimeColor }}>{regime}</div>
                    <div className="text-xs text-gray-500 mt-1">ML: {mlConfidence}%</div>
                </div>
            </div>

            {regimeReason && (
                <div className="bg-[#111] p-3 rounded-lg border border-[#333] mb-6">
                    <div className="text-xs text-gray-500 mb-1">ANÁLISIS DEL ORÁCULO</div>
                    <div className="text-sm text-gray-300">{regimeReason}</div>
                </div>
            )}

            <h2 className="text-xl font-bold text-[#00e5ff] mb-4 flex items-center gap-2"><Crosshair size={20}/> MATRIZ TÁCTICA DE 7 DÍAS</h2>
            
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-8">
                {projection.weeklyOutlook.map((day: any, idx: number) => {
                    const color = day.probability > 65 ? '#00ff41' : (day.probability < 40 ? '#ff3333' : '#ffea00');
                    const borderColor = day.probability > 65 ? 'border-[#00ff41]' : (day.probability < 40 ? 'border-[#ff3333]' : 'border-[#ffea00]');
                    const isToday = day.day === 'Hoy';

                    return (
                        <div 
                            key={idx} 
                            onClick={() => {
                                console.log('[INTEL] Navegando a día:', idx);
                                navigate(`/intelligence/intraday/${idx}`);
                            }}
                            className={`bg-[#111] p-5 rounded-lg border border-[#222] border-l-4 ${borderColor} ${isToday ? 'ring-1 ring-[#00e5ff] bg-[#00e5ff]/5' : ''} cursor-pointer transition-all transform hover:scale-[1.02] hover:bg-[#1a1a1a] shadow-lg`}
                        >
                            <div className="flex justify-between items-center mb-3 border-b border-[#333] pb-2">
                                <span className={`text-lg font-bold ${isToday ? 'text-[#00e5ff]' : 'text-white'}`}>{day.day}</span>
                                <span style={{color}} className="font-bold flex items-center gap-1">
                                    {day.probability}% ACCIÓN <Activity size={14}/>
                                </span>
                            </div>
                            <div className="grid grid-cols-2 gap-2 text-sm mb-3">
                                <div><span className="text-gray-500">Postura:</span> <span className="text-white">{day.posture || 'Neutral'}</span></div>
                                <div><span className="text-gray-500">Volatilidad:</span> <span className="text-white">{day.volatility || 'Media'}</span></div>
                                <div className="col-span-2"><span className="text-gray-500">Activos Foco:</span> <span className="text-[#00e5ff]">{day.targetAssets || 'BTC, ETH'}</span></div>
                            </div>
                            <div className="bg-black p-3 rounded text-xs text-gray-300 border border-[#222]">
                                <span className="text-gray-500 font-bold block mb-1">DIRECTRIZ DEL MOTOR:</span>
                                <i>"{day.advice || 'Esperar confirmación de volumen institucional.'}"</i>
                            </div>
                        </div>
                    );
                })}
            </div>
            
            <div className="bg-[#111] p-6 rounded-lg border border-[#333] flex justify-between items-center">
                <div>
                    <h3 className="text-[#00ff41] font-bold text-lg mb-1">PROYECCIÓN MONTE CARLO (P50)</h3>
                    <p className="text-gray-400 text-sm">Objetivo esperado a 30 días operando bajo la matriz táctica actual.</p>
                </div>
                <div className="text-4xl font-bold text-[#00ff41] tracking-wider">
                    ${projection.monthly.p50.toFixed(2)}
                </div>
            </div>
        </div>
    );
}