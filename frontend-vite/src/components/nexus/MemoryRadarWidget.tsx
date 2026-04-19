import React, { useState, useEffect } from 'react';

interface MemoryMetrics {
    rssMB: string;
    heapMB: string;
    trendPerHour: string;
    health: string;
}

export default function MemoryRadarWidget() {
    const [metrics, setMetrics] = useState<MemoryMetrics>({ rssMB: '0', heapMB: '0', trendPerHour: '0', health: 'CALIBRATING' });

    useEffect(() => {
        if (!(window as any).io) return;
        const socket = (window as any).io('');
        socket.on('system_metrics', (data: MemoryMetrics) => {
            setMetrics(data);
        });
        return () => {
            socket.off('system_metrics');
            socket.disconnect();
        };
    }, []);

    const colors: Record<string, string> = {
        'CALIBRATING': 'text-gray-400 border-gray-500',
        'HEALTHY': 'text-[#32D74B] border-[#32D74B]',
        'WARN': 'text-[#FFD60A] border-[#FFD60A]',
        'CRITICAL': 'text-[#FF453A] border-[#FF453A] animate-pulse'
    };
    const c = colors[metrics.health] || colors['HEALTHY'];

    return (
        <div className={`mt-4 bg-[#1C1C1E] border ${c} rounded-2xl p-4 bg-opacity-20 shadow-2xl transition-all`}>
            <h4 className="text-xs font-bold mb-3 flex justify-between items-center">
                <span className="flex items-center gap-2">🔬 V8 MEMORY FORGE & LEAK RADAR</span>
                <span className={`px-3 py-1 rounded-full text-[10px] bg-black ${c}`}>
                    {metrics.health}
                </span>
            </h4>
            <div className="grid grid-cols-3 gap-3 text-center font-mono text-sm">
                <div className="bg-black/60 p-3 rounded-xl border border-gray-800">
                    <span className="block text-[10px] text-gray-500 mb-1">TOTAL RAM (RSS)</span>
                    <span className="text-white font-bold">{metrics.rssMB} MB</span>
                </div>
                <div className="bg-black/60 p-3 rounded-xl border border-gray-800">
                    <span className="block text-[10px] text-gray-500 mb-1">V8 HEAP</span>
                    <span className="text-white font-bold">{metrics.heapMB} MB</span>
                </div>
                <div className="bg-black/60 p-3 rounded-xl border border-gray-800">
                    <span className="block text-[10px] text-gray-500 mb-1">TREND (MB/HR)</span>
                    <span className={`font-bold ${Number(metrics.trendPerHour) > 10 ? 'text-[#FF453A]' : 'text-[#32D74B]'}`}>
                        {Number(metrics.trendPerHour) > 0 ? '+' : ''}{metrics.trendPerHour}
                    </span>
                </div>
            </div>
        </div>
    );
}