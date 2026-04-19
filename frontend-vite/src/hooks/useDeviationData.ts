import { useState, useEffect, useCallback } from 'react';
import axios from 'axios';

export interface DeviationRecord {
  id: string;
  asset: string;
  marketClass: 'Crypto' | 'Forex' | 'Indices' | 'Commodities';
  plannedPnl: number;
  actualPnl: number;
  delta: number;
  timestamp: string;
  rootCause: 'Slippage' | 'Latency' | 'Alpha Decay' | 'Spread' | 'Macro Event';
  recurrenceRisk: 'High' | 'Medium' | 'Low';
  historicalRecurrence: number;
  timeToExecution: number;
  xai: {
    confidence: number;
    reasoningChain: string[];
    attributions: { feature: string; weight: number }[];
    counterfactual: string;
  };
}

interface UseDeviationDataOptions {
  autoRefresh?: boolean;
  refreshInterval?: number;
  useWebSocket?: boolean;
}

interface UseDeviationDataReturn {
  records: DeviationRecord[];
  loading: boolean;
  error: string | null;
  refetch: () => void;
  getById: (id: string) => DeviationRecord | undefined;
  getByMarket: (market: DeviationRecord['marketClass'] | 'Todos') => DeviationRecord[];
}

const API_BASE = import.meta.env.VITE_API_URL || 'http://158.180.47.254:3001';

export const useDeviationData = (options: UseDeviationDataOptions = {}): UseDeviationDataReturn => {
  const { autoRefresh = true, refreshInterval = 60000, useWebSocket = false } = options;
  
  const [records, setRecords] = useState<DeviationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [wsConnected, setWsConnected] = useState(false);

  const fetchRecords = useCallback(async () => {
    setLoading(true);
    setError(null);
    
    try {
      const response = await axios.get(`${API_BASE}/api/xai/deviations`, {
        timeout: 10000,
        headers: { 'Content-Type': 'application/json' }
      });
      
      if (response.data && response.data.success) {
        const deviations = response.data.records || [];
        setRecords(deviations);
        console.log(`[XAI SYNC] ✓ ${deviations.length} desviaciones cargadas desde API`);
      } else {
        console.warn('[XAI SYNC] Respuesta inválida del servidor');
        setRecords([]);
      }
    } catch (err: any) {
      console.error('[XAI SYNC ERROR]', err.message);
      setError(err.message);
      setRecords([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRecords();
  }, [fetchRecords]);

  useEffect(() => {
    if (!useWebSocket) return;
    
    let ws: WebSocket | null = null;
    let reconnectTimer: NodeJS.Timeout | null = null;

    const connect = () => {
      try {
        ws = new WebSocket('ws://localhost:3002');
        
        ws.onopen = () => {
          console.log('[XAI WS] ✓ WebSocket conectado');
          setWsConnected(true);
        };

        ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            if (data.type === 'deviation_update' && data.records) {
              setRecords(prev => {
                const newRecords = [...data.records, ...prev];
                return newRecords.slice(0, 100);
              });
              console.log(`[XAI WS] ✓ ${data.records.length} nuevas desviaciones via WebSocket`);
            }
          } catch (e) {}
        };

        ws.onclose = () => {
          setWsConnected(false);
          console.log('[XAI WS] Reconectando en 5s...');
          reconnectTimer = setTimeout(connect, 5000);
        };

        ws.onerror = () => {
          console.log('[XAI WS] Error de conexión');
        };
      } catch (e) {
        console.log('[XAI WS] WebSocket no disponible');
      }
    };

    connect();

    return () => {
      if (ws) ws.close();
      if (reconnectTimer) clearTimeout(reconnectTimer);
    };
  }, [useWebSocket]);

  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(fetchRecords, refreshInterval);
    return () => clearInterval(interval);
  }, [autoRefresh, refreshInterval, fetchRecords]);

  const getById = useCallback((id: string) => {
    return records.find(r => r.id === id);
  }, [records]);

  const getByMarket = useCallback((market: DeviationRecord['marketClass'] | 'Todos') => {
    if (market === 'Todos') return records;
    return records.filter(r => r.marketClass === market);
  }, [records]);

  return {
    records,
    loading,
    error,
    refetch: fetchRecords,
    getById,
    getByMarket
  };
};

export default useDeviationData;
