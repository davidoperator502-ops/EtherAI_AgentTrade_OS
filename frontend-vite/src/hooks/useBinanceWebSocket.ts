import { useState, useEffect, useRef } from 'react';
import { socketManager } from '@/lib/BinanceSocketManager';

interface BinanceLiveData {
  price: number;
  prevPrice: number;
  isUp: boolean;
  volume: number;
  status: 'CONECTANDO...' | 'SYSTEM ONLINE' | 'LIVE DATA' | 'ERROR DE CONEXIÓN' | 'OFFLINE';
}

export const useBinanceWebSocket = (symbol = 'btcusdt'): BinanceLiveData => {
  const [liveData, setLiveData] = useState<BinanceLiveData>({
    price: 0,
    prevPrice: 0,
    isUp: true,
    volume: 0,
    status: 'CONECTANDO...'
  });

  const prevPriceRef = useRef<number>(0);

  useEffect(() => {
    const handleTrade = (data: any) => {
      const currentPrice = parseFloat(data.p);
      const currentVolume = parseFloat(data.q);

      setLiveData(prev => {
        if (prev.price === currentPrice) return prev;

        return {
          price: currentPrice,
          prevPrice: prev.price || prevPriceRef.current,
          isUp: currentPrice >= (prev.price || prevPriceRef.current),
          volume: currentVolume,
          status: 'LIVE DATA'
        };
      });

      prevPriceRef.current = currentPrice;
    };

    const unsubscribe = socketManager.subscribe(symbol, 'trade', handleTrade);

    return () => {
      unsubscribe();
    };
  }, [symbol]);

  useEffect(() => {
    const checkStatus = () => {
      const status = socketManager.getStatus(symbol, 'trade');
      if (status !== 'CONECTANDO...' && status !== 'CONNECTANDO...') {
        setLiveData(prev => {
          if (prev.status === status) return prev;
          return { ...prev, status: status as BinanceLiveData['status'] };
        });
      }
    };

    const interval = setInterval(checkStatus, 1000);
    return () => clearInterval(interval);
  }, [symbol]);

  return liveData;
};
