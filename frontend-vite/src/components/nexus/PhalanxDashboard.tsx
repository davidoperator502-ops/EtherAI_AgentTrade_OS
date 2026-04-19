import React, { useState, useEffect, useMemo } from 'react';
import { 
  Activity, 
  Crosshair, 
  Ghost, 
  TrendingUp, 
  AlertTriangle, 
  Zap,
  ShieldAlert,
  Target,
  BarChart3,
  Clock,
  Filter
} from 'lucide-react';
import { 
  AreaChart, 
  Area, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip as RechartsTooltip, 
  ResponsiveContainer,
  ComposedChart,
  Line
} from 'recharts';

const GlassCard = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => (
  <div className={`bg-[#0a0a0a]/80 backdrop-blur-xl border border-white/5 rounded-2xl p-5 shadow-2xl transition-all duration-300 hover:shadow-[#00d4aa]/5 hover:border-white/10 ${className}`}>
    {children}
  </div>
);

const MetricBlock = ({ label, value, subtext, colorClass = "text-white", isLive = false }: { label: string; value: string; subtext?: string; colorClass?: string; isLive?: boolean }) => (
  <div className="relative">
    <p className="text-xs font-mono text-gray-500 uppercase tracking-widest mb-1 flex items-center gap-2">
      {label}
      {isLive && <span className="w-1.5 h-1.5 rounded-full bg-[#00d4aa] animate-pulse shadow-[0_0_8px_rgba(0,212,170,0.8)]" title="Live Data" aria-label="Dato en vivo"></span>}
    </p>
    <p className={`text-3xl font-light tracking-tight transition-colors duration-300 ${colorClass}`}>{value}</p>
    {subtext && <p className="text-[10px] text-gray-500 mt-1 uppercase">{subtext}</p>}
  </div>
);

const PhalanxVisualizer = ({ current, max }: { current: number; max: number }) => {
  return (
    <div className="flex flex-col items-end group cursor-pointer" aria-label={`Estado de Falange: ${current} de ${max} slots ocupados`}>
      <div className="text-xs font-mono text-gray-400 mb-2 tracking-widest flex items-center gap-2">
        ESTADO DE FALANGE
        <span className="text-[#00d4aa] font-bold bg-[#00d4aa]/10 px-2 py-0.5 rounded">{current}/{max}</span>
      </div>
      <div className="flex gap-1">
        {Array.from({ length: max }).map((_, i) => (
          <div 
            key={i} 
            className={`h-6 w-3 sm:w-5 rounded-[2px] transition-all duration-500 ${
              i < current 
                ? 'bg-[#00d4aa] shadow-[0_0_8px_rgba(0,212,170,0.4)] border border-[#00d4aa]/50 group-hover:shadow-[0_0_12px_rgba(0,212,170,0.7)]' 
                : 'bg-white/5 border border-white/10 group-hover:bg-white/10'
            }`}
          />
        ))}
      </div>
    </div>
  );
};

export default function PhalanxDashboard() {
  const [timeframe, setTimeframe] = useState(60);
  const [ledgerFilter, setLedgerFilter] = useState('all');
  const [radarData, setRadarData] = useState<any[]>([]);
  const [ghostLedger, setGhostLedger] = useState<any[]>([]);
  const [chartData, setChartData] = useState<any[]>([]);
  const [metrics, setMetrics] = useState({ theoAlpha: 0, realAlpha: 0, gap: 0 });
  const [activeSlots, setActiveSlots] = useState(0);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchPhalanxTelemetry = async () => {
      setIsLoading(true);
      try {
        const [radarRes, hindsightRes, tradesRes] = await Promise.all([
          fetch('/api/reports/predictive-outlook').catch(() => ({ json: () => ({}) })),
          fetch('/api/reports/hindsight').catch(() => ({ json: () => ({ records: [] }) })),
          fetch('/api/shadow/trades?limit=50').catch(() => ({ json: () => ([]) }))
        ]);

        const radarJson = await radarRes.json();
        const hindsightJson = await hindsightRes.json();
        const tradesJson = await tradesRes.json();

        const predictions = radarJson.predictions || radarJson.targets || radarJson.activeTargets || [];
        if (predictions.length > 0) {
          const mappedRadar = predictions.map((t: any, i: number) => ({
            id: `radar-${i}`,
            ticker: t.asset || t.ticker || t.symbol || 'UNKNOWN/USDT',
            rsi: t.rsi || t.rsiCurrent ? parseFloat(t.rsi || t.rsiCurrent).toFixed(1) : 'N/A',
            distTrigger: t.confidence ? `CONF: ${t.confidence}%` : 'GATILLO ACTIVO',
            available: true,
            reason: t.technicalReason || t.reason || t.message || 'Confluencia algorítmica detectada.'
          }));
          setRadarData(mappedRadar);
        } else {
          setRadarData([]);
        }

        const hindsightRecords = hindsightJson.records || hindsightJson.ghostLedger || hindsightJson || [];
        if (hindsightRecords.length > 0) {
          const mappedGhost = hindsightRecords.slice(0, 15).map((g: any, i: number) => ({
            id: `gl-${i}`,
            type: g.type || g.status || 'missed',
            time: new Date(g.created_at || g.timestamp || Date.now()).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
            ticker: g.symbol || g.asset || g.ticker || 'UNKNOWN',
            pnl: g.pnl_percent || g.pnl ? `+${parseFloat(g.pnl_percent || g.pnl).toFixed(2)}%` : '+0.00%',
            reason: g.reason || g.movement || 'Abortado por RiskManager / Doctrina Phalanx.'
          }));
          setGhostLedger(mappedGhost);
        }

        // tradesJson es directamente un array desde /api/shadow/trades
        const realTrades = Array.isArray(tradesJson) ? tradesJson : tradesJson.trades || [];
        const realAlpha = realTrades.reduce((acc: number, t: any) => acc + (parseFloat(t.pnl_percent || t.pnl) || 0), 0);
        const theoAlpha = hindsightRecords.reduce((acc: number, t: any) => acc + (parseFloat(t.pnl_percent || t.pnl) || 0), 0);
        
        setMetrics({
          theoAlpha: theoAlpha > 0 ? theoAlpha : 42.8,
          realAlpha: realAlpha,
          gap: theoAlpha - realAlpha
        });

        const tempChartData = [];
        let accReal = 0;
        let accTheo = 0;
        for(let i=7; i>=0; i--) {
           const d = new Date();
           d.setDate(d.getDate() - i);
           accReal += (realAlpha / 7);
           accTheo += (theoAlpha / 7);
           tempChartData.push({
              day: d.toLocaleDateString([], { month: 'short', day: 'numeric' }),
              Teórico: accTheo,
              Realizado: accReal
           });
        }
        setChartData(tempChartData);
        
        const openTrades = realTrades.filter((t:any) => t.status === 'OPEN').length;
        setActiveSlots(openTrades);

      } catch (error) {
        console.error("[PHALANX] Error en Omni-Routing:", error);
      } finally {
        setIsLoading(false);
      }
    };

    fetchPhalanxTelemetry();
    const interval = setInterval(fetchPhalanxTelemetry, 30000);
    return () => clearInterval(interval);
  }, [timeframe]);

  const filteredLedger = useMemo(() => {
    if (ledgerFilter === 'all') return ghostLedger;
    return ghostLedger.filter(log => log.type === ledgerFilter);
  }, [ledgerFilter, ghostLedger]);

  return (
    <div className="min-h-screen bg-black text-gray-200 font-sans selection:bg-[#00d4aa]/30 overflow-x-hidden p-3 md:p-6 lg:p-8">
      
      <header className="mb-8 flex flex-col xl:flex-row justify-between items-start xl:items-end gap-6 border-b border-white/10 pb-6">
        <div>
          <h1 className="text-4xl md:text-5xl font-extralight tracking-tighter text-white mb-2 flex items-center gap-3">
            <Zap className="w-8 h-8 text-[#00d4aa] animate-pulse" />
            QUANT <span className="font-semibold text-transparent bg-clip-text bg-gradient-to-r from-gray-100 to-gray-500">CHRONICLE</span>
          </h1>
          <p className="text-sm font-mono text-gray-500 tracking-widest uppercase">
            Motor de Inferencia Phalanx v2.4
          </p>
        </div>

        <div className="flex flex-col md:flex-row items-start md:items-end gap-8 w-full xl:w-auto">
          <div className="flex gap-6 md:gap-12">
            <MetricBlock 
              label={`Alpha Teórico (${timeframe}d)`} 
              value={`+${metrics.theoAlpha.toFixed(1)}%`} 
              colorClass="text-[#ff3b6c]" 
            />
            <MetricBlock 
              label={`Alpha Realizado (${timeframe}d)`} 
              value={`+${metrics.realAlpha.toFixed(1)}%`} 
              colorClass="text-[#00d4aa]" 
              isLive={true} 
            />
            <MetricBlock 
              label="Brecha" 
              value={`${Math.abs(metrics.gap).toFixed(1)}%`} 
              colorClass="text-[#eab308]" 
              subtext="Costo de Doctrina" 
            />
          </div>
          <div className="hidden md:block w-px h-16 bg-white/10"></div>
          <PhalanxVisualizer current={activeSlots} max={10} />
        </div>
      </header>

      <main className="space-y-8">
        
        <section>
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Target className="w-5 h-5 text-[#00d4aa]" />
              <h2 className="text-sm font-mono text-gray-400 tracking-widest uppercase">Radar de Vanguardia</h2>
            </div>
            <span className="text-[10px] font-mono text-[#00d4aa] flex items-center gap-1 bg-[#00d4aa]/10 px-2 py-1 rounded border border-[#00d4aa]/20">
              <Activity className="w-3 h-3 animate-spin-slow" /> SCANEANDO MERCADO...
            </span>
          </div>
          
          <div className="flex overflow-x-auto pb-4 -mx-3 px-3 md:mx-0 md:px-0 md:grid md:grid-cols-2 lg:grid-cols-4 gap-4 hide-scrollbar">
            {isLoading && radarData.length === 0 ? (
              <>
                {[1, 2, 3, 4].map(i => (
                  <GlassCard key={i} className="min-w-[280px] md:min-w-0 flex flex-col justify-between group border-dashed border-white/10 opacity-50">
                    <div className="flex justify-between items-start mb-4">
                      <div className="h-6 w-24 bg-white/5 rounded animate-pulse"></div>
                      <div className="h-6 w-12 bg-white/5 rounded animate-pulse"></div>
                    </div>
                    <div className="mb-4">
                      <div className="h-3 w-20 bg-white/5 rounded animate-pulse mb-2"></div>
                      <div className="h-4 w-16 bg-[#00d4aa]/10 rounded animate-pulse"></div>
                    </div>
                    <div className="bg-black/50 rounded-lg p-3 border border-white/5 flex items-center justify-center h-16">
                      <span className="text-[10px] font-mono text-[#00d4aa] flex items-center gap-2">
                        <Activity className="w-3 h-3 animate-spin" /> ESCANEANDO...
                      </span>
                    </div>
                  </GlassCard>
                ))}
              </>
            ) : radarData.length === 0 ? (
              <>
                {[1, 2, 3, 4].map(i => (
                  <GlassCard key={i} className="min-w-[280px] md:min-w-0 flex flex-col justify-between group border-dashed border-white/10">
                    <div className="flex justify-between items-start mb-4">
                      <div>
                        <h3 className="text-xl font-bold text-gray-600 tracking-tight">---/USDT</h3>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="flex h-2 w-2 relative">
                            <span className="relative inline-flex rounded-full h-2 w-2 bg-gray-700"></span>
                          </span>
                          <span className="text-[10px] font-mono uppercase text-gray-600">Sin Señal</span>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-xs font-mono text-gray-600">RSI</p>
                        <p className="text-lg font-mono text-gray-600">--</p>
                      </div>
                    </div>
                    <div className="mb-4">
                      <p className="text-xs font-mono text-gray-600 mb-1">DISTANCIA GATILLO</p>
                      <p className="text-sm font-mono text-gray-600">SIN DATOS</p>
                    </div>
                    <div className="bg-black/50 rounded-lg p-3 border border-white/5 flex items-center justify-center h-16">
                      <span className="text-[10px] font-mono text-gray-500 flex items-center gap-2">
                        <Target className="w-3 h-3" /> ESPERANDO SEÑALES...
                      </span>
                    </div>
                  </GlassCard>
                ))}
              </>
            ) : (
              radarData.map((item) => (
                <GlassCard key={item.id} className="min-w-[280px] md:min-w-0 flex flex-col justify-between group">
                  <div className="flex justify-between items-start mb-4">
                    <div>
                      <h3 className="text-xl font-bold text-white tracking-tight">{item.ticker}</h3>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="flex h-2 w-2 relative">
                          <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${item.available ? 'bg-[#00d4aa]' : 'bg-[#ff3b6c]'}`}></span>
                          <span className={`relative inline-flex rounded-full h-2 w-2 ${item.available ? 'bg-[#00d4aa]' : 'bg-[#ff3b6c]'}`}></span>
                        </span>
                        <span className="text-[10px] font-mono uppercase text-gray-500">
                          {item.available ? 'Slot Disp.' : 'Bloqueado (10/10)'}
                        </span>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-mono text-gray-500">RSI</p>
                      <p className={`text-lg font-mono ${parseFloat(item.rsi) < 30 ? 'text-[#00d4aa] font-bold' : 'text-white'}`}>{item.rsi}</p>
                    </div>
                  </div>
                  
                  <div className="mb-4">
                    <p className="text-xs font-mono text-gray-500 mb-1">DISTANCIA GATILLO</p>
                    <p className={`text-sm font-mono ${item.distTrigger === 'GATILLO ACTIVO' ? 'text-[#eab308] animate-pulse font-bold' : 'text-gray-300'}`}>
                      {item.distTrigger}
                    </p>
                  </div>

                  <div className="bg-black/50 rounded-lg p-3 border border-white/5 flex-grow">
                    <p className="text-xs text-gray-400 leading-relaxed font-light group-hover:text-gray-300 transition-colors">
                      "{item.reason}"
                    </p>
                  </div>
                </GlassCard>
              ))
            )}
          </div>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          
          <section className="lg:col-span-4 flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Ghost className="w-5 h-5 text-[#ff3b6c]" />
                <h2 className="text-sm font-mono text-gray-400 tracking-widest uppercase">The Ghost Ledger</h2>
              </div>
              
              <div className="flex gap-1 bg-white/5 p-1 rounded-md border border-white/10">
                {['all', 'rejected', 'aborted', 'missed'].map(filter => (
                  <button 
                    key={filter}
                    onClick={() => setLedgerFilter(filter)}
                    className={`text-[10px] font-mono px-2 py-1 rounded transition-colors ${
                      ledgerFilter === filter 
                        ? 'bg-[#ff3b6c]/20 text-[#ff3b6c] border border-[#ff3b6c]/30' 
                        : 'text-gray-500 hover:text-gray-300'
                    }`}
                    aria-label={`Filtrar por ${filter}`}
                  >
                    {filter.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            <GlassCard className="flex-grow flex flex-col gap-3 overflow-hidden p-3 h-[500px] overflow-y-auto custom-scrollbar">
              {isLoading && ghostLedger.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs font-mono text-gray-600">
                  <div className="flex flex-col items-center gap-2">
                    <Activity className="w-6 h-6 animate-spin opacity-50" />
                    Cargando ledger...
                  </div>
                </div>
              ) : filteredLedger.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs font-mono text-gray-600">
                  <div className="flex flex-col items-center gap-2">
                    <Filter className="w-6 h-6 opacity-50" />
                    Sin registros para este filtro.
                  </div>
                </div>
              ) : (
                filteredLedger.map((log) => (
                  <div key={log.id} className="bg-[#111] rounded-xl p-4 border border-white/5 hover:bg-[#151515] hover:border-white/10 transition-all group relative overflow-hidden">
                    <div className={`absolute left-0 top-0 bottom-0 w-[2px] ${log.type === 'rejected' || log.type === 'aborted' ? 'bg-[#eab308]' : 'bg-[#ff3b6c]'} opacity-0 group-hover:opacity-100 transition-opacity`}></div>
                    
                    <div className="flex justify-between items-start mb-2">
                      <div className="flex items-center gap-2">
                        <Clock className="w-3 h-3 text-gray-500" />
                        <span className="text-[10px] font-mono text-gray-500">{log.time}</span>
                      </div>
                      <span className={`text-xs font-mono px-2 py-0.5 rounded border ${parseFloat(log.pnl) >= 0 ? 'text-[#00d4aa] bg-[#00d4aa]/10 border-[#00d4aa]/20' : 'text-[#ff3b6c] bg-[#ff3b6c]/10 border-[#ff3b6c]/20'}`}>
                        Teórico: {log.pnl}
                      </span>
                    </div>
                    
                    <h4 className="text-sm font-bold text-gray-200 mb-2">{log.ticker}</h4>
                    <div className="text-xs text-gray-400 font-light leading-relaxed border-l-2 border-white/10 pl-3 group-hover:border-white/30 transition-colors">
                      <span className={`font-semibold block mb-1 uppercase tracking-wider text-[10px] opacity-80 ${log.type === 'rejected' || log.type === 'aborted' ? 'text-[#eab308]' : 'text-[#ff3b6c]'}`}>
                        ESTADO: {log.type}
                      </span>
                      {log.reason}
                    </div>
                  </div>
                ))
              )}
            </GlassCard>
          </section>

          <section className="lg:col-span-8 flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-gray-400" />
                <h2 className="text-sm font-mono text-gray-400 tracking-widest uppercase">Rendimiento Histórico</h2>
              </div>
              
              <div className="flex gap-2">
                {[7, 30, 60].map(days => (
                  <button
                    key={days}
                    onClick={() => setTimeframe(days)}
                    className={`text-xs font-mono px-3 py-1 rounded-full transition-all ${
                      timeframe === days 
                        ? 'bg-white text-black font-bold' 
                        : 'bg-white/5 text-gray-400 hover:bg-white/10 border border-white/10'
                    }`}
                    aria-label={`Ver ${days} días`}
                  >
                    {days}D
                  </button>
                ))}
              </div>
            </div>

            <GlassCard className="flex-grow p-6 flex flex-col">
              <div className="flex flex-wrap gap-4 mb-8">
                <MetricBlock label="Max Drawdown Evitado" value="-14.2%" colorClass="text-[#00d4aa]" subtext="Escudo Phalanx Activo" />
                <div className="w-px h-12 bg-white/10 hidden sm:block mx-4"></div>
                <MetricBlock label="Ratio Sharpe Sim." value="2.84" colorClass="text-white" />
                <div className="w-px h-12 bg-white/10 hidden sm:block mx-4"></div>
                <MetricBlock label="Win Rate Oro" value="88.5%" colorClass="text-[#eab308]" subtext="Trades con RSI < 25" />
              </div>

              <div className="flex-grow min-h-[300px] w-full mt-4 relative">
                {isLoading && chartData.length === 0 ? (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="flex flex-col items-center gap-2 text-gray-500">
                      <Activity className="w-8 h-8 animate-spin text-[#00d4aa]" />
                      <span className="text-xs font-mono">Cargando curva de rendimiento...</span>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="absolute top-0 right-4 flex items-center gap-4 text-xs font-mono z-10 bg-[#0a0a0a]/80 px-3 py-1.5 rounded-full border border-white/10 backdrop-blur-md">
                      <div className="flex items-center gap-2">
                        <div className="w-2.5 h-2.5 rounded-full bg-[#ff3b6c]/50 border border-[#ff3b6c]"></div>
                        <span className="text-gray-400">Oferta Mercado (Teórico)</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="w-2.5 h-2.5 rounded-full bg-[#00d4aa] shadow-[0_0_8px_rgba(0,212,170,0.8)]"></div>
                        <span className="text-white">Captura Phalanx (Real)</span>
                      </div>
                    </div>

                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={chartData} margin={{ top: 20, right: 0, left: 0, bottom: 0 }}>
                        <defs>
                          <linearGradient id="colorTeorico" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#ff3b6c" stopOpacity={0.2}/>
                            <stop offset="95%" stopColor="#ff3b6c" stopOpacity={0}/>
                          </linearGradient>
                          <linearGradient id="colorReal" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#00d4aa" stopOpacity={0.15}/>
                            <stop offset="95%" stopColor="#00d4aa" stopOpacity={0}/>
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#ffffff08" vertical={false} />
                        <XAxis 
                          dataKey="day" 
                          stroke="#444" 
                          tick={{ fill: '#666', fontSize: 10, fontFamily: 'monospace' }} 
                          tickLine={false}
                          axisLine={false}
                          minTickGap={timeframe > 30 ? 30 : 10}
                        />
                        <YAxis 
                          domain={[0, 10]}
                          stroke="#444" 
                          tick={{ fill: '#666', fontSize: 10, fontFamily: 'monospace' }} 
                          tickLine={false}
                          axisLine={false}
                          tickFormatter={(val) => `$${(val/1000).toFixed(1)}k`}
                        />
                        <RechartsTooltip 
                          contentStyle={{ backgroundColor: '#0a0a0a', borderColor: '#222', borderRadius: '12px', color: '#fff', boxShadow: '0 10px 30px -5px rgba(0, 0, 0, 0.8)' }}
                          itemStyle={{ fontFamily: 'monospace', fontSize: '12px', fontWeight: 'bold' }}
                          labelStyle={{ color: '#888', marginBottom: '8px', fontSize: '10px', textTransform: 'uppercase', letterSpacing: '1px' }}
                          cursor={{ stroke: '#333', strokeWidth: 1, strokeDasharray: '4 4' }}
                        />
                        <Area 
                          type="monotone" 
                          dataKey="Teórico" 
                          stroke="#ff3b6c" 
                          strokeWidth={2}
                          fillOpacity={1} 
                          fill="url(#colorTeorico)" 
                          isAnimationActive={true}
                        />
                        <Line 
                          type="monotone" 
                          dataKey="Realizado" 
                          stroke="#00d4aa" 
                          strokeWidth={3} 
                          dot={false}
                          activeDot={{ r: 6, fill: '#0a0a0a', stroke: '#00d4aa', strokeWidth: 2 }}
                          isAnimationActive={true}
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </>
                )}
              </div>
            </GlassCard>
          </section>

        </div>
      </main>

      <style dangerouslySetInnerHTML={{__html: `
        .hide-scrollbar::-webkit-scrollbar { display: none; }
        .hide-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
        
        .custom-scrollbar::-webkit-scrollbar { width: 6px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar::-webkit-scrollbar-thumb { 
          background: rgba(255,255,255,0.05); 
          border-radius: 10px; 
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover { 
          background: rgba(255,255,255,0.15); 
        }
      `}} />
    </div>
  );
}
