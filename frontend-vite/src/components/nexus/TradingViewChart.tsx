import { useEffect, useRef, useState } from 'react';
import { createChart, ColorType, CrosshairMode, CandlestickSeries, LineSeries, Time } from 'lightweight-charts';

interface TradingViewChartProps {
  symbol?: string;
  interval?: string;
  height?: number;
}

interface BinanceKline {
  0: number;
  1: string;
  2: string;
  3: string;
  4: string;
  5: string;
}

interface CandleData {
  time: Time;
  open: number;
  high: number;
  low: number;
  close: number;
}

export default function TradingViewChart({ 
  symbol = 'BTCUSDT', 
  interval = '1h',
  height = 400 
}: TradingViewChartProps) {
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<ReturnType<typeof createChart> | null>(null);
  const candleSeriesRef = useRef<ReturnType<typeof CandlestickSeries.prototype.api> | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const [lastPrice, setLastPrice] = useState<number>(0);
  const [priceChange, setPriceChange] = useState<number>(0);
  const [isConnected, setIsConnected] = useState(false);

  useEffect(() => {
    if (!chartContainerRef.current) return;

    const chart = createChart(chartContainerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: '#0f172a' },
        textColor: '#94a3b8',
      },
      grid: {
        vertLines: { color: '#1e293b' },
        horzLines: { color: '#1e293b' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: '#06b6d4',
          width: 1,
          style: 2,
          labelBackgroundColor: '#06b6d4',
        },
        horzLine: {
          color: '#06b6d4',
          width: 1,
          style: 2,
          labelBackgroundColor: '#06b6d4',
        },
      },
      rightPriceScale: {
        borderColor: '#334155',
        scaleMargins: { top: 0.1, bottom: 0.1 },
      },
      timeScale: {
        borderColor: '#334155',
        timeVisible: true,
        secondsVisible: false,
      },
      width: chartContainerRef.current.clientWidth,
      height: height,
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#10b981',
      downColor: '#ef4444',
      borderUpColor: '#10b981',
      borderDownColor: '#ef4444',
      wickUpColor: '#10b981',
      wickDownColor: '#ef4444',
    });

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;

    const loadHistoricalData = async () => {
      try {
        const response = await fetch(
          `https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=100`
        );
        const data: BinanceKline[] = await response.json();

        const candleData: CandleData[] = data.map((k) => ({
          time: (k[0] / 1000) as Time,
          open: parseFloat(k[1]),
          high: parseFloat(k[2]),
          low: parseFloat(k[3]),
          close: parseFloat(k[4]),
        }));

        candleSeries.setData(candleData);

        if (candleData.length > 0) {
          setLastPrice(candleData[candleData.length - 1].close);
          const firstPrice = candleData[0].open;
          const change = ((candleData[candleData.length - 1].close - firstPrice) / firstPrice) * 100;
          setPriceChange(change);
        }

        chart.timeScale().fitContent();
      } catch (error) {
        console.error('[TradingViewChart] Error loading historical data:', error);
      }
    };

    const connectWebSocket = () => {
      const ws = new WebSocket(
        `wss://stream.binance.com:9443/ws/${symbol.toLowerCase()}@kline_${interval}`
      );

      ws.onopen = () => {
        console.log('[TradingViewChart] WebSocket connected');
        setIsConnected(true);
      };

      ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        const kline = data.k;

        const update: CandleData = {
          time: (kline.t / 1000) as Time,
          open: parseFloat(kline.o),
          high: parseFloat(kline.h),
          low: parseFloat(kline.l),
          close: parseFloat(kline.c),
        };

        candleSeries.update(update);
        setLastPrice(parseFloat(kline.c));
        
        const openPrice = parseFloat(kline.o);
        const change = ((parseFloat(kline.c) - openPrice) / openPrice) * 100;
        setPriceChange(change);
      };

      ws.onclose = () => {
        console.log('[TradingViewChart] WebSocket disconnected, reconnecting...');
        setIsConnected(false);
        setTimeout(connectWebSocket, 3000);
      };

      ws.onerror = (error) => {
        console.error('[TradingViewChart] WebSocket error:', error);
      };

      wsRef.current = ws;
    };

    loadHistoricalData();
    connectWebSocket();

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
      if (wsRef.current) {
        wsRef.current.close();
      }
      if (chartRef.current) {
        chartRef.current.remove();
      }
    };
  }, [symbol, interval, height]);

  return (
    <div className="rounded-3xl border border-slate-700/50 backdrop-blur-sm bg-slate-900/50 overflow-hidden">
      <div className="flex items-center justify-between px-6 py-4 border-b border-slate-700/50">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <span className="text-2xl font-bold text-white">{symbol.replace('USDT', '/USDT')}</span>
            <div className={`flex items-center gap-1 px-2 py-1 rounded-lg ${priceChange >= 0 ? 'bg-emerald-500/20' : 'bg-red-500/20'}`}>
              <span className={`text-sm font-mono ${priceChange >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                {priceChange >= 0 ? '+' : ''}{priceChange.toFixed(2)}%
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-2xl font-mono font-bold text-cyan-400">
              ${lastPrice.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <div className={`w-2 h-2 rounded-full ${isConnected ? 'bg-emerald-400 animate-pulse' : 'bg-red-400'}`} />
            <span className="text-xs text-slate-400">{isConnected ? 'LIVE' : 'CONNECTING'}</span>
          </div>
          <span className="text-xs text-slate-500 font-mono">{interval.toUpperCase()}</span>
        </div>
      </div>
      <div ref={chartContainerRef} className="w-full" />
      <div className="flex items-center justify-between px-6 py-2 border-t border-slate-700/30 bg-slate-900/30">
        <div className="flex items-center gap-4 text-xs text-slate-500">
          <span className="flex items-center gap-1">
            <span className="w-3 h-3 rounded bg-emerald-500" />
            <span>Bullish</span>
          </span>
          <span className="flex items-center gap-1">
            <span className="w-3 h-3 rounded bg-red-500" />
            <span>Bearish</span>
          </span>
        </div>
        <span className="text-xs text-slate-600">Powered by TradingView Lightweight Charts v5</span>
      </div>
    </div>
  );
}
