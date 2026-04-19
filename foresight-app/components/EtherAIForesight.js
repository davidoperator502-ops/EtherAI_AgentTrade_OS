'use client';

import React, { useState, useEffect, useRef } from 'react';
import { io } from 'socket.io-client';
import { 
  ComposedChart, 
  Line, 
  Area, 
  XAxis, 
  YAxis, 
  Tooltip, 
  ResponsiveContainer,
  CartesianGrid
} from 'recharts';
import { 
  Radar, 
  Eye, 
  TrendingUp, 
  TrendingDown, 
  ArrowRight,
  ShieldAlert,
  Target,
  Volume2,
  VolumeX,
  Zap,
  Activity,
  ServerCrash,
  Clock,
  Brain
} from 'lucide-react';

const GlassCard = ({ children, className = "", isAlert = false }) => (
  <div className={`relative bg-white/[0.02] backdrop-blur-2xl border ${isAlert ? 'border-red-500/50 shadow-[0_0_30px_rgba(239,68,68,0.2)]' : 'border-white/10 shadow-2xl'} rounded-3xl overflow-hidden transition-all duration-500 ${className}`}>
    {isAlert && <div className="absolute inset-0 bg-red-500/5 animate-pulse pointer-events-none"></div>}
    {children}
  </div>
);

const SectionTitle = ({ title, icon: Icon, color = "text-zinc-400" }) => (
  <div className="flex items-center gap-2 mb-4">
    {Icon && <Icon className={`w-4 h-4 ${color}`} />}
    <h2 className="text-xs font-bold uppercase tracking-widest text-zinc-400">
      {title}
    </h2>
  </div>
);

export default function EtherAIForesight({ onToggleMode, onToggleResearch }) {
  const [data, setData] = useState([]);
  const [fleetData, setFleetData] = useState([]);
  const [sitrep, setSitrep] = useState("SITREP TÁCTICO: ESTABLECIENDO ENLACE CON EL LEVIATHAN...");
  const [isVoiceOn, setIsVoiceOn] = useState(false);
  const [isAlertActive, setIsAlertActive] = useState(false);
  const [isConnected, setIsConnected] = useState(false);
  const [mounted, setMounted] = useState(false);
  const isVoiceOnRef = useRef(isVoiceOn);

  useEffect(() => {
    isVoiceOnRef.current = isVoiceOn;
  }, [isVoiceOn]);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;

    const socket = io('http://localhost:3001', {
      reconnectionAttempts: 10,
      reconnectionDelay: 2000,
    });

    socket.on('connect', () => {
      setIsConnected(true);
      setSitrep("ENLACE ESTABLECIDO. Recibiendo telemetría cuántica en tiempo real desde Ghost Node.");
    });

    socket.on('disconnect', () => {
      setIsConnected(false);
      setSitrep("ALERTA CRÍTICA: Se ha perdido la conexión con el servidor de comando.");
    });

    socket.on('radar-update', (payload) => {
      if (!payload || !payload.history) return;

      let chartData = payload.history.map((item) => ({
        time: new Date(item.timestamp || Date.now()).toLocaleTimeString('es-CO', { hour12: false, hour: '2-digit', minute: '2-digit' }),
        real: item.averageConfidence || item.price || 0,
        pastPred: item.previousPrediction || null, 
        future: null,
        range: null
      }));

      const lastItem = payload.history[payload.history.length - 1];
      if (lastItem && lastItem.predictedFuture && Array.isArray(lastItem.predictedFuture)) {
        if (chartData.length > 0) {
           chartData[chartData.length - 1].future = chartData[chartData.length - 1].real;
           chartData[chartData.length - 1].range = [chartData[chartData.length - 1].real, chartData[chartData.length - 1].real];
        }

        const futurePoints = lastItem.predictedFuture.map((val, i) => {
          const futureTime = new Date(new Date(lastItem.timestamp || Date.now()).getTime() + (i + 1) * 60000);
          return {
            time: futureTime.toLocaleTimeString('es-CO', { hour12: false, hour: '2-digit', minute: '2-digit' }),
            real: null,
            pastPred: null,
            future: val,
            range: [val * 0.95, val * 1.05] 
          };
        });

        chartData = [...chartData, ...futurePoints];
      }

      setData(chartData);

      if (payload.recommendation && payload.recommendation.text) {
        const text = payload.recommendation.text;
        setSitrep(text);

        if (text.toLowerCase().includes('alerta') || text.toLowerCase().includes('crítica')) {
          setIsAlertActive(true);
          
          if (isVoiceOnRef.current) {
            const utterance = new SpeechSynthesisUtterance(text);
            utterance.lang = 'es-ES';
            utterance.rate = 1.15;
            utterance.pitch = 0.9;
            window.speechSynthesis.speak(utterance);
          }

          setTimeout(() => setIsAlertActive(false), 15000);
        }
      }

      if (payload.history.length > 0) {
        const latestAssets = payload.history[payload.history.length - 1].assets;
        if (latestAssets) {
          setFleetData(latestAssets);
        }
      }
    });

    return () => {
      socket.disconnect();
    };
  }, [mounted]);

  const toggleVoice = () => {
    setIsVoiceOn(!isVoiceOn);
    if (!isVoiceOn) {
      const initVoice = new SpeechSynthesisUtterance("Enlace de voz táctica activado. Esperando directrices del Leviathan.");
      initVoice.lang = 'es-ES';
      initVoice.rate = 1.2;
      window.speechSynthesis.speak(initVoice);
    } else {
      window.speechSynthesis.cancel();
    }
  };

  if (!mounted) return null;

  return (
    <div className="min-h-screen bg-[#000000] text-zinc-100 p-4 md:p-8 font-sans selection:bg-cyan-500/30 overflow-x-hidden">
      
      <div className="fixed top-0 left-1/2 -translate-x-1/2 w-[800px] h-[400px] bg-cyan-900/10 blur-[120px] rounded-full pointer-events-none transition-all duration-1000"></div>
      {!isConnected && <div className="fixed top-0 left-1/2 -translate-x-1/2 w-[800px] h-[400px] bg-zinc-900/30 blur-[150px] rounded-full pointer-events-none transition-all duration-1000"></div>}
      {isAlertActive && <div className="fixed top-0 left-1/2 -translate-x-1/2 w-[800px] h-[400px] bg-red-900/20 blur-[150px] rounded-full pointer-events-none transition-all duration-1000"></div>}

      <div className="max-w-[1600px] mx-auto space-y-6 relative z-10">
        
        <header className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6 mb-8 border-b border-white/5 pb-6">
          <div className="flex items-center gap-4">
            <div className={`p-3 rounded-2xl border transition-colors duration-500 ${!isConnected ? 'bg-zinc-800/50 border-zinc-700' : isAlertActive ? 'bg-red-500/20 border-red-500/50' : 'bg-cyan-500/10 border-cyan-500/20'}`}>
              <Radar className={`w-8 h-8 ${!isConnected ? 'text-zinc-500' : isAlertActive ? 'text-red-500 animate-pulse' : 'text-cyan-500'}`} style={{ animation: isConnected && !isAlertActive ? 'spin 4s linear infinite' : 'none' }} />
            </div>
            <div>
              <h1 className="text-2xl md:text-3xl font-black tracking-tighter text-white">
                ETHERAI <span className="text-zinc-600 font-light">FORESIGHT</span>
              </h1>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-xs text-zinc-500 tracking-[0.2em] uppercase font-semibold">
                  Live Holographic Uplink
                </span>
                <span className="text-[10px] bg-white/10 px-1.5 py-0.5 rounded text-zinc-400 font-mono">v129.0</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {onToggleResearch && (
              <button 
                onClick={onToggleResearch}
                className="flex items-center gap-2 px-4 py-2 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/20 hover:border-cyan-500/40 rounded-full transition-all group"
              >
                <Brain className="w-4 h-4 text-cyan-400 group-hover:scale-110 transition-transform" />
                <span className="text-xs font-mono tracking-wider text-cyan-300">DEEP RESEARCH</span>
              </button>
            )}

            <button 
              onClick={onToggleMode}
              className="flex items-center gap-2 px-4 py-2 bg-purple-500/10 hover:bg-purple-500/20 border border-purple-500/20 hover:border-purple-500/40 rounded-full transition-all group"
            >
              <Clock className="w-4 h-4 text-purple-400 group-hover:scale-110 transition-transform" />
              <span className="text-xs font-mono tracking-wider text-purple-300">ARCHIVE</span>
            </button>

            <button 
              onClick={toggleVoice}
              className={`flex items-center gap-2 px-4 py-2 rounded-full border transition-all ${isVoiceOn ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-400' : 'bg-white/5 border-white/10 text-zinc-500 hover:text-white'}`}
            >
              {isVoiceOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              <span className="text-xs font-mono tracking-wider">{isVoiceOn ? 'VOZ: ACTIVA' : 'VOZ: SILENCIADA'}</span>
            </button>

            <button className="flex items-center gap-2 px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/10 hover:border-white/20 rounded-full transition-all group">
              <Zap className="w-4 h-4 text-amber-400 group-hover:scale-110 transition-transform" />
              <span className="text-xs font-mono tracking-wider text-zinc-300">OMNI-AUDIT</span>
            </button>

            <div className={`flex items-center gap-2 px-4 py-2 border rounded-full backdrop-blur-md transition-colors ${isConnected ? 'bg-emerald-500/10 border-emerald-500/20' : 'bg-red-500/10 border-red-500/20'}`}>
              <span className="relative flex h-2.5 w-2.5">
                {isConnected && <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${isAlertActive ? 'bg-red-400' : 'bg-emerald-400'}`}></span>}
                <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${!isConnected ? 'bg-red-500' : isAlertActive ? 'bg-red-500' : 'bg-emerald-500'}`}></span>
              </span>
              <span className={`text-xs font-mono tracking-wider ${!isConnected ? 'text-red-400/90' : isAlertActive ? 'text-red-400/90' : 'text-emerald-400/90'}`}>
                {isConnected ? 'LIVE • GHOST NODE' : 'OFFLINE • RECONNECTING'}
              </span>
            </div>
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">

          <GlassCard className="lg:col-span-12 p-6 md:p-8" isAlert={isAlertActive}>
            <div className="flex flex-col md:flex-row gap-6 items-start md:items-center">
              <div className={`p-4 rounded-full border ${!isConnected ? 'bg-zinc-800/50 border-zinc-700 text-zinc-500' : isAlertActive ? 'bg-red-500/10 border-red-500/30 text-red-400' : 'bg-cyan-500/10 border-cyan-500/30 text-cyan-400'}`}>
                {!isConnected ? <ServerCrash className="w-6 h-6" /> : isAlertActive ? <ShieldAlert className="w-6 h-6 animate-pulse" /> : <Eye className="w-6 h-6" />}
              </div>
              <div className="flex-1">
                <SectionTitle title="Análisis Macro • Red Neuronal Activa" color={!isConnected ? "text-zinc-500" : isAlertActive ? "text-red-500" : "text-cyan-500"} />
                <p className={`text-lg md:text-xl font-light leading-relaxed transition-colors duration-500 ${!isConnected ? 'text-zinc-500 italic' : isAlertActive ? 'text-red-200 font-medium' : 'text-zinc-300'}`}>
                  {sitrep}
                </p>
              </div>
            </div>
          </GlassCard>

          <GlassCard className="col-span-1 lg:col-span-8 p-6 md:p-8 min-h-[450px] flex flex-col group">
            <div className="flex justify-between items-center mb-6">
              <SectionTitle title="Chronos Matrix | Flujo Cuántico del Mercado" icon={Activity} />
              <div className="flex gap-4 text-[10px] md:text-xs font-mono text-zinc-400">
                <div className="flex items-center gap-1.5"><div className="w-2 h-2 rounded-full bg-cyan-500 shadow-[0_0_8px_#06B6D4]"></div> Real</div>
                <div className="flex items-center gap-1.5"><div className="w-2 h-2 rounded-full bg-yellow-500 shadow-[0_0_8px_#EAB308]"></div> Proyección</div>
              </div>
            </div>
            
            <div className="flex-grow w-full h-full -ml-4">
              {data.length === 0 ? (
                <div className="w-full h-full flex flex-col items-center justify-center text-zinc-600 font-mono text-sm space-y-4">
                  <Activity className="w-8 h-8 animate-pulse text-zinc-700" />
                  <p>ESPERANDO PAQUETES DE TELEMETRÍA...</p>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={350}>
                  <ComposedChart data={data} margin={{ top: 20, right: 0, bottom: 0, left: 0 }}>
                    <defs>
                      <linearGradient id="colorYellow" x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0%" stopColor="#EAB308" stopOpacity={0.4}/>
                        <stop offset="100%" stopColor="#EAB308" stopOpacity={0.05}/>
                      </linearGradient>
                      <linearGradient id="colorRedAlert" x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0%" stopColor="#EF4444" stopOpacity={0.5}/>
                        <stop offset="100%" stopColor="#EF4444" stopOpacity={0.1}/>
                      </linearGradient>
                    </defs>
                    
                    <CartesianGrid stroke="#ffffff" strokeOpacity={0.03} vertical={false} strokeDasharray="3 3" />
                    
                    <XAxis 
                      dataKey="time" 
                      stroke="#52525b" 
                      tick={{fill: '#52525b', fontSize: 11, fontFamily: 'monospace'}} 
                      axisLine={false} 
                      tickLine={false}
                      dy={10}
                      minTickGap={30}
                    />
                    <YAxis 
                      domain={['auto', 'auto']} 
                      hide={true} 
                    />
                    
                    <Tooltip 
                      contentStyle={{ 
                        backgroundColor: 'rgba(9, 9, 11, 0.9)', 
                        backdropFilter: 'blur(16px)',
                        borderColor: 'rgba(255,255,255,0.05)', 
                        borderRadius: '12px',
                        color: '#fff',
                        boxShadow: '0 0 40px rgba(0, 0, 0, 0.8)'
                      }}
                      itemStyle={{ fontFamily: 'monospace', fontSize: '14px' }}
                      labelStyle={{ color: '#71717a', marginBottom: '8px', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '1px' }}
                      animationDuration={200}
                    />

                    <Area 
                      type="monotone" 
                      dataKey="range" 
                      stroke="none" 
                      fill={isAlertActive ? "url(#colorRedAlert)" : "url(#colorYellow)"} 
                      name="Banda de Incertidumbre"
                      isAnimationActive={false}
                    />

                    <Line 
                      type="monotone" 
                      dataKey="future" 
                      stroke={isAlertActive ? "#EF4444" : "#EAB308"} 
                      strokeDasharray="4 4" 
                      dot={false} 
                      strokeWidth={2} 
                      name="Proyección Central"
                      isAnimationActive={false}
                    />

                    <Line 
                      type="monotone" 
                      dataKey="real" 
                      stroke="#06B6D4" 
                      dot={false} 
                      activeDot={{ r: 6, fill: '#09090B', stroke: '#06B6D4', strokeWidth: 2 }}
                      strokeWidth={3} 
                      name="Confianza Promedio"
                      isAnimationActive={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              )}
            </div>
          </GlassCard>

          <div className="col-span-1 lg:col-span-4 flex flex-col gap-4">
            <GlassCard className="p-6 flex-1 flex flex-col justify-center relative group">
              <div className="absolute inset-0 bg-gradient-to-br from-cyan-500/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500"></div>
              <h3 className="text-xs font-bold tracking-[0.2em] text-zinc-500 mb-1 uppercase">Precog Average</h3>
              <div className="flex items-baseline gap-2 mt-2">
                <span className="text-4xl md:text-5xl font-mono text-cyan-400 tracking-tighter">
                  {data.length > 0 && data[data.length - 1].real ? data[data.length - 1].real.toFixed(1) : '--'}
                </span>
                <span className="text-xl text-cyan-500/50">lvl</span>
              </div>
              <div className="text-[10px] text-zinc-500 mt-2 uppercase tracking-widest">Confianza Global del Modelo</div>
            </GlassCard>

            <GlassCard className="p-6 flex-1 flex flex-col justify-center relative group">
              <div className="absolute inset-0 bg-gradient-to-br from-emerald-500/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500"></div>
              <h3 className="text-xs font-bold tracking-[0.2em] text-zinc-500 mb-1 uppercase">Fase de Red</h3>
              <div className="flex items-center gap-4 mt-2">
                <div className={`p-3 rounded-xl border ${isConnected ? 'bg-emerald-500/10 border-emerald-500/20' : 'bg-zinc-800 border-zinc-700'}`}>
                  {isConnected ? <Activity className="w-6 h-6 text-emerald-400 animate-pulse" /> : <ServerCrash className="w-6 h-6 text-zinc-500" />}
                </div>
                <div>
                  <div className={`text-2xl font-mono tracking-tighter ${isConnected ? 'text-emerald-400' : 'text-zinc-500'}`}>
                    {isConnected ? 'ONLINE' : 'STANDBY'}
                  </div>
                  <div className={`text-xs font-bold mt-1 tracking-widest ${isConnected ? 'text-emerald-500/80' : 'text-zinc-600'}`}>
                    CONEXIÓN ESTABLE
                  </div>
                </div>
              </div>
            </GlassCard>

            <GlassCard className={`p-6 flex-1 flex flex-col justify-center relative group ${isAlertActive ? 'border-red-500/30 bg-red-500/5' : ''}`}>
              <div className={`absolute inset-0 bg-gradient-to-br from-red-500/5 to-transparent transition-opacity duration-500 ${isAlertActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}></div>
              <h3 className={`text-xs font-bold tracking-[0.2em] mb-1 uppercase flex items-center gap-2 ${isAlertActive ? 'text-red-400' : 'text-zinc-500'}`}>
                {isAlertActive ? <ShieldAlert className="w-3 h-3 animate-pulse" /> : null}
                Volatilidad General
              </h3>
              <div className="flex items-baseline gap-2 mt-2">
                <span className={`text-3xl font-black tracking-tight ${isAlertActive ? 'text-red-500 animate-pulse' : !isConnected ? 'text-zinc-600' : 'text-amber-500'}`}>
                  {!isConnected ? 'N/A' : isAlertActive ? 'CRÍTICA' : 'NOMINAL'}
                </span>
              </div>
            </GlassCard>
          </div>

          <div className="col-span-1 lg:col-span-12">
            <SectionTitle title="The Fleet • Escuadrón Táctico Desplegado (Lectura Real)" icon={Target} />
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {fleetData.length === 0 ? (
                 <div className="col-span-2 md:col-span-4 p-8 text-center text-zinc-600 border border-white/5 border-dashed rounded-3xl">
                   <p className="font-mono text-xs tracking-widest">ESPERANDO DESPLIEGUE DE LA FLOTA...</p>
                 </div>
              ) : (
                fleetData.map((asset, index) => {
                  const conf = asset.mlConfidence || asset.confidence || 50;
                  const price = asset.price ? Number(asset.price).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0.00';
                  
                  let dir = 'lateral';
                  let colorClass = 'text-amber-400';
                  let bgClass = 'bg-amber-500';
                  let IconComponent = ArrowRight;
                  let alertActive = false;

                  if (conf > 60) {
                    dir = 'up';
                    colorClass = 'text-emerald-400';
                    bgClass = 'bg-emerald-500';
                    IconComponent = TrendingUp;
                  } else if (conf < 40) {
                    dir = 'down';
                    colorClass = 'text-red-400';
                    bgClass = 'bg-red-500';
                    IconComponent = TrendingDown;
                    if (conf < 25) alertActive = true;
                  }

                  if (conf > 85) alertActive = true;

                  return (
                    <GlassCard key={asset.symbol || index} className={`p-5 hover:bg-white/[0.04] transition-all cursor-default group ${alertActive ? 'border-red-500/30' : ''}`}>
                      <div className="flex justify-between items-start mb-6">
                        <div>
                          <h4 className="font-mono font-bold text-white text-xl flex items-center gap-2">
                            {asset.symbol || 'UNK'}
                            {alertActive && <Zap className={`w-3 h-3 ${colorClass} animate-pulse`} />}
                          </h4>
                          <span className="text-xs text-zinc-500 font-light tracking-wide">Live Data</span>
                        </div>
                        <IconComponent className={`w-5 h-5 ${colorClass}`} />
                      </div>
                      
                      <div className="mb-5">
                        <div className="text-2xl font-mono text-zinc-200 tracking-tight">${price}</div>
                      </div>

                      <div className="flex justify-between items-end pt-4 border-t border-white/5 relative">
                        <div className="flex flex-col">
                          <span className="text-[9px] text-zinc-500 uppercase tracking-[0.1em] mb-1">Confianza AI</span>
                          <span className={`text-sm font-mono ${colorClass}`}>{Number(conf).toFixed(1)}%</span>
                        </div>
                        
                        <div className="w-16 h-1 bg-white/10 rounded-full overflow-hidden absolute bottom-0 right-0">
                           <div className={`h-full ${bgClass}`} style={{ width: `${conf}%` }}></div>
                        </div>
                      </div>
                    </GlassCard>
                  );
                })
              )}
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}
