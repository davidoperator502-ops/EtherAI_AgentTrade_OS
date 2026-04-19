import React, { useEffect, useState, useRef } from 'react';
import io from 'socket.io-client';
import { Archive, Clock, CheckCircle2, XCircle, Activity } from 'lucide-react';
import TradeAutopsyModal from './TradeAutopsyModal';

interface TradeHistory {
  id?: string;
  symbol: string;
  type: 'LONG' | 'SHORT';
  entryPrice: number;
  exitPrice: number;
  netPnl?: number;
  pnl?: number;
  realizedPnl?: number;
  exitTime: string;
  exitReason?: string;
}

export default function QuantArchiveView() {
  const [history, setHistory] = useState<TradeHistory[]>([]);
  const [metrics, setMetrics] = useState({ winRate: 0, totalTrades: 0, realizedPnl: 0 });
  const [selectedTrade, setSelectedTrade] = useState<any>(null);
  const socketRef = useRef<ReturnType<typeof io> | null>(null);

  useEffect(() => {
    socketRef.current = io('');
    socketRef.current.on('shadowState', (data: any) => {
      const tradeHistory = data.history || data.tradeHistory || [];
      
      const sortedHistory = [...tradeHistory].sort((a, b) => 
        new Date(b.exitTime).getTime() - new Date(a.exitTime).getTime()
      );
      setHistory(sortedHistory);

      const getPnl = (t: any) => t.pnl || t.realizedPnl || t.netPnl || 0;
      const winners = tradeHistory.filter((t: any) => getPnl(t) > 0);
      const totalPnL = tradeHistory.reduce((acc: number, t: any) => acc + getPnl(t), 0);
      
      setMetrics({
        totalTrades: tradeHistory.length,
        winRate: tradeHistory.length > 0 ? (winners.length / tradeHistory.length) * 100 : 0,
        realizedPnl: totalPnL
      });
    });

    return () => {
      socketRef.current?.disconnect();
    };
  }, []);

  return (
    <div className="p-6 flex-1 text-white font-mono overflow-y-auto pb-24">
      <div className="flex items-center gap-3 border-b border-[#333] pb-4 mb-6">
        <Archive size={28} className="text-[#00e5ff]" />
        <h1 className="text-2xl font-bold tracking-widest text-[#00e5ff]">QUANT ARCHIVE <span className="text-gray-500 text-sm">/ TRADE HISTORY</span></h1>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
        <div className="bg-[#0a0a0a] border border-[#222] rounded-lg p-4 flex-1 min-w-[150px] shadow-inner transition-colors hover:border-[#333]">
          <div className="flex justify-between items-center mb-2">
            <h4 className="text-[10px] text-gray-500 font-mono tracking-widest uppercase">TOTAL TRADES CERRADOS</h4>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-bold font-mono tracking-tighter text-white">{metrics.totalTrades}</span>
          </div>
        </div>
        <div className="bg-[#0a0a0a] border border-[#222] rounded-lg p-4 flex-1 min-w-[150px] shadow-inner transition-colors hover:border-[#333]">
          <div className="flex justify-between items-center mb-2">
            <h4 className="text-[10px] text-gray-500 font-mono tracking-widest uppercase">WIN RATE</h4>
          </div>
          <div className="flex items-baseline gap-2">
            <span className={`text-3xl font-bold font-mono tracking-tighter ${metrics.winRate >= 50 ? 'text-[#00ff41]' : 'text-[#ffea00]'}`}>
              {metrics.winRate.toFixed(1)}%
            </span>
          </div>
        </div>
        <div className="bg-[#0a0a0a] border border-[#222] rounded-lg p-4 flex-1 min-w-[150px] shadow-inner transition-colors hover:border-[#333]">
          <div className="flex justify-between items-center mb-2">
            <h4 className="text-[10px] text-gray-500 font-mono tracking-widest uppercase">PNL REALIZADO TOTAL</h4>
          </div>
          <div className="flex items-baseline gap-2">
            <span className={`text-3xl font-bold font-mono tracking-tighter ${metrics.realizedPnl >= 0 ? 'text-[#00ff41]' : 'text-[#ff3333]'}`}>
              {metrics.realizedPnl >= 0 ? '+' : ''}${metrics.realizedPnl.toFixed(2)}
            </span>
            <span className="text-xs text-gray-500">(USD)</span>
          </div>
        </div>
      </div>

      <div className="bg-[#0a0a0a] border border-[#222] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#111] border-b border-[#333] text-xs text-gray-500 tracking-wider">
                <th className="p-4 font-normal">ESTADO</th>
                <th className="p-4 font-normal">ACTIVO</th>
                <th className="p-4 font-normal">FECHA CIERRE</th>
                <th className="p-4 font-normal">ENTRY / EXIT</th>
                <th className="p-4 font-normal">MOTIVO SALIDA</th>
                <th className="p-4 font-normal text-right">PNL NETO</th>
              </tr>
            </thead>
            <tbody className="text-sm">
              {history.length > 0 ? history.map((trade, idx) => {
                const realizedPnl = trade.pnl || (trade as any).realizedPnl || trade.netPnl || 0;
                const isWin = realizedPnl >= 0;
                const tradeWithStatus = { ...trade, status: 'CLOSED' };
                return (
                  <tr 
                    key={trade.id || idx} 
                    onClick={() => setSelectedTrade(tradeWithStatus)}
                    className="border-b border-[#222] hover:bg-[#111] transition-colors cursor-pointer"
                  >
                    <td className="p-4">
                      {isWin ? <CheckCircle2 size={18} className="text-[#00ff41]" /> : <XCircle size={18} className="text-[#ff3333]" />}
                    </td>
                    <td className="p-4 font-bold">
                      <span className={trade.type === 'LONG' ? 'text-[#00e5ff]' : 'text-[#ffea00]'}>{trade.type}</span> {trade.symbol}
                    </td>
                    <td className="p-4 text-gray-400 text-xs">
                      <div className="flex items-center gap-1"><Clock size={12}/> {new Date(trade.exitTime).toLocaleString('es-CO')}</div>
                    </td>
                    <td className="p-4 text-gray-300">
                      <div>${trade.entryPrice?.toFixed(2)}</div>
                      <div className="text-xs text-gray-500">→ ${trade.exitPrice?.toFixed(2)}</div>
                    </td>
                    <td className="p-4 text-gray-400 text-xs">
                      <span className="bg-[#1a1a1a] px-2 py-1 rounded border border-[#333]">{trade.exitReason || 'CLOSED'}</span>
                    </td>
                    <td className={`p-4 text-right font-bold text-lg ${isWin ? 'text-[#00ff41]' : 'text-[#ff3333]'}`}>
                      {isWin ? '+' : ''}${realizedPnl?.toFixed(2)}
                    </td>
                  </tr>
                );
              }) : (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-gray-500 italic">
                    No hay operaciones registradas en el historial. El Búnker está limpio.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selectedTrade && (
        <TradeAutopsyModal 
          trade={selectedTrade} 
          onClose={() => setSelectedTrade(null)} 
        />
      )}
    </div>
  );
}
