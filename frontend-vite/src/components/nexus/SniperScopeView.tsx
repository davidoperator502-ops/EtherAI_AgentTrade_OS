import React, { useEffect, useRef, useState } from 'react';
import { createChart, CrosshairMode, IChartApi, ISeriesApi, CandlestickSeries, LineSeries, HistogramSeries, CandlestickData, LineData, HistogramData, Time } from 'lightweight-charts';

interface KLine {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

interface Trade {
  time: number;
  side: 'LONG' | 'SHORT';
  entryPrice?: number;
  netPnl?: number;
  position?: 'aboveBar' | 'belowBar';
  color?: string;
  shape?: 'arrowUp' | 'arrowDown';
  text?: string;
  size?: number;
}

interface PriceLines {
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  direction: 'LONG' | 'SHORT';
}

interface SniperScopeProps {
  klines: KLine[];
  trades: Trade[];
  currentRegime: string;
  activeStrategy: string;
  mlConfidence: number;
  symbol?: string;
  timeframe?: string;
  priceLines?: PriceLines | null;
}

const TIMEFRAMES = ['1m', '15m', '1h', '4h', '1d'];
const SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'ADAUSDT', 'BNBUSDT'];

export default function SniperScopeView({ klines, trades, currentRegime, activeStrategy, mlConfidence, symbol = 'BTCUSDT', timeframe = '1m', priceLines }: SniperScopeProps) {
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candlestickSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const ema9SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const ema21SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const ema200SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const lastCandleRef = useRef<{time: number; open: number; high: number; low: number; close: number; volume: number} | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const loadedRef = useRef(false);
  
  const [currentSymbol, setCurrentSymbol] = useState(symbol);
  const [currentTimeframe, setCurrentTimeframe] = useState(timeframe);
  const [emaValues, setEmaValues] = useState({ ema9: 0, ema21: 0, ema200: 0 });
  const [rsiValue, setRsiValue] = useState(50);
  const lastEmaRef = useRef<{ema9: number; ema21: number; ema200: number; prices: number[]}>({ ema9: 0, ema21: 0, ema200: 0, prices: [] });

  const closeWebSocket = () => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
  };

  const fetchHistoricalData = async (sym: string, tf: string): Promise<CandlestickData<Time>[]> => {
    try {
      const intervalMap: Record<string, string> = {
        '1m': '1m', '15m': '15m', '1h': '1h', '4h': '4h', '1d': '1d'
      };
      const interval = intervalMap[tf] || '15m';
      const symbolWithSuffix = sym.endsWith('USDT') ? sym : `${sym}USDT`;
      
      const limitMap: Record<string, number> = {
        '1m': 10080,
        '15m': 672,
        '1h': 168,
        '4h': 42,
        '1d': 7
      };
      const limit = limitMap[tf] || 200;
      
      const response = await fetch(`https://api.binance.com/api/v3/klines?symbol=${symbolWithSuffix}&interval=${interval}&limit=${limit}`);
      
      if (!response.ok) {
        console.warn(`Binance API error: ${response.status} for symbol ${symbolWithSuffix}`);
        return [];
      }
      
      const data = await response.json();
      
      return data.map((k: any[]) => ({
        time: Math.floor(k[0] / 1000) as Time,
        open: parseFloat(k[1]),
        high: parseFloat(k[2]),
        low: parseFloat(k[3]),
        close: parseFloat(k[4])
      }));
    } catch (error) {
      console.warn('Failed to fetch historical data:', error);
      return [];
    }
  };

  const calculateEMA = (prices: number[], period: number): number[] => {
    const k = 2 / (period + 1);
    const ema: number[] = [];
    
    if (prices.length === 0) return ema;
    
    let sum = 0;
    for (let i = 0; i < Math.min(period, prices.length); i++) {
      sum += prices[i];
      ema.push(i === period - 1 ? sum / period : prices[i]);
    }
    
    for (let i = period; i < prices.length; i++) {
      const prevEma = ema[i - 1];
      ema.push(prices[i] * k + prevEma * (1 - k));
    }
    
    while (ema.length < prices.length) {
      ema.push(ema[ema.length - 1]);
    }
    
    return ema;
  };

  const calculateEMAValue = (prevEma: number, currentPrice: number, period: number): number => {
    if (prevEma === 0) return currentPrice;
    const k = 2 / (period + 1);
    return currentPrice * k + prevEma * (1 - k);
  };

  const calculateRSI = (prices: number[], period: number = 14): number => {
    if (prices.length < period + 1) return 50;
    
    let gains = 0, losses = 0;
    for (let i = 1; i <= period; i++) {
      const change = prices[i] - prices[i - 1];
      if (change > 0) gains += change;
      else losses -= change;
    }
    let avgGain = gains / period;
    let avgLoss = losses / period;
    
    for (let i = period; i < prices.length; i++) {
      const change = prices[i] - prices[i - 1];
      const gain = change > 0 ? change : 0;
      const loss = change < 0 ? -change : 0;
      avgGain = (avgGain * (period - 1) + gain) / period;
      avgLoss = (avgLoss * (period - 1) + loss) / period;
    }
    
    const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
    return 100 - 100 / (1 + rs);
  };

  useEffect(() => {
    loadedRef.current = false;
    closeWebSocket();
    
    if (!chartContainerRef.current) return;

    if (chartRef.current) {
      chartRef.current.remove();
    }

    const chart = createChart(chartContainerRef.current, {
      layout: { 
        background: { color: '#000000' }, 
        textColor: '#8E8E93',
        fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif'
      },
      grid: { 
        vertLines: { color: '#2C2C2E', style: 1 }, 
        horzLines: { color: '#2C2C2E', style: 1 } 
      },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { 
        borderColor: '#2C2C2E',
        scaleMargins: { top: 0.05, bottom: 0.25 }
      },
      timeScale: { 
        borderColor: '#2C2C2E', 
        timeVisible: true,
        secondsVisible: false,
        barSpacing: 3,
        rightOffset: 12,
        fixLeftEdge: true,
        lockVisibleTimeRangeOnResize: true
      },
      handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: true },
      handleScale: { mouseWheel: true, pinch: true, axisPressedMouseMove: true },
    });
    chartRef.current = chart;

    setTimeout(() => {
      chart.applyOptions({ 
        layout: { 
          background: { color: '#000000' }, 
          textColor: '#8E8E93' 
        }
      });
    }, 100);

    const candlestickSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#32D74B', 
      downColor: '#FF453A', 
      borderVisible: false, 
      wickUpColor: '#32D74B', 
      wickDownColor: '#FF453A',
      visible: true
    });
    candlestickSeriesRef.current = candlestickSeries as ISeriesApi<'Candlestick'>;

    const ema9Series = chart.addSeries(LineSeries, {
      color: '#FFD60A',
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: true,
    });
    ema9SeriesRef.current = ema9Series as ISeriesApi<'Line'>;

    const ema21Series = chart.addSeries(LineSeries, {
      color: '#FF9F0A',
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: true,
    });
    ema21SeriesRef.current = ema21Series as ISeriesApi<'Line'>;

    const ema200Series = chart.addSeries(LineSeries, {
      color: '#FF375F',
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: true,
    });
    ema200SeriesRef.current = ema200Series as ISeriesApi<'Line'>;

    const volumeSeries = chart.addSeries(HistogramSeries, {
      color: '#64D2FF',
      priceFormat: { type: 'volume' },
      priceScaleId: 'volume',
      lastValueVisible: true,
    });
    volumeSeriesRef.current = volumeSeries as ISeriesApi<'Histogram'>;
    chart.priceScale('volume').applyOptions({
      scaleMargins: { top: 0.8, bottom: 0 },
    });

    const initChart = async () => {
      const historicalData = await fetchHistoricalData(currentSymbol, currentTimeframe);
      
      if (historicalData.length > 0) {
        candlestickSeriesRef.current?.setData(historicalData);
        
        const closePrices = historicalData.map(c => c.close);
        const ema9Values = calculateEMA(closePrices, 9);
        const ema21Values = calculateEMA(closePrices, 21);
        const ema200Values = calculateEMA(closePrices, 200);

        if (ema9Values.length > 0) {
          lastEmaRef.current = {
            ema9: ema9Values[ema9Values.length - 1],
            ema21: ema21Values[ema21Values.length - 1],
            ema200: ema200Values[ema200Values.length - 1],
            prices: closePrices
          };
          setEmaValues({
            ema9: ema9Values[ema9Values.length - 1],
            ema21: ema21Values[ema21Values.length - 1],
            ema200: ema200Values[ema200Values.length - 1]
          });
          setRsiValue(calculateRSI(closePrices, 14));
        }

        const ema9Data: LineData<Time>[] = ema9Values.map((value, i) => ({
          time: historicalData[i].time,
          value: value
        }));
        const ema21Data: LineData<Time>[] = ema21Values.map((value, i) => ({
          time: historicalData[i].time,
          value: value
        }));
        const ema200Data: LineData<Time>[] = ema200Values.map((value, i) => ({
          time: historicalData[i].time,
          value: value
        }));

        ema9SeriesRef.current?.setData(ema9Data);
        ema21SeriesRef.current?.setData(ema21Data);
        ema200SeriesRef.current?.setData(ema200Data);

        chartRef.current?.timeScale().fitContent();
        loadedRef.current = true;
      }

      const wsSymbol = currentSymbol.endsWith('USDT') ? currentSymbol.toLowerCase() : `${currentSymbol}USDT`.toLowerCase();
      const ws = new WebSocket(`wss://stream.binance.com:9443/ws/${wsSymbol}@kline_${currentTimeframe}`);
      
      ws.onmessage = (event) => {
        if (!loadedRef.current || !chartRef.current || !candlestickSeriesRef.current) return;
        
        try {
          if (chartRef.current && typeof (chartRef.current as any)._id === 'undefined') return;
        } catch (e) {
          return;
        }
        
        try {
          const message = JSON.parse(event.data);
          const candle = message.k;
          
          const currentCandleTime = Math.floor(candle.t / 1000);
          const closePrice = parseFloat(candle.c);
          
          if (!chartRef.current || !candlestickSeriesRef.current) return;
          
          if (lastCandleRef.current && lastCandleRef.current.time === currentCandleTime) {
            const updatedCandle: CandlestickData<Time> = {
              time: lastCandleRef.current.time as Time,
              open: lastCandleRef.current.open,
              high: Math.max(lastCandleRef.current.high, parseFloat(candle.h)),
              low: Math.min(lastCandleRef.current.low, parseFloat(candle.l)),
              close: closePrice
            };
            lastCandleRef.current = {
              time: lastCandleRef.current.time,
              open: lastCandleRef.current.open,
              high: Math.max(lastCandleRef.current.high, parseFloat(candle.h)),
              low: Math.min(lastCandleRef.current.low, parseFloat(candle.l)),
              close: closePrice,
              volume: lastCandleRef.current.volume
            };
            candlestickSeriesRef.current?.update(updatedCandle);
            
            const newEma9 = calculateEMAValue(lastEmaRef.current.ema9, closePrice, 9);
            const newEma21 = calculateEMAValue(lastEmaRef.current.ema21, closePrice, 21);
            const newEma200 = calculateEMAValue(lastEmaRef.current.ema200, closePrice, 200);
            
            lastEmaRef.current = { ema9: newEma9, ema21: newEma21, ema200: newEma200, prices: [...lastEmaRef.current.prices, closePrice] };
            setEmaValues({ ema9: newEma9, ema21: newEma21, ema200: newEma200 });
            setRsiValue(calculateRSI(lastEmaRef.current.prices, 14));
            
            ema9SeriesRef.current?.update({ time: lastCandleRef.current.time as Time, value: newEma9 });
            ema21SeriesRef.current?.update({ time: lastCandleRef.current.time as Time, value: newEma21 });
            ema200SeriesRef.current?.update({ time: lastCandleRef.current.time as Time, value: newEma200 });
          } else {
            lastCandleRef.current = {
              time: currentCandleTime,
              open: parseFloat(candle.o),
              high: parseFloat(candle.h),
              low: parseFloat(candle.l),
              close: closePrice,
              volume: parseFloat(candle.v) || 0
            };
            
            const newEma9 = calculateEMAValue(lastEmaRef.current.ema9, closePrice, 9);
            const newEma21 = calculateEMAValue(lastEmaRef.current.ema21, closePrice, 21);
            const newEma200 = calculateEMAValue(lastEmaRef.current.ema200, closePrice, 200);
            
            lastEmaRef.current = { ema9: newEma9, ema21: newEma21, ema200: newEma200, prices: lastEmaRef.current.prices.concat(closePrice) };
          }
        } catch (e: any) {
          if (e.message && e.message.includes('disposed')) {
            closeWebSocket();
            return;
          }
          console.warn('WebSocket update error:', e);
        }
      };

      wsRef.current = ws;
    };

    initChart();

    return () => {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      closeWebSocket();
      if (chartRef.current) {
        chartRef.current.remove();
        chartRef.current = null;
      }
      candlestickSeriesRef.current = null;
      ema9SeriesRef.current = null;
      ema21SeriesRef.current = null;
      ema200SeriesRef.current = null;
      volumeSeriesRef.current = null;
      loadedRef.current = false;
    };
  }, [currentSymbol, currentTimeframe]);

  useEffect(() => {
    if (!chartRef.current || !candlestickSeriesRef.current || !ema9SeriesRef.current || !ema21SeriesRef.current || !ema200SeriesRef.current) return;
    
    if (klines && klines.length > 0) {
      const uniqueKlines = klines.reduce((acc: KLine[], k) => {
        const timeKey = Math.floor(k.time / 1000);
        const existing = acc.find(x => Math.floor(x.time / 1000) === timeKey);
        if (!existing) {
          acc.push(k);
        } else if (k.close !== undefined) {
          Object.assign(existing, k);
        }
        return acc;
      }, []);
      
      uniqueKlines.sort((a, b) => Math.floor(a.time / 1000) - Math.floor(b.time / 1000));
      
      const formatTime = (timestamp: number): Time => {
        return timestamp > 10000000000 ? Math.floor(timestamp / 1000) as Time : timestamp as Time;
      };
      
      const formattedData: CandlestickData<Time>[] = uniqueKlines.map(k => ({
        time: formatTime(k.time),
        open: k.open,
        high: k.high,
        low: k.low,
        close: k.close
      }));
      candlestickSeriesRef.current.setData(formattedData);

      const closePrices = formattedData.map(c => c.close);
      const ema9Values = calculateEMA(closePrices, 9);
      const ema21Values = calculateEMA(closePrices, 21);
      const ema200Values = calculateEMA(closePrices, 200);

      if (ema9Values.length > 0) {
        lastEmaRef.current = {
          ema9: ema9Values[ema9Values.length - 1],
          ema21: ema21Values[ema21Values.length - 1],
          ema200: ema200Values[ema200Values.length - 1],
          prices: closePrices
        };
        setEmaValues({
          ema9: ema9Values[ema9Values.length - 1],
          ema21: ema21Values[ema21Values.length - 1],
          ema200: ema200Values[ema200Values.length - 1]
        });
        setRsiValue(calculateRSI(closePrices, 14));
      }

      const ema9Data: LineData<Time>[] = ema9Values.map((value, i) => ({
        time: formattedData[i].time,
        value: value
      }));
      const ema21Data: LineData<Time>[] = ema21Values.map((value, i) => ({
        time: formattedData[i].time,
        value: value
      }));
      const ema200Data: LineData<Time>[] = ema200Values.map((value, i) => ({
        time: formattedData[i].time,
        value: value
      }));

      ema9SeriesRef.current.setData(ema9Data);
      ema21SeriesRef.current.setData(ema21Data);
      ema200SeriesRef.current.setData(ema200Data);

      if (uniqueKlines[0]?.volume !== undefined) {
        const volumeData: HistogramData<Time>[] = uniqueKlines.map(k => ({
          time: formatTime(k.time),
          value: k.volume || 0,
          color: k.close >= k.open ? '#64D2FF' : '#FF453A'
        }));
        volumeSeriesRef.current?.setData(volumeData);
      }

      chartRef.current.timeScale().fitContent();
    }

    if (trades && trades.length > 0) {
      const markers = trades
        .filter(trade => trade.time)
        .map(trade => {
          if (trade.text && trade.position) {
            return {
              time: Math.floor(trade.time / 1000) as Time,
              position: trade.position,
              color: trade.color || '#00e5ff',
              shape: trade.shape || 'arrowUp',
              size: trade.size || 1,
              text: trade.text
            };
          }
          return {
            time: Math.floor(trade.time / 1000) as Time,
            position: trade.side === 'LONG' ? 'belowBar' : 'aboveBar',
            color: trade.side === 'LONG' ? '#0A84FF' : '#FFD60A',
            shape: trade.side === 'LONG' ? 'arrowUp' : 'arrowDown',
            size: 1,
            text: trade.side === 'LONG' 
              ? `LONG @ $${Number(trade.entryPrice || 0).toFixed(2)}`
              : `SHORT @ $${Number(trade.entryPrice || 0).toFixed(2)}${trade.netPnl ? `\nPnL: $${Number(trade.netPnl).toFixed(2)}` : ''}`
          };
        });
      markers.sort((a, b) => (a.time as number) - (b.time as number));
      try {
        if (candlestickSeriesRef.current && typeof (candlestickSeriesRef.current as any).setMarkers === 'function') {
          (candlestickSeriesRef.current as any).setMarkers(markers);
        }
      } catch (e) {
        console.warn('[SniperScope] Error applying markers:', e);
      }
    }

    if (priceLines && candlestickSeriesRef.current) {
      try {
        const existingPriceLines = (candlestickSeriesRef.current as any).priceLines?.() || [];
        existingPriceLines.forEach((pline: any) => {
          try { pline.remove(); } catch {}
        });
        
        if (priceLines.entryPrice > 0) {
          candlestickSeriesRef.current.createPriceLine({
            price: priceLines.entryPrice,
            color: priceLines.direction === 'LONG' ? '#00ff41' : '#ff3333',
            lineWidth: 2,
            lineStyle: 2,
            axisLabelVisible: true,
            title: `ENTRY $${priceLines.entryPrice.toFixed(2)}`
          });
        }
        
        if (priceLines.stopLoss > 0) {
          candlestickSeriesRef.current.createPriceLine({
            price: priceLines.stopLoss,
            color: '#ff3333',
            lineWidth: 1,
            lineStyle: 2,
            axisLabelVisible: true,
            title: `SL $${priceLines.stopLoss.toFixed(2)}`
          });
        }
        
        if (priceLines.takeProfit > 0) {
          candlestickSeriesRef.current.createPriceLine({
            price: priceLines.takeProfit,
            color: '#00ff41',
            lineWidth: 1,
            lineStyle: 2,
            axisLabelVisible: true,
            title: `TP $${priceLines.takeProfit.toFixed(2)}`
          });
        }
      } catch (e) {
        console.warn('[SniperScope] Error applying price lines:', e);
      }
    }

    const handleResize = () => {
      if (chartContainerRef.current && chartRef.current) {
        chartRef.current.applyOptions({ 
          width: chartContainerRef.current.clientWidth,
          height: chartContainerRef.current.clientHeight 
        });
      }
    };
    window.addEventListener('resize', handleResize);
    handleResize();

    return () => {
      window.removeEventListener('resize', handleResize);
    };
  }, [klines, trades]);

  const handleTimeframeChange = (tf: string) => {
    loadedRef.current = false;
    setCurrentTimeframe(tf);
    lastEmaRef.current = { ema9: 0, ema21: 0, ema200: 0, prices: [] };
    setEmaValues({ ema9: 0, ema21: 0, ema200: 0 });
    setRsiValue(50);
    lastCandleRef.current = null;
  };

  const handleSymbolChange = (sym: string) => {
    loadedRef.current = false;
    setCurrentSymbol(sym);
    lastEmaRef.current = { ema9: 0, ema21: 0, ema200: 0, prices: [] };
    setEmaValues({ ema9: 0, ema21: 0, ema200: 0 });
    setRsiValue(50);
    lastCandleRef.current = null;
  };

  const getRegimeColor = (regime: string) => {
    switch (regime?.toUpperCase()) {
      case 'BULL': return 'text-[#32D74B]';
      case 'BEAR': return 'text-[#FF453A]';
      default: return 'text-[#8E8E93]';
    }
  };

  useEffect(() => {
    if (!chartRef.current || !trades || trades.length === 0 || !klines || klines.length === 0) return;

    const tradeTimes = trades
      .map(t => t.time)
      .filter(t => t > 0)
      .sort((a, b) => a - b);

    if (tradeTimes.length === 0) return;

    const firstTradeTime = Math.min(...tradeTimes);
    const lastTradeTime = Math.max(...tradeTimes);

    const klineTimes = klines.map(k => k.time).sort((a, b) => a - b);
    const firstKlineTime = klineTimes[0];
    const lastKlineTime = klineTimes[klineTimes.length - 1];

    if (firstTradeTime < firstKlineTime || lastTradeTime > lastKlineTime) {
      chartRef.current.timeScale().fitContent();
      return;
    }

    const padding = Math.max(10, (lastTradeTime - firstTradeTime) * 0.3);
    const fromTime = firstTradeTime - padding;
    const toTime = lastTradeTime + padding;

    try {
      chartRef.current.timeScale().setVisibleLogicalRange({
        from: fromTime,
        to: toTime
      });
    } catch (e) {
      console.warn('[SniperScope] Auto-zoom error:', e);
      chartRef.current.timeScale().fitContent();
    }
  }, [trades, klines]);

  return (
    <div ref={chartContainerRef} className="absolute inset-0" />
  );
}