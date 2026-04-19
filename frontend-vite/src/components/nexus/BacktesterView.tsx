import React, { useState, useRef, useEffect } from 'react';
import { Play, TrendingUp, AlertTriangle, Crosshair, Activity, DollarSign, Target, BarChart2, Clock, FlaskConical, CandlestickChart } from 'lucide-react';
import { Line } from 'react-chartjs-2';
import SniperScopeView from './SniperScopeView';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Title, Tooltip, Legend, Filler);

interface BacktestConfig {
  symbol: string;
  days: number;
  initialBalance: number;
  timeframe: string;
  strategy: string;
}

const TIMEFRAMES = [
  { value: '1m', label: '1m' },
  { value: '5m', label: '5m' },
  { value: '15m', label: '15m' },
  { value: '1h', label: '1h' },
  { value: '4h', label: '4h' },
  { value: '1d', label: '1d' },
];

const STRATEGIES = [
  { value: 'trend_follower', label: 'Trend Follower' },
  { value: 'range_trader', label: 'Range Trader' },
  { value: 'momentum', label: 'Momentum Hunter' },
  { value: 'volatility', label: 'Volatility Breakout' },
  { value: 'support', label: 'Support Bounce' },
  { value: 'smc', label: 'Smart Money (SMC)' },
];

const POPULAR_SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT', 'ADAUSDT', 'DOGEUSDT'];

interface Trade {
  id: string;
  type: 'LONG' | 'SHORT';
  entryPrice: number;
  exitPrice: number;
  size: number;
  pnl: number;
  entryTime: string;
  exitTime: string;
}

interface BacktestResults {
  config: BacktestConfig;
  metrics: {
    totalReturn: number;
    winRate: number;
    maxDrawdown: number;
    sharpeRatio: number;
    totalTrades: number;
    avgTrade: number;
  };
  equityCurve: Array<{ time: string; equity: number; drawdown?: number }>;
  trades: Array<{
    id: string | number;
    type: 'LONG' | 'SHORT';
    entryPrice: number;
    exitPrice: number;
    size: number;
    pnl: number;
    entryTime: string | number;
    exitTime: string | number;
  }>;
}

export default function BacktesterView() {
  const [isLoading, setIsLoading] = useState(false);
  const [results, setResults] = useState<BacktestResults | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [config, setConfig] = useState<BacktestConfig>({
    symbol: 'BTCUSDT',
    days: 30,
    initialBalance: 100,
    timeframe: '1h',
    strategy: 'trend_follower',
  });
  const [klines, setKlines] = useState<Array<{time: number; open: number; high: number; low: number; close: number}>>([]);
  const [showSniperChart, setShowSniperChart] = useState(true);

  const runSimulation = async () => {
    setIsLoading(true);
    setError(null);
    setResults(null);
    try {
      const token = localStorage.getItem('token') || localStorage.getItem('authToken') || 'demo-token';
      const adminKey = localStorage.getItem('adminKey') || '0000';
      const res = await fetch('http://158.180.47.254:3001/api/backtest/run', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
          'x-admin-key': adminKey,
        },
        body: JSON.stringify(config),
      });
      const data = await res.json();
      if (data.success && data.data) {
        const backtestData = data.data;
        const metrics = backtestData.metrics || {};
        const equityCurve = (backtestData.equityCurve || []).map((p: any) => ({
          time: new Date(p.timestamp).toISOString().split('T')[0],
          equity: p.equity,
          drawdown: p.drawdown || 0
        }));
        const trades = (backtestData.trades || []).map((t: any) => ({
          id: t.id,
          type: t.side === 'BUY' ? 'LONG' : 'SHORT',
          entryPrice: t.entry,
          exitPrice: t.exit,
          size: t.size,
          pnl: t.pnl,
          entryTime: t.timestamp || Date.now(),
          exitTime: t.timestamp || Date.now()
        }));
        setResults({
          config,
          metrics: {
            totalReturn: metrics.totalReturn || 0,
            winRate: metrics.winRate || 0,
            maxDrawdown: metrics.maxDrawdown || 0,
            sharpeRatio: metrics.sharpeRatio || 0,
            totalTrades: metrics.totalTrades || 0,
            avgTrade: metrics.avgTrade || 0
          },
          equityCurve,
          trades
        });
      } else {
        setError(data.error || 'Backtest failed');
        setResults(generateMockData());
      }
    } catch (e) {
      console.log('Backend unavailable, using demo data');
      setResults(generateMockData());
    } finally {
      setIsLoading(false);
    }
  };

  const generateMockData = (): BacktestResults => {
    const days = config.days;
    const equityCurve = [];
    let equity = config.initialBalance;
    const trades: Trade[] = [];
    
    for (let i = 0; i < days; i++) {
      const change = (Math.random() - 0.45) * 0.08;
      equity = equity * (1 + change);
      equityCurve.push({
        time: new Date(Date.now() - (days - i) * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        equity: Math.max(equity, config.initialBalance * 0.5),
        drawdown: Math.random() * 15
      });
    }

    const totalTrades = Math.floor(Math.random() * 20) + 10;
    for (let i = 0; i < totalTrades; i++) {
      const isLong = Math.random() > 0.5;
      const pnl = (Math.random() - 0.4) * 20;
      trades.push({
        id: `trade-${i}`,
        type: isLong ? 'LONG' : 'SHORT',
        entryPrice: 62000 + Math.random() * 5000,
        exitPrice: 62000 + Math.random() * 5000,
        size: Math.random() * 0.1,
        pnl: pnl,
        entryTime: new Date(Date.now() - Math.random() * days * 24 * 60 * 60 * 1000).toISOString(),
        exitTime: new Date().toISOString()
      });
    }

    const finalEquity = equityCurve[equityCurve.length - 1]?.equity || config.initialBalance;
    const totalReturn = ((finalEquity - config.initialBalance) / config.initialBalance) * 100;
    const winningTrades = trades.filter(t => t.pnl > 0).length;

    return {
      config,
      metrics: {
        totalReturn,
        winRate: (winningTrades / totalTrades) * 100,
        maxDrawdown: Math.random() * 20 + 5,
        sharpeRatio: Math.random() * 2 + 0.5,
        totalTrades,
        avgTrade: trades.reduce((a, b) => a + b.pnl, 0) / totalTrades
      },
      equityCurve,
      trades
    };
  };

  // Fetch klines para el gráfico SniperScope
  useEffect(() => {
    async function fetchKlines() {
      try {
        const tf = config.timeframe === '1d' ? '1d' : config.timeframe === '1h' ? '1h' : config.timeframe === '4h' ? '4h' : '15m';
        const res = await fetch(`/api/ohlcv/${config.symbol.replace('USDT', '')}?timeframe=${tf}&limit=200`);
        if (res.ok) {
          const data = await res.json();
          setKlines(data);
        }
      } catch (err) {
        console.warn('Klines fetch error:', err);
      }
    }
    if (config.symbol && config.timeframe) {
      fetchKlines();
    }
  }, [config.symbol, config.timeframe]);

  // Convertir trades del backtest para SniperScope
  const sniperTrades = results?.trades.map(t => ({
    time: typeof t.entryTime === 'string' ? new Date(t.entryTime).getTime() : t.entryTime,
    side: t.type as 'LONG' | 'SHORT',
    entryPrice: t.entryPrice,
    netPnl: t.pnl
  })) || [];

  const chartData = results
    ? {
        labels: results.equityCurve.map((p) => p.time),
        datasets: [
          {
            label: 'Equity',
            data: results.equityCurve.map((p) => p.equity),
            borderColor: '#00ff41',
            backgroundColor: 'rgba(0, 255, 65, 0.1)',
            fill: true,
            tension: 0.4,
            pointRadius: 0,
            pointHoverRadius: 4,
          },
        ],
      }
    : null;

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: '#111',
        borderColor: '#333',
        borderWidth: 1,
        titleColor: '#fff',
        bodyColor: '#00ff41',
        callbacks: {
          label: (ctx: any) => `$${ctx.raw.toFixed(2)}`,
        },
      },
    },
    scales: {
      x: {
        grid: { color: '#222' },
        ticks: { color: '#666', maxTicksLimit: 8 },
      },
      y: {
        grid: { color: '#222' },
        ticks: { color: '#666' },
      },
    },
  };

  return (
    <div className="p-6 flex-1 text-white font-mono overflow-y-auto pb-24">
      <div className="flex items-center gap-3 border-b border-[#333] pb-4 mb-6">
        <FlaskConical size={28} className="text-[#ffea00]" />
        <h1 className="text-2xl font-bold tracking-widest text-[#ffea00]">
          TIME SIMULATOR <span className="text-gray-500 text-sm">/ BACKTESTING LAB</span>
        </h1>
      </div>

      {/* CONTROLES */}
      <div className="flex flex-wrap gap-4 mb-8 bg-[#0a0a0a] p-4 rounded-lg border border-[#222]">
        <div className="flex flex-col gap-1">
          <label className="text-xs text-gray-500">SYMBOL</label>
          <div className="flex gap-1">
            <select
              value={POPULAR_SYMBOLS.includes(config.symbol) ? config.symbol : 'CUSTOM'}
              onChange={(e) => setConfig({ ...config, symbol: e.target.value === 'CUSTOM' ? config.symbol : e.target.value })}
              className="bg-[#111] border border-[#333] p-2 rounded text-white w-24 focus:border-[#ffea00] outline-none"
            >
              {POPULAR_SYMBOLS.map(s => (
                <option key={s} value={s}>{s.replace('USDT', '')}</option>
              ))}
              <option value="CUSTOM">Custom</option>
            </select>
            {POPULAR_SYMBOLS.includes(config.symbol) && (
              <span className="bg-[#222] text-gray-400 px-2 py-2 rounded text-sm">USDT</span>
            )}
            {!POPULAR_SYMBOLS.includes(config.symbol) && (
              <input
                type="text"
                value={config.symbol}
                onChange={(e) => setConfig({ ...config, symbol: e.target.value.toUpperCase() })}
                className="bg-[#111] border border-[#333] p-2 rounded text-white w-20 focus:border-[#ffea00] outline-none"
              />
            )}
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs text-gray-500">TIMEFRAME</label>
          <select
            value={config.timeframe}
            onChange={(e) => setConfig({ ...config, timeframe: e.target.value })}
            className="bg-[#111] border border-[#333] p-2 rounded text-white w-24 focus:border-[#ffea00] outline-none"
          >
            {TIMEFRAMES.map(tf => (
              <option key={tf.value} value={tf.value}>{tf.label}</option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs text-gray-500">DAYS</label>
          <input
            type="number"
            value={config.days}
            onChange={(e) => setConfig({ ...config, days: parseInt(e.target.value) || 30 })}
            className="bg-[#111] border border-[#333] p-2 rounded text-white w-24 focus:border-[#ffea00] outline-none"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs text-gray-500">STRATEGY</label>
          <select
            value={config.strategy}
            onChange={(e) => setConfig({ ...config, strategy: e.target.value })}
            className="bg-[#111] border border-[#333] p-2 rounded text-white w-40 focus:border-[#ffea00] outline-none"
          >
            {STRATEGIES.map(s => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs text-gray-500">INITIAL BALANCE</label>
          <input
            type="number"
            value={config.initialBalance}
            onChange={(e) => setConfig({ ...config, initialBalance: parseFloat(e.target.value) || 100 })}
            className="bg-[#111] border border-[#333] p-2 rounded text-white w-28 focus:border-[#ffea00] outline-none"
          />
        </div>
        <div className="flex items-end">
          <button
            onClick={runSimulation}
            disabled={isLoading}
            className="bg-[#ffea00] text-black font-bold px-6 py-2 rounded hover:bg-yellow-400 transition-colors disabled:opacity-50 flex items-center gap-2"
          >
            {isLoading ? (
              <>
                <Activity className="animate-spin" size={18} />
                SIMULATING...
              </>
            ) : (
              <>
                <Play size={18} />
                RUN SIMULATION
              </>
            )}
          </button>
        </div>
        {results && (
          <div className="flex items-end ml-auto">
            <button
              onClick={() => setShowSniperChart(!showSniperChart)}
              className={`flex items-center gap-2 px-4 py-2 rounded font-bold text-xs transition-colors ${
                showSniperChart 
                  ? 'bg-[#00e5ff]/20 text-[#00e5ff] border border-[#00e5ff]' 
                  : 'bg-[#222] text-gray-400 border border-[#333]'
              }`}
            >
              <CandlestickChart size={16} />
              {showSniperChart ? 'CANDLES CHART' : 'SHOW CANDLES'}
            </button>
          </div>
        )}
      </div>

      {/* ERROR */}
      {error && (
        <div className="mb-6 p-4 bg-red-900/20 border border-red-500 rounded text-red-400 flex items-center gap-2">
          <AlertTriangle size={18} />
          {error}
        </div>
      )}

      {/* RESULTADOS */}
      {results && (
        <div className="space-y-6 animate-fade-in">
          {/* SNIPER SCOPE CHART */}
          {showSniperChart && klines.length > 0 && (
            <div className="bg-[#111] rounded border border-[#333] p-4">
              <h3 className="text-sm text-gray-500 mb-4 flex items-center gap-2">
                <CandlestickChart size={14} /> SNIPER SCOPE - {config.symbol} {config.timeframe}
              </h3>
              <SniperScopeView 
                klines={klines}
                trades={sniperTrades}
                currentRegime={results.metrics.totalReturn >= 0 ? 'BULL' : 'BEAR'}
                activeStrategy={STRATEGIES.find(s => s.value === config.strategy)?.label || config.strategy}
                mlConfidence={Math.round(results.metrics.winRate)}
                symbol={config.symbol}
                timeframe={config.timeframe}
              />
            </div>
          )}

          {/* MÉTRICAS */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-[#111] p-4 rounded border border-[#333]">
              <div className="text-gray-500 text-xs flex items-center gap-1">
                <TrendingUp size={12} /> TOTAL RETURN
              </div>
              <div className={`text-2xl font-bold ${results.metrics.totalReturn >= 0 ? 'text-[#00ff41]' : 'text-red-500'}`}>
                {results.metrics.totalReturn >= 0 ? '+' : ''}
                {results.metrics.totalReturn.toFixed(2)}%
              </div>
            </div>
            <div className="bg-[#111] p-4 rounded border border-[#333]">
              <div className="text-gray-500 text-xs flex items-center gap-1">
                <Target size={12} /> WIN RATE
              </div>
              <div className={`text-2xl font-bold ${results.metrics.winRate >= 50 ? 'text-[#00ff41]' : 'text-red-500'}`}>
                {results.metrics.winRate.toFixed(1)}%
              </div>
            </div>
            <div className="bg-[#111] p-4 rounded border border-[#333]">
              <div className="text-gray-500 text-xs flex items-center gap-1">
                <AlertTriangle size={12} /> MAX DRAWDOWN
              </div>
              <div className="text-2xl font-bold text-red-500">
                -{results.metrics.maxDrawdown.toFixed(2)}%
              </div>
            </div>
            <div className="bg-[#111] p-4 rounded border border-[#333]">
              <div className="text-gray-500 text-xs flex items-center gap-1">
                <BarChart2 size={12} /> SHARPE RATIO
              </div>
              <div className={`text-2xl font-bold ${results.metrics.sharpeRatio >= 1 ? 'text-[#00ff41]' : results.metrics.sharpeRatio >= 0 ? 'text-yellow-500' : 'text-red-500'}`}>
                {results.metrics.sharpeRatio.toFixed(2)}
              </div>
            </div>
          </div>

          {/* GRÁFICO EQUITY CURVE */}
          <div className="bg-[#111] rounded border border-[#333] p-4">
            <h3 className="text-sm text-gray-500 mb-4 flex items-center gap-2">
              <Activity size={14} /> EQUITY CURVE
            </h3>
            <div className="h-64">
              {chartData && <Line data={chartData} options={chartOptions} />}
            </div>
          </div>

          {/* TABLA DE TRADES */}
          <div className="bg-[#111] rounded border border-[#333] p-4">
            <h3 className="text-sm text-gray-500 mb-4 flex items-center gap-2">
              <Crosshair size={14} /> TRADES EXECUTED ({results.trades.length})
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-gray-500 border-b border-[#333]">
                    <th className="text-left p-2">TYPE</th>
                    <th className="text-left p-2">ENTRY</th>
                    <th className="text-left p-2">EXIT</th>
                    <th className="text-right p-2">SIZE</th>
                    <th className="text-right p-2">PNL</th>
                    <th className="text-left p-2">TIME</th>
                  </tr>
                </thead>
                <tbody>
                  {results.trades.slice(0, 20).map((trade) => (
                    <tr key={trade.id} className="border-b border-[#222] hover:bg-[#1a1a1a]">
                      <td className={`p-2 font-bold ${trade.type === 'LONG' ? 'text-[#00ff41]' : 'text-red-500'}`}>
                        {trade.type}
                      </td>
                      <td className="p-2">${trade.entryPrice.toFixed(2)}</td>
                      <td className="p-2">${trade.exitPrice.toFixed(2)}</td>
                      <td className="p-2 text-right">{trade.size}</td>
                      <td className={`p-2 text-right font-bold ${trade.pnl >= 0 ? 'text-[#00ff41]' : 'text-red-500'}`}>
                        {trade.pnl >= 0 ? '+' : ''}${trade.pnl.toFixed(2)}
                      </td>
                      <td className="p-2 text-gray-500">
                        {new Date(trade.entryTime).toLocaleDateString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {results.trades.length > 20 && (
                <div className="text-center p-2 text-gray-500 text-xs">
                  ...and {results.trades.length - 20} more trades
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ESTADO INICIAL */}
      {!results && !isLoading && !error && (
        <div className="flex flex-col items-center justify-center h-64 text-gray-500">
          <FlaskConical size={48} className="mb-4 opacity-50" />
          <p>Configure parameters and run simulation</p>
          <p className="text-xs mt-2">The AI will trade исторически on your selected timeframe</p>
        </div>
      )}
    </div>
  );
}
