import { useState, useEffect, useRef } from 'react';
import { socketManager } from '@/lib/BinanceSocketManager';

interface OrderBookLevel {
  price: string;
  quantity: string;
}

interface OrderBookData {
  bids: OrderBookLevel[];
  asks: OrderBookLevel[];
  lastUpdateId: number;
  status: 'CONECTANDO...' | 'SYSTEM ONLINE' | 'LIVE DATA' | 'ERROR DE CONEXIÓN' | 'OFFLINE';
}

export const useBinanceOrderBook = (symbol = 'btcusdt', limit = 20): OrderBookData => {
  const [orderBook, setOrderBook] = useState<OrderBookData>({
    bids: [],
    asks: [],
    lastUpdateId: 0,
    status: 'CONECTANDO...'
  });

  const lastUpdateRef = useRef<number>(0);

  useEffect(() => {
    const handleDepth = (data: any) => {
      if (data.lastUpdateId <= lastUpdateRef.current) return;
      lastUpdateRef.current = data.lastUpdateId;

      setOrderBook({
        bids: data.bids || [],
        asks: data.asks || [],
        lastUpdateId: data.lastUpdateId || 0,
        status: 'LIVE DATA'
      });
    };

    const unsubscribe = socketManager.subscribe(symbol, `depth${limit}@100ms`, handleDepth);

    return () => {
      unsubscribe();
    };
  }, [symbol, limit]);

  return orderBook;
};

export const calculateOrderBookImbalance = (bids: OrderBookLevel[], asks: OrderBookLevel[]): number => {
  const totalBidVol = bids.reduce((sum, b) => sum + parseFloat(b[1]), 0);
  const totalAskVol = asks.reduce((sum, a) => sum + parseFloat(a[1]), 0);
  const total = totalBidVol + totalAskVol;

  if (total === 0) return 0;
  return ((totalBidVol - totalAskVol) / total) * 100;
};

export const calculateSpread = (bids: OrderBookLevel[], asks: OrderBookLevel[]): number => {
  if (bids.length === 0 || asks.length === 0) return 0;
  const bestBid = parseFloat(bids[0][0]);
  const bestAsk = parseFloat(asks[0][0]);
  return bestAsk - bestBid;
};
