/**
 * 🔗 useCorrelationMatrix — Hook para la Correlation Matrix 57×57
 *
 * Endpoints:
 *   GET /api/v7/correlation-matrix → Correlation matrix completa + metadata
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import { API_ENDPOINTS } from '../config/api';

export interface CorrelationMatrixResponse {
  success: boolean;
  meta: {
    symbolsTracked: number;
    coverage: string;
    pairsCalculated: number;
    highCorrelationThreshold: number;
    timestamp: number;
  };
  symbols: string[];
  matrix: Record<string, number>;
  pairs: Array<{
    symbol1: string;
    symbol2: string;
    correlation: number;
    highCorrelation: boolean;
  }>;
  peers: Record<string, Array<{
    symbol: string;
    correlation: number;
    direction: string;
  }>>;
  sectors: Record<string, string>;
}

export function useCorrelationMatrix(refreshIntervalMs: number = 60000) {
  const [data, setData] = useState<CorrelationMatrixResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchMatrix = useCallback(async () => {
    try {
      const res = await fetch(API_ENDPOINTS.V7_CORRELATION_MATRIX);
      const json = await res.json();
      if (json.success) {
        setData(json);
      } else {
        setError(json.error || 'Failed to fetch correlation matrix');
      }
      setError(null);
    } catch (err: any) {
      setError(err.message || 'Connection error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMatrix();
    const interval = setInterval(fetchMatrix, refreshIntervalMs);
    return () => clearInterval(interval);
  }, [fetchMatrix, refreshIntervalMs]);

  // Helpers derivados
  const getCorrelation = useCallback((symbol1: string, symbol2: string): number => {
    if (!data?.matrix) return 0;
    const key1 = `${symbol1}:${symbol2}`;
    const key2 = `${symbol2}:${symbol1}`;
    return data.matrix[key1] ?? data.matrix[key2] ?? 0;
  }, [data]);

  const getSector = useCallback((symbol: string): string => {
    return data?.sectors[symbol] || 'Uncategorized';
  }, [data]);

  const getPeers = useCallback((symbol: string): Array<{ symbol: string; correlation: number; direction: string }> => {
    return data?.peers[symbol] || [];
  }, [data]);

  const highCorrelationPairs = useMemo(() => {
    return data?.pairs.filter(p => p.highCorrelation) || [];
  }, [data]);

  // Generar color para correlación
  const getCorrelationColor = useCallback((corr: number): string => {
    if (corr >= 0.75) return 'bg-red-500';
    if (corr >= 0.50) return 'bg-orange-500';
    if (corr >= 0.25) return 'bg-yellow-500';
    if (corr >= 0) return 'bg-green-500/50';
    if (corr >= -0.25) return 'bg-blue-500/50';
    if (corr >= -0.50) return 'bg-purple-500';
    return 'bg-red-600';
  }, []);

  // Obtener símbolo short (sin USDT)
  const getSymbolShort = useCallback((symbol: string): string => {
    return symbol.replace('USDT', '').replace('/', '');
  }, []);

  return {
    data,
    loading,
    error,
    refetch: fetchMatrix,
    getCorrelation,
    getSector,
    getPeers,
    highCorrelationPairs,
    getCorrelationColor,
    getSymbolShort,
  };
}

export default useCorrelationMatrix;