/**
 * 🔥 CorrelationHeatmap — Componente de visualización de la Correlation Matrix 57×57
 *
 * Muestra:
 * - Heatmap de correlación entre los 57 activos
 * - Símbolos altamente correlacionados marcados
 * - Tooltip con detalles de correlación
 * - Clustering por sector
 */

import React, { useMemo, useState, useCallback } from 'react';
import { RefreshCw, TrendingUp, TrendingDown, AlertTriangle, Info } from 'lucide-react';
import { useCorrelationMatrix, CorrelationMatrixResponse } from '@/hooks/useCorrelationMatrix';

interface CorrelationHeatmapProps {
  maxSymbols?: number; // Limitar visualización (por defecto 30 para no saturar)
  showOnlyHighCorrelation?: boolean;
  onPairSelect?: (symbol1: string, symbol2: string, correlation: number) => void;
}

const CORRELATION_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  high_pos: { bg: 'bg-red-500/40', text: 'text-red-200', border: 'border-red-500/30' },
  medium_pos: { bg: 'bg-orange-500/30', text: 'text-orange-200', border: 'border-orange-500/20' },
  low_pos: { bg: 'bg-yellow-500/20', text: 'text-yellow-200', border: 'border-yellow-500/10' },
  neutral: { bg: 'bg-neutral-500/10', text: 'text-neutral-300', border: 'border-neutral-500/10' },
  low_neg: { bg: 'bg-blue-500/20', text: 'text-blue-200', border: 'border-blue-500/10' },
  medium_neg: { bg: 'bg-purple-500/30', text: 'text-purple-200', border: 'border-purple-500/20' },
  high_neg: { bg: 'bg-red-600/40', text: 'text-red-200', border: 'border-red-600/30' },
};

const SECTOR_COLORS: Record<string, string> = {
  L1_Mayor: '#00d4aa',
  Exchange_Token: '#fbbf24',
  L2: '#14b8a6',
  Memecoin: '#fb923c',
  AI_DePIN: '#a855f7',
  DeFi: '#3b82f6',
  Remesa: '#f59e0b',
  Gaming: '#ec4899',
  Storage: '#06b6d4',
  Uncategorized: '#64748b',
};

const CorrelationHeatmap: React.FC<CorrelationHeatmapProps> = ({
  maxSymbols = 30,
  showOnlyHighCorrelation = false,
  onPairSelect
}) => {
  const {
    data,
    loading,
    error,
    refetch,
    getCorrelation,
    getSector,
    getSymbolShort,
    highCorrelationPairs
  } = useCorrelationMatrix(60000);

  const [hoveredPair, setHoveredPair] = useState<{ s1: string; s2: string } | null>(null);

  // Filtrar símbolos a mostrar
  const displaySymbols = useMemo(() => {
    if (!data?.symbols) return [];
    // Priorizar símbolos con más correlaciones altas
    if (showOnlyHighCorrelation && highCorrelationPairs.length > 0) {
      const symbolCounts = new Map<string, number>();
      for (const p of highCorrelationPairs) {
        symbolCounts.set(p.symbol1, (symbolCounts.get(p.symbol1) || 0) + 1);
        symbolCounts.set(p.symbol2, (symbolCounts.get(p.symbol2) || 0) + 1);
      }
      return data.symbols
        .sort((a, b) => (symbolCounts.get(b) || 0) - (symbolCounts.get(a) || 0))
        .slice(0, maxSymbols);
    }
    return data.symbols.slice(0, maxSymbols);
  }, [data?.symbols, showOnlyHighCorrelation, highCorrelationPairs, maxSymbols]);

  // Generar celda con color
  const getCellColor = useCallback((corr: number): { bg: string; text: string } => {
    if (corr >= 0.75) return CORRELATION_COLORS.high_pos;
    if (corr >= 0.50) return CORRELATION_COLORS.medium_pos;
    if (corr >= 0.25) return CORRELATION_COLORS.low_pos;
    if (corr >= -0.25) return CORRELATION_COLORS.neutral;
    if (corr >= -0.50) return CORRELATION_COLORS.low_neg;
    if (corr >= -0.75) return CORRELATION_COLORS.medium_neg;
    return CORRELATION_COLORS.high_neg;
  }, []);

  const handleCellClick = (s1: string, s2: string) => {
    if (onPairSelect) {
      const corr = getCorrelation(s1, s2);
      onPairSelect(s1, s2, corr);
    }
  };

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center h-64 bg-[#0a0a0a] rounded-lg border border-white/5">
        <RefreshCw className="w-6 h-6 text-cyan-400 animate-spin" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex flex-col items-center justify-center h-64 bg-[#0a0a0a] rounded-lg border border-red-500/20">
        <AlertTriangle className="w-6 h-6 text-red-400 mb-2" />
        <span className="text-xs text-red-400">Error cargando matriz</span>
        <button onClick={refetch} className="mt-2 px-3 py-1 text-xs bg-red-500/20 text-red-400 rounded">
          Reintentar
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* HEADER con metadata */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-cyan-400">CORRELATION MATRIX</span>
          <span className="text-[10px] text-neutral-500">
            {data.meta?.symbolsTracked || 0} símbolos • {data.meta?.pairsCalculated || 0} pares
          </span>
        </div>
        <button
          onClick={refetch}
          className="p-1.5 rounded bg-[#1a1a1a] border border-white/5 text-neutral-400 hover:text-white"
        >
          <RefreshCw className="w-3 h-3" />
        </button>
      </div>

      {/* LEYENDA */}
      <div className="flex items-center gap-3 text-[9px] text-neutral-500">
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded bg-red-500/40"></span> +0.75+
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded bg-orange-500/30"></span> +0.50
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded bg-yellow-500/20"></span> +0.25
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded bg-neutral-500/10"></span> ±0
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded bg-purple-500/30"></span> -0.50
        </span>
      </div>

      {/* HEATMAP GRID */}
      <div className="overflow-x-auto">
        <div className="inline-block">
          {/* Headers de columna */}
          <div className="flex ml-8">
            {displaySymbols.map(sym => (
              <div
                key={`h-${sym}`}
                className="w-6 h-8 flex items-end justify-center text-[8px] font-mono text-neutral-500 rotate-45 origin-bottom-left"
                style={{ width: '24px', height: '32px' }}
              >
                {getSymbolShort(sym)}
              </div>
            ))}
          </div>

          {/* Filas */}
          {displaySymbols.map(sym1 => (
            <div key={`row-${sym1}`} className="flex items-center">
              {/* Label de fila */}
              <div className="w-8 pr-1 flex items-center justify-end">
                <span
                  className="text-[9px] font-mono font-bold"
                  style={{ color: SECTOR_COLORS[getSector(sym1)] || SECTOR_COLORS.Uncategorized }}
                >
                  {getSymbolShort(sym1)}
                </span>
              </div>

              {/* Celdas */}
              {displaySymbols.map(sym2 => {
                const corr = getCorrelation(sym1, sym2);
                const color = getCellColor(corr);
                const isHovered = hoveredPair?.s1 === sym1 && hoveredPair?.s2 === sym2;
                const isDiagonal = sym1 === sym2;

                return (
                  <div
                    key={`${sym1}:${sym2}`}
                    className={`w-6 h-6 cursor-pointer transition-all ${color.bg} ${color.text} text-[8px] font-mono flex items-center justify-center
                      ${isDiagonal ? 'opacity-50' : 'hover:scale-110 hover:z-10 hover:shadow-lg'}
                      ${isHovered ? 'ring-1 ring-white/50' : ''}`}
                    style={{ width: '24px', height: '24px' }}
                    onMouseEnter={() => !isDiagonal && setHoveredPair({ s1: sym1, s2: sym2 })}
                    onMouseLeave={() => setHoveredPair(null)}
                    onClick={() => !isDiagonal && handleCellClick(sym1, sym2)}
                    title={`${sym1} ↔ ${sym2}: ${corr.toFixed(3)}`}
                  >
                    {isDiagonal ? '•' : ''}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {/* TOOLTIP INFO */}
      {hoveredPair && (
        <div className="fixed bottom-4 left-4 bg-[#0a0a0a] border border-white/10 p-3 rounded-lg shadow-xl z-50">
          <div className="flex items-center gap-2 mb-2">
            <span className="text-sm font-bold text-white">
              {getSymbolShort(hoveredPair.s1)} ↔ {getSymbolShort(hoveredPair.s2)}
            </span>
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                getCorrelation(hoveredPair.s1, hoveredPair.s2) >= 0.75
                  ? 'bg-red-500/20 text-red-400'
                  : getCorrelation(hoveredPair.s1, hoveredPair.s2) >= 0.5
                  ? 'bg-orange-500/20 text-orange-400'
                  : 'bg-emerald-500/20 text-emerald-400'
              }`}
            >
              {getCorrelation(hoveredPair.s1, hoveredPair.s2).toFixed(3)}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-[10px]">
            <div>
              <span className="text-neutral-500">{hoveredPair.s1} sector:</span>
              <span className="ml-1" style={{ color: SECTOR_COLORS[getSector(hoveredPair.s1)] }}>
                {getSector(hoveredPair.s1)}
              </span>
            </div>
            <div>
              <span className="text-neutral-500">{hoveredPair.s2} sector:</span>
              <span className="ml-1" style={{ color: SECTOR_COLORS[getSector(hoveredPair.s2)] }}>
                {getSector(hoveredPair.s2)}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* HIGH CORRELATION ALERTS */}
      {highCorrelationPairs.length > 0 && (
        <div className="mt-3 bg-[#0a0a0a] rounded-lg border border-red-500/20 p-2">
          <div className="flex items-center gap-1 mb-2 text-[10px] text-red-400">
            <AlertTriangle size={10} />
            <span className="font-bold">{highCorrelationPairs.length} PARES ALTAMENTE CORRELACIONADOS</span>
            <span className="text-neutral-500">(&gt;{data.meta?.highCorrelationThreshold})</span>
          </div>
          <div className="flex flex-wrap gap-1">
            {highCorrelationPairs.slice(0, 10).map((p, i) => (
              <button
                key={i}
                onClick={() => onPairSelect?.(p.symbol1, p.symbol2, p.correlation)}
                className="px-1.5 py-0.5 bg-red-500/10 border border-red-500/20 rounded text-[9px] text-red-300 hover:bg-red-500/20"
              >
                {getSymbolShort(p.symbol1)}↔{getSymbolShort(p.symbol2)} <span className="opacity-60">{p.correlation.toFixed(2)}</span>
              </button>
            ))}
            {highCorrelationPairs.length > 10 && (
              <span className="text-[9px] text-neutral-500">+{highCorrelationPairs.length - 10} más</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default CorrelationHeatmap;