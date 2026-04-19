import React, { useState, useEffect } from 'react';
import { Play, Pause, TrendingUp, TrendingDown, Shield, Zap } from 'lucide-react';

interface Portfolio {
  id: string;
  name: string;
  balance: number;
  initialBalance: number;
  mode: string;
  symbols: string[];
  maxDrawdownPct: number;
  isActive: boolean;
}

export default function PortfolioMatrixWidget() {
  const [portfolios, setPortfolios] = useState<Portfolio[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchPortfolios();

    const socket = (window as any).io?.('');
    if (socket) {
      socket.on('portfolios_updated', (data: Portfolio[]) => {
        setPortfolios(data);
        setLoading(false);
      });
      socket.on('omni_state_update', (data: any) => {
        if (data.portfolios) {
          setPortfolios(data.portfolios);
          setLoading(false);
        }
      });
      return () => {
        socket.off('portfolios_updated');
        socket.off('omni_state_update');
      };
    }
  }, []);

  const fetchPortfolios = async () => {
    try {
      const res = await fetch('http://158.180.47.254:3001/api/admin/portfolios');
      const data = await res.json();
      setPortfolios(data.portfolios || []);
    } catch (e) {
      console.error('Error fetching portfolios:', e);
    } finally {
      setLoading(false);
    }
  };

  const togglePortfolio = async (id: string) => {
    try {
      await fetch('http://158.180.47.254:3001/api/admin/portfolios', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'toggle', portfolioId: id })
      });
    } catch (e) {
      console.error('Error toggling portfolio:', e);
    }
  };

  const getModeColor = (mode: string) => {
    switch (mode) {
      case 'Aggressive': return 'text-red-400';
      case 'Conservative': return 'text-blue-400';
      default: return 'text-amber-400';
    }
  };

  const getModeIcon = (mode: string) => {
    switch (mode) {
      case 'Aggressive': return <Zap className="w-3 h-3" />;
      case 'Conservative': return <Shield className="w-3 h-3" />;
      default: return null;
    }
  };

  if (loading) {
    return (
      <div className="bg-[#1C1C1E] border border-[#2C2C2E] rounded-3xl p-6 shadow-2xl">
        <div className="animate-pulse">Cargando portafolios...</div>
      </div>
    );
  }

  return (
    <div className="bg-[#1C1C1E] border border-[#2C2C2E] rounded-3xl p-6 shadow-2xl">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-bold text-[#32D74B] flex items-center gap-2">
          <TrendingUp className="w-5 h-5" />
          HEDGE FUND MATRIX
        </h3>
        <span className="text-xs text-[#8E8E93] font-mono">
          {portfolios.filter(p => p.isActive).length}/{portfolios.length} ACTIVOS
        </span>
      </div>
      
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm font-mono">
          <thead className="text-[#8E8E93] border-b border-[#2C2C2E]">
            <tr>
              <th className="pb-2">FONDO</th>
              <th className="pb-2">MODO</th>
              <th className="pb-2">BALANCE</th>
              <th className="pb-2">ROI</th>
              <th className="pb-2">DRAWDOWN</th>
              <th className="pb-2">STATUS</th>
            </tr>
          </thead>
          <tbody>
            {portfolios.map(p => {
              const roi = (((p.balance - p.initialBalance) / p.initialBalance) * 100);
              const drawdown = ((p.initialBalance - p.balance) / p.initialBalance) * 100;
              const isDrawdownCritical = drawdown >= p.maxDrawdownPct;
              
              return (
                <tr key={p.id} className="border-b border-[#2C2C2E]/50 hover:bg-[#2C2C2E]/30">
                  <td className="py-3">
                    <div className="flex items-center gap-2">
                      <span className="text-white font-medium">{p.name}</span>
                      <span className="text-[#8E8E93] text-xs">({p.id})</span>
                    </div>
                    <div className="text-[#8E8E93] text-xs mt-0.5">
                      {p.symbols.slice(0, 3).join(', ')}
                    </div>
                  </td>
                  <td className={`py-3 font-medium ${getModeColor(p.mode)}`}>
                    <div className="flex items-center gap-1">
                      {getModeIcon(p.mode)}
                      {p.mode}
                    </div>
                  </td>
                  <td className="py-3 font-bold text-white">
                    ${p.balance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                  <td className={`py-3 font-medium ${roi >= 0 ? 'text-[#32D74B]' : 'text-[#FF453A]'}`}>
                    <div className="flex items-center gap-1">
                      {roi >= 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                      {roi >= 0 ? '+' : ''}{roi.toFixed(2)}%
                    </div>
                  </td>
                  <td className={`py-3 ${isDrawdownCritical ? 'text-[#FF453A]' : 'text-[#8E8E93]'}`}>
                    <div className="flex items-center gap-1">
                      {isDrawdownCritical && <Shield className="w-3 h-3" />}
                      {drawdown.toFixed(1)}% / {p.maxDrawdownPct}%
                    </div>
                  </td>
                  <td className="py-3">
                    <button 
                      onClick={() => togglePortfolio(p.id)}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1 transition-all ${
                        p.isActive 
                          ? 'bg-[#32D74B]/20 text-[#32D74B] hover:bg-[#32D74B]/30' 
                          : 'bg-[#FF453A]/20 text-[#FF453A] hover:bg-[#FF453A]/30'
                      }`}
                    >
                      {p.isActive ? (
                        <>
                          <Play className="w-3 h-3" /> ACTIVE
                        </>
                      ) : (
                        <>
                          <Pause className="w-3 h-3" /> PAUSED
                        </>
                      )}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      
      <div className="mt-4 pt-4 border-t border-[#2C2C2E]">
        <div className="flex justify-between text-xs text-[#8E8E93] font-mono">
          <span>TOTAL EQUITY:</span>
          <span className="text-white font-bold">
            ${portfolios.reduce((sum, p) => sum + p.balance, 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
          </span>
        </div>
      </div>
    </div>
  );
}
