import React from 'react';
import { useEtherAI } from '../../hooks/useEtherAI';
import { Shield, Activity, Zap, Lock } from 'lucide-react';

export default function SoberaniaStatus() {
  const { health, isConnected } = useEtherAI();

  return (
    <div className="min-h-screen bg-black text-white p-8">
      <div className="mb-8">
        <h1 className="text-3xl font-semibold tracking-tight">SOBERANÍA MATEMÁTICA</h1>
        <p className="text-sm text-white/40 mt-1 uppercase tracking-widest">Estado del Sistema Determinístico</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-emerald-400/10 border border-emerald-400/30 rounded-3xl p-10 text-center">
          <div className="text-6xl mb-4">🛡️</div>
          <div className="text-3xl font-bold text-emerald-300 mb-2">100% LLM-FREE</div>
          <div className="text-lg text-white/60">Determinístico • SMC Puro • Latencia &lt;15ms</div>
        </div>

        <div className="bg-white/[0.02] border border-white/10 rounded-3xl p-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/20 flex items-center justify-center">
              <Activity className="w-5 h-5 text-cyan-400" />
            </div>
            <div>
              <div className="text-lg font-semibold">Resonancia Cuántica</div>
              <div className="text-sm text-white/40">Nivel de sincronización del sistema</div>
            </div>
          </div>
          <div className="text-5xl font-mono font-bold text-cyan-400 mb-4">
            {health.resonance}/100
          </div>
          <div className="w-full bg-white/10 rounded-full h-3 overflow-hidden">
            <div 
              className="bg-gradient-to-r from-cyan-400 to-emerald-400 h-full rounded-full transition-all duration-500"
              style={{ width: `${health.resonance}%` }}
            />
          </div>
        </div>

        <div className="bg-white/[0.02] border border-white/10 rounded-3xl p-8">
          <div className="flex items-center gap-3 mb-4">
            <Zap className="w-5 h-5 text-amber-400" />
            <div className="text-lg font-semibold">Agentes Online</div>
          </div>
          <div className="text-4xl font-mono font-bold text-white">{health.agentsOnline}</div>
        </div>

        <div className="bg-white/[0.02] border border-white/10 rounded-3xl p-8">
          <div className="flex items-center gap-3 mb-4">
            <Lock className="w-5 h-5 text-purple-400" />
            <div className="text-lg font-semibold">Estado del Enlace</div>
          </div>
          <div className={`text-2xl font-bold ${isConnected ? 'text-emerald-400' : 'text-red-400'}`}>
            {isConnected ? 'ENLACE CUÁNTICO ACTIVO' : 'OFFLINE - FALLBACK LOCAL'}
          </div>
          <div className="text-sm text-white/40 mt-1">RAM: {health.ram} | Uptime: {health.uptime}</div>
        </div>
      </div>
    </div>
  );
}