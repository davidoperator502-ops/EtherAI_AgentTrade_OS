import React, { useState, useMemo } from 'react';
import { useEtherAI } from '../../hooks/useEtherAI';
import { Download, Filter, FileText, TrendingUp, TrendingDown, PieChart, ArrowUpRight, ArrowDownRight } from 'lucide-react';

export default function HistorialForense() {
  const { tradeHistory } = useEtherAI();
  const [filter, setFilter] = useState<'ALL' | 'WIN' | 'LOSS'>('ALL');

  const filteredHistory = useMemo(() => {
    if (filter === 'WIN') return tradeHistory.filter(t => t.pnl.startsWith('+'));
    if (filter === 'LOSS') return tradeHistory.filter(t => t.pnl.startsWith('-'));
    return tradeHistory;
  }, [tradeHistory, filter]);

  const stats = useMemo(() => {
    const wins = tradeHistory.filter(t => t.pnl.startsWith('+')).length;
    const losses = tradeHistory.filter(t => t.pnl.startsWith('-')).length;
    const total = wins + losses;
    const winRate = total > 0 ? (wins / total) * 100 : 0;
    
    const totalPnL = tradeHistory.reduce((acc, t) => {
      const val = parseFloat(t.pnl.replace('%', '').replace('+', ''));
      return acc + val;
    }, 0);

    return { wins, losses, total, winRate, totalPnL };
  }, [tradeHistory]);

  const exportCSV = () => {
    if (filteredHistory.length === 0) return;
    const headers = ['Estado', 'Activo', 'Hora Ejecución', 'Tipo', 'PnL'];
    const rows = filteredHistory.map(t => [t.status, t.sym, t.time, t.type, t.pnl]);
    const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `etherai_forense_${new Date().toISOString().split('T')[0]}.csv`);
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-black text-white p-8">
      <div className="flex justify-between items-center mb-8 border-b border-white/10 pb-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Auditoría Forense Inmutable</h1>
          <p className="text-sm text-white/40 mt-1 uppercase tracking-widest">Registro Inmutable de Ejecuciones</p>
        </div>
        <div className="flex gap-4">
          <button 
            onClick={() => setFilter(filter === 'ALL' ? 'WIN' : filter === 'WIN' ? 'LOSS' : 'ALL')}
            className="px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg text-sm transition-all flex items-center gap-2"
          >
            <Filter className="w-4 h-4" /> 
            {filter === 'ALL' ? 'Todas' : filter === 'WIN' ? 'Ganadoras' : 'Perdadoras'}
          </button>
          <button 
            onClick={exportCSV}
            disabled={filteredHistory.length === 0}
            className="px-4 py-2 bg-blue-500/10 text-blue-400 hover:bg-blue-500/20 border border-blue-500/20 rounded-lg text-sm transition-all flex items-center gap-2 disabled:opacity-50"
          >
            <Download className="w-4 h-4" /> Exportar CSV
          </button>
        </div>
      </div>

      {tradeHistory.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-8">
          <div className="bg-white/[0.02] border border-white/10 rounded-2xl p-4">
            <div className="text-xs text-white/40 uppercase tracking-widest mb-2">Total Operaciones</div>
            <div className="text-2xl font-bold">{stats.total}</div>
          </div>
          <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-2xl p-4">
            <div className="text-xs text-emerald-400 uppercase tracking-widest mb-2">Ganadas</div>
            <div className="text-2xl font-bold text-emerald-400">{stats.wins}</div>
          </div>
          <div className="bg-red-500/10 border border-red-500/20 rounded-2xl p-4">
            <div className="text-xs text-red-400 uppercase tracking-widest mb-2">Perdidas</div>
            <div className="text-2xl font-bold text-red-400">{stats.losses}</div>
          </div>
          <div className="bg-cyan-500/10 border border-cyan-500/20 rounded-2xl p-4">
            <div className="text-xs text-cyan-400 uppercase tracking-widest mb-2">Win Rate</div>
            <div className="text-2xl font-bold text-cyan-400">{stats.winRate.toFixed(1)}%</div>
          </div>
          <div className={`${stats.totalPnL >= 0 ? 'bg-emerald-500/10 border-emerald-500/20' : 'bg-red-500/10 border-red-500/20'} border rounded-2xl p-4`}>
            <div className={`text-xs uppercase tracking-widest mb-2 ${stats.totalPnL >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>PnL Total</div>
            <div className={`text-2xl font-bold ${stats.totalPnL >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
              {stats.totalPnL >= 0 ? '+' : ''}{stats.totalPnL.toFixed(2)}%
            </div>
          </div>
        </div>
      )}

      <div className="bg-[#0a0a0a] border border-white/10 rounded-3xl p-6">
        {filteredHistory.length === 0 ? (
          <div className="text-center py-20 text-white/30 font-mono">
            <FileText className="w-12 h-12 mx-auto mb-4 opacity-30" />
            <p>No hay registros que coincidan con el filtro</p>
          </div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="text-xs text-white/40 uppercase tracking-widest border-b border-white/5">
                <th className="pb-4 font-normal">Estado</th>
                <th className="pb-4 font-normal">Activo</th>
                <th className="pb-4 font-normal">Hora Ejecución</th>
                <th className="pb-4 font-normal">Tipo</th>
                <th className="pb-4 font-normal text-right">PnL Realizado</th>
              </tr>
            </thead>
            <tbody>
              {filteredHistory.map((trade, i) => (
                <tr key={i} className="border-b border-white/[0.02] hover:bg-white/[0.02] transition-colors">
                  <td className="py-4">
                    <span className={`px-2 py-1 text-[10px] uppercase tracking-wider rounded-sm ${trade.status === 'EXITOSO' ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-400'}`}>
                      {trade.status}
                    </span>
                  </td>
                  <td className="py-4 font-medium">{trade.sym}</td>
                  <td className="py-4 text-white/50 text-sm">{trade.time}</td>
                  <td className="py-4 font-mono text-sm">{trade.type}</td>
                  <td className={`py-4 text-right font-mono ${trade.pnl.startsWith('+') ? 'text-emerald-400' : 'text-red-400'}`}>
                    {trade.pnl.startsWith('+') ? <ArrowUpRight className="w-4 h-4 inline mr-1" /> : <ArrowDownRight className="w-4 h-4 inline mr-1" />}
                    {trade.pnl}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}