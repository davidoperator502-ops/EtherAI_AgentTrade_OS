import React, { useEffect, useRef, useState, useMemo } from 'react';
import { createChart, AreaSeries, IChartApi, ISeriesApi, AreaData, Time, CrosshairMode } from 'lightweight-charts';
import { TrendingUp, TrendingDown, Target, Activity, Percent, Layers, Zap, AlertTriangle, BarChart3, Clock, Timer, Flame, RotateCcw, Gauge } from 'lucide-react';

interface Trade {
  id: string;
  symbol: string;
  side: 'LONG' | 'SHORT' | 'buy' | 'sell';
  entryPrice: number;
  exitPrice: number;
  quantity?: number;
  size?: number;
  pnl: number;
  netPnl?: number;
  entryTime: number;
  exitTime: number;
  status: 'WIN' | 'LOSS' | 'OPEN' | 'CLOSED';
  exitType?: string;
  regime?: string;
}

interface KPIData {
  totalPnL: number;
  winRate: number;
  profitFactor: number;
  totalTrades: number;
  wins: number;
  losses: number;
  avgWin: number;
  avgLoss: number;
  expectancy: number;
  sharpeRatio: number;
  maxDrawdown: number;
  maxDrawdownPercent: number;
  avgTrade: number;
  biggestWin: number;
  biggestLoss: number;
  avgDurationMs: number;
  consecutiveWins: number;
  consecutiveLosses: number;
  recoveryFactor: number;
  ulcerIndex: number;
}

export const SwarmAnalyticsView: React.FC = () => {
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Area'> | null>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  
  const [trades, setTrades] = useState<Trade[]>([]);
  const [kpi, setKpi] = useState<KPIData>({
    totalPnL: 0,
    winRate: 0,
    profitFactor: 0,
    totalTrades: 0,
    wins: 0,
    losses: 0,
    avgWin: 0,
    avgLoss: 0,
    expectancy: 0,
    sharpeRatio: 0,
    maxDrawdown: 0,
    maxDrawdownPercent: 0,
    avgTrade: 0,
    biggestWin: 0,
    biggestLoss: 0,
    avgDurationMs: 0,
    consecutiveWins: 0,
    consecutiveLosses: 0,
    recoveryFactor: 0,
    ulcerIndex: 0
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showDrawdown, setShowDrawdown] = useState(false);

  useEffect(() => {
    const fetchTrades = async () => {
      try {
        const response = await fetch('http://158.180.47.254:3001/api/shadow/trades?limit=100');
        if (!response.ok) throw new Error('Failed to fetch trades');
        const data = await response.json();
        setTrades(Array.isArray(data) ? data : data.trades || []);
      } catch (err) {
        console.error('Error fetching trades:', err);
        setError('No se pudo cargar el historial de trades');
        setTrades([]);
      } finally {
        setLoading(false);
      }
    };

    fetchTrades();
  }, []);

  useEffect(() => {
    if (trades.length === 0) {
      setKpi({
        totalPnL: 0,
        winRate: 0,
        profitFactor: 0,
        totalTrades: 0,
        wins: 0,
        losses: 0,
        avgWin: 0,
        avgLoss: 0,
        expectancy: 0,
        sharpeRatio: 0,
        maxDrawdown: 0,
        maxDrawdownPercent: 0,
        avgTrade: 0,
        biggestWin: 0,
        biggestLoss: 0,
        avgDurationMs: 0,
        consecutiveWins: 0,
        consecutiveLosses: 0,
        recoveryFactor: 0,
        ulcerIndex: 0
      });
      return;
    }

    const closedTrades = trades.filter(t => t.exitTime && t.status === 'CLOSED');
    const wins = closedTrades.filter(t => (t.pnl || t.netPnl || 0) > 0);
    const losses = closedTrades.filter(t => (t.pnl || t.netPnl || 0) <= 0);
    
    const pnlValues = closedTrades.map(t => t.pnl || t.netPnl || 0);
    const totalPnL = pnlValues.reduce((sum, v) => sum + v, 0);
    const winRate = closedTrades.length > 0 ? (wins.length / closedTrades.length) * 100 : 0;
    
    const winsSum = wins.reduce((sum, t) => sum + (t.pnl || t.netPnl || 0), 0);
    const lossesSum = Math.abs(losses.reduce((sum, t) => sum + (t.pnl || t.netPnl || 0), 0));
    const profitFactor = lossesSum > 0 ? winsSum / lossesSum : winsSum > 0 ? 999.99 : 0;

    const avgWin = wins.length > 0 ? winsSum / wins.length : 0;
    const avgLoss = losses.length > 0 ? lossesSum / losses.length : 0;
    const expectancy = (winRate / 100 * avgWin) - ((100 - winRate) / 100 * Math.abs(avgLoss));

    const sortedByTime = [...closedTrades].sort((a, b) => a.exitTime - b.exitTime);
    let equity = 10000;
    let peakEquity = 10000;
    let maxDrawdown = 0;
    let maxDrawdownPercent = 0;
    const returns: number[] = [];

    sortedByTime.forEach(trade => {
      const pnl = trade.pnl || trade.netPnl || 0;
      equity += pnl;
      if (equity > peakEquity) peakEquity = equity;
      const drawdown = peakEquity - equity;
      const drawdownPercent = (drawdown / peakEquity) * 100;
      if (drawdown > maxDrawdown) {
        maxDrawdown = drawdown;
        maxDrawdownPercent = drawdownPercent;
      }
      if (sortedByTime.length > 1) {
        returns.push(pnl / equity);
      }
    });

    const avgReturn = returns.length > 0 ? returns.reduce((a, b) => a + b, 0) / returns.length : 0;
    const stdDev = returns.length > 1 
      ? Math.sqrt(returns.reduce((sum, r) => sum + Math.pow(r - avgReturn, 2), 0) / returns.length)
      : 0;
    const sharpeRatio = stdDev > 0 ? (avgReturn / stdDev) * Math.sqrt(252) : 0;

    const biggestWin = wins.length > 0 ? Math.max(...wins.map(t => t.pnl || t.netPnl || 0)) : 0;
    const biggestLoss = losses.length > 0 ? Math.min(...losses.map(t => t.pnl || t.netPnl || 0)) : 0;

    // Calculate duration metrics
    let totalDuration = 0;
    sortedByTime.forEach(t => {
      if (t.exitTime && t.entryTime) {
        totalDuration += (t.exitTime - t.entryTime);
      }
    });
    const avgDurationMs = closedTrades.length > 0 ? totalDuration / closedTrades.length : 0;

    // Calculate consecutive wins/losses
    let maxConsecutiveWins = 0;
    let maxConsecutiveLosses = 0;
    let currentWins = 0;
    let currentLosses = 0;
    const sortedByExit = [...closedTrades].sort((a, b) => a.exitTime - b.exitTime);
    sortedByExit.forEach(t => {
      const pnl = t.pnl || t.netPnl || 0;
      if (pnl > 0) {
        currentWins++;
        currentLosses = 0;
        if (currentWins > maxConsecutiveWins) maxConsecutiveWins = currentWins;
      } else {
        currentLosses++;
        currentWins = 0;
        if (currentLosses > maxConsecutiveLosses) maxConsecutiveLosses = currentLosses;
      }
    });

    // Calculate Recovery Factor
    const recoveryFactor = maxDrawdown > 0 ? totalPnL / maxDrawdown : totalPnL > 0 ? 999.99 : 0;

    // Calculate Ulcer Index (sqrt of average of squared drawdowns)
    let drawdownSquaredSum = 0;
    let equity2 = 10000;
    let peakEquity2 = 10000;
    sortedByTime.forEach(t => {
      const pnl = t.pnl || t.netPnl || 0;
      equity2 += pnl;
      if (equity2 > peakEquity2) peakEquity2 = equity2;
      const dd = ((peakEquity2 - equity2) / peakEquity2) * 100;
      drawdownSquaredSum += dd * dd;
    });
    const ulcerIndex = sortedByTime.length > 0 ? Math.sqrt(drawdownSquaredSum / sortedByTime.length) : 0;

    setKpi({
      totalPnL,
      winRate,
      profitFactor: profitFactor >= 999 ? 999.99 : profitFactor,
      totalTrades: closedTrades.length,
      wins: wins.length,
      losses: losses.length,
      avgWin,
      avgLoss,
      expectancy,
      sharpeRatio: sharpeRatio >= 100 ? 99.99 : sharpeRatio,
      maxDrawdown,
      maxDrawdownPercent,
      avgTrade: closedTrades.length > 0 ? totalPnL / closedTrades.length : 0,
      biggestWin,
      biggestLoss,
      avgDurationMs,
      consecutiveWins: maxConsecutiveWins,
      consecutiveLosses: maxConsecutiveLosses,
      recoveryFactor: recoveryFactor >= 999 ? 999.99 : recoveryFactor,
      ulcerIndex
    });
  }, [trades]);

  useEffect(() => {
    if (!chartContainerRef.current || trades.length === 0) return;

    const closedTrades = trades.filter(t => t.exitTime && t.status === 'CLOSED');
    const sortedTrades = [...closedTrades].sort((a, b) => a.exitTime - b.exitTime);
    
    const equityData: AreaData<Time>[] = [];
    const drawdownData: AreaData<Time>[] = [];
    let currentEquity = 10000;
    let peakEquity = 10000;

    sortedTrades.forEach(trade => {
      const pnl = trade.pnl || trade.netPnl || 0;
      currentEquity += pnl;
      if (currentEquity > peakEquity) peakEquity = currentEquity;
      const drawdown = peakEquity - currentEquity;
      const drawdownPercent = (drawdown / peakEquity) * 100;
      
      equityData.push({
        time: (trade.exitTime / 1000) as Time,
        value: currentEquity
      });
      drawdownData.push({
        time: (trade.exitTime / 1000) as Time,
        value: -drawdownPercent
      });
    });

    if (chartRef.current) {
      chartRef.current.remove();
    }

    const chart = createChart(chartContainerRef.current, {
      layout: {
        background: { color: '#0a0a0a' },
        textColor: '#666'
      },
      grid: {
        vertLines: { color: '#1a1a1a' },
        horzLines: { color: '#1a1a1a' }
      },
      width: chartContainerRef.current.clientWidth,
      height: 400,
      rightPriceScale: {
        borderColor: '#222'
      },
      timeScale: {
        borderColor: '#222',
        timeVisible: true
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: '#8b5cf6',
          width: 1,
          style: 2,
          labelBackgroundColor: '#8b5cf6'
        },
        horzLine: {
          color: '#8b5cf6',
          width: 1,
          style: 2,
          labelBackgroundColor: '#8b5cf6'
        }
      }
    });

    const areaSeries = chart.addSeries(AreaSeries, {
      lineColor: '#8b5cf6',
      topColor: 'rgba(139, 92, 246, 0.4)',
      bottomColor: 'rgba(139, 92, 246, 0.0)',
      lineWidth: 2,
      priceFormat: {
        type: 'custom',
        formatter: (price: number) => '$' + price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      }
    });

    areaSeries.setData(showDrawdown ? drawdownData : equityData);
    chart.timeScale().fitContent();

    const legend = document.getElementById('chart-legend');
    if (legend) {
      legend.innerHTML = showDrawdown 
        ? `<span class="text-red-400">Drawdown %</span>`
        : `<span class="text-violet-400">Equity: $${currentEquity.toLocaleString()}</span>`;
    }

    chart.subscribeCrosshairMove((param) => {
      if (param.time && param.seriesData.get(areaSeries)) {
        const data = param.seriesData.get(areaSeries) as AreaData<Time>;
        if (tooltipRef.current && data) {
          const date = new Date((param.time as number) * 1000);
          tooltipRef.current.innerHTML = `
            <div class="text-xs text-neutral-400">${date.toLocaleDateString()} ${date.toLocaleTimeString()}</div>
            <div class="text-lg font-bold ${showDrawdown ? 'text-red-400' : 'text-violet-400'}">
              ${showDrawdown ? data.value?.toFixed(2) + '%' : '$' + data.value?.toLocaleString()}
            </div>
          `;
          tooltipRef.current.style.display = 'block';
        }
      } else if (tooltipRef.current) {
        tooltipRef.current.style.display = 'none';
      }
    });

    chartRef.current = chart;
    seriesRef.current = areaSeries;

    const handleResize = () => {
      if (chartContainerRef.current && chartRef.current) {
        chartRef.current.applyOptions({
          width: chartContainerRef.current.clientWidth
        });
      }
    };

    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      if (chartRef.current) {
        chartRef.current.remove();
        chartRef.current = null;
      }
    };
  }, [trades, showDrawdown]);

  const recentTrades = useMemo(() => {
    return [...trades]
      .filter(t => t.status === 'CLOSED')
      .sort((a, b) => b.exitTime - a.exitTime)
      .slice(0, 10);
  }, [trades]);

  const winLossRatio = kpi.totalTrades > 0 ? (kpi.wins / kpi.totalTrades) * 100 : 0;
  const lossRatio = kpi.totalTrades > 0 ? (kpi.losses / kpi.totalTrades) * 100 : 0;

  return (
    <div className="h-full w-full flex flex-col p-6 overflow-y-auto bg-[#050505] text-white">
      <div className="flex justify-between items-end border-b border-[#222] pb-4 mb-6">
        <div>
          <h2 className="text-2xl font-black text-white tracking-tight flex items-center gap-3">
            <Activity className="w-6 h-6 text-violet-500" /> Quantum Analytics
          </h2>
          <p className="text-xs text-neutral-500 mt-1 uppercase tracking-widest">Centro de Comando Financiero</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setShowDrawdown(false)}
            className={`px-3 py-1.5 text-xs rounded-lg transition-all ${!showDrawdown ? 'bg-violet-600 text-white' : 'bg-[#1a1a1a] text-neutral-400 hover:text-white'}`}
          >
            Equity Curve
          </button>
          <button
            onClick={() => setShowDrawdown(true)}
            className={`px-3 py-1.5 text-xs rounded-lg transition-all ${showDrawdown ? 'bg-red-600 text-white' : 'bg-[#1a1a1a] text-neutral-400 hover:text-white'}`}
          >
            Drawdown
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        <div className="bg-[#0a0a0a] border border-[#222] rounded-xl p-4 animate-fadeIn">
          <p className="text-[10px] text-neutral-500 uppercase tracking-widest mb-2 flex items-center gap-2">
            <TrendingUp className="w-3 h-3" /> Total PnL
          </p>
          <p className={`text-2xl font-black ${kpi.totalPnL >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
            {kpi.totalPnL >= 0 ? '+' : ''}${kpi.totalPnL.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
        </div>

        <div className="bg-[#0a0a0a] border border-[#222] rounded-xl p-4 animate-fadeIn">
          <p className="text-[10px] text-neutral-500 uppercase tracking-widest mb-2 flex items-center gap-2">
            <Target className="w-3 h-3 text-violet-400" /> Win Rate
          </p>
          <p className="text-2xl font-black text-white">{kpi.winRate.toFixed(1)}%</p>
        </div>

        <div className="bg-[#0a0a0a] border border-[#222] rounded-xl p-4 animate-fadeIn">
          <p className="text-[10px] text-neutral-500 uppercase tracking-widest mb-2 flex items-center gap-2">
            <Percent className={`w-3 h-3 ${kpi.profitFactor >= 1.5 ? 'text-emerald-400' : 'text-amber-400'}`} /> Profit Factor
          </p>
          <p className={`text-2xl font-black ${kpi.profitFactor >= 1.5 ? 'text-emerald-400' : 'text-amber-400'}`}>
            {kpi.profitFactor >= 999 ? '∞' : kpi.profitFactor.toFixed(2)}
          </p>
        </div>

        <div className="bg-[#0a0a0a] border border-[#222] rounded-xl p-4 animate-fadeIn">
          <p className="text-[10px] text-neutral-500 uppercase tracking-widest mb-2 flex items-center gap-2">
            <Zap className="w-3 h-3 text-cyan-400" /> Sharpe Ratio
          </p>
          <p className={`text-2xl font-black ${kpi.sharpeRatio >= 1 ? 'text-emerald-400' : kpi.sharpeRatio >= 0 ? 'text-amber-400' : 'text-red-400'}`}>
            {kpi.sharpeRatio.toFixed(2)}
          </p>
        </div>

        <div className="bg-[#0a0a0a] border border-[#222] rounded-xl p-4 animate-fadeIn">
          <p className="text-[10px] text-neutral-500 uppercase tracking-widest mb-2 flex items-center gap-2">
            <AlertTriangle className="w-3 h-3 text-red-400" /> Max Drawdown
          </p>
          <p className="text-2xl font-black text-red-400">
            -${kpi.maxDrawdown.toLocaleString('en-US', { minimumFractionDigits: 2 })} ({kpi.maxDrawdownPercent.toFixed(1)}%)
          </p>
        </div>

        <div className="bg-[#0a0a0a] border border-[#222] rounded-xl p-4 animate-fadeIn">
          <p className="text-[10px] text-neutral-500 uppercase tracking-widest mb-2 flex items-center gap-2">
            <BarChart3 className="w-3 h-3 text-blue-400" /> Avg Trade
          </p>
          <p className={`text-2xl font-black ${kpi.avgTrade >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
            {kpi.avgTrade >= 0 ? '+' : ''}${kpi.avgTrade.toFixed(2)}
          </p>
        </div>

        <div className="bg-[#0a0a0a] border border-[#222] rounded-xl p-4 animate-fadeIn">
          <p className="text-[10px] text-neutral-500 uppercase tracking-widest mb-2 flex items-center gap-2">
            <Layers className="w-3 h-3 text-cyan-400" /> Total Trades
          </p>
          <p className="text-2xl font-black text-white">{kpi.totalTrades}</p>
        </div>

        <div className="bg-[#0a0a0a] border border-[#222] rounded-xl p-4 animate-fadeIn">
          <p className="text-[10px] text-neutral-500 uppercase tracking-widest mb-2 flex items-center gap-2">
            <TrendingUp className="w-3 h-3 text-green-400" /> Expectancy
          </p>
          <p className={`text-2xl font-black ${kpi.expectancy >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
            {kpi.expectancy >= 0 ? '+' : ''}${kpi.expectancy.toFixed(2)}
          </p>
        </div>

        <div className="bg-[#0a0a0a] border border-[#222] rounded-xl p-4 animate-fadeIn">
          <p className="text-[10px] text-neutral-500 uppercase tracking-widest mb-2 flex items-center gap-2">
            <Timer className="w-3 h-3 text-violet-400" /> Avg Duration
          </p>
          <p className="text-2xl font-black text-white">
            {kpi.avgDurationMs > 0 ? (kpi.avgDurationMs / 3600000).toFixed(1) + 'h' : 'N/A'}
          </p>
        </div>

        <div className="bg-[#0a0a0a] border border-[#222] rounded-xl p-4 animate-fadeIn">
          <p className="text-[10px] text-neutral-500 uppercase tracking-widest mb-2 flex items-center gap-2">
            <Flame className="w-3 h-3 text-orange-400" /> Consec. Wins
          </p>
          <p className="text-2xl font-black text-orange-400">{kpi.consecutiveWins}</p>
        </div>

        <div className="bg-[#0a0a0a] border border-[#222] rounded-xl p-4 animate-fadeIn">
          <p className="text-[10px] text-neutral-500 uppercase tracking-widest mb-2 flex items-center gap-2">
            <Flame className="w-3 h-3 text-red-400" /> Consec. Losses
          </p>
          <p className="text-2xl font-black text-red-400">{kpi.consecutiveLosses}</p>
        </div>

        <div className="bg-[#0a0a0a] border border-[#222] rounded-xl p-4 animate-fadeIn">
          <p className="text-[10px] text-neutral-500 uppercase tracking-widest mb-2 flex items-center gap-2">
            <RotateCcw className="w-3 h-3 text-cyan-400" /> Recovery Factor
          </p>
          <p className={`text-2xl font-black ${kpi.recoveryFactor >= 1.5 ? 'text-emerald-400' : kpi.recoveryFactor >= 0 ? 'text-amber-400' : 'text-red-400'}`}>
            {kpi.recoveryFactor >= 999 ? '∞' : kpi.recoveryFactor.toFixed(2)}
          </p>
        </div>

        <div className="bg-[#0a0a0a] border border-[#222] rounded-xl p-4 animate-fadeIn">
          <p className="text-[10px] text-neutral-500 uppercase tracking-widest mb-2 flex items-center gap-2">
            <Gauge className="w-3 h-3 text-purple-400" /> Ulcer Index
          </p>
          <p className={`text-2xl font-black ${kpi.ulcerIndex < 5 ? 'text-emerald-400' : kpi.ulcerIndex < 10 ? 'text-amber-400' : 'text-red-400'}`}>
            {kpi.ulcerIndex.toFixed(2)}
          </p>
        </div>
      </div>

      <div className="h-[400px] relative border border-[#222] rounded-xl bg-[#0a0a0a] overflow-hidden mb-6">
        <div className="absolute top-4 left-4 z-10 flex items-center gap-4">
          <div>
            <p className="text-[10px] text-neutral-500 uppercase tracking-widest">{showDrawdown ? 'Drawdown' : 'Equity Curve'}</p>
            <p className="text-lg font-bold text-violet-400" id="chart-legend">
              ${(10000 + kpi.totalPnL).toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </p>
          </div>
          <div ref={tooltipRef} className="hidden bg-[#111] border border-[#333] p-2 rounded-lg" />
        </div>
        {loading && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#0a0a0a]/80 z-20">
            <div className="w-8 h-8 border-2 border-violet-500/30 border-t-violet-500 rounded-full animate-spin"></div>
          </div>
        )}
        {error && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#0a0a0a]/80 z-20">
            <p className="text-red-400 text-sm">{error}</p>
          </div>
        )}
        {!loading && !error && trades.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#0a0a0a]/80 z-20">
            <p className="text-neutral-500 text-sm">No hay trades disponibles</p>
          </div>
        )}
        <div ref={chartContainerRef} className="absolute inset-0" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
        <div className="bg-[#0a0a0a] border border-[#222] rounded-xl p-5">
          <p className="text-[10px] text-neutral-500 uppercase tracking-widest mb-4 flex items-center gap-2">
            <Activity className="w-3 h-3" /> Distribución Wins vs Losses
          </p>
          <div className="flex items-center gap-4">
            <div className="flex-1 h-4 bg-[#1a1a1a] rounded-full overflow-hidden flex">
              <div 
                className="h-full bg-emerald-500 transition-all duration-500"
                style={{ width: `${winLossRatio}%` }}
              />
              <div 
                className="h-full bg-red-500 transition-all duration-500"
                style={{ width: `${lossRatio}%` }}
              />
            </div>
          </div>
          <div className="flex items-center justify-between mt-3 text-xs">
            <span className="flex items-center gap-2">
              <div className="w-3 h-3 rounded-full bg-emerald-500"></div>
              <span className="text-emerald-400 font-bold">{kpi.wins}</span>
              <span className="text-neutral-500">Wins ({winLossRatio.toFixed(1)}%)</span>
            </span>
            <span className="flex items-center gap-2">
              <div className="w-3 h-3 rounded-full bg-red-500"></div>
              <span className="text-red-400 font-bold">{kpi.losses}</span>
              <span className="text-neutral-500">Losses ({lossRatio.toFixed(1)}%)</span>
            </span>
          </div>
        </div>

        <div className="bg-[#0a0a0a] border border-[#222] rounded-xl p-5">
          <p className="text-[10px] text-neutral-500 uppercase tracking-widest mb-4 flex items-center gap-2">
            <TrendingUp className="w-3 h-3 text-emerald-400" /> Win/Loss Promedio
          </p>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="text-xs text-neutral-500">Avg Win</p>
              <p className="text-xl font-bold text-emerald-400">+${kpi.avgWin.toFixed(2)}</p>
            </div>
            <div>
              <p className="text-xs text-neutral-500">Avg Loss</p>
              <p className="text-xl font-bold text-red-400">-${Math.abs(kpi.avgLoss).toFixed(2)}</p>
            </div>
          </div>
          <div className="mt-4 pt-4 border-t border-[#222] grid grid-cols-2 gap-4">
            <div>
              <p className="text-xs text-neutral-500">Best Trade</p>
              <p className="text-lg font-bold text-emerald-400">+${kpi.biggestWin.toFixed(2)}</p>
            </div>
            <div>
              <p className="text-xs text-neutral-500">Worst Trade</p>
              <p className="text-lg font-bold text-red-400">${kpi.biggestLoss.toFixed(2)}</p>
            </div>
          </div>
        </div>

        <div className="bg-[#0a0a0a] border border-[#222] rounded-xl p-5">
          <p className="text-[10px] text-neutral-500 uppercase tracking-widest mb-4 flex items-center gap-2">
            <Percent className="w-3 h-3" /> Ratio Analysis
          </p>
          <div className="space-y-3">
            <div className="flex justify-between items-center">
              <span className="text-xs text-neutral-500">Risk/Reward Ratio</span>
              <span className="text-sm font-bold text-white">
                {kpi.avgLoss > 0 ? (kpi.avgWin / Math.abs(kpi.avgLoss)).toFixed(2) : 'N/A'}
              </span>
            </div>
            <div className="w-full h-2 bg-[#1a1a1a] rounded-full overflow-hidden">
              <div 
                className="h-full bg-violet-500 transition-all duration-500"
                style={{ width: `${Math.min((kpi.profitFactor / 3) * 100, 100)}%` }}
              />
            </div>
            <div className="flex justify-between items-center pt-2 border-t border-[#222]">
              <span className="text-xs text-neutral-500">Calmar Ratio</span>
              <span className="text-sm font-bold text-white">
                {kpi.maxDrawdown > 0 ? (kpi.totalPnL / kpi.maxDrawdown).toFixed(2) : '∞'}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="bg-[#0a0a0a] border border-[#222] rounded-xl p-5">
        <p className="text-[10px] text-neutral-500 uppercase tracking-widest mb-4 flex items-center gap-2">
          <Clock className="w-3 h-3" /> Últimos 10 Trades
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-neutral-500 border-b border-[#222]">
                <th className="text-left py-2 px-2">Símbolo</th>
                <th className="text-left py-2 px-2">Side</th>
                <th className="text-right py-2 px-2">Entry</th>
                <th className="text-right py-2 px-2">Exit</th>
                <th className="text-right py-2 px-2">PnL</th>
                <th className="text-right py-2 px-2">Fecha</th>
              </tr>
            </thead>
            <tbody>
              {recentTrades.map((trade) => {
                const pnl = trade.pnl || trade.netPnl || 0;
                const isWin = pnl > 0;
                return (
                  <tr key={trade.id} className="border-b border-[#1a1a1a] hover:bg-[#111] transition-colors">
                    <td className="py-2 px-2 font-medium text-white">{trade.symbol}</td>
                    <td className={`py-2 px-2 ${(trade.side === 'LONG' || trade.side === 'buy') ? 'text-emerald-400' : 'text-red-400'}`}>
                      {trade.side.toUpperCase()}
                    </td>
                    <td className="py-2 px-2 text-right text-neutral-400">${trade.entryPrice?.toFixed(2)}</td>
                    <td className="py-2 px-2 text-right text-neutral-400">${trade.exitPrice?.toFixed(2)}</td>
                    <td className={`py-2 px-2 text-right font-bold ${isWin ? 'text-emerald-400' : 'text-red-400'}`}>
                      {isWin ? '+' : ''}${pnl.toFixed(2)}
                    </td>
                    <td className="py-2 px-2 text-right text-neutral-500">
                      {trade.exitTime ? new Date(trade.exitTime).toLocaleDateString() : 'N/A'}
                    </td>
                  </tr>
                );
              })}
              {recentTrades.length === 0 && (
                <tr>
                  <td colSpan={6} className="text-center py-8 text-neutral-500">No hay trades recientes</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default SwarmAnalyticsView;
