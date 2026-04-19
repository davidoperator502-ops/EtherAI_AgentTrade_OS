import { useState, useEffect } from 'react';
import { socketManager } from '@/lib/BinanceSocketManager';

interface CandleData {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

export const useBinanceKlines = (symbol = 'btcusdt', interval = '1m', limit = 100): CandleData[] => {
  const [candles, setCandles] = useState<CandleData[]>([]);

  useEffect(() => {
    const fetchHistorical = async () => {
      try {
        const response = await fetch(
          `https://api.binance.com/api/v3/klines?symbol=${symbol.toUpperCase()}&interval=${interval}&limit=${limit}`
        );
        const data = await response.json();
        const formatted = data.map((k: any[]) => ({
          time: Math.floor(k[0] / 1000),
          open: parseFloat(k[1]),
          high: parseFloat(k[2]),
          low: parseFloat(k[3]),
          close: parseFloat(k[4])
        }));
        setCandles(formatted);
      } catch (err) {
        console.error('Failed to fetch historical klines:', err);
      }
    };

    fetchHistorical();
  }, [symbol, interval, limit]);

  useEffect(() => {
    const handleKline = (data: any) => {
      const kline = data.k;

      setCandles(prev => {
        const newCandle = {
          time: Math.floor(kline.t / 1000),
          open: parseFloat(kline.o),
          high: parseFloat(kline.h),
          low: parseFloat(kline.l),
          close: parseFloat(kline.c)
        };

        const updated = [...prev];
        if (updated.length > 0 && updated[updated.length - 1].time === newCandle.time) {
          updated[updated.length - 1] = newCandle;
        } else {
          updated.push(newCandle);
          if (updated.length > limit) {
            updated.shift();
          }
        }
        return updated;
      });
    };

    const unsubscribe = socketManager.subscribe(symbol, `kline_${interval}`, handleKline);

    return () => {
      unsubscribe();
    };
  }, [symbol, interval, limit]);

  return candles;
};
