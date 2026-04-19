import React, { useState } from 'react';
import { Headphones, Radio, Zap, Volume2, CheckCircle2, Copy, Settings, UploadCloud } from 'lucide-react';

const VoiceOSView = () => {
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const voiceScripts = [
    { id: 1, category: 'System Core', trigger: 'Al iniciar sesión', script: "Sistemas en línea. Protocolos de seguridad al máximo. Bienvenido de vuelta, Davicho.", settings: "Stability: 40% | Clarity: 85%", color: 'purple' },
    { id: 2, category: 'Quant Audit', trigger: 'Al ejecutar trade', script: "Inyección de capital completada. Orden ejecutada en los dark pools.", settings: "Stability: 30% | Clarity: 90%", color: 'cyan' },
    { id: 3, category: 'Vault', trigger: 'Al desbloquear Blueprint', script: "Blueprint desencriptado con éxito. Red neuronal actualizada.", settings: "Stability: 50% | Clarity: 80%", color: 'amber' },
    { id: 4, category: 'Risk Firewall', trigger: 'Al detectar VaR Alert', script: "Atención. Anomalía estadística detectada. Bloqueando exposición de capital.", settings: "Stability: 20% | Clarity: 95%", color: 'red' },
    { id: 5, category: 'Neural Studio', trigger: 'Al presionar Deploy Swarm', script: "Procesamiento de enjambre iniciado. Preparando distribución masiva.", settings: "Stability: 45% | Clarity: 85%", color: 'green' }
  ];

  const copyToClipboard = (id: number, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const getColor = (color: string) => {
    const map: Record<string, string> = { purple: 'text-purple-400', cyan: 'text-cyan-400', amber: 'text-amber-400', red: 'text-red-400', green: 'text-green-400' };
    return map[color] || map.purple;
  };

  return (
    <div className="absolute inset-0 overflow-y-auto custom-scrollbar bg-[#0a0a0a] pb-[100px] md:pb-8 animate-in fade-in duration-700">
      <div className="p-6 md:p-10 border-b border-white/5 bg-black/40 pt-safe">
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
          <div>
            <h2 className="text-3xl md:text-4xl font-black text-white tracking-tight flex items-center gap-3 mb-2">
              <Headphones className="w-8 h-8 text-purple-500" /> Voice OS Matrix
            </h2>
            <p className="text-sm text-neutral-400 max-w-2xl">Centro de control acústico. Genera guiones para ElevenLabs usando la voz Marcus V.</p>
          </div>
          <div className="bg-purple-500/10 border border-purple-500/30 px-5 py-3 rounded-2xl flex items-center gap-4 shrink-0">
            <Radio className="w-6 h-6 text-purple-400" />
            <div>
              <div className="text-[10px] font-bold uppercase tracking-widest text-purple-400/80">Voz Activa</div>
              <div className="text-base font-black text-white">Marcus V.</div>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto p-6 md:p-10 space-y-6">
        {voiceScripts.map((item) => (
          <div key={item.id} className="bg-white/[0.02] border border-white/5 hover:border-white/10 rounded-[2rem] p-6 shadow-xl flex flex-col lg:flex-row gap-8">
            <div className="flex-1 space-y-4">
              <div className="flex items-center gap-3">
                <span className={`px-3 py-1 bg-white/5 border border-white/10 rounded-lg text-[10px] font-bold tracking-widest uppercase ${getColor(item.color)}`}>{item.category}</span>
                <span className="text-xs text-neutral-500 font-mono flex items-center gap-1.5"><Zap className="w-3 h-3 text-amber-500" /> {item.trigger}</span>
              </div>
              <div className="relative">
                <div className="bg-black/60 border border-white/5 rounded-2xl p-5 pr-14">
                  <p className="text-sm md:text-base text-neutral-200 leading-relaxed font-medium italic">"{item.script}"</p>
                </div>
                <button onClick={() => copyToClipboard(item.id, item.script)} className={`absolute top-4 right-4 p-2.5 rounded-lg transition-all ${copiedId === item.id ? 'bg-green-500/20 text-green-400' : 'bg-white/10 text-neutral-400 hover:text-white hover:bg-white/20'}`}>
                  {copiedId === item.id ? <CheckCircle2 className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
              <div className={`flex items-center gap-2 text-[10px] font-mono ${getColor(item.color)} bg-white/5 px-3 py-1.5 rounded-lg border border-white/10 inline-flex`}>
                <Settings className="w-3 h-3" /> ElevenLabs: {item.settings}
              </div>
            </div>
            <div className="w-full lg:w-[300px] shrink-0">
              <div className={`h-full min-h-[140px] border-2 border-dashed border-white/10 hover:border-purple-500/50 rounded-2xl bg-black/20 flex flex-col items-center justify-center p-4 transition-all cursor-pointer group hover:bg-white/[0.02]`}>
                <div className={`w-12 h-12 rounded-full bg-white/5 flex items-center justify-center mb-3 group-hover:scale-110 transition-transform group-hover:bg-purple-500/20`}>
                  <UploadCloud className={`w-5 h-5 text-neutral-500 group-hover:text-purple-400 transition-colors`} />
                </div>
                <p className="text-xs font-bold text-white mb-1 text-center">Subir Audio (.mp3)</p>
                <p className="text-[10px] text-neutral-500 text-center">Arrastra o haz clic</p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default VoiceOSView;
