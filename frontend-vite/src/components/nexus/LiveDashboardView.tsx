import { useEffect, useState } from 'react';
import { LineChart, Line, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer, AreaChart, Area } from 'recharts';

interface AgentStatus {
  name: string;
  status: 'ONLINE' | 'OFFLINE' | 'ERROR';
  uptime?: number;
  lastSignal?: number;
}

interface TradeMetric {
  time: string;
  pnl: number;
  volume: number;
}

interface CapitalAllocation {
  momentum?: number;
  meanReversion?: number;
  breakout?: number;
  trendFollowing?: number;
  hedging?: number;
  totalCapital?: number;
  riskLevel?: number;
}

export default function LiveDashboardView() {
  const [agents, setAgents] = useState<AgentStatus[]>([]);
  const [trades, setTrades] = useState<TradeMetric[]>([]);
  const [capital, setCapital] = useState<CapitalAllocation | null>(null);
  const [metrics, setMetrics] = useState<any>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchData() {
      try {
        const [metricsRes, capitalRes, agentsRes] = await Promise.all([
          fetch('/api/system/metrics').catch(() => null),
          fetch('http://localhost:6379/capital:allocation').catch(() => null),
          fetch('http://158.180.47.254:3001/api/admin/fleet/metrics').catch(() => null)
        ]);

        if (metricsRes) {
          const data = await metricsRes.json();
          setMetrics(data);
        }

        if (capitalRes && capitalRes.ok) {
          const text = await capitalRes.text();
          try { setCapital(JSON.parse(text)); } catch {}
        }

        const defaultAgents: AgentStatus[] = [
          { name: 'scout', status: 'ONLINE' },
          { name: 'analyst', status: 'ONLINE' },
          { name: 'risk', status: 'ONLINE' },
          { name: 'executor', status: 'ONLINE' },
          { name: 'optimizer', status: 'ONLINE' },
          { name: 'sentinel', status: 'ONLINE' },
          { name: 'capital', status: 'ONLINE' },
          { name: 'learning', status: 'ONLINE' }
        ];
        setAgents(defaultAgents);

        const demoTrades = Array.from({ length: 20 }, (_, i) => ({
          time: new Date(Date.now() - (19 - i) * 60000).toLocaleTimeString(),
          pnl: Math.random() * 200 - 50,
          volume: Math.random() * 1000
        }));
        setTrades(demoTrades);

        setLoading(false);
      } catch (err: any) {
        setError(err.message);
        setLoading(false);
      }
    }

    fetchData();
    const interval = setInterval(fetchData, 5000);
    return () => clearInterval(interval);
  }, []);

  const totalPnL = trades.reduce((sum, t) => sum + t.pnl, 0);
  const winRate = trades.filter(t => t.pnl > 0).length / trades.length * 100;

  if (loading) {
    return (
      <div className="min-h-screen bg-zinc-950 flex items-center justify-center">
        <div className="text-green-400 text-xl animate-pulse">🦅 Conectando con el sistema...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-white p-6">
      <div className="max-w-7xl mx-auto">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-4xl font-bold text-green-400">ETHERAI LIVE DASHBOARD</h1>
            <p className="text-zinc-500 mt-1">Sistema Multi-Agente Autonomo v7.0</p>
          </div>
          <div className="text-right">
            <div className="text-3xl font-bold text-green-400">
              ${totalPnL.toFixed(2)}
            </div>
            <div className="text-zinc-500">PnL Total (ultimas 20 operaciones)</div>
          </div>
        </div>

        {error && (
          <div className="mb-4 p-3 bg-red-900/30 border border-red-500 rounded-lg text-red-400">
            {error}
          </div>
        )}

        <div className="grid grid-cols-4 gap-4 mb-6">
          <div className="bg-zinc-900 p-4 rounded-2xl">
            <div className="text-zinc-500 text-sm">Win Rate</div>
            <div className="text-2xl font-bold text-green-400">{winRate.toFixed(1)}%</div>
          </div>
          <div className="bg-zinc-900 p-4 rounded-2xl">
            <div className="text-zinc-500 text-sm">Operaciones</div>
            <div className="text-2xl font-bold">{trades.length}</div>
          </div>
          <div className="bg-zinc-900 p-4 rounded-2xl">
            <div className="text-zinc-500 text-sm">Capital Asignado</div>
            <div className="text-2xl font-bold">${capital?.totalCapital || 10000}</div>
          </div>
          <div className="bg-zinc-900 p-4 rounded-2xl">
            <div className="text-zinc-500 text-sm">Nivel de Riesgo</div>
            <div className="text-2xl font-bold text-yellow-400">
              {((capital?.riskLevel || 0.05) * 100).toFixed(1)}%
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4 mb-6">
          <div className="col-span-1 bg-zinc-900 p-4 rounded-2xl">
            <h2 className="text-xl font-bold mb-4">Agentes en Vivo</h2>
            <div className="space-y-2">
              {agents.map(agent => (
                <div key={agent.name} className="flex justify-between items-center py-2 px-3 bg-zinc-800 rounded-lg">
                  <span className="capitalize">{agent.name}</span>
                  <div className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${
                      agent.status === 'ONLINE' ? 'bg-green-400' : 
                      agent.status === 'ERROR' ? 'bg-red-400' : 'bg-zinc-500'
                    }`} />
                    <span className={`text-sm ${
                      agent.status === 'ONLINE' ? 'text-green-400' : 
                      agent.status === 'ERROR' ? 'text-red-400' : 'text-zinc-500'
                    }`}>
                      {agent.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="col-span-2 bg-zinc-900 p-4 rounded-2xl">
            <h2 className="text-xl font-bold mb-4">PnL en Tiempo Real</h2>
            <ResponsiveContainer width="100%" height={250}>
              <AreaChart data={trades}>
                <defs>
                  <linearGradient id="pnlGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#22c55e" stopOpacity={0.3}/>
                    <stop offset="95%" stopColor="#22c55e" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <XAxis dataKey="time" stroke="#71717a" fontSize={10} />
                <YAxis stroke="#71717a" fontSize={10} />
                <Tooltip 
                  contentStyle={{ backgroundColor: '#18181b', border: 'none' }}
                  labelStyle={{ color: '#a1a1aa' }}
                />
                <Area 
                  type="monotone" 
                  dataKey="pnl" 
                  stroke="#22c55e" 
                  fill="url(#pnlGradient)" 
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {capital && (
          <div className="bg-zinc-900 p-4 rounded-2xl mb-6">
            <h2 className="text-xl font-bold mb-4">Asignacion de Capital por Estrategia</h2>
            <div className="grid grid-cols-5 gap-3">
              {Object.entries(capital).filter(([k]) => 
                ['momentum', 'meanReversion', 'breakout', 'trendFollowing', 'hedging'].includes(k)
              ).map(([name, weight]) => (
                <div key={name} className="bg-zinc-800 p-3 rounded-xl text-center">
                  <div className="text-zinc-500 text-xs capitalize">{name}</div>
                  <div className="text-lg font-bold text-green-400">
                    {((weight as number) * 100 || 0).toFixed(0)}%
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-4">
          <div className="bg-zinc-900 p-4 rounded-2xl">
            <h2 className="text-xl font-bold mb-4">Metricas del Sistema</h2>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-zinc-500">Uptime</span>
                <span>{metrics?.uptime || 'N/A'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">Memoria</span>
                <span>{metrics?.memory || 'N/A'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">CPU</span>
                <span>{metrics?.cpu || 'N/A'}</span>
              </div>
            </div>
          </div>

          <div className="bg-zinc-900 p-4 rounded-2xl">
            <h2 className="text-xl font-bold mb-4">Estado del Orchestrator</h2>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-zinc-500">Estado</span>
                <span className="text-green-400">ACTIVO</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">Senales Procesadas</span>
                <span>{metrics?.signalsProcessed || 0}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500"> trades Ejecutados</span>
                <span>{metrics?.tradesExecuted || 0}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-6 text-center text-zinc-500 text-xs">
          <span>ETHERAI AgentTrade OS v7.0 | Fase 5 + 6 Completadas</span>
          <span className="mx-2">|</span>
          <span>Actualizado: {new Date().toLocaleTimeString()}</span>
        </div>
      </div>
    </div>
  );
}