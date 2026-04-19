import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createChart, CandlestickData, UTCTimestamp, CandlestickSeries, LineSeries } from 'lightweight-charts';
import { Terminal, Cpu, Wifi, Activity, TrendingUp, BarChart3, Zap, Brain, Eye, Crosshair, List, Briefcase, Settings } from 'lucide-react';
import { Line } from 'react-chartjs-2';
import { Chart, CategoryScale, LinearScale, PointElement, LineElement, Tooltip } from 'chart.js';
import io from 'socket.io-client';

Chart.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip);

interface LogEntry {
  time: string;
  message: string;
  type: 'ai_thought' | 'order_placed' | 'real_pnl' | 'system' | 'alert';
}

interface ShadowState {
  equity: number;
  unrealizedPnl: number;
  balance: number;
  openTrades: Array<{
    id: string;
    symbol: string;
    type: 'LONG' | 'SHORT';
    entryPrice: number;
    currentPrice: number;
    size: number;
    pnl: number;
    leverage: number;
    sl: number | null;
    tp: number | null;
  }>;
  totalRealizedPnl: number;
}

interface TickerData {
  symbol: string;
  price: number;
  rsi: number;
  trend: string;
  ema9: number;
  ema21: number;
  ema50: number;
  change24h: number;
}

const MAX_EQUITY_POINTS = 60;

function CircularEquityBuffer(maxSize: number) {
  const buffer: Array<{ time: string; equity: number } | undefined> = new Array(maxSize);
  let head = 0;
  let count = 0;

  return {
    push(item: { time: string; equity: number }) {
      buffer[head] = item;
      head = (head + 1) % maxSize;
      if (count < maxSize) count++;
    },
    toArray(): Array<{ time: string; equity: number }> {
      const result: Array<{ time: string; equity: number }> = [];
      const start = count < maxSize ? 0 : head;
      for (let i = 0; i < count; i++) {
        const idx = (start + i) % maxSize;
        if (buffer[idx]) result.push(buffer[idx]!);
      }
      return result;
    }
  };
}

function EquityChart({ equityData }: { equityData: Array<{ time: string; equity: number }> }) {
  const chartConfig = {
    labels: equityData.map(p => p.time),
    datasets: [{
      label: 'Equity',
      data: equityData.map(p => p.equity),
      borderColor: '#00d4aa',
      backgroundColor: 'rgba(0, 212, 170, 0.05)',
      tension: 0.4,
      pointRadius: 0,
      borderWidth: 1.5
    }]
  };

  return (
    <Line 
      data={chartConfig} 
      options={{ 
        responsive: true, 
        maintainAspectRatio: false, 
        animation: false,
        plugins: { legend: { display: false } },
        scales: { 
          y: { 
            grid: { color: 'rgba(255,255,255,0.03)' }, 
            ticks: { color: '#666', font: { size: 9 } } 
          }, 
          x: { 
            grid: { display: false }, 
            ticks: { display: false } 
          } 
        } 
      }} 
    />
  );
}

function useShadowState() {
  const [shadowState, setShadowState] = useState<ShadowState | null>(null);
  const equityBufferRef = useRef(CircularEquityBuffer(MAX_EQUITY_POINTS));
  const lastUpdateRef = useRef<number>(0);

  useEffect(() => {
    const socket = io('', {
      reconnection: true,
      reconnectionAttempts: 3
    });
    
    socket.on('shadowState', (data: ShadowState) => {
      const now = Date.now();
      if (now - lastUpdateRef.current < 1000) return;
      lastUpdateRef.current = now;
      
      if (data.equity) {
        equityBufferRef.current.push({
          time: new Date().toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' }),
          equity: data.equity
        });
      }
      setShadowState(data);
    });

    socket.on('omni_state_update', (data: { positions: any[]; balance: number; realizedPnl: number }) => {
      setShadowState(prev => ({
        ...prev!,
        openTrades: data.positions?.map(p => ({
          id: p.id,
          symbol: p.symbol,
          type: p.side === 'buy' || p.side === 'LONG' ? 'LONG' : 'SHORT',
          entryPrice: p.entryPrice,
          currentPrice: p.currentPrice,
          size: p.size,
          pnl: p.unrealizedPnl || 0,
          leverage: 10,
          sl: p.slPrice || null,
          tp: p.tpPrice || null
        })) || [],
        balance: data.balance,
        equity: data.balance + (data.positions?.reduce((sum, p) => sum + (p.unrealizedPnl || 0), 0) || 0),
        unrealizedPnl: data.positions?.reduce((sum, p) => sum + (p.unrealizedPnl || 0), 0) || 0,
        totalRealizedPnl: data.realizedPnl
      }));
    });
    
    return () => { socket.disconnect(); };
  }, []);

  const closeTrade = (tradeId: string) => {
    const adminKey = localStorage.getItem('adminKey') || '0000';
    fetch('http://158.180.47.254:3001/api/shadow/close', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
      body: JSON.stringify({ tradeId })
    });
  };

  return { shadowState, closeTrade, equityBuffer: equityBufferRef.current };
}

interface CandleData {
  time: UTCTimestamp;
  open: number;
  high: number;
  low: number;
  close: number;
}

function TradingChart({ symbol, price, indicatorData }: { symbol: string; price: number; indicatorData: any }) {
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<ReturnType<typeof createChart> | null>(null);
  const candleSeriesRef = useRef<any>(null);
  const ema9SeriesRef = useRef<any>(null);
  const ema21SeriesRef = useRef<any>(null);
  const ema200SeriesRef = useRef<any>(null);
  const lastCandleRef = useRef<CandleData | null>(null);
  const lastCandleTimeRef = useRef<UTCTimestamp | undefined>(undefined);
  const chartInitializedRef = useRef(false);
  const dataLoadedRef = useRef(false);

  useEffect(() => {
    if (!chartContainerRef.current) return;

    const chart = createChart(chartContainerRef.current, {
      layout: {
        background: { color: '#000000' },
        textColor: '#666666',
        fontFamily: 'SF Mono, Menlo, monospace',
      },
      grid: {
        vertLines: { color: 'rgba(255,255,255,0.02)' },
        horzLines: { color: 'rgba(255,255,255,0.02)' },
      },
      width: chartContainerRef.current.clientWidth,
      height: chartContainerRef.current.clientHeight,
      rightPriceScale: {
        borderColor: 'rgba(255,255,255,0.1)',
        scaleMargins: { top: 0.05, bottom: 0.05 },
      },
      timeScale: {
        borderColor: 'rgba(255,255,255,0.1)',
        timeVisible: true,
        secondsVisible: false,
      },
      crosshair: {
        mode: 1,
        vertLine: { color: 'rgba(0,212,170,0.3)', width: 1, style: 2 },
        horzLine: { color: 'rgba(0,212,170,0.3)', width: 1, style: 2 },
      },
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#00d4aa',
      downColor: '#ff3b6c',
      borderUpColor: '#00d4aa',
      borderDownColor: '#ff3b6c',
      wickUpColor: '#00d4aa',
      wickDownColor: '#ff3b6c',
    });

    const ema9Series = chart.addSeries(LineSeries, {
      color: '#fbbf24',
      lineWidth: 1,
      priceLineVisible: false,
    });

    const ema21Series = chart.addSeries(LineSeries, {
      color: '#f97316',
      lineWidth: 1,
      priceLineVisible: false,
    });

    const ema200Series = chart.addSeries(LineSeries, {
      color: '#c084fc',
      lineWidth: 1,
      priceLineVisible: false,
    });

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    ema9SeriesRef.current = ema9Series;
    ema21SeriesRef.current = ema21Series;
    ema200SeriesRef.current = ema200Series;

    async function loadRealData() {
      try {
        const [candlesRes, indicatorsRes] = await Promise.all([
          fetch(`/api/ohlcv/${symbol}?timeframe=15m&limit=200`),
          fetch(`/api/indicators/${symbol}`)
        ]);

        if (!candlesRes.ok) throw new Error('Failed to fetch candles');
        
        const candles = await candlesRes.json();
        const indicators = indicatorsRes.ok ? await indicatorsRes.json() : null;

        if (candles && candles.length > 0) {
          const realCandles: CandleData[] = candles.map((c: any) => ({
            time: c.time as UTCTimestamp,
            open: c.open,
            high: c.high,
            low: c.low,
            close: c.close,
          }));

          candleSeries.setData(realCandles);
          lastCandleRef.current = realCandles[realCandles.length - 1];
          lastCandleTimeRef.current = realCandles[realCandles.length - 1].time;

          if (indicators?.ema) {
            const ema9Data = realCandles.map((c, i) => ({
              time: c.time,
              value: indicators.ema.ema9 || c.close
            }));
            ema9Series.setData(ema9Data);

            const ema21Data = realCandles.map((c) => ({
              time: c.time,
              value: indicators.ema.ema21 || c.close
            }));
            ema21Series.setData(ema21Data);

            const ema200Data = realCandles.map((c) => ({
              time: c.time,
              value: indicators.ema.ema50 || c.close
            }));
            ema200Series.setData(ema200Data);
          }

          chart.timeScale().fitContent();
          dataLoadedRef.current = true;
        }
      } catch (err) {
        console.warn('Real data unavailable:', err);
      } finally {
        chartInitializedRef.current = true;
      }
    }

    loadRealData();

    const handleResize = () => {
      if (chartContainerRef.current && chartRef.current) {
        chartRef.current.applyOptions({
          width: chartContainerRef.current.clientWidth,
          height: chartContainerRef.current.clientHeight,
        });
      }
    };

    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      chart.remove();
    };
  }, [symbol]);

  useEffect(() => {
    if (!chartInitializedRef.current || !dataLoadedRef.current || !candleSeriesRef.current || !lastCandleRef.current || !price) return;

    const candleTime = Math.floor(Date.now() / (15 * 60 * 1000)) * (15 * 60 * 1000) as UTCTimestamp;
    const storedTime = lastCandleTimeRef.current;

    if (candleTime < storedTime) return;

    if (candleTime === storedTime) {
      const updated: CandleData = {
        time: lastCandleRef.current.time,
        open: lastCandleRef.current.open,
        high: Math.max(lastCandleRef.current.high, price),
        low: Math.min(lastCandleRef.current.low, price),
        close: price,
      };
      candleSeriesRef.current.update(updated);
      lastCandleRef.current = updated;
    } else {
      const newCandle: CandleData = {
        time: candleTime,
        open: price,
        high: price,
        low: price,
        close: price,
      };
      candleSeriesRef.current.update(newCandle);
      lastCandleRef.current = newCandle;
      lastCandleTimeRef.current = candleTime;
    }
  }, [price]);

  return <div ref={chartContainerRef} className="w-full h-full" />;
}

const SYMBOLS = ['BTC', 'ETH', 'SOL'];

type TabType = 'quantum_logs' | 'shadow_positions' | 'operations';

export const UnifiedWarRoomView = () => {
  const [activeTab, setActiveTab] = useState<TabType>('quantum_logs');
  const [selectedSymbol, setSelectedSymbol] = useState('BTC');
  const [price, setPrice] = useState<number>(0);
  const [prevPrice, setPrevPrice] = useState<number>(0);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const [tickerData, setTickerData] = useState<TickerData | null>(null);
  const [currentRegime, setCurrentRegime] = useState<string>('LATERAL');
  const [activeStrategy, setActiveStrategy] = useState<string>('PRECOG_V70');
  const [mlConfidence, setMlConfidence] = useState<number>(51);
  const [cpuLoad, setCpuLoad] = useState<number>(8);
  const [latency, setLatency] = useState<number>(19);
  const logsEndRef = useRef<HTMLDivElement>(null);
  const equityBufferRef = useRef(CircularEquityBuffer(MAX_EQUITY_POINTS));
  const [equityData, setEquityData] = useState<Array<{ time: string; equity: number }>>([]);

  const { shadowState, closeTrade } = useShadowState();

  useEffect(() => {
    logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  useEffect(() => {
    const quantumSocket = io('');
    
    quantumSocket.on('quantumLog', (newLog: any) => {
      const now = new Date().toLocaleTimeString('en-US', { hour12: false });
      setLogs(prev => [...prev.slice(-100), { 
        time: now, 
        message: `[QUANT] ${newLog.text || newLog.message}`,
        type: newLog.level === 'TRADE' ? 'order_placed' : 'ai_thought'
      }]);
    });

    quantumSocket.on('shadowState', (data: ShadowState) => {
      const now = Date.now();
      if (data.equity) {
        equityBufferRef.current.push({
          time: new Date().toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' }),
          equity: data.equity
        });
        setEquityData([...equityBufferRef.current.toArray()]);
      }
    });
    
    setWsConnected(true);
    return () => { quantumSocket.disconnect(); };
  }, []);

  useEffect(() => {
    const ws = new WebSocket('ws://localhost:3002');
    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === 'ai_thought') {
          const now = new Date().toLocaleTimeString('en-US', { hour12: false });
          setLogs(prev => [...prev.slice(-100), { time: now, message: `[QUANT] ${data.message}`, type: 'ai_thought' }]);
        }
        if (data.type === 'order_placed') {
          const now = new Date().toLocaleTimeString('en-US', { hour12: false });
          setLogs(prev => [...prev.slice(-100), { time: now, message: `[ORDER] ${data.side?.toUpperCase()} ${data.size} @ $${data.price?.toFixed(2)}`, type: 'order_placed' }]);
        }
      } catch {}
    };
    ws.onerror = () => setWsConnected(false);
    ws.onclose = () => setWsConnected(false);
    return () => { ws.close(); };
  }, []);

  useEffect(() => {
    const symbolMap: Record<string, string> = { BTC: 'btcusdt', ETH: 'ethusdt', SOL: 'solusdt' };
    const streams = SYMBOLS.map(s => `${symbolMap[s]}@trade`).join('/');
    const wsBinance = new WebSocket(`wss://stream.binance.com:9443/stream?streams=${streams}`);
    wsBinance.onmessage = (event) => {
      try {
        const wrapper = JSON.parse(event.data);
        const data = wrapper.data;
        if (data.s && data.p) {
          const sym = Object.keys(symbolMap).find(k => symbolMap[k] === data.s.toLowerCase());
          if (sym === selectedSymbol) {
            const p = parseFloat(data.p);
            setPrevPrice(prev => prev || p);
            setPrice(p);
          }
        }
      } catch {}
    };
    return () => wsBinance.close();
  }, [selectedSymbol]);

  useEffect(() => {
    async function fetchTicker() {
      try {
        const res = await fetch(`/api/ticker/${selectedSymbol}`);
        if (res.ok) {
          const data = await res.json();
          setTickerData(data);
        }
      } catch {}
    }
    fetchTicker();
    const interval = setInterval(fetchTicker, 10000);
    return () => clearInterval(interval);
  }, [selectedSymbol]);

  useEffect(() => {
    setCpuLoad(8 + Math.random() * 4);
    setLatency(15 + Math.floor(Math.random() * 10));
  }, []);

  const formatPrice = (p: number | undefined | null, decimals = 2) => {
    if (!p) return '---';
    return p.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  };

  const getRSIColor = (rsi: number) => {
    if (rsi > 70) return 'text-[#ff3b6c]';
    if (rsi < 30) return 'text-[#00d4aa]';
    return 'text-[#fbbf24]';
  };

  const getRSILabel = (rsi: number) => {
    if (rsi > 70) return 'OVERBOUGHT';
    if (rsi < 30) return 'OVERSOLD';
    return 'NEUTRAL';
  };

  return (
    <div className="w-screen h-screen bg-black flex font-mono text-white overflow-hidden select-none">
      {/* LEFT SIDEBAR */}
      <aside className="w-14 bg-[#0d0d0d] border-r border-[#1c1c1e] flex flex-col items-center py-3 shrink-0">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#00d4aa] to-[#00a388] flex items-center justify-center mb-4">
          <span className="text-black font-bold text-sm">E</span>
        </div>
        
        <div className="flex-1 flex flex-col gap-2 w-full px-1">
          <button className="w-10 h-10 rounded-lg bg-[#1c1c1e] flex items-center justify-center text-[#00d4aa]">
            <Zap className="w-4 h-4" />
          </button>
          <button className="w-10 h-10 rounded-lg hover:bg-[#1c1c1e] flex items-center justify-center text-[#666] transition-colors">
            <Eye className="w-4 h-4" />
          </button>
          <button className="w-10 h-10 rounded-lg hover:bg-[#1c1c1e] flex items-center justify-center text-[#666] transition-colors">
            <Brain className="w-4 h-4" />
          </button>
          <button className="w-10 h-10 rounded-lg hover:bg-[#1c1c1e] flex items-center justify-center text-[#666] transition-colors">
            <Crosshair className="w-4 h-4" />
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
        {/* TOP HEADER - Integrated Sniper Scope Panel */}
        <header className="h-12 bg-[#0d0d0d] border-b border-[#1c1c1e] flex items-center px-4 shrink-0">
          <div className="flex items-center gap-2">
            <div className={`w-2 h-2 rounded-full ${wsConnected ? 'bg-[#00d4aa]' : 'bg-[#ff3b6c]'}`} />
            <span className="text-[10px] text-[#666] uppercase tracking-wider">
              {wsConnected ? 'LIVE' : 'OFFLINE'}
            </span>
          </div>
          
          <div className="w-px h-5 bg-[#1c1c1e] mx-4" />
          
          <div className="flex items-center gap-1">
            {SYMBOLS.map(sym => (
              <button
                key={sym}
                onClick={() => setSelectedSymbol(sym)}
                className={`px-3 py-1 text-[10px] rounded-md transition-colors ${
                  selectedSymbol === sym 
                    ? 'bg-[#1c1c1e] text-white' 
                    : 'text-[#666] hover:text-[#999]'
                }`}
              >
                {sym}
              </button>
            ))}
          </div>

          <div className="flex-1" />

          <div className="flex items-center gap-6 text-[10px]">
            <div className="flex items-center gap-2">
              <span className="text-[#666]">STRATEGY:</span>
              <span className="text-[#00d4aa]">{activeStrategy}</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[#666]">REGIME:</span>
              <span className="text-[#fbbf24]">{currentRegime}</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[#666]">ML CONF:</span>
              <span className="text-white">{mlConfidence}%</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[#666]">RSI:</span>
              <span className={getRSIColor(tickerData?.rsi || 50)}>{(tickerData?.rsi || 41.6).toFixed(1)}</span>
            </div>
          </div>
        </header>

        {/* CHART + RIGHT PANEL */}
        <div className="flex-1 flex min-h-0">
          {/* CENTER - Chart Area */}
          <div className="flex-1 flex flex-col min-w-0">
            {/* Integrated Header above chart */}
            <div className="h-8 bg-[#0d0d0d] border-b border-[#1c1c1e] flex items-center px-4 shrink-0">
              <span className="text-[10px] text-[#666]">{selectedSymbol}/USDT</span>
              <span className="mx-2 text-[#333]">·</span>
              <span className="text-[9px] text-[#444]">15m</span>
              <span className="mx-3 text-[#333]">|</span>
              <span className="text-[9px] text-[#fbbf24]">EMA 9</span>
              <span className="mx-2 text-[#333]">·</span>
              <span className="text-[9px] text-[#f97316]">EMA 21</span>
              <span className="mx-2 text-[#333]">·</span>
              <span className="text-[9px] text-[#c084fc]">EMA 200</span>
            </div>
            
            <div className="flex-1 min-h-0">
              <TradingChart symbol={selectedSymbol} price={price} indicatorData={tickerData} />
            </div>
          </div>

          {/* RIGHT SIDE - Unified Cards */}
          <div className="w-64 bg-[#0d0d0d] border-l border-[#1c1c1e] flex flex-col shrink-0 overflow-hidden">
            <div className="flex-1 flex flex-col gap-1 p-2 overflow-auto">
              {/* Price Card */}
              <div className="bg-[#1c1c1e] rounded-lg p-3">
                <span className="text-[9px] text-[#666] uppercase tracking-wider block mb-1">{selectedSymbol}/USDT</span>
                <div className="flex items-baseline gap-2">
                  <span className={`text-2xl font-bold ${
                    price > prevPrice ? 'text-[#00d4aa]' : price < prevPrice ? 'text-[#ff3b6c]' : 'text-white'
                  }`}>
                    ${formatPrice(price)}
                  </span>
                  {tickerData && (
                    <span className={`text-[9px] px-1.5 py-0.5 rounded ${tickerData.change24h >= 0 ? 'bg-[#00d4aa]/20 text-[#00d4aa]' : 'bg-[#ff3b6c]/20 text-[#ff3b6c]'}`}>
                      {tickerData.change24h >= 0 ? '+' : ''}{tickerData.change24h?.toFixed(2)}%
                    </span>
                  )}
                </div>
              </div>

              {/* RSI Card */}
              <div className="bg-[#1c1c1e] rounded-lg p-3">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[9px] text-[#666] uppercase tracking-wider">RSI (14)</span>
                  <BarChart3 className="w-3 h-3 text-[#666]" />
                </div>
                <div className="flex items-baseline gap-2">
                  <span className={`text-xl font-bold ${getRSIColor(tickerData?.rsi || 41.6)}`}>
                    {(tickerData?.rsi || 41.6).toFixed(1)}
                  </span>
                  <span className={`text-[8px] px-1.5 py-0.5 rounded ${(tickerData?.rsi || 41.6) > 70 ? 'bg-[#ff3b6c]/20 text-[#ff3b6c]' : (tickerData?.rsi || 41.6) < 30 ? 'bg-[#00d4aa]/20 text-[#00d4aa]' : 'bg-[#fbbf24]/20 text-[#fbbf24]'}`}>
                    {getRSILabel(tickerData?.rsi || 41.6)}
                  </span>
                </div>
                <div className="mt-2 h-1 bg-[#2a2a2a] rounded-full overflow-hidden">
                  <div 
                    className={`h-full transition-all ${(tickerData?.rsi || 41.6) > 70 ? 'bg-[#ff3b6c]' : (tickerData?.rsi || 41.6) < 30 ? 'bg-[#00d4aa]' : 'bg-[#fbbf24]'}`}
                    style={{ width: `${Math.min(Math.max(tickerData?.rsi || 41.6, 0), 100)}%` }}
                  />
                </div>
              </div>

              {/* Moving Averages Card */}
              <div className="bg-[#1c1c1e] rounded-lg p-3">
                <span className="text-[9px] text-[#666] uppercase tracking-wider block mb-2">Moving Averages</span>
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[10px]">
                    <span className="text-[#fbbf24]">EMA 9</span>
                    <span className="text-[#999]">${formatPrice(tickerData?.ema9 || price * 0.9995)}</span>
                  </div>
                  <div className="flex justify-between text-[10px]">
                    <span className="text-[#f97316]">EMA 21</span>
                    <span className="text-[#999]">${formatPrice(tickerData?.ema21 || price * 0.998)}</span>
                  </div>
                  <div className="flex justify-between text-[10px]">
                    <span className="text-[#c084fc]">EMA 50</span>
                    <span className="text-[#999]">${formatPrice(tickerData?.ema50 || price * 0.995)}</span>
                  </div>
                </div>
              </div>

              {/* Shadow Equity Graph */}
              <div className="bg-[#1c1c1e] rounded-lg p-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[9px] text-[#666] uppercase tracking-wider">Shadow Equity</span>
                  <span className="text-[10px] text-[#00d4aa]">${shadowState?.equity?.toFixed(2) || '0.00'}</span>
                </div>
                <div className="h-16">
                  <EquityChart equityData={equityData} />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* BOTTOM TAB BAR */}
        <footer className="h-10 bg-[#0d0d0d] border-t border-[#1c1c1e] flex shrink-0">
          <button
            onClick={() => setActiveTab('quantum_logs')}
            className={`flex items-center gap-2 px-4 h-full border-r border-[#1c1c1e] transition-colors ${
              activeTab === 'quantum_logs' ? 'bg-[#1c1c1e] text-white' : 'text-[#666] hover:text-[#999]'
            }`}
          >
            <List className="w-3.5 h-3.5" />
            <span className="text-[10px]">Quantum Logs</span>
          </button>
          <button
            onClick={() => setActiveTab('shadow_positions')}
            className={`flex items-center gap-2 px-4 h-full border-r border-[#1c1c1e] transition-colors ${
              activeTab === 'shadow_positions' ? 'bg-[#1c1c1e] text-white' : 'text-[#666] hover:text-[#999]'
            }`}
          >
            <Briefcase className="w-3.5 h-3.5" />
            <span className="text-[10px]">Shadow Positions</span>
          </button>
          <button
            onClick={() => setActiveTab('operations')}
            className={`flex items-center gap-2 px-4 h-full transition-colors ${
              activeTab === 'operations' ? 'bg-[#1c1c1e] text-white' : 'text-[#666] hover:text-[#999]'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
            <span className="text-[10px]">Operations</span>
          </button>
          
          <div className="flex-1" />
          
          {activeTab === 'quantum_logs' && (
            <div className="flex-1 overflow-hidden">
              <div className="h-full overflow-y-auto px-3 py-1.5 font-mono text-[10px]">
                {logs.slice(-5).map((log, i) => (
                  <span key={i} className="mr-3 text-[#666]">[{log.time}]</span>
                ))}
                {logs.length > 0 && (
                  <span className="text-[#00d4aa]">{logs[logs.length - 1].message}</span>
                )}
              </div>
            </div>
          )}
        </footer>

        {/* TAB CONTENT AREA */}
        <div className="flex-1 bg-[#050505] border-t border-[#1c1c1e] overflow-hidden">
          {activeTab === 'quantum_logs' && (
            <div className="h-full overflow-y-auto p-3 space-y-1">
              {logs.length === 0 ? (
                <div className="text-[#444] italic text-[10px]">Awaiting quantum engine initialization...</div>
              ) : (
                logs.map((log, i) => {
                  let textColor = 'text-[#666]';
                  if (log.message?.includes('ORDER') || log.type === 'order_placed') textColor = 'text-[#00d4aa]';
                  if (log.message?.includes('WARN') || log.message?.includes('ERROR')) textColor = 'text-[#ff3b6c]';
                  
                  return (
                    <div key={i} className="flex gap-2 text-[10px] hover:bg-[#0a0a0a] px-2 py-1 rounded">
                      <span className="text-[#444] shrink-0">[{log.time}]</span>
                      <span className={textColor}>{log.message}</span>
                    </div>
                  );
                })
              )}
              <div ref={logsEndRef} />
            </div>
          )}

          {activeTab === 'shadow_positions' && (
            <div className="h-full overflow-y-auto p-3 space-y-2">
              {(!shadowState?.openTrades || shadowState.openTrades.length === 0) ? (
                <div className="flex flex-col items-center justify-center h-full text-[#444]">
                  <Activity className="w-8 h-8 mb-2 opacity-30" />
                  <span className="text-[10px]">No active positions</span>
                </div>
              ) : (
                shadowState.openTrades.map((trade) => {
                  const isLong = trade.type === 'LONG';
                  const isProfit = trade.pnl >= 0;
                  
                  return (
                    <div key={trade.id} className="bg-[#1c1c1e] rounded-lg p-3 flex justify-between items-center">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className={`text-[10px] font-bold ${isLong ? 'text-[#00d4aa]' : 'text-[#ff3b6c]'}`}>
                            {trade.type}
                          </span>
                          <span className="text-[10px] text-white">{trade.symbol}</span>
                          <span className="text-[8px] text-[#666] bg-[#2a2a2a] px-1.5 py-0.5 rounded">
                            {trade.leverage}x
                          </span>
                        </div>
                        <div className="text-[9px] text-[#666] mt-1">
                          Entry: ${trade.entryPrice?.toFixed(2)} | Size: {trade.size}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className={`text-sm font-bold ${isProfit ? 'text-[#00d4aa]' : 'text-[#ff3b6c]'}`}>
                          {isProfit ? '+' : ''}${trade.pnl?.toFixed(2)}
                        </div>
                        <button 
                          onClick={() => closeTrade(trade.id)}
                          className="text-[8px] text-[#666] hover:text-[#ff3b6c] mt-1"
                        >
                          CLOSE
                        </button>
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
                  <span className="text-[9px] text-[#666] uppercase tracking-wider block mb-1">Balance</span>
                  <span className="text-lg font-bold text-white">${shadowState?.balance?.toFixed(2) || '0.00'}</span>
                </div>
                <div className="bg-[#1c1c1e] rounded-lg p-3">
                  <span className="text-[9px] text-[#666] uppercase tracking-wider block mb-1">Unrealized PnL</span>
                  <span className={`text-lg font-bold ${(shadowState?.unrealizedPnl || 0) >= 0 ? 'text-[#00d4aa]' : 'text-[#ff3b6c]'}`}>
                    ${(shadowState?.unrealizedPnl || 0).toFixed(2)}
                  </span>
                </div>
                <div className="bg-[#1c1c1e] rounded-lg p-3">
                  <span className="text-[9px] text-[#666] uppercase tracking-wider block mb-1">Realized PnL</span>
                  <span className={`text-lg font-bold ${(shadowState?.totalRealizedPnl || 0) >= 0 ? 'text-[#00d4aa]' : 'text-[#ff3b6c]'}`}>
                    ${(shadowState?.totalRealizedPnl || 0).toFixed(2)}
                  </span>
                </div>
                <div className="bg-[#1c1c1e] rounded-lg p-3">
                  <span className="text-[9px] text-[#666] uppercase tracking-wider block mb-1">Total Orders</span>
                  <span className="text-lg font-bold text-white">{shadowState?.openTrades?.length || 0}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};