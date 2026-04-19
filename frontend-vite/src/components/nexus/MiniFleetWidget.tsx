import React, { useState, useEffect } from 'react';
import { Activity, Play, Pause, Zap, TrendingUp, TrendingDown, DollarSign } from 'lucide-react';

interface FleetConfig {
  activeCapital: number;
  activeSymbols: string[];
  mode: string;
  isRunning: boolean;
}

export default function MiniFleetWidget() {
  const [fleet, setFleet] = useState<FleetConfig>({
    activeCapital: 1000,
    activeSymbols: ['BTCUSDT'],
    mode: 'Balanced',
    isRunning: true
  });
  const [isDeploying, setIsDeploying] = useState(false);

  useEffect(() => {
    fetch('http://158.180.47.254:3001/api/admin/fleet/config')
      .then(res => res.json())
      .then(data => {
        if (data.config) setFleet(data.config);
      })
      .catch(console.error);

    const socket = (window as any).io?.('');
    if (socket) {
      socket.on('fleet_config_updated', (data: FleetConfig) => setFleet(data));
      return () => { socket.off('fleet_config_updated'); };
    }
  }, []);

  const toggleRunning = async () => {
    setIsDeploying(true);
    try {
      await fetch('http://158.180.47.254:3001/api/admin/fleet/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isRunning: !fleet.isRunning })
      });
    } catch (e) { console.error(e); }
    setIsDeploying(false);
  };

  const getModeColor = () => {
    switch (fleet.mode) {
      case 'Aggressive': return 'text-[#FF453A]';
      case 'Conservative': return 'text-[#0A84FF]';
      default: return 'text-[#FFD60A]';
    }
  };

  const getModeIcon = () => {
    return fleet.mode === 'Aggressive' ? <TrendingUp className="w-3 h-3" /> : 
           fleet.mode === 'Conservative' ? <TrendingDown className="w-3 h-3" /> :
           <Activity className="w-3 h-3" />;
  };

  return (
    <div className="bg-[#1C1C1E] border border-[#2C2C2E] rounded-2xl p-4 shadow-xl">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Zap className="w-4 h-4 text-[#FFD60A]" />
          <span className="text-xs font-bold text-white">FLEET</span>
        </div>
        <button
          onClick={toggleRunning}
          disabled={isDeploying}
          className={`p-1.5 rounded-lg ${fleet.isRunning ? 'bg-[#32D74B]/20 text-[#32D74B]' : 'bg-[#FF453A]/20 text-[#FF453A]'}`}
        >
          {fleet.isRunning ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
        </button>
      </div>

      <div className="flex items-center gap-2 mb-2">
        <div className={`flex items-center gap-1 ${getModeColor()}`}>
          {getModeIcon()}
          <span className="text-xs font-bold">{fleet.mode}</span>
        </div>
        <span className="text-[#8E8E93] text-xs">|</span>
        <span className="text-[#32D74B] text-xs font-mono">
          ${fleet.activeCapital >= 1000 ? `${(fleet.activeCapital / 1000).toFixed(1)}K` : fleet.activeCapital}
        </span>
      </div>

      <div className="flex flex-wrap gap-1">
        {fleet.activeSymbols.slice(0, 4).map(sym => (
          <span key={sym} className="px-1.5 py-0.5 bg-[#0A84FF]/10 text-[#0A84FF] text-[10px] rounded">
            {sym.replace('USDT', '')}
          </span>
        ))}
      </div>
    </div>
  );
}
