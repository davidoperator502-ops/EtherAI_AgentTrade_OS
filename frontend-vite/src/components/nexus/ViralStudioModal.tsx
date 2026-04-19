import React, { useState, useEffect } from 'react';
import { Video, Wand2, Music, Type, CheckCircle2, Share2, Download, Loader2, X, Zap, ExternalLink, UserPlus, Eye } from 'lucide-react';

const BACKEND_URL = 'http://158.180.47.254:3001';

interface ViralStudioModalProps {
  onClose: () => void;
  price: number;
  symbol?: string;
  trend?: 'bullish' | 'bearish' | 'neutral';
  onExport?: (format: 'mp4' | 'gif') => void;
  onAutoPost?: (result: any) => void;
  userName?: string;
}

interface RenderStep {
  id: number;
  name: string;
  description: string;
  icon: React.ReactNode;
}

interface PlatformResult {
  network: string;
  status: string;
  url: string;
  initial_seed_views: number;
  reach?: number;
  engagement?: string;
}

interface SwarmResponse {
  success: boolean;
  message: string;
  timestamp: string;
  campaign_id: string;
  cta_link: string;
  referral_code: string;
  total_reach: number;
  platforms: PlatformResult[];
  analytics: {
    estimated_signups: number;
    estimated_conversion_rate: string;
    projected_mrr: string;
  };
}

export const ViralStudioModal: React.FC<ViralStudioModalProps> = ({
  onClose,
  price,
  symbol = 'BTCUSDT',
  trend = 'bullish',
  onExport,
  onAutoPost,
  userName = 'Davicho'
}) => {
  const [progress, setProgress] = useState(0);
  const [currentStep, setCurrentStep] = useState(0);
  const [isComplete, setIsComplete] = useState(false);
  const [isRendering, setIsRendering] = useState(true);
  
  const [isPosting, setIsPosting] = useState(false);
  const [postResults, setPostResults] = useState<SwarmResponse | null>(null);
  const [postError, setPostError] = useState<string | null>(null);

  const asset = symbol.toUpperCase().replace('USDT', '');

  const steps: RenderStep[] = [
    {
      id: 0,
      name: "Extrayendo Alpha Nugget",
      description: "Analizando guion con LLM",
      icon: <Wand2 className="w-4 h-4" />
    },
    {
      id: 1,
      name: "Generando audio de Marcus",
      description: "Convirtiendo texto a voz",
      icon: <Music className="w-4 h-4" />
    },
    {
      id: 2,
      name: "Sincronizando Holo-Chart 3D",
      description: "Renderizando visualización",
      icon: <Video className="w-4 h-4" />
    },
    {
      id: 3,
      name: "Aplicando subtítulos",
      description: "Estilizando texto Hormozi",
      icon: <Type className="w-4 h-4" />
    },
    {
      id: 4,
      name: "Compilando video",
      description: "Preparando para exportación",
      icon: <CheckCircle2 className="w-4 h-4 text-green-400" />
    }
  ];

  useEffect(() => {
    if (!isRendering) return;

    const interval = setInterval(() => {
      setProgress(prev => {
        const increment = Math.random() * 3 + 1;
        const next = Math.min(prev + increment, 100);

        if (next >= 100) {
          setIsComplete(true);
          setIsRendering(false);
          return 100;
        }

        if (next >= 80) setCurrentStep(4);
        else if (next >= 60) setCurrentStep(3);
        else if (next >= 40) setCurrentStep(2);
        else if (next >= 20) setCurrentStep(1);
        else setCurrentStep(0);

        return next;
      });
    }, 200);

    return () => clearInterval(interval);
  }, [isRendering]);

  const getStepStatus = (stepIndex: number) => {
    if (stepIndex < currentStep) return 'completed';
    if (stepIndex === currentStep && isRendering) return 'processing';
    if (isComplete) return 'completed';
    return 'pending';
  };

  const handleExport = (format: 'mp4' | 'gif') => {
    if (!isComplete) return;
    console.log(`[EtherViral] Exportando como ${format}...`);
    onExport?.(format);
  };

  const handleAutoPostSwarm = async () => {
    if (!isComplete || isPosting) return;
    
    setIsPosting(true);
    setPostError(null);

    try {
      const response = await fetch(`${BACKEND_URL}/api/swarm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          asset,
          currentPrice: price,
          userProfile: userName,
          campaignId: `ETH-VR-${Date.now().toString(36).toUpperCase()}`
        })
      });

      if (!response.ok) {
        throw new Error(`HTTP error: ${response.status}`);
      }

      const data: SwarmResponse = await response.json();
      
      if (data.success) {
        setPostResults(data);
        onAutoPost?.(data);
      } else {
        throw new Error(data.message || 'Error desconocido');
      }
    } catch (error) {
      console.error('[EtherViral] Error en Auto-Post:', error);
      setPostError(error instanceof Error ? error.message : 'Error de conexión');
    } finally {
      setIsPosting(false);
    }
  };

  const formatNumber = (num: number) => {
    if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
    if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
    return num.toString();
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 md:p-6 bg-neutral-950/90 backdrop-blur-xl animate-in fade-in duration-200">
      <div className="w-full max-w-5xl bg-black/80 border border-purple-500/30 rounded-[2rem] shadow-[0_0_80px_rgba(168,85,247,0.15)] overflow-hidden flex flex-col lg:flex-row relative">
        
        <button 
          onClick={onClose} 
          className="absolute top-4 right-4 z-10 p-2 rounded-full bg-white/5 hover:bg-white/10 text-neutral-400 hover:text-white transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="lg:w-5/12 p-6 md:p-8 flex items-center justify-center bg-gradient-to-br from-neutral-900 to-black relative border-b lg:border-b-0 lg:border-r border-white/5">
          <div className="absolute top-4 left-4 flex items-center gap-2">
            <div className="flex gap-1">
              <div className="w-3 h-3 rounded-full bg-red-500" />
              <div className="w-3 h-3 rounded-full bg-yellow-500" />
              <div className="w-3 h-3 rounded-full bg-green-500" />
            </div>
          </div>

          <div className="w-[260px] h-[480px] md:w-[280px] md:h-[520px] bg-black border-[6px] border-neutral-800 rounded-[2.5rem] relative overflow-hidden shadow-2xl flex flex-col items-center justify-center">
            
            {isComplete ? (
              <div className="absolute inset-0 bg-gradient-to-b from-cyan-900/50 via-purple-900/30 to-black flex flex-col items-center justify-center p-6 text-center animate-in zoom-in duration-500">
                <div className="absolute top-6 left-4 px-3 py-1 bg-red-500 text-white text-[10px] font-black uppercase tracking-widest rounded-full flex items-center gap-1">
                  <div className="w-2 h-2 rounded-full bg-white animate-pulse" /> LIVE
                </div>

                <div className="absolute top-6 right-4 flex items-center gap-1 px-2 py-1 bg-black/40 rounded-full">
                  <span className="text-[10px] text-white font-mono">
                    {trend === 'bullish' ? '📈' : trend === 'bearish' ? '📉' : '➡️'}
                  </span>
                </div>

                <Zap className="w-10 h-10 text-cyan-400 mb-3 opacity-60" />

                <h3 className="text-xl font-black text-white uppercase tracking-tighter leading-none mb-1">
                  <span className={trend === 'bullish' ? 'text-cyan-400' : trend === 'bearish' ? 'text-red-400' : 'text-amber-400'}>
                    {asset}
                  </span>
                </h3>

                <p className={`text-3xl md:text-4xl font-black mb-4 ${
                  trend === 'bullish' ? 'text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-green-400' :
                  trend === 'bearish' ? 'text-transparent bg-clip-text bg-gradient-to-r from-red-400 to-amber-400' :
                  'text-transparent bg-clip-text bg-gradient-to-r from-neutral-400 to-neutral-600'
                }`}>
                  ${price.toLocaleString()}
                </p>

                <div className="w-full h-[1px] bg-gradient-to-r from-transparent via-white/20 to-transparent my-2" />

                <div className="mt-auto mb-6 text-left w-full">
                  <div className="transform -skew-x-6 border-l-4 border-cyan-400 bg-black/70 p-2 pl-3">
                    <p className="text-sm font-black text-white uppercase leading-tight">
                      <span className="text-yellow-400">NUNCA</span> OPERES<br/>SIN CONFIRMAR<br/>EL ORDER BOOK
                    </p>
                  </div>
                </div>

                <div className="absolute bottom-4 left-0 right-0 flex justify-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-xs">🎯</div>
                  <div className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-xs">📊</div>
                  <div className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-xs">💎</div>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center text-neutral-500 p-6 text-center">
                <div className="w-16 h-16 rounded-full border-4 border-purple-500/30 border-t-purple-500 animate-spin mb-4" />
                <p className="font-mono text-xs uppercase tracking-widest mb-2">Render Pipeline</p>
                <p className="text-[10px] text-neutral-600">{steps[currentStep]?.name}</p>
                <div className="mt-4 w-full bg-white/5 rounded-full h-1 overflow-hidden">
                  <div 
                    className="h-full bg-purple-500 transition-all duration-200"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <p className="text-[10px] text-purple-400 font-mono mt-2">{Math.floor(progress)}%</p>
              </div>
            )}
          </div>
        </div>

        <div className="lg:w-7/12 p-6 md:p-8 lg:p-10 flex flex-col justify-center bg-black/60 backdrop-blur-md">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-purple-500/20 flex items-center justify-center">
              <Video className="w-5 h-5 text-purple-400" />
            </div>
            <div>
              <h2 className="text-xl md:text-2xl font-black text-white uppercase tracking-tight">
                EtherViral Studio
              </h2>
              <p className="text-[10px] text-purple-400 font-mono uppercase tracking-widest">
                Motor de Contenido Automatizado
              </p>
            </div>
          </div>

          <div className="mt-6 mb-6">
            <div className="flex justify-between text-xs font-mono font-bold mb-2">
              <span className="text-cyan-400">Pipeline Status</span>
              <span className={isComplete ? 'text-green-400' : 'text-white'}>{Math.floor(progress)}%</span>
            </div>
            <div className="w-full bg-white/5 rounded-full h-2.5 border border-white/10 overflow-hidden">
              <div 
                className={`h-full rounded-full transition-all duration-300 ease-out relative ${
                  isComplete 
                    ? 'bg-gradient-to-r from-green-500 to-emerald-500' 
                    : 'bg-gradient-to-r from-cyan-500 to-purple-500'
                }`}
                style={{ width: `${progress}%` }}
              >
                {!isComplete && (
                  <div className="absolute inset-0 bg-[linear-gradient(90deg,transparent_0%,rgba(255,255,255,0.3)_50%,transparent_100%)] animate-[shimmer_1.5s_linear_infinite]" />
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-3 mb-6">
            {steps.map((step, index) => {
              const status = getStepStatus(index);
              return (
                <div 
                  key={step.id}
                  className={`flex items-center gap-3 p-3 rounded-xl transition-all duration-300 ${
                    status === 'processing' 
                      ? 'bg-purple-500/10 border border-purple-500/30' 
                      : status === 'completed'
                      ? 'bg-green-500/5 border border-green-500/20'
                      : 'bg-white/5 border border-white/5 opacity-50'
                  }`}
                >
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                    status === 'completed' 
                      ? 'bg-green-500/20 text-green-400' 
                      : status === 'processing'
                      ? 'bg-purple-500/20 text-purple-400'
                      : 'bg-white/10 text-neutral-500'
                  }`}>
                    {status === 'completed' ? (
                      <CheckCircle2 className="w-4 h-4" />
                    ) : status === 'processing' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      step.icon
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className={`text-sm font-bold truncate ${
                      status === 'completed' ? 'text-green-400' : 
                      status === 'processing' ? 'text-white' : 'text-neutral-500'
                    }`}>
                      {step.name}
                    </p>
                    <p className="text-[10px] text-neutral-600 truncate">{step.description}</p>
                  </div>
                  {status === 'processing' && (
                    <div className="w-2 h-2 rounded-full bg-purple-400 animate-ping" />
                  )}
                </div>
              );
            })}
          </div>

          {!postResults ? (
            <div className="mt-auto">
              {!isComplete && (
                <p className="text-[10px] text-center text-neutral-600 mb-4 font-mono">
                  No cierres esta ventana. El renderizado puede tomar 15-30 segundos.
                </p>
              )}
              
              <div className="flex gap-3">
                <button 
                  onClick={() => handleExport('gif')}
                  disabled={!isComplete}
                  className="flex-1 py-3 px-4 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 text-white font-bold tracking-widest text-xs uppercase transition-all disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" /> GIF
                </button>
                <button 
                  onClick={() => handleExport('mp4')}
                  disabled={!isComplete}
                  className="flex-1 py-3 px-4 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 text-white font-bold tracking-widest text-xs uppercase transition-all disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" /> MP4
                </button>
                <button 
                  onClick={handleAutoPostSwarm}
                  disabled={!isComplete || isPosting}
                  className="flex-[2] py-3 px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-black tracking-widest text-xs uppercase shadow-[0_0_20px_rgba(168,85,247,0.3)] transition-all disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {isPosting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Share2 className="w-4 h-4" />
                  )}
                  {isPosting ? 'Conectando APIs...' : 'Auto-Post Swarm'}
                </button>
              </div>

              {postError && (
                <div className="mt-3 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-mono">
                  Error: {postError}
                </div>
              )}
            </div>
          ) : (
            <div className="mt-auto bg-green-500/10 border border-green-500/30 rounded-2xl p-5 animate-in fade-in slide-in-from-bottom-4">
              <div className="flex items-center gap-2 text-green-400 font-bold uppercase tracking-widest text-xs mb-4">
                <CheckCircle2 className="w-4 h-4" /> Distribución Exitosa
              </div>

              <div className="flex items-center gap-2 mb-4 p-3 bg-black/40 rounded-xl">
                <span className="text-[10px] text-neutral-500 uppercase">Campaign ID:</span>
                <span className="text-xs font-mono text-white">{postResults.campaign_id}</span>
              </div>

              <div className="flex flex-col gap-2 mb-4">
                {postResults.platforms.map((plat, idx) => (
                  <div key={idx} className="flex justify-between items-center bg-black/40 rounded-lg p-3">
                    <div className="flex items-center gap-2">
                      <span className="text-white text-xs font-bold">{plat.network}</span>
                      <span className="text-[10px] text-green-400 uppercase flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" /> published
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="flex items-center gap-1 text-[10px] text-neutral-500">
                        <Eye className="w-3 h-3" /> {formatNumber(plat.reach || plat.initial_seed_views)}
                      </div>
                      <a 
                        href={plat.url} 
                        target="_blank" 
                        rel="noopener noreferrer"
                        className="text-cyan-400 text-[10px] font-mono hover:underline flex items-center gap-1"
                      >
                        Ver <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>

              <div className="pt-4 border-t border-green-500/20 space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-[10px] text-neutral-500 uppercase flex items-center gap-1">
                    <Eye className="w-3 h-3" /> Reach Total
                  </span>
                  <span className="text-sm font-bold text-white">{formatNumber(postResults.total_reach)}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-[10px] text-neutral-500 uppercase flex items-center gap-1">
                    <UserPlus className="w-3 h-3" /> Signups Estimados
                  </span>
                  <span className="text-sm font-bold text-green-400">+{postResults.analytics.estimated_signups}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-[10px] text-neutral-500 uppercase">MRR Proyectado</span>
                  <span className="text-sm font-bold text-cyan-400">${postResults.analytics.projected_mrr}</span>
                </div>
              </div>

              <div className="mt-4 pt-4 border-t border-green-500/20">
                <p className="text-[10px] text-neutral-500 uppercase mb-2">Referral Link (injectado en bio):</p>
                <div className="flex items-center gap-2 bg-black/60 rounded-lg p-2">
                  <span className="text-xs text-purple-400 font-mono truncate flex-1">{postResults.cta_link}</span>
                  <button 
                    onClick={() => navigator.clipboard.writeText(postResults.cta_link)}
                    className="p-1.5 rounded bg-white/5 hover:bg-white/10 text-neutral-400 hover:text-white transition-colors"
                  >
                    <Download className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ViralStudioModal;
