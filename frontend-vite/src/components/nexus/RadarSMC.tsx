import React, { useState, useMemo } from 'react';
import { useEtherAI } from '../../hooks/useEtherAI';
import { Search, Filter, Radio, TrendingUp, TrendingDown } from 'lucide-react';

export default function RadarSMC() {
  const { radarData, isConnected, loading } = useEtherAI();
  const [searchTerm, setSearchTerm] = useState('');
  const [filterDirection, setFilterDirection] = useState<'ALL' | 'LONG' | 'SHORT'>('ALL');
  const [sortBy, setSortBy] = useState<'score' | 'symbol'>('score');

  const filteredData = useMemo(() => {
    let data = [...radarData];

    if (searchTerm) {
      const term = searchTerm.toUpperCase();
      data = data.filter(asset => 
        asset.sym.includes(term) || 
        asset.anomaly.toUpperCase().includes(term)
      );
    }

    if (filterDirection !== 'ALL') {
      data = data.filter(asset => asset.direction === filterDirection);
    }

    if (sortBy === 'score') {
      data.sort((a, b) => b.score - a.score);
    } else {
      data.sort((a, b) => a.sym.localeCompare(b.sym));
    }

    return data;
  }, [radarData, searchTerm, filterDirection, sortBy]);

  const longCount = radarData.filter(a => a.direction === 'LONG').length;
  const shortCount = radarData.filter(a => a.direction === 'SHORT').length;

  return (
    <div className="min-h-screen bg-black text-white p-8">
      <div className="mb-8">
        <h1 className="text-3xl font-semibold tracking-tight">Matriz Radar SMC • 282 Activos</h1>
        <p className="text-sm text-white/40 mt-1">
          {isConnected ? '🟢 Datos en vivo desde Frankfurt' : '🔴 Fallback local activado'}
        </p>
      </div>

      <div className="flex flex-wrap gap-4 mb-6">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/40" />
          <input
            type="text"
            placeholder="Buscar símbolo o anomalía..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-white/5 border border-white/10 rounded-xl py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-cyan-500/50"
          />
        </div>

        <div className="flex gap-2">
          <button
            onClick={() => setFilterDirection('ALL')}
            className={`px-4 py-2 rounded-xl text-sm font-medium transition-all ${
              filterDirection === 'ALL' 
                ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/30' 
                : 'bg-white/5 text-white/60 border border-white/10 hover:bg-white/10'
            }`}
          >
            Todos ({radarData.length})
          </button>
          <button
            onClick={() => setFilterDirection('LONG')}
            className={`px-4 py-2 rounded-xl text-sm font-medium transition-all flex items-center gap-2 ${
              filterDirection === 'LONG' 
                ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/30' 
                : 'bg-white/5 text-white/60 border border-white/10 hover:bg-white/10'
            }`}
          >
            <TrendingUp className="w-4 h-4" /> LONG ({longCount})
          </button>
          <button
            onClick={() => setFilterDirection('SHORT')}
            className={`px-4 py-2 rounded-xl text-sm font-medium transition-all flex items-center gap-2 ${
              filterDirection === 'SHORT' 
                ? 'bg-pink-500/20 text-pink-400 border border-pink-500/30' 
                : 'bg-white/5 text-white/60 border border-white/10 hover:bg-white/10'
            }`}
          >
            <TrendingDown className="w-4 h-4" /> SHORT ({shortCount})
          </button>
        </div>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'score' | 'symbol')}
          className="bg-white/5 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-cyan-500/50"
        >
          <option value="score">Ordenar por Score</option>
          <option value="symbol">Ordenar por Símbolo</option>
        </select>
      </div>

      <div className="bg-white/[0.02] backdrop-blur-2xl border border-white/10 rounded-3xl p-8">
        <div className="grid grid-cols-5 gap-4 text-xs text-white/40 uppercase tracking-widest border-b border-white/5 pb-4 mb-4">
          <span>Activo</span>
          <span>Anomalía (Smart Money)</span>
          <span>Quant Score</span>
          <span>Dirección</span>
          <span className="text-right">Precio Actual</span>
        </div>
        
        <div className="space-y-2">
          {loading ? (
            <div className="text-center py-20 text-white/30 font-mono">Cargando plasma cuántico...</div>
          ) : filteredData.length === 0 ? (
            <div className="text-center py-20 font-mono text-white/30">No hay activos que coincidan con los filtros</div>
          ) : (
            filteredData.map((asset, i) => (
              <div 
                key={i} 
                className="grid grid-cols-5 gap-4 py-4 text-sm border-b border-white/[0.02] hover:bg-white/[0.05] transition-all rounded-lg px-2 animate-fadeIn cursor-pointer"
                style={{ animationDelay: `${i * 30}ms` }}
              >
                <span className="font-bold text-white">{asset.sym}</span>
                <span className="text-blue-400 font-mono">{asset.anomaly}</span>
                <span className={`font-mono ${asset.score >= 80 ? 'text-emerald-400' : asset.score >= 60 ? 'text-amber-400' : 'text-red-400'}`}>
                  {asset.score}/100
                </span>
                <span className={asset.direction === 'LONG' ? 'text-cyan-400' : 'text-pink-400'}>
                  {asset.direction === 'LONG' ? 'LONG ↗' : 'SHORT ↘'}
                </span>
                <span className="font-mono text-right text-white/80">${asset.price}</span>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="mt-4 flex justify-between items-center text-xs text-white/40">
        <span>Mostrando {filteredData.length} de {radarData.length} activos</span>
        <span className="font-mono">
          LONG: {longCount} | SHORT: {shortCount}
        </span>
      </div>
    </div>
  );
}