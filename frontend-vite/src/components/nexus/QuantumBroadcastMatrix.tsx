import React, { useState } from 'react';
import { Send, Activity, Mic, Image, Zap, Users, DollarSign, TrendingUp, ShieldCheck } from 'lucide-react';

export const QuantumBroadcastMatrix = () => {
  const [selectedSignal, setSelectedSignal] = useState('btc');
  const [toggles, setToggles] = useState({ voice: true, chart: true, autoMode: false });

  const metrics = {
    mrr: "$23,400",
    vips: 487,
    conversion: "14.2%",
    churn: "6.8%"
  };

  return (
    <div className="absolute inset-0 flex flex-col p-6 md:p-10 bg-neutral-950 overflow-y-auto custom-scrollbar animate-in fade-in duration-500 pt-safe">
      
      <div className="flex justify-between items-end border-b border-white/10 pb-6 mb-8">
        <div>
          <h2 className="text-2xl md:text-3xl font-black text-white tracking-tight flex items-center gap-3">
            <Send className="w-8 h-8 text-purple-500" /> Quantum Broadcast Matrix
          </h2>
          <p className="text-xs text-neutral-500 mt-1 uppercase tracking-widest">Motor de distribución y monetización de señales L2</p>
        </div>
        <div className="flex items-center gap-2 px-4 py-1.5 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 text-xs font-bold tracking-widest uppercase">
          <div className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse"></div>
          Node Online
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 flex-1">
        
        <div className="lg:col-span-3 flex flex-col gap-4">
          <h3 className="text-sm font-bold text-neutral-400 flex items-center gap-2">
            <Activity className="w-4 h-4 text-cyan-500" /> LIVE SIGNALS
          </h3>
          
          <button 
            onClick={() => setSelectedSignal('btc')}
            className={`w-full text-left p-4 rounded-2xl border transition-all duration-300 ${selectedSignal === 'btc' ? 'bg-white/10 border-cyan-500/50 shadow-[0_0_20px_rgba(6,182,212,0.15)]' : 'bg-black/40 border-white/5 hover:bg-white/5'}`}
          >
            <div className="flex justify-between items-center mb-2">
              <span className="text-green-400 font-bold text-sm flex items-center gap-1">🟢 LONG</span>
              <span className="text-xs font-mono text-cyan-400 bg-cyan-400/10 px-2 py-0.5 rounded">94% CONFIDENCE</span>
            </div>
            <h4 className="text-xl font-black text-white mb-1">BTC/USD</h4>
            <p className="text-xs text-neutral-500 font-mono">Divergencia L2 detectada. Presión +14.7%</p>
          </button>

          <button 
            onClick={() => setSelectedSignal('eth')}
            className={`w-full text-left p-4 rounded-2xl border transition-all duration-300 ${selectedSignal === 'eth' ? 'bg-white/10 border-cyan-500/50' : 'bg-black/40 border-white/5 hover:bg-white/5'}`}
          >
            <div className="flex justify-between items-center mb-2">
              <span className="text-red-400 font-bold text-sm flex items-center gap-1">🔴 SHORT</span>
              <span className="text-xs font-mono text-amber-400 bg-amber-400/10 px-2 py-0.5 rounded">82% CONFIDENCE</span>
            </div>
            <h4 className="text-xl font-black text-white mb-1">ETH/USD</h4>
            <p className="text-xs text-neutral-500 font-mono">Absorción en resistencia clave.</p>
          </button>
        </div>

        <div className="lg:col-span-6 bg-black/60 backdrop-blur-xl border border-white/10 rounded-3xl p-6 flex flex-col shadow-2xl">
          <div className="flex justify-between items-center mb-6">
            <h3 className="text-sm font-bold text-white tracking-widest uppercase">Signal Composer</h3>
            <span className="text-[10px] text-neutral-500 font-mono">Target: Telegram VIP + Discord</span>
          </div>

          <div className="flex-1 bg-neutral-900/50 border border-white/5 rounded-2xl p-6 mb-6 font-mono text-sm text-neutral-300 relative overflow-hidden">
            <div className="absolute top-0 left-0 w-1 h-full bg-green-500"></div>
            <p className="text-white font-bold text-lg mb-4">⚡ ETHERAI QUANTUM ALERT ⚡</p>
            <p className="mb-2"><span className="text-neutral-500">ASSET:</span> <span className="text-white font-bold">BTC/USD</span></p>
            <p className="mb-2"><span className="text-neutral-500">BIAS:</span> <span className="text-green-400 font-bold">LONG (COMPRA)</span></p>
            <p className="mb-4"><span className="text-neutral-500">CONFIDENCE:</span> <span className="text-cyan-400">94%</span></p>
            
            <div className="bg-black/40 p-3 rounded-lg border border-white/5 mb-4">
              <p className="text-green-400">ENTRY: $62,450</p>
              <p className="text-white">TP1: $64,200 | TP2: $65,800</p>
              <p className="text-red-400">SL: $61,100</p>
            </div>
            
            <p className="text-xs text-neutral-500 italic">"Divergencia de order-flow masiva detectada. VaR 95%: -1.4%. Desplegando capital institucional."</p>
          </div>

          <div className="grid grid-cols-2 gap-4 mb-6">
            <button onClick={() => setToggles({...toggles, voice: !toggles.voice})} className={`p-3 rounded-xl border flex items-center justify-center gap-2 transition-colors ${toggles.voice ? 'bg-purple-500/20 border-purple-500/50 text-purple-400' : 'bg-black/40 border-white/5 text-neutral-500'}`}>
              <Mic className="w-4 h-4" /> Marcus Voice Note
            </button>
            <button onClick={() => setToggles({...toggles, chart: !toggles.chart})} className={`p-3 rounded-xl border flex items-center justify-center gap-2 transition-colors ${toggles.chart ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-400' : 'bg-black/40 border-white/5 text-neutral-500'}`}>
              <Image className="w-4 h-4" /> Holo-Chart Snapshot
            </button>
          </div>

          <button className="w-full py-4 rounded-xl bg-gradient-to-r from-cyan-600 to-purple-700 hover:from-cyan-500 hover:to-purple-600 text-white font-black tracking-widest uppercase shadow-[0_0_30px_rgba(147,51,234,0.3)] transition-all flex justify-center items-center gap-3">
            <Send className="w-5 h-5" /> Transmitir a VIPs
          </button>
        </div>

        <div className="lg:col-span-3 flex flex-col gap-4">
          <h3 className="text-sm font-bold text-neutral-400 flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-green-500" /> MONETIZATION LIVE
          </h3>

          <div className="bg-black/40 backdrop-blur-md border border-white/5 rounded-2xl p-5">
            <div className="flex justify-between items-center mb-1">
              <span className="text-xs text-neutral-500 uppercase tracking-widest">MRR Actual</span>
              <TrendingUp className="w-4 h-4 text-green-400" />
            </div>
            <p className="text-3xl font-black text-white">{metrics.mrr}</p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="bg-black/40 backdrop-blur-md border border-white/5 rounded-2xl p-4">
               <Users className="w-4 h-4 text-cyan-400 mb-2" />
               <p className="text-xs text-neutral-500 uppercase">VIP Activos</p>
               <p className="text-xl font-bold text-white">{metrics.vips}</p>
            </div>
            <div className="bg-black/40 backdrop-blur-md border border-white/5 rounded-2xl p-4">
               <ShieldCheck className="w-4 h-4 text-purple-400 mb-2" />
               <p className="text-xs text-neutral-500 uppercase">Conversión</p>
               <p className="text-xl font-bold text-white">{metrics.conversion}</p>
            </div>
          </div>

          <div className="mt-auto bg-white/5 border border-white/10 rounded-2xl p-4 flex items-center justify-between">
            <span className="text-sm text-neutral-400 font-bold">Auto-Mode (IA)</span>
            <div 
              onClick={() => setToggles({...toggles, autoMode: !toggles.autoMode})}
              className={`w-12 h-6 rounded-full cursor-pointer transition-colors relative ${toggles.autoMode ? 'bg-cyan-500' : 'bg-neutral-700'}`}
            >
              <div className={`absolute top-1 left-1 w-4 h-4 bg-white rounded-full transition-transform ${toggles.autoMode ? 'translate-x-6' : 'translate-x-0'}`}></div>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
};
