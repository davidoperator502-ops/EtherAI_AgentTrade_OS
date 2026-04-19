import React, { useState, useEffect, useRef } from 'react';
import { X, Activity, Play, Pause, Zap, TrendingUp, TrendingDown, Settings, Maximize2, Minimize2, DollarSign } from 'lucide-react';

interface FleetConfig {
  activeCapital: number;
  activeSymbols: string[];
  mode: string;
  isRunning: boolean;
}

interface FloatingFleetWidgetProps {
  initialPosition?: { x: number; y: number };
}

export default function FloatingFleetWidget({ initialPosition = { x: 20, y: 20 } }: FloatingFleetWidgetProps) {
  const [fleet, setFleet] = useState<FleetConfig>({
    activeCapital: 1000,
    activeSymbols: ['BTCUSDT'],
    mode: 'Balanced',
    isRunning: true
  });
  const [position, setPosition] = useState(initialPosition);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const widgetRef = useRef<HTMLDivElement>(null);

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

  const handleMouseDown = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    setIsDragging(true);
    setDragOffset({
      x: e.clientX - position.x,
      y: e.clientY - position.y
    });
  };

  const handleMouseMove = (e: MouseEvent) => {
    if (!isDragging) return;
    setPosition({
      x: e.clientX - dragOffset.x,
      y: e.clientY - dragOffset.y
    });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  useEffect(() => {
    if (isDragging) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
      return () => {
        window.removeEventListener('mousemove', handleMouseMove);
        window.removeEventListener('mouseup', handleMouseUp);
      };
    }
  }, [isDragging, dragOffset]);

  const getModeColor = () => {
    switch (fleet.mode) {
      case 'Aggressive': return 'bg-[#FF453A]/20 border-[#FF453A]';
      case 'Conservative': return 'bg-[#0A84FF]/20 border-[#0A84FF]';
      default: return 'bg-[#FFD60A]/20 border-[#FFD60A]';
    }
  };

  const getModeText = () => {
    switch (fleet.mode) {
      case 'Aggressive': return 'text-[#FF453A]';
      case 'Conservative': return 'text-[#0A84FF]';
      default: return 'text-[#FFD60A]';
    }
  };

  return (
    <div
      ref={widgetRef}
      onMouseDown={handleMouseDown}
      style={{
        left: position.x,
        top: position.y,
        zIndex: 9999,
      }}
      className={`fixed bg-[#1C1C1E] border border-[#2C2C2E] rounded-2xl shadow-2xl transition-all duration-200 ${
        isDragging ? 'cursor-grabbing' : 'cursor-grab'
      } ${isExpanded ? 'w-64' : 'w-40'}`}
    >
      <div className="flex items-center justify-between p-3 border-b border-[#2C2C2E]">
        <div className="flex items-center gap-2">
          <Zap className="w-4 h-4 text-[#FFD60A]" />
          <span className="text-xs font-bold text-white">FLEET</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setIsExpanded(!isExpanded)}
            className="p-1 text-gray-500 hover:text-white"
          >
            {isExpanded ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
          </button>
          <button
            onClick={() => widgetRef.current?.remove()}
            className="p-1 text-gray-500 hover:text-white"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      </div>

      <div className="p-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className={`text-xs font-bold ${getModeText()}`}>
            {fleet.mode}
          </span>
          <button
            className={`p-1.5 rounded-lg ${fleet.isRunning ? 'bg-[#32D74B]/20 text-[#32D74B]' : 'bg-[#FF453A]/20 text-[#FF453A]'}`}
          >
            {fleet.isRunning ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <DollarSign className="w-3 h-3 text-[#32D74B]" />
          <span className="text-xs text-white font-mono">
            ${fleet.activeCapital >= 1000 ? `${(fleet.activeCapital / 1000).toFixed(1)}K` : fleet.activeCapital}
          </span>
        </div>

        {isExpanded && (
          <div className="pt-2 border-t border-[#2C2C2E]">
            <div className="flex flex-wrap gap-1">
              {fleet.activeSymbols.map(sym => (
                <span key={sym} className="px-2 py-1 bg-[#0A84FF]/10 text-[#0A84FF] text-[10px] rounded">
                  {sym.replace('USDT', '')}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
