import React, { useEffect, useRef } from 'react';
import { createChart, IChartApi, ISeriesApi, CandlestickSeries, LineSeries, Time } from 'lightweight-charts';

interface MiniChartProps {
  klines?: Array<{
    time: number;
    open: number;
    high: number;
    low: number;
    close: number;
  }>;
  entryPrice?: number;
  side?: 'LONG' | 'SHORT';
  symbol?: string;
  height?: number;
}

export default function MiniSniperScope({ klines = [], entryPrice, side, symbol = 'BTCUSDT', height = 200 }: MiniChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candlestickSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);

  useEffect(() => {
    if (!containerRef.current || klines.length === 0) return;

    const chart = createChart(containerRef.current, {
      width: containerRef.current.clientWidth || 400,
      height: height,
      layout: {
        background: { color: '#0a0a0a' },
        textColor: '#888',
      },
      grid: {
        vertLines: { color: '#1a1a1a' },
        horzLines: { color: '#1a1a1a' },
      },
      timeScale: {
        borderColor: '#222',
        timeVisible: true,
        secondsVisible: false,
      },
      rightPriceScale: {
        borderColor: '#222',
      },
    });

    const candlestickSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#00ff41',
      downColor: '#ff3333',
      borderVisible: false,
      wickUpColor: '#00ff41',
      wickDownColor: '#ff3333',
    });
    candlestickSeriesRef.current = candlestickSeries as ISeriesApi<'Candlestick'>;

    const formattedData = klines.map(k => ({
      time: Math.floor(k.time / 1000) as Time,
      open: k.open,
      high: k.high,
      low: k.low,
      close: k.close,
    }));

    candlestickSeriesRef.current.setData(formattedData);

    if (entryPrice && side) {
      const entryTime = klines[klines.length - 1]?.time || Date.now();
      const markerColor = side === 'LONG' ? '#00e5ff' : '#ffea00';
      const markerShape = side === 'LONG' ? 'arrowUp' : 'arrowDown';
      
      try {
        (candlestickSeriesRef.current as any).setMarkers([{
          time: Math.floor(entryTime / 1000) as Time,
          position: side === 'LONG' ? 'belowBar' : 'aboveBar',
          color: markerColor,
          shape: markerShape,
          text: `${side} @ $${entryPrice.toFixed(2)}`,
        }]);
      } catch (e) {
        console.warn('[MiniSniper] Markers not supported');
      }
    }

    chartRef.current = chart;
    chart.timeScale().fitContent();

    return () => {
      chart.remove();
    };
  }, [klines, entryPrice, side, height]);

  if (klines.length === 0) {
    return (
      <div className="flex items-center justify-center bg-black/40 border border-white/10 rounded-lg" style={{ height }}>
        <span className="text-neutral-500 text-xs">Cargando datos...</span>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="rounded-lg overflow-hidden border border-white/10" />
  );
}