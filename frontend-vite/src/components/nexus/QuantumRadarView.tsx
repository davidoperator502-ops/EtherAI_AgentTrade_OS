import React, { useState, useEffect, useRef } from 'react';
import { Line } from 'react-chartjs-2';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler
} from 'chart.js';
import { Radar, Activity, Volume2, VolumeX, AlertTriangle, Globe, Cpu, Loader2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import io from 'socket.io-client';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Title, Tooltip, Legend, Filler);

interface RadarSnapshot {
  timestamp: number;
  assets: Array<{ symbol: string; mlConfidence: number }>;
  averageConfidence: number;
  predictedFuture: number[];
}

export default function QuantumRadarView() {
  const navigate = useNavigate();
  const [history, setHistory] = useState<RadarSnapshot[]>([]);
  const [recommendation, setRecommendation] = useState<string>('NEUTRAL');
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const lastAlertRef = useRef<string>('');
  const chartRef = useRef<any>(null);

  useEffect(() => {
    const socket = io('', {
      reconnection: true,
      reconnectionAttempts: 3
    });
    
    socket.on('radar-update', (data: { history: RadarSnapshot[]; recommendation: string }) => {
      setHistory(data.history);
      setRecommendation(data.recommendation);
      
      if (voiceEnabled && data.recommendation === 'CRITICAL' && data.recommendation !== lastAlertRef.current) {
        lastAlertRef.current = data.recommendation;
        const text = 'Alerta Crítica. Momentum de confianza en ascenso. Activos mostrando tendencia positiva.';
        if (window.speechSynthesis) {
          window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
        }
      }
    });

    socket.on('connect', () => console.log('[RADAR] Socket connected'));
    socket.on('disconnect', () => console.log('[RADAR] Socket disconnected'));

    return () => {
      socket.off('radar-update');
      socket.off('connect');
      socket.off('disconnect');
      socket.disconnect();
    };
  }, [voiceEnabled]);

  const historicalData = history.slice(0, 30).reverse();
  const labels = historicalData.map((h) => new Date(h.timestamp).toLocaleTimeString('es-CO', { hour12: false, hour: '2-digit', minute: '2-digit' }));
  const averageData = historicalData.map((h) => h.averageConfidence);
  
  const lastSnap = history[0];
  const predictions = lastSnap?.predictedFuture || [50, 50];
  const futureLabels = [...labels, 'T+1', 'T+2'];
  const futureData = [...averageData, predictions[0], predictions[1]];

  const isCalibrating = history.length < 2;

  const chartData = {
    labels: futureLabels,
    datasets: [
      {
        label: 'Confidence Promedio',
        data: futureData,
        borderColor: '#06B6D4',
        backgroundColor: (context: any) => {
          const ctx = context.chart.ctx;
          const gradient = ctx.createLinearGradient(0, 0, 0, 300);
          gradient.addColorStop(0, 'rgba(6, 182, 212, 0.25)');
          gradient.addColorStop(1, 'rgba(6, 182, 212, 0)');
          return gradient;
        },
        fill: true,
        tension: 0.4,
        pointRadius: 4,
        pointBackgroundColor: '#06B6D4',
        pointBorderColor: '#09090B',
        pointBorderWidth: 2,
      },
      {
        label: 'Predicción Holt (T+1, T+2)',
        data: [...Array(labels.length).fill(null), predictions[0], predictions[1]],
        borderColor: '#EAB308',
        borderDash: [5, 5],
        tension: 0.4,
        pointRadius: 5,
        pointBackgroundColor: '#EAB308',
        pointBorderColor: '#09090B',
        pointBorderWidth: 2,
      },
      {
        label: 'Umbral Crítico (70)',
        data: Array(futureLabels.length).fill(70),
        borderColor: '#EF4444',
        borderDash: [8, 4],
        borderWidth: 2,
        pointRadius: 0,
        fill: false,
      }
    ]
  };

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        labels: { 
          color: '#71717A', 
          font: { size: 11, family: 'Inter, system-ui, sans-serif' },
          usePointStyle: true,
          pointStyle: 'circle'
        }
      },
      title: {
        display: true,
        text: 'HOLO-RADAR PRECOGNITION V123.0',
        color: '#E4E4E7',
        font: { size: 14, weight: 'bold' as const, family: 'Inter, system-ui, sans-serif' },
        padding: { bottom: 20 }
      }
    },
    scales: {
      y: {
        min: 0,
        max: 100,
        grid: { color: 'rgba(255, 255, 255, 0.03)' },
        ticks: { 
          color: '#52525B',
          font: { size: 10, family: 'JetBrains Mono, monospace' },
          stepSize: 20
        },
        border: { display: false }
      },
      x: {
        grid: { display: false },
        ticks: { 
          color: '#52525B',
          font: { size: 10, family: 'JetBrains Mono, monospace' },
          maxRotation: 45
        },
        border: { display: false }
      }
    }
  };

  const recConfig: Record<string, { bg: string; border: string; text: string; icon: string }> = {
    CRITICAL: { bg: 'bg-red-500/10', border: 'border-red-500/30', text: 'text-red-400', icon: 'text-red-500' },
    BULL: { bg: 'bg-emerald-500/10', border: 'border-emerald-500/30', text: 'text-emerald-400', icon: 'text-emerald-400' },
    BEAR: { bg: 'bg-rose-500/10', border: 'border-rose-500/30', text: 'text-rose-400', icon: 'text-rose-500' },
    NEUTRAL: { bg: 'bg-zinc-500/10', border: 'border-zinc-500/30', text: 'text-zinc-400', icon: 'text-zinc-500' }
  };

  const recLabels: Record<string, string> = {
    CRITICAL: '🔥 CRÍTICO - Momentum Alcista',
    BULL: '🟢 BULL - Tendencia Positiva',
    BEAR: '🔴 BEAR - Tendencia Negativa',
    NEUTRAL: '⚪ NEUTRAL - Sin Dirección Clara'
  };

  const getConfidenceColor = (conf: number) => {
    if (conf < 40) return 'text-zinc-500';
    if (conf < 65) return 'text-cyan-400';
    return 'text-orange-400';
  };

  const getConfidenceBarColor = (conf: number) => {
    if (conf < 40) return 'bg-zinc-600';
    if (conf < 65) return 'bg-cyan-500';
    return 'bg-orange-500';
  };

  const getConfidenceBg = (conf: number) => {
    if (conf < 40) return 'from-zinc-900/50 to-zinc-800/30';
    if (conf < 65) return 'from-cyan-950/50 to-cyan-900/30';
    return 'from-orange-950/50 to-orange-900/30';
  };

  return (
    <div className="flex-1 text-white p-6 font-sans">
      <div className="flex items-center gap-4 mb-8 pb-6 border-b border-white/5">
        <div className="p-3 bg-cyan-500/10 rounded-2xl border border-cyan-500/20">
          <Radar size={28} className="text-cyan-400" />
        </div>
        <div>
          <h1 className="text-2xl font-semibold text-zinc-100 tracking-tight">
            Holo-Radar <span className="text-zinc-500 font-normal">V123.0</span>
          </h1>
          <p className="text-xs text-zinc-600 mt-1">Operación Pre-Cognition Multi-Asset</p>
        </div>
        <div className="ml-auto flex items-center gap-3">
          <button
            onClick={() => setVoiceEnabled(!voiceEnabled)}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border transition-all duration-300 ${
              voiceEnabled 
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20' 
                : 'bg-zinc-900/50 border-zinc-800 text-zinc-500 hover:bg-zinc-800/50'
            }`}
          >
            {voiceEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
            <span className="text-sm font-medium">{voiceEnabled ? 'Voz ON' : 'Voz OFF'}</span>
          </button>
          <button
            onClick={() => navigate('/audit')}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-cyan-500/30 text-cyan-400 bg-cyan-500/5 hover:bg-cyan-500/10 transition-all duration-300"
          >
            <Globe size={16} />
            <span className="text-sm font-medium">Omni-Audit</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <div className="bg-[#18181B]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-6 shadow-2xl relative overflow-hidden">
            {isCalibrating && (
              <div className="absolute inset-0 bg-[#09090B]/80 backdrop-blur-sm z-10 flex flex-col items-center justify-center rounded-3xl">
                <Loader2 size={48} className="text-cyan-400 animate-spin mb-4" />
                <p className="text-zinc-400 text-sm font-medium">Calibrando Motores Cuánticos</p>
                <p className="text-zinc-600 text-xs mt-2">Esperando datos de la Red Neuronal...</p>
              </div>
            )}
            <div className="h-[380px]">
              <Line ref={chartRef} data={chartData} options={chartOptions} />
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className={`p-5 rounded-3xl border backdrop-blur-xl ${recConfig[recommendation]?.bg || recConfig.NEUTRAL.bg} ${recConfig[recommendation]?.border || recConfig.NEUTRAL.border}`}>
            <div className="flex items-center gap-3 mb-3">
              <AlertTriangle size={20} className={recConfig[recommendation]?.icon || recConfig.NEUTRAL.icon} />
              <span className="text-xs uppercase tracking-wider text-zinc-500 font-medium">Recomendación Táctica</span>
            </div>
            <div className={`text-lg font-semibold ${recConfig[recommendation]?.text || recConfig.NEUTRAL.text}`}>
              {recLabels[recommendation] || recLabels.NEUTRAL}
            </div>
            {lastSnap && (
              <div className="mt-4 pt-4 border-t border-white/5">
                <div className="flex justify-between text-xs">
                  <span className="text-zinc-600">Actual</span>
                  <span className="text-cyan-400 font-mono">{lastSnap.averageConfidence.toFixed(1)}%</span>
                </div>
                <div className="flex justify-between text-xs mt-2">
                  <span className="text-zinc-600">Predicción T+1</span>
                  <span className="text-yellow-400 font-mono">{predictions[0].toFixed(1)}%</span>
                </div>
                <div className="flex justify-between text-xs mt-2">
                  <span className="text-zinc-600">Predicción T+2</span>
                  <span className="text-yellow-400 font-mono">{predictions[1].toFixed(1)}%</span>
                </div>
              </div>
            )}
          </div>

          <div className="bg-[#18181B]/80 backdrop-blur-xl border border-white/5 rounded-3xl p-5 shadow-2xl">
            <div className="flex items-center gap-3 mb-5">
              <Activity size={18} className="text-cyan-400" />
              <span className="text-sm font-semibold text-zinc-200">Escuadrón Activo</span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {lastSnap?.assets?.map((asset: { symbol: string; mlConfidence: number }) => (
                <div key={asset.symbol} className={`bg-gradient-to-br ${getConfidenceBg(asset.mlConfidence)} rounded-2xl p-4 border border-white/5`}>
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-semibold text-zinc-400">{asset.symbol}</span>
                    <Cpu size={12} className="text-zinc-600" />
                  </div>
                  <div className={`text-2xl font-bold font-mono ${getConfidenceColor(asset.mlConfidence)}`}>
                    {asset.mlConfidence.toFixed(0)}
                    <span className="text-xs text-zinc-600 ml-1">%</span>
                  </div>
                  <div className="mt-3 h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                    <div 
                      className={`h-full rounded-full transition-all duration-500 ${getConfidenceBarColor(asset.mlConfidence)}`}
                      style={{ width: `${asset.mlConfidence}%` }}
                    />
                  </div>
                </div>
              ))}
              {(!lastSnap?.assets || lastSnap.assets.length === 0) && (
                <div className="col-span-2 flex flex-col items-center justify-center py-8 text-zinc-600">
                  <Activity size={24} className="mb-2 opacity-50" />
                  <span className="text-sm">Escaneando activos...</span>
                </div>
              )}
            </div>
          </div>

          <div className="bg-[#18181B]/60 backdrop-blur-xl border border-white/5 rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-500">Estado del Sistema</span>
              <span className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                <span className="text-emerald-400">Online</span>
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}