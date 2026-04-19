import { useState, useEffect, useRef, useCallback } from 'react';
import { useBinanceWebSocket } from './useBinanceWebSocket';

const BACKEND_URL = 'http://158.180.47.254:3001';

interface SimulatedTrade {
  id: string;
  asset: string;
  type: 'LONG' | 'SHORT';
  direction: string;
  entryPrice: number | null;
  exitPrice: number | null;
  status: 'PENDING' | 'OPEN' | 'CLOSED';
  limitPrice: number;
  timestamp: number;
  confidence: number;
  portfolioName: string | null;
  usdMargin: number;
}

interface LedgerTrade {
  id: string;
  symbol: string;
  side: string;
  size: number;
  entryPrice: number;
  exitPrice: number | null;
  fee: number;
  realizedPnL: number;
  time: number;
  status: 'PENDING' | 'OPEN' | 'CLOSED';
}

type OracleStatus = 'idle' | 'analyzing' | 'explaining';

const MOCK_NARRATIONS = [
  "Detectando convergencia fractal en el timeframe de 4 horas. La estructura del mercado sugiere un pullback hacia el nivel de demanda en 61,237. Configurando orden límite...",
  "Confirmando volumen institucional en el orderflow. El delta revela absorción de ventas. El oráculo posiciona orden límite esperando el sweep de liquidez en 61,042...",
  "Los indicadores de manipulación institucional detectan spoofing en el libro de órdenes. Preparando entrada en zona de valor. Orden límite activada en 61,150...",
];

export const useQuantumWatcher = (symbol: string) => {
  const { price, volume, status: wsStatus } = useBinanceWebSocket(symbol);
  const [trades, setTrades] = useState<SimulatedTrade[]>([]);
  const [oracleStatus, setOracleStatus] = useState<OracleStatus>('idle');
  
  useEffect(() => {
    const fetchLedgerTrades = async () => {
      try {
        const res = await fetch(`${BACKEND_URL}/api/ledger/trades`);
        const data = await res.json();
        
        if (data.trades && Array.isArray(data.trades)) {
          const mappedTrades: SimulatedTrade[] = data.trades.map((t: any) => ({
            id: t.id,
            asset: t.symbol.replace('USDT', '/USD'),
            type: t.side === 'buy' ? 'LONG' : 'SHORT',
            direction: t.side === 'buy' ? 'LONG' : 'SHORT',
            entryPrice: t.entryPrice,
            exitPrice: t.exitPrice,
            status: t.status === 'OPEN' ? 'OPEN' : t.status === 'CLOSED' ? 'CLOSED' : 'PENDING',
            limitPrice: t.entryPrice || t.exitPrice || 0,
            timestamp: t.time,
            confidence: 85,
            portfolioName: t.portfolioName || null,
            usdMargin: t.usdMargin || 0
          }));
          
          setTrades(prev => {
            const existingIds = new Set(prev.map(t => t.id));
            const newFromLedger = mappedTrades.filter(t => !existingIds.has(t.id));
            return [...newFromLedger, ...prev];
          });
        }
      } catch (err) {
        console.warn('[LEDGER] Could not fetch trades:', err);
      }
    };

    fetchLedgerTrades();
    const interval = setInterval(fetchLedgerTrades, 5000);
    
    const handleWsMessage = (event: MessageEvent) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === 'ledger_trade' && data.trade) {
          const t = data.trade;
          const newTrade: SimulatedTrade = {
            id: t.id,
            asset: t.symbol.replace('USDT', '/USD'),
            type: t.side === 'buy' ? 'LONG' : 'SHORT',
            direction: t.side === 'buy' ? 'LONG' : 'SHORT',
            entryPrice: t.entryPrice,
            exitPrice: t.exitPrice,
            status: t.status === 'OPEN' ? 'OPEN' : t.status === 'CLOSED' ? 'CLOSED' : 'PENDING',
            limitPrice: t.entryPrice || t.exitPrice || 0,
            timestamp: t.time,
            confidence: 85,
            portfolioName: t.portfolioName || null,
            usdMargin: t.usdMargin || 0
          };
          setTrades(prev => {
            if (prev.some(tr => tr.id === newTrade.id)) return prev;
            return [newTrade, ...prev];
          });
        }
      } catch {}
    };

    const ws = new WebSocket('ws://localhost:3002');
    ws.onmessage = handleWsMessage;
    
    return () => {
      clearInterval(interval);
      ws.close();
    };
  }, []);

  const isAnalyzingRef = useRef(false);

  const narrateRef = useRef((text: string) => {
    const event = new CustomEvent('marcusNarrate', { detail: text });
    window.dispatchEvent(event);
  });

  const narrate = narrateRef.current;

  const executeLimitOrder = useCallback((limitPrice: number, confidence: number) => {
    const newTrade: SimulatedTrade = {
      id: `TRD-${Date.now()}`,
      asset: symbol.toUpperCase().replace('USDT', '/USD'),
      type: 'LONG',
      direction: 'LONG',
      entryPrice: null,
      exitPrice: null,
      status: 'PENDING',
      limitPrice: limitPrice,
      timestamp: Date.now(),
      confidence: confidence,
      portfolioName: null,
      usdMargin: 0
    };

    setTrades(prev => [newTrade, ...prev]);
    
    setTimeout(() => {
      setOracleStatus('idle');
      isAnalyzingRef.current = false;
    }, 5000);
  }, [symbol]);

  const executeMarketOrder = useCallback((entryPrice: number, confidence: number) => {
    const newTrade: SimulatedTrade = {
      id: `TRD-${Date.now()}`,
      asset: symbol.toUpperCase().replace('USDT', '/USD'),
      type: 'LONG',
      direction: 'LONG',
      entryPrice: entryPrice,
      exitPrice: null,
      status: 'OPEN',
      limitPrice: entryPrice,
      timestamp: Date.now(),
      confidence: confidence,
      portfolioName: null,
      usdMargin: 0
    };

    setTrades(prev => [newTrade, ...prev]);
    
    setTimeout(() => {
      setOracleStatus('idle');
      isAnalyzingRef.current = false;
    }, 3000);
  }, [symbol]);

  const runOraculoAnalysis = useCallback(() => {
    if (isAnalyzingRef.current || oracleStatus !== 'idle') return;
    
    isAnalyzingRef.current = true;
    setOracleStatus('analyzing');

    setTimeout(() => {
      setOracleStatus('explaining');
      
      const randomNarration = MOCK_NARRATIONS[Math.floor(Math.random() * MOCK_NARRATIONS.length)];
      narrateRef.current(randomNarration);

      const confidence = Math.floor(Math.random() * (96 - 88) + 88);
      const discountPercent = Math.random() * (0.015 - 0.005) + 0.005;
      const limitPrice = price * (1 - discountPercent);

      setTimeout(() => {
        executeLimitOrder(limitPrice, confidence);
      }, 2000);
    }, 3000);
  }, [price, narrateRef, executeLimitOrder]);

  useEffect(() => {
    if (price === 0 || wsStatus !== 'LIVE DATA') return;

    setTrades(prev => prev.map(trade => {
      if (trade.status === 'PENDING') {
        if (price <= trade.limitPrice) {
          const slippage = price * 0.0002;
          const entryPrice = price + slippage;
          narrateRef.current(`¡CONVERGENCIA DETECTADA! Orden límite ejecutada en $${entryPrice.toLocaleString()}. El oráculo ha entrado al mercado.`);
          return { 
            ...trade, 
            status: 'OPEN' as const, 
            entryPrice 
          };
        }
      }
      return trade;
    }));
  }, [price, wsStatus]);

  const closeTrade = useCallback((tradeId: string, exitPrice: number) => {
    setTrades(prev => prev.map(trade => {
      if (trade.id === tradeId && trade.status === 'OPEN') {
        const fee = exitPrice * 0.0005;
        const netExit = exitPrice - fee;
        return { ...trade, status: 'CLOSED' as const, exitPrice: netExit };
      }
      return trade;
    }));
  }, []);

  const injectBlueprintTranches = useCallback((tranches: Array<{
    id: string;
    name: string;
    pct: number;
    amount: number;
    target: number | string;
    type: string;
  }>, asset: string, confidence: number) => {
    const newTrades: SimulatedTrade[] = tranches
      .filter(t => typeof t.target === 'number')
      .map((t, index) => ({
        id: `BP-${Date.now()}-${index}`,
        asset: asset,
        type: t.type === 'LIMIT' ? 'LONG' : t.type === 'HEDGE' ? 'SHORT' : 'LONG',
        direction: t.type,
        entryPrice: null,
        exitPrice: null,
        status: 'PENDING' as const,
        limitPrice: t.target as number,
        timestamp: Date.now(),
        confidence: confidence - (index * 2),
        portfolioName: null,
        usdMargin: t.amount || 0
      }));

    if (newTrades.length > 0) {
      setTrades(prev => [...newTrades, ...prev]);
      narrateRef.current(`Blueprint desplegado. He inyectado ${newTrades.length} órdenes límite en el Ledger. El oráculo vigilará la convergencia de cada tramo.`);
    }
  }, [narrate]);

  const demoForceExecution = useCallback(() => {
    setTrades(prev => {
      const pendingTrade = prev.find(t => t.status === 'PENDING');
      if (!pendingTrade) return prev;

      const entryPrice = pendingTrade.limitPrice;
      const exitPrice = entryPrice * 1.055;
      const pnl = exitPrice - entryPrice;

      narrateRef.current("⚡ Alerta de volatilidad. El precio de Bitcoin ha barrido la liquidez inferior. Orden límite del Tramo 1 activada.");

      setTimeout(() => {
        setTrades(current =>
          current.map(t =>
            t.id === pendingTrade.id
              ? { ...t, status: 'OPEN' as const, entryPrice }
              : t
          )
        );
      }, 500);

      setTimeout(() => {
        narrateRef.current(`🎯 ¡OBJETIVO CUÁNTICO ALCANZADO! Posición cerrada con un profit neto de $${pnl.toFixed(2)}. Sharpe ratio incrementado. Registrando en el Ledger.`);
        setTrades(current =>
          current.map(t =>
            t.id === pendingTrade.id
              ? { ...t, status: 'CLOSED' as const, exitPrice }
              : t
          )
        );
      }, 4000);

      return prev;
    });
  }, [narrate]);

  return { 
    trades, 
    price, 
    status: oracleStatus,
    runOraculoAnalysis,
    closeTrade,
    injectBlueprintTranches,
    forceTradeOverride: runOraculoAnalysis,
    demoForceExecution
  };
};
