import React, { useState } from 'react';
import { Cpu, Zap, Crosshair, Radio, ShieldAlert, Unlock, Lock, Play, Loader2 } from 'lucide-react';

interface AlgorithmicVaultViewProps {
  tokens: number;
  setTokens: React.Dispatch<React.SetStateAction<number>>;
  unlockedBlueprints: string[];
  setUnlockedBlueprints: React.Dispatch<React.SetStateAction<string[]>>;
  playVoice: (audioId: string) => void;
  playVoiceAndRedirect: () => void;
}

const AlgorithmicVaultView: React.FC<AlgorithmicVaultViewProps> = ({ 
  tokens, 
  setTokens, 
  unlockedBlueprints, 
  setUnlockedBlueprints,
  playVoice,
  playVoiceAndRedirect
}) => {
  const [selectedAlgo, setSelectedAlgo] = useState('hft_maker');
  const [isUnlocking, setIsUnlocking] = useState(false);

  const algorithms = [
    { id: 'hft_maker', name: 'HFT Market Maker', type: 'High-Frequency', risk: 'Alto', winRate: '68%', apy: '+142%', sharpe: '2.4', drawdown: '4.2%', cost: 0, desc: 'Provee liquidez en spreads milimétricos usando latencia ultra-baja.', icon: Zap, color: 'cyan', voiceTrigger: 'vault_select_hft' },
    { id: 'smc_sweeper', name: 'SMC Liquidity Sweeper', type: 'Smart Money', risk: 'Medio', winRate: '74%', apy: '+85%', sharpe: '3.1', drawdown: '2.1%', cost: 500, desc: 'Detecta y opera manipulaciones de Smart Money en dark pools.', icon: Crosshair, color: 'amber', voiceTrigger: 'vault_select_smc' },
    { id: 'sentiment_nlp', name: 'Neural Sentiment NLP', type: 'AI & News', risk: 'Alto', winRate: '62%', apy: '+210%', sharpe: '1.8', drawdown: '8.5%', cost: 800, desc: 'Escanea feeds de X y Bloomberg para operar catalizadores.', icon: Radio, color: 'purple', voiceTrigger: 'vault_select_nlp' },
    { id: 'delta_neutral', name: 'Delta Neutral Vault', type: 'Options Arbitrage', risk: 'Bajo', winRate: '92%', apy: '+18%', sharpe: '4.5', drawdown: '0.8%', cost: 1200, desc: 'Cobra prima de opciones manteniendo exposición cero.', icon: ShieldAlert, color: 'green', voiceTrigger: 'vault_select_delta' }
  ];

  const activeAlgo = algorithms.find(a => a.id === selectedAlgo)!;
  const isUnlocked = unlockedBlueprints.includes(activeAlgo.id);

  const handleSelectAlgo = (algoId: string) => {
    setSelectedAlgo(algoId);
    const algo = algorithms.find(a => a.id === algoId);
    if (algo?.voiceTrigger) {
      playVoice(algo.voiceTrigger);
    }
  };

  const handleUnlock = () => {
    if (tokens >= activeAlgo.cost && !isUnlocked) {
      setIsUnlocking(true);
      setTimeout(() => {
        setTokens(prev => prev - activeAlgo.cost);
        setUnlockedBlueprints(prev => [...prev, activeAlgo.id]);
        setIsUnlocking(false);
        playVoice('vault_unlock');
      }, 1500);
    }
  };

  const colorMap: Record<string, { bg: string; border: string; text: string }> = {
    cyan: { bg: 'from-cyan-500/20 to-cyan-900/40', border: 'border-cyan-500/40', text: 'text-cyan-400' },
    amber: { bg: 'from-amber-500/20 to-amber-900/40', border: 'border-amber-500/40', text: 'text-amber-500' },
    purple: { bg: 'from-purple-500/20 to-purple-900/40', border: 'border-purple-500/40', text: 'text-purple-400' },
    green: { bg: 'from-green-500/20 to-green-900/40', border: 'border-green-500/40', text: 'text-green-400' },
  };

  return (
    <section className="flex flex-col md:flex-row h-full w-full max-w-[1400px] mx-auto animate-in fade-in duration-700">
      <div className="flex-1 p-4 md:p-8 overflow-y-auto flex flex-col gap-6 pt-safe pb-[100px] md:pb-8">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4 border-b border-white/5 pb-4">
          <div>
            <h2 className="text-2xl md:text-3xl font-black text-white tracking-tight flex items-center gap-3">
              <Cpu className="w-6 h-6 md:w-8 md:h-8 text-cyan-400" /> Bóveda Algorítmica
            </h2>
            <p className="text-xs text-neutral-500 mt-1">Marketplace de blueprints cuantitativos.</p>
          </div>
          <div className="flex bg-cyan-500/10 border border-cyan-500/30 px-4 py-2 rounded-2xl items-center gap-3">
            <Zap className="w-4 h-4 text-cyan-400" />
            <div>
              <div className="text-[9px] font-bold uppercase tracking-widest text-cyan-400/80">Poder de Cómputo</div>
              <div className="text-sm font-black text-white">{tokens} <span className="text-xs text-cyan-400">TKN</span></div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 md:gap-6">
          {algorithms.map((algo) => {
            const unlocked = unlockedBlueprints.includes(algo.id);
            const isSelected = selectedAlgo === algo.id;
            const Icon = algo.icon;
            const colors = colorMap[algo.color];
            
            return (
              <div key={algo.id} onClick={() => handleSelectAlgo(algo.id)} className={`relative p-5 rounded-3xl border transition-all cursor-pointer overflow-hidden group ${isSelected ? 'bg-white/[0.04] border-white/20' : 'bg-white/[0.01] border-white/5 hover:border-white/20'}`}>
                <div className="flex justify-between items-start mb-4">
                  <div className={`w-12 h-12 rounded-2xl flex items-center justify-center border shadow-lg ${unlocked ? `bg-gradient-to-br ${colors.bg} ${colors.border} ${colors.text}` : 'bg-neutral-900 border-white/10 text-neutral-500'}`}>
                    <Icon className="w-6 h-6" />
                  </div>
                  <div className={`px-3 py-1 rounded-full text-[10px] font-bold tracking-widest uppercase flex items-center gap-1.5 border ${unlocked ? 'bg-green-500/10 text-green-400 border-green-500/20' : 'bg-neutral-900 text-neutral-500 border-white/10'}`}>
                    {unlocked ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                    {unlocked ? 'Desbloqueado' : `${algo.cost} TKN`}
                  </div>
                </div>
                <h3 className={`text-lg font-black tracking-tight mb-1 ${unlocked ? 'text-white' : 'text-neutral-300'}`}>{algo.name}</h3>
                <span className="text-[10px] font-mono text-neutral-500 uppercase">{algo.type}</span>
                <div className="grid grid-cols-2 gap-4 mt-5">
                  <div className="bg-black/40 rounded-xl p-3 border border-white/5">
                    <span className="block text-[9px] text-neutral-500 font-bold tracking-widest uppercase mb-1">Win Rate</span>
                    <span className={`text-sm font-black ${unlocked ? 'text-white' : 'text-neutral-500'}`}>{algo.winRate}</span>
                  </div>
                  <div className="bg-black/40 rounded-xl p-3 border border-white/5">
                    <span className="block text-[9px] text-neutral-500 font-bold tracking-widest uppercase mb-1">Hist. APY</span>
                    <span className={`text-sm font-black ${unlocked ? colors.text : 'text-neutral-500'}`}>{algo.apy}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="w-full md:w-[380px] lg:w-[420px] shrink-0 border-t md:border-t-0 md:border-l border-white/5 bg-neutral-950/80 backdrop-blur-2xl flex flex-col z-20 pb-[68px] md:pb-0">
        <div className="p-6 border-b border-white/5 pt-safe bg-black/20">
          <div className="flex items-center gap-3 mb-1">
            {React.createElement(activeAlgo.icon, { className: `w-5 h-5 ${colorMap[activeAlgo.color].text}` })}
            <h3 className="text-xl font-black text-white tracking-tight">{activeAlgo.name}</h3>
          </div>
          <p className="text-[10px] text-neutral-500 font-mono tracking-widest uppercase mb-4">ID: {activeAlgo.id.toUpperCase()}_V2.4</p>
          <div className="flex gap-2">
            <span className={`px-2 py-1 bg-white/5 border border-white/10 rounded-md text-[10px] font-bold tracking-widest uppercase ${activeAlgo.risk === 'Alto' ? 'text-red-400' : activeAlgo.risk === 'Medio' ? 'text-amber-400' : 'text-green-400'}`}>Riesgo: {activeAlgo.risk}</span>
            <span className="px-2 py-1 bg-white/5 border border-white/10 rounded-md text-[10px] font-bold tracking-widest uppercase text-white">{activeAlgo.type}</span>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          <div>
            <h4 className="text-[10px] font-bold tracking-widest uppercase text-neutral-400 mb-2">Descripción</h4>
            <p className="text-sm text-neutral-300 leading-relaxed">{activeAlgo.desc}</p>
          </div>
          <div>
            <h4 className="text-[10px] font-bold tracking-widest uppercase text-neutral-400 mb-3">Métricas (365 Días)</h4>
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-white/[0.02] border border-white/5 p-3 rounded-xl">
                <span className="text-[9px] text-neutral-500 uppercase tracking-widest mb-1 block">Sharpe Ratio</span>
                <span className="text-white font-mono text-base font-bold">{activeAlgo.sharpe}</span>
              </div>
              <div className="bg-white/[0.02] border border-white/5 p-3 rounded-xl">
                <span className="text-[9px] text-neutral-500 uppercase tracking-widest mb-1 block">Max Drawdown</span>
                <span className="text-red-400 font-mono text-base font-bold">{activeAlgo.drawdown}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="p-6 bg-neutral-950/90 border-t border-white/5 pb-safe">
          {isUnlocked ? (
            <button className={`w-full py-4 rounded-xl font-black text-xs tracking-widest uppercase flex items-center justify-center gap-2 bg-gradient-to-r ${colorMap[activeAlgo.color].bg} ${colorMap[activeAlgo.color].text}`}>
              <Play className="w-4 h-4 fill-current" /> Desplegar Instancia
            </button>
          ) : (
            <div className="space-y-3">
              <div className="flex justify-between text-xs text-neutral-400 font-mono">
                <span>Costo:</span>
                <span className={tokens >= activeAlgo.cost ? 'text-white' : 'text-red-400'}>{activeAlgo.cost} TKN</span>
              </div>
              <button onClick={handleUnlock} disabled={tokens < activeAlgo.cost || isUnlocking} className={`w-full py-4 rounded-xl font-black text-xs tracking-widest uppercase flex items-center justify-center gap-2 ${isUnlocking ? 'bg-neutral-800 text-neutral-500' : tokens >= activeAlgo.cost ? 'bg-white text-black hover:bg-neutral-200' : 'bg-red-500/10 text-red-500 cursor-not-allowed'}`}>
                {isUnlocking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Unlock className="w-4 h-4" />}
                {isUnlocking ? 'Desencriptando...' : tokens >= activeAlgo.cost ? 'Desbloquear' : 'Tokens Insuficientes'}
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};

export default AlgorithmicVaultView;
