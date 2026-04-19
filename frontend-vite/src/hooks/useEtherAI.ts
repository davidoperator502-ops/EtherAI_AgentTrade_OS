import { useState, useEffect } from 'react';
import { io } from 'socket.io-client';

const SOCKET_SERVER_URL = import.meta.env.VITE_BACKEND_URL || 'http://158.180.47.254:3001';

interface Asset {
  sym: string;
  anomaly: string;
  score: number;
  price: string;
  direction: 'LONG' | 'SHORT';
}

interface Trade {
  status: string;
  sym: string;
  time: string;
  type: string;
  pnl: string;
}

interface Health {
  agentsOnline?: number;
  agents?: number;
  ram?: string;
  redis?: number;
  resonance?: number;
  cpu?: number;
  uptime?: string;
}

export const useEtherAI = () => {
  const [health, setHealth] = useState<Health>({ agentsOnline: 0, ram: '0GB', uptime: '0h', resonance: 0 });
  const [radarData, setRadarData] = useState<Asset[]>([]);
  const [tradeHistory, setTradeHistory] = useState<Trade[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const socket = io(SOCKET_SERVER_URL, {
      transports: ['polling'],
      reconnectionAttempts: 5,
      reconnectionDelay: 3000,
      reconnectionDelayMax: 8000,
      timeout: 20000
    });

    socket.on('connect', () => {
      setIsConnected(true);
      setLoading(false);
      setError(null);
    });

    socket.on('disconnect', () => setIsConnected(false));
    socket.on('connect_error', (err) => setError(err.message));

    socket.on('HEALTH_UPDATE', (data: Health) => setHealth(data));
    socket.on('health_update', (data: Health) => setHealth(data));
    socket.on('quantum_pulse', (data: any) => {
      if (data && typeof data.cpuLoad === 'number') {
        setHealth(prev => ({
          ...prev,
          agentsOnline: Math.round(data.systemHealth || 0),
          ram: (data.memoryFreeGb || 0) + 'GB',
          resonance: Math.round(data.systemHealth || 0),
          cpu: Math.round(data.cpuLoad || 0)
        }));
      }
    });
    
    socket.on('RADAR_UPDATE', (allAssets: Asset[]) => {
      const hotAssets = allAssets
        .filter((a: Asset) => a.score >= 80 || a.score <= 20 || a.anomaly !== 'NONE')
        .slice(0, 20);
      setRadarData(hotAssets);
    });
    socket.on('radar_update', (allAssets: Asset[]) => {
      const hotAssets = allAssets
        .filter((a: Asset) => a.score >= 80 || a.score <= 20 || a.anomaly !== 'NONE')
        .slice(0, 20);
      setRadarData(hotAssets);
    });
    socket.on('hft_radar_update', (data: any) => {
      if (data && data.targets) {
        const assets = data.targets.map((t: any) => ({
          sym: t.symbol,
          anomaly: 'ORDER_BLOCK',
          score: Math.round(t.hotScore || 50),
          price: String(t.price || 0),
          direction: t.hotScore > 50 ? 'LONG' as const : 'SHORT' as const
        }));
        setRadarData(assets.slice(0, 20));
      }
    });

    socket.on('TRADE_HISTORY', (history: Trade[]) => setTradeHistory(history));
    socket.on('trade_history', (history: Trade[]) => setTradeHistory(history));

    const fallbackTimer = setTimeout(() => {
      if (!isConnected) {
        setRadarData([
          { sym: 'BTCUSDT', anomaly: 'BULLISH_FVG', score: 96, price: '67432.50', direction: 'LONG' },
          { sym: 'ETHUSDT', anomaly: 'ORDER_BLOCK', score: 89, price: '3100.45', direction: 'LONG' },
          { sym: 'SOLUSDT', anomaly: 'LIQUIDITY_SWEEP', score: 15, price: '142.30', direction: 'SHORT' },
          { sym: 'AVAXUSDT', anomaly: 'MITIGATION', score: 82, price: '38.90', direction: 'LONG' },
          { sym: 'LINKUSDT', anomaly: 'ORDER_BLOCK', score: 78, price: '14.25', direction: 'LONG' },
          { sym: 'INJUSDT', anomaly: 'LIQUIDITY_VOID', score: 12, price: '24.80', direction: 'SHORT' },
          { sym: 'RNDRUSDT', anomaly: 'BULLISH_FVG', score: 91, price: '7.45', direction: 'LONG' },
          { sym: 'ARBUSDT', anomaly: 'MITIGATION', score: 72, price: '1.12', direction: 'LONG' },
          { sym: 'SUIUSDT', anomaly: 'ORDER_BLOCK', score: 85, price: '2.35', direction: 'LONG' },
          { sym: 'APTUSDT', anomaly: 'LIQUIDITY_SWEEP', score: 18, price: '9.80', direction: 'SHORT' },
          { sym: 'NEARUSDT', anomaly: 'BULLISH_FVG', score: 87, price: '5.20', direction: 'LONG' },
          { sym: 'DOGEUSDT', anomaly: 'MITIGATION', score: 22, price: '0.085', direction: 'SHORT' },
          { sym: 'XRPUSDT', anomaly: 'ORDER_BLOCK', score: 76, price: '0.52', direction: 'LONG' },
          { sym: 'ADAUSDT', anomaly: 'LIQUIDITY_VOID', score: 14, price: '0.45', direction: 'SHORT' },
          { sym: 'MATICUSDT', anomaly: 'BULLISH_FVG', score: 93, price: '0.58', direction: 'LONG' },
          { sym: 'DOTUSDT', anomaly: 'MITIGATION', score: 69, price: '7.25', direction: 'LONG' },
          { sym: 'ATOMUSDT', anomaly: 'LIQUIDITY_SWEEP', score: 11, price: '9.10', direction: 'SHORT' },
          { sym: 'OPUSDT', anomaly: 'ORDER_BLOCK', score: 81, price: '1.85', direction: 'LONG' },
          { sym: 'PEPEUSDT', anomaly: 'BULLISH_FVG', score: 95, price: '0.000012', direction: 'LONG' },
          { sym: 'WIFUSDT', anomaly: 'LIQUIDITY_VOID', score: 8, price: '1.92', direction: 'SHORT' },
        ]);
        setTradeHistory([
          { status: 'EXITOSO', sym: 'BTCUSDT', time: '2026-04-17 14:32', type: 'LONG', pnl: '+2.34%' },
          { status: 'EXITOSO', sym: 'ETHUSDT', time: '2026-04-17 13:15', type: 'LONG', pnl: '+1.87%' },
          { status: 'PERDIDA', sym: 'SOLUSDT', time: '2026-04-17 11:45', type: 'SHORT', pnl: '-0.92%' },
          { status: 'EXITOSO', sym: 'AVAXUSDT', time: '2026-04-17 10:22', type: 'LONG', pnl: '+3.12%' },
          { status: 'EXITOSO', sym: 'LINKUSDT', time: '2026-04-17 09:18', type: 'LONG', pnl: '+1.45%' },
          { status: 'PERDIDA', sym: 'INJUSDT', time: '2026-04-16 22:45', type: 'SHORT', pnl: '-1.23%' },
          { status: 'EXITOSO', sym: 'RNDRUSDT', time: '2026-04-16 18:30', type: 'LONG', pnl: '+4.56%' },
          { status: 'EXITOSO', sym: 'DOGEUSDT', time: '2026-04-16 15:12', type: 'SHORT', pnl: '+0.87%' },
          { status: 'PERDIDA', sym: 'ATOMUSDT', time: '2026-04-16 11:55', type: 'SHORT', pnl: '-2.10%' },
          { status: 'EXITOSO', sym: 'MATICUSDT', time: '2026-04-16 09:40', type: 'LONG', pnl: '+2.78%' },
        ]);
        setHealth({
          agentsOnline: 47,
          ram: '12.4GB',
          uptime: '72h',
          resonance: 94
        });
        setLoading(false);
      }
    }, 2500);

    return () => {
      socket.disconnect();
      clearTimeout(fallbackTimer);
    };
  }, [isConnected]);

  return { isConnected, loading, error, health, radarData, tradeHistory };
};