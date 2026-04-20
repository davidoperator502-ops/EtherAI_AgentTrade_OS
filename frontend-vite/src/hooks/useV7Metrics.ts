/**
 * 🛡️ useV7Metrics — Hook para datos de barreras y sectores v7.0
 *
 * Endpoints:
 *   GET /api/v7/status         → Estado del sistema (DEFCON, kill-switch, ATR top 10)
 *   GET /api/v7/sectors        → Mapa de sectores completo
 *   GET /api/v7/barrier-metrics → Métricas de barreras ATR y sector
 *   POST /api/v7/sectors       → Cambiar sector de un activo (hot-reload)
 */

import { useState, useEffect, useCallback } from 'react';
import { API_ENDPOINTS } from '../config/api';

interface V7Status {
  success: boolean;
  version: string;
  doctrine: string;
  killSwitch: {
    engaged: boolean;
    reason: string | null;
    since: number | null;
  };
  defcon: {
    liquidationDelayMs: number;
    flashCrashThreshold: number;
    sectorMaxConcurrent: number;
  };
  paperTrades: {
    open: number;
    max: number;
    positionSizeUSD: number;
  };
  liveTrades: {
    open: number;
    max: number;
    positionSizeUSD: number;
  };
  atrTop10: Record<string, number>;
}

interface V7Sectors {
  success: boolean;
  sectors: Record<string, string[]>;
  totalAssets: number;
}

interface BarrierMetrics {
  success: boolean;
  volatilityBarrier: {
    percentile: string;
    totalRanked: number;
    top30Count: number;
    top30Symbols: Array<{ symbol: string; atrPct: number }>;
    rejected: number;
  };
  sectorBarrier: {
    maxConcurrent: number;
    sectors: Record<string, number>;
    rejected: number;
  };
  correlationBarrier: {
    peerLimit: number;
    threshold: number;
    symbolsTracked: number;
    coverage: string;
    pairsCalculated: number;
    rejected: number;
  };
  defcon: {
    flashCrashThreshold: number;
    description: string;
  };
}

export function useV7Metrics(refreshIntervalMs: number = 30000) {
  const [status, setStatus] = useState<V7Status | null>(null);
  const [sectors, setSectors] = useState<V7Sectors | null>(null);
  const [barrierMetrics, setBarrierMetrics] = useState<BarrierMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAll = useCallback(async () => {
    try {
      const [statusRes, sectorsRes, metricsRes] = await Promise.all([
        fetch(API_ENDPOINTS.V7_STATUS),
        fetch(API_ENDPOINTS.V7_SECTORS),
        fetch(API_ENDPOINTS.V7_BARRIER_METRICS),
      ]);

      if (statusRes.ok) {
        const data = await statusRes.json();
        if (data.success) setStatus(data);
      }
      if (sectorsRes.ok) {
        const data = await sectorsRes.json();
        if (data.success) setSectors(data);
      }
      if (metricsRes.ok) {
        const data = await metricsRes.json();
        if (data.success) setBarrierMetrics(data);
      }

      setError(null);
    } catch (err: any) {
      setError(err.message || 'Failed to fetch v7 metrics');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
    const interval = setInterval(fetchAll, refreshIntervalMs);
    return () => clearInterval(interval);
  }, [fetchAll, refreshIntervalMs]);

  // Hot-reload: cambiar sector de un activo sin reiniciar
  const updateSector = useCallback(async (symbol: string, sector: string) => {
    try {
      const res = await fetch(API_ENDPOINTS.V7_SECTORS_UPDATE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbol, sector }),
      });
      const data = await res.json();
      if (data.success) {
        // Refrescar sectores tras el cambio
        await fetchAll();
        return { success: true, message: data.message };
      }
      return { success: false, message: data.error || 'Unknown error' };
    } catch (err: any) {
      return { success: false, message: err.message };
    }
  }, [fetchAll]);

  // Helpers derivados
  const sectorForSymbol = useCallback((symbol: string): string => {
    if (!sectors?.sectors) return 'Uncategorized';
    for (const [sector, symbols] of Object.entries(sectors.sectors)) {
      if (symbols.includes(symbol)) return sector;
    }
    return 'Uncategorized';
  }, [sectors]);

  const isTop30ATR = useCallback((symbol: string): boolean => {
    if (!barrierMetrics?.volatilityBarrier?.top30Symbols) return false;
    return barrierMetrics.volatilityBarrier.top30Symbols.some(
      s => s.symbol === symbol || s.symbol === symbol.replace('/', '')
    );
  }, [barrierMetrics]);

  return {
    status,
    sectors,
    barrierMetrics,
    loading,
    error,
    refetch: fetchAll,
    updateSector,
    sectorForSymbol,
    isTop30ATR,
  };
}

export default useV7Metrics;