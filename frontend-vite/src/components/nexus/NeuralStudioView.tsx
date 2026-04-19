import React, { useState } from 'react';
import {
  Settings, Radio, Eye, FileText, Share2, Send, Hash, Video, Zap,
  UploadCloud, Target, Binary, CheckCircle2, Download, RefreshCw,
  CalendarClock, Activity, Smartphone, SkipBack, SkipForward, Layers
} from 'lucide-react';
import { SWARM_INITIAL_DATABASE, type SwarmVideo, type ViralScript } from '../../data/swarmDatabase';

interface MatrixTabProps {
  active: boolean;
  onClick: () => void;
  icon: React.ElementType;
  label: string;
  color: 'purple' | 'cyan' | 'amber' | 'green' | 'pink';
}

const MatrixTab: React.FC<MatrixTabProps> = ({ active, onClick, icon: Icon, label, color }) => {
  const colorMap: Record<string, string> = {
    purple: active ? 'bg-nx-purple/15 text-nx-purple border-nx-purple/30' : 'text-muted-foreground hover:bg-foreground/5 border-transparent',
    cyan: active ? 'bg-nx-cyan/15 text-nx-cyan border-nx-cyan/30' : 'text-muted-foreground hover:bg-foreground/5 border-transparent',
    amber: active ? 'bg-nx-amber/15 text-nx-amber border-nx-amber/30' : 'text-muted-foreground hover:bg-foreground/5 border-transparent',
    green: active ? 'bg-nx-green/15 text-nx-green border-nx-green/30 shadow-[0_0_15px_hsl(142_71%_45%/0.1)]' : 'text-muted-foreground hover:bg-foreground/5 border-transparent',
    pink: active ? 'bg-nx-pink/15 text-nx-pink border-nx-pink/30 shadow-[0_0_15px_hsl(330_81%_60%/0.1)]' : 'text-muted-foreground hover:bg-foreground/5 border-transparent',
  };

  return (
    <button onClick={onClick} className={`w-auto md:w-full shrink-0 flex items-center gap-3 p-3 rounded-squircle border transition-all duration-300 ${colorMap[color]}`}>
      <Icon className="w-4 h-4 shrink-0" />
      <span className="text-xs md:text-sm font-semibold tracking-wide whitespace-nowrap">{label}</span>
    </button>
  );
};

const VisualPromptCard: React.FC<{ scene: string; prompt: string; onCopy?: () => void; isCopied?: boolean }> = ({ scene, prompt, onCopy, isCopied }) => (
  <div className="bg-background/50 border border-foreground/5 rounded-squircle p-4 transition-all hover:bg-background/60 hover:border-foreground/10 group">
    <div className="text-[10px] text-nx-amber font-bold uppercase tracking-widest mb-2 flex items-center justify-between">
      {scene}
      <span className="text-muted-foreground/40 group-hover:text-nx-amber/50 transition-colors">Midjourney / Veo</span>
    </div>
    <div className="font-mono text-[11px] md:text-xs text-foreground/70 leading-relaxed bg-background/50 p-3 rounded-lg border border-foreground/[0.02]">{prompt}</div>
    <div className="mt-3 flex gap-2">
      <button 
        onClick={onCopy}
        className="px-3 py-1.5 bg-foreground/10 hover:bg-foreground/20 text-foreground rounded-md text-[9px] md:text-[10px] uppercase font-bold tracking-widest transition-colors flex items-center gap-1.5"
      >
        {isCopied ? <CheckCircle2 className="w-3 h-3 text-nx-green" /> : <Download className="w-3 h-3" />}
        {isCopied ? 'Copiado' : 'Copiar Prompt'}
      </button>
    </div>
  </div>
);

interface QuantAnalysis {
  pair: string;
  bias: string;
}

interface NeuralStudioViewProps {
  latestTradeData?: {
    quant_analysis?: QuantAnalysis;
    viral_script?: ViralScript;
  };
}

const NeuralStudioView: React.FC<NeuralStudioViewProps> = ({ latestTradeData }) => {
  const [activeMatrix, setActiveMatrix] = useState('broadcast');
  const [systemPrompt, setSystemPrompt] = useState(
    "Actúa como Marcus V. Crea un guion de 15 segundos para TikTok. Tono: Arrogante pero educativo. Estructura: Gancho controversial (3s) + Explicación SMC (8s) + CTA a NexusTrade (4s). Prohibido usar saludos."
  );
  const [temperature, setTemperature] = useState(0.7);
  const [isCopied, setIsCopied] = useState(false);
  const [isCopiedVisual, setIsCopiedVisual] = useState(false);
  const [isCopiedMotion, setIsCopiedMotion] = useState(false);
  const [isDeploying, setIsDeploying] = useState(false);

  const [currentVideoIndex, setCurrentVideoIndex] = useState(0);
  const database = SWARM_INITIAL_DATABASE;
  const currentVideo: SwarmVideo = database[currentVideoIndex];
  const script: ViralScript = currentVideo.viral_script;

  const nextVideo = () => {
    setCurrentVideoIndex((prev) => (prev + 1) % database.length);
  };

  const prevVideo = () => {
    setCurrentVideoIndex((prev) => (prev - 1 + database.length) % database.length);
  };

  const copyVisualPrompt = () => {
    navigator.clipboard.writeText(currentVideo.visual_prompt);
    setIsCopiedVisual(true);
    setTimeout(() => setIsCopiedVisual(false), 2000);
  };

  const copyMotionDynamics = () => {
    navigator.clipboard.writeText(currentVideo.motion_dynamics);
    setIsCopiedMotion(true);
    setTimeout(() => setIsCopiedMotion(false), 2000);
  };

  const generateCaption = () => {
    return `${script.hook} 🤯💰\n\n${script.body}\n\n${script.call_to_action}\n\n#${currentVideo.asset_pair.replace('/', '')} #Trading #SmartMoney #QuantTrading #NexusTrade #Inversiones`;
  };

  const generateDirectorsCut = () => {
    return `[SCENE 01: HOOK - 0:00 to 0:03]
-- VIDEO_ID: "${currentVideo.id}"
-- ASSET: ${currentVideo.asset_pair} | BIAS: ${currentVideo.trade_bias}
-- AUDIO_TTS: "${script.hook}"
-- VISUAL_PROMPT: ${currentVideo.visual_prompt}
-- MOTION_DYNAMICS: ${currentVideo.motion_dynamics.split(',')[0] || 'Fast zoom-in'}

[SCENE 02: THE LOGIC - 0:03 to 0:11]
-- AUDIO_TTS: "${script.body}"
-- VISUAL_PROMPT: Abstract visual of dark pools. Deep blue liquid matrix where massive golden geometric blocks representing institutional capital absorb small red particles. High contrast, volumetric lighting.
-- MOTION_DYNAMICS: Slow-motion liquid simulation, volumetric lighting, deep shadows.

[SCENE 03: CTA - 0:11 to 0:15]
-- AUDIO_TTS: "${script.call_to_action}"
-- VISUAL_PROMPT: A glowing metallic hexagon (NexusTrade logo) floating in a void of falling digital rain. The words "LINK IN BIO" glowing below it.
-- MOTION_DYNAMICS: Slow rotation, clean minimal composition, fading out to black.`;
  };

  const copyToClipboard = () => {
    navigator.clipboard.writeText(generateDirectorsCut());
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 3000);
  };

  const handleDeploy = () => {
    setIsDeploying(true);
    setTimeout(() => setIsDeploying(false), 3000);
  };

  const biasColor = currentVideo.trade_bias === 'LONG' ? 'text-nx-cyan border-nx-cyan/30 bg-nx-cyan/20' 
    : currentVideo.trade_bias === 'SHORT' ? 'text-nx-pink border-nx-pink/30 bg-nx-pink/20' 
    : 'text-nx-amber border-nx-amber/30 bg-nx-amber/20';

  return (
    <div className="absolute inset-0 flex flex-col md:flex-row w-full h-full pb-[68px] md:pb-0">
      {/* Studio Sidebar */}
      <div className="w-full md:w-[280px] shrink-0 border-b md:border-b-0 md:border-r border-foreground/5 bg-surface-glass backdrop-blur-2xl flex flex-col z-20">
        <div className="p-5 border-b border-foreground/5 hidden md:block">
          <h2 className="text-lg font-black text-foreground flex items-center gap-2 tracking-tight">
            <Layers className="w-5 h-5 text-nx-purple" />
            Viral Matrix
          </h2>
          <p className="text-[10px] text-muted-foreground mt-1">Generación Sintética B2B/B2C</p>
        </div>
        
        <div className="p-3 md:p-4 flex md:flex-col gap-2 flex-1 overflow-x-auto custom-scrollbar hide-scrollbar-mobile">
          <MatrixTab active={activeMatrix === 'engineering'} onClick={() => setActiveMatrix('engineering')} icon={Settings} label="Prompt Engineering" color="purple" />
          <MatrixTab active={activeMatrix === 'audio'} onClick={() => setActiveMatrix('audio')} icon={Radio} label="Audio Synthesis" color="cyan" />
          <MatrixTab active={activeMatrix === 'visual'} onClick={() => setActiveMatrix('visual')} icon={Eye} label="Visual & Video Gen" color="amber" />
          <MatrixTab active={activeMatrix === 'export'} onClick={() => setActiveMatrix('export')} icon={FileText} label="Director's Cut" color="green" />
          <div className="my-1 md:my-2 border-t border-foreground/10 hidden md:block"></div>
          <MatrixTab active={activeMatrix === 'broadcast'} onClick={() => setActiveMatrix('broadcast')} icon={Share2} label="Swarm Deploy" color="pink" />
        </div>

        {/* Swarm Navigation Controls */}
        <div className="p-4 border-t border-foreground/5 bg-black/40">
          <div className="text-[10px] font-bold text-muted-foreground tracking-widest uppercase mb-2 text-center">Swarm Queue</div>
          <div className="flex items-center justify-between bg-foreground/5 rounded-squircle p-1.5 border border-foreground/10">
            <button onClick={prevVideo} className="p-2 hover:bg-foreground/10 rounded-lg text-foreground transition-colors">
              <SkipBack className="w-4 h-4" />
            </button>
            <div className="flex flex-col items-center">
              <span className="text-xs font-black text-foreground">{currentVideo.id.toUpperCase()}</span>
              <span className="text-[9px] font-mono text-nx-purple">{currentVideoIndex + 1} / {database.length}</span>
            </div>
            <button onClick={nextVideo} className="p-2 hover:bg-foreground/10 rounded-lg text-foreground transition-colors">
              <SkipForward className="w-4 h-4" />
            </button>
          </div>
          <div className="mt-3 flex justify-center gap-2">
            <span className="px-2 py-0.5 bg-foreground/10 text-foreground rounded text-[9px] font-bold">{currentVideo.asset_pair}</span>
            <span className={`px-2 py-0.5 rounded text-[9px] font-bold border ${biasColor}`}>
              {currentVideo.trade_bias}
            </span>
          </div>
        </div>
      </div>

      {/* Main Studio Area */}
      <div className="flex-1 overflow-y-auto p-4 md:p-8">

        {/* Engineering */}
        {activeMatrix === 'engineering' && (
          <div className="max-w-4xl mx-auto space-y-6 md:space-y-8 animate-in fade-in slide-in-from-bottom-4">
            <div>
              <h3 className="text-xl md:text-2xl font-black text-foreground mb-2 flex items-center gap-3">
                <Settings className="text-nx-purple" /> Director de Orquesta (Meta-Prompts)
              </h3>
              <p className="text-xs md:text-sm text-muted-foreground">Define las reglas maestras para la personalidad de Marcus V. en redes sociales.</p>
            </div>
            <div className="bg-card/40 backdrop-blur-md border border-foreground/5 rounded-squircle p-5 md:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-foreground">System Instruction Maestro</span>
                <span className="text-[10px] font-mono text-muted-foreground bg-foreground/5 px-2 py-1 rounded">Tokenizer: Llama-3 / GPT-4o</span>
              </div>
              <textarea
                value={systemPrompt}
                onChange={(e) => setSystemPrompt(e.target.value)}
                className="w-full h-32 bg-background/40 border border-foreground/10 rounded-squircle p-4 text-sm text-foreground/80 focus:outline-none focus:border-nx-purple/50 transition-all resize-none"
              />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-4">
                <div className="space-y-3">
                  <div className="flex justify-between text-xs">
                    <span className="text-muted-foreground">Creatividad (Temperature)</span>
                    <span className="text-foreground font-mono">{temperature}</span>
                  </div>
                  <input type="range" min="0" max="1" step="0.1" value={temperature} onChange={(e) => setTemperature(parseFloat(e.target.value))} className="w-full accent-nx-purple" />
                  <p className="text-[10px] text-muted-foreground/60 leading-tight">Valores bajos: Analítico. Valores altos: Creativo/Agresivo.</p>
                </div>
                <div className="space-y-3">
                  <label className="text-xs text-muted-foreground block">Arquetipo de Agente</label>
                  <select className="w-full bg-background/40 border border-foreground/10 rounded-lg p-2.5 text-sm text-foreground focus:outline-none focus:border-nx-purple/50 appearance-none">
                    <option>Institutional Quant (Marcus V.)</option>
                    <option>Hype Crypto Degen</option>
                    <option>Macroeconomista Académico</option>
                  </select>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Audio */}
        {activeMatrix === 'audio' && (
          <div className="max-w-4xl mx-auto space-y-6 md:space-y-8 animate-in fade-in slide-in-from-bottom-4">
            <div>
              <h3 className="text-xl md:text-2xl font-black text-foreground mb-2 flex items-center gap-3">
                <Radio className="text-nx-cyan" /> Audio Matrix <span className="text-xs font-mono text-nx-cyan ml-2">({currentVideo.id})</span>
              </h3>
              <p className="text-xs md:text-sm text-muted-foreground">Convierte el JSON del trade en locuciones de alta fidelidad o sube tus propias tomas.</p>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-card/40 backdrop-blur-md border border-foreground/5 rounded-squircle p-5 md:p-6 flex flex-col">
                <h4 className="text-[10px] md:text-xs font-bold uppercase tracking-widest text-nx-cyan mb-4">Guion: {currentVideo.asset_pair}</h4>
                <div className="space-y-4 text-sm md:text-base leading-relaxed text-foreground/70 flex-1">
                  <p><span className="text-foreground font-bold bg-foreground/10 px-2 py-0.5 rounded text-[10px] md:text-xs align-middle mr-1 border border-foreground/10">HOOK</span> {script.hook}</p>
                  <p><span className="text-foreground font-bold bg-foreground/10 px-2 py-0.5 rounded text-[10px] md:text-xs align-middle mr-1 border border-foreground/10">BODY</span> {script.body}</p>
                  <p><span className="text-foreground font-bold bg-foreground/10 px-2 py-0.5 rounded text-[10px] md:text-xs align-middle mr-1 border border-foreground/10">CTA</span> {script.call_to_action}</p>
                </div>
                <button className="mt-6 w-full py-3 bg-nx-cyan/10 hover:bg-nx-cyan/20 text-nx-cyan border border-nx-cyan/30 rounded-squircle font-bold text-sm tracking-wide transition-all flex items-center justify-center gap-2">
                  <Zap className="w-4 h-4" /> Generar con ElevenLabs
                </button>
              </div>
              <div className="bg-card/40 backdrop-blur-md border border-foreground/5 rounded-squircle p-5 md:p-6 flex flex-col">
                <h4 className="text-[10px] md:text-xs font-bold uppercase tracking-widest text-muted-foreground mb-4">Inyección Manual de Audio</h4>
                <div className="flex-1 min-h-[250px] border-2 border-dashed border-foreground/10 hover:border-nx-cyan/50 rounded-squircle bg-background/20 flex flex-col items-center justify-center p-6 md:p-8 transition-all group cursor-pointer">
                  <div className="w-16 h-16 rounded-full bg-foreground/5 flex items-center justify-center mb-4 group-hover:scale-110 transition-transform group-hover:bg-nx-cyan/20 group-hover:shadow-[0_0_20px_hsl(187_82%_53%/0.2)]">
                    <UploadCloud className="w-8 h-8 text-muted-foreground group-hover:text-nx-cyan transition-colors" />
                  </div>
                  <p className="text-sm font-bold text-foreground mb-1 text-center">Arrastra tu archivo .WAV o .MP3</p>
                  <p className="text-[10px] md:text-xs text-muted-foreground text-center px-4">Para lip-sync local sin usar la API externa.</p>
                  <button className="mt-6 px-6 py-2.5 bg-foreground text-background rounded-full text-xs font-bold uppercase tracking-widest hover:scale-105 transition-transform shadow-[0_0_15px_hsl(0_0%_100%/0.2)]">
                    Explorar
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Visual */}
        {activeMatrix === 'visual' && (
          <div className="max-w-4xl mx-auto space-y-6 md:space-y-8 animate-in fade-in slide-in-from-bottom-4">
            <div>
              <h3 className="text-xl md:text-2xl font-black text-foreground mb-2 flex items-center gap-3">
                <Eye className="text-nx-amber" /> Visual Matrix <span className="text-xs font-mono text-nx-amber ml-2">({currentVideo.id})</span>
              </h3>
              <p className="text-xs md:text-sm text-muted-foreground">Motor de traducción semántica. Convierte la lógica financiera en prompts visuales para Midjourney o Veo.</p>
            </div>
            <div className="bg-gradient-to-br from-nx-amber/5 to-transparent border border-nx-amber/20 rounded-squircle p-5 md:p-6 backdrop-blur-md shadow-xl">
              <div className="flex items-center gap-3 mb-6">
                <Target className="w-5 h-5 text-nx-amber" />
                <h4 className="text-sm font-bold text-foreground">Prompts Generados - {currentVideo.asset_pair}</h4>
              </div>
              <div className="space-y-4">
                <VisualPromptCard 
                  scene="Master Visual Prompt (Midjourney/Veo)" 
                  prompt={currentVideo.visual_prompt}
                  onCopy={copyVisualPrompt}
                  isCopied={isCopiedVisual}
                />
                <VisualPromptCard 
                  scene="Camera Dynamics (Sora/Runway)" 
                  prompt={currentVideo.motion_dynamics}
                  onCopy={copyMotionDynamics}
                  isCopied={isCopiedMotion}
                />
              </div>
              <button className="mt-6 w-full py-4 bg-nx-amber hover:brightness-110 text-background rounded-squircle font-bold text-sm tracking-widest uppercase transition-all shadow-[0_0_20px_hsl(38_92%_50%/0.2)]">
                Enviar a Render Engine (Cola de Video)
              </button>
            </div>
          </div>
        )}

        {/* Director's Cut */}
        {activeMatrix === 'export' && (
          <div className="max-w-4xl mx-auto space-y-6 md:space-y-8 animate-in fade-in slide-in-from-bottom-4">
            <div>
              <h3 className="text-xl md:text-2xl font-black text-foreground mb-2 flex items-center gap-3">
                <FileText className="text-nx-green" /> Director's Cut <span className="text-xs font-mono text-nx-green ml-2">({currentVideo.id})</span>
              </h3>
              <p className="text-xs md:text-sm text-muted-foreground">
                La línea de ensamblaje final. Este mega-prompt fusiona el guion de audio con la dirección de arte en bloques estructurados.
              </p>
            </div>
            <div className="bg-nx-green/[0.03] border border-nx-green/20 rounded-squircle p-5 md:p-6 backdrop-blur-md shadow-xl">
              <div className="flex justify-between items-center mb-4">
                <div className="flex items-center gap-2">
                  <Binary className="w-4 h-4 text-nx-green" />
                  <h4 className="text-xs font-bold uppercase tracking-widest text-nx-green">Prompt de Consolidación Viral</h4>
                </div>
                <span className="bg-nx-green/10 text-nx-green text-[10px] px-2 py-1 rounded border border-nx-green/20 font-mono">
                  Optimized for VideoGen
                </span>
              </div>
              <div className="relative group">
                <pre className="w-full bg-background/60 border border-foreground/10 rounded-squircle p-5 text-xs md:text-sm text-foreground/70 font-mono overflow-x-auto whitespace-pre-wrap leading-relaxed">
                  {generateDirectorsCut()}
                </pre>
                <button
                  onClick={copyToClipboard}
                  className="hidden md:flex absolute top-4 right-4 bg-foreground/10 hover:bg-foreground/20 backdrop-blur-md text-foreground px-4 py-2 rounded-lg text-[10px] font-bold tracking-widest uppercase items-center gap-2 border border-foreground/20 shadow-lg transition-all opacity-0 group-hover:opacity-100"
                >
                  {isCopied ? <CheckCircle2 className="w-3 h-3 text-nx-green" /> : <Download className="w-3 h-3" />}
                  {isCopied ? 'Copiado' : 'Copiar Master Prompt'}
                </button>
              </div>
              <div className="mt-6 flex flex-col sm:flex-row gap-4">
                <button
                  onClick={copyToClipboard}
                  className="flex-1 py-4 bg-nx-green hover:brightness-110 text-background rounded-squircle font-black text-sm tracking-widest uppercase transition-all shadow-[0_0_20px_hsl(142_71%_45%/0.3)] flex items-center justify-center gap-2"
                >
                  {isCopied ? <CheckCircle2 className="w-5 h-5" /> : <Download className="w-5 h-5" />}
                  {isCopied ? 'Copiado al Portapapeles' : 'Copiar para Grok / Veo'}
                </button>
                <button className="px-6 py-4 bg-foreground/5 hover:bg-foreground/10 border border-foreground/10 text-foreground rounded-squircle font-bold text-sm tracking-widest uppercase transition-all">
                  Guardar Plantilla
                </button>
              </div>
              <p className="text-[10px] text-muted-foreground text-center mt-4">
                Pega este prompt directamente en tu motor de Video-AI. El sistema generará el audio (TTS) y sincronizará la cinemática.
              </p>
            </div>
          </div>
        )}

        {/* Swarm Deploy */}
        {activeMatrix === 'broadcast' && (
          <div className="max-w-5xl mx-auto space-y-6 md:space-y-8 animate-in fade-in slide-in-from-bottom-4">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4">
              <div>
                <h3 className="text-xl md:text-3xl font-black text-foreground mb-2 flex items-center gap-3">
                  <Send className="text-nx-pink w-6 h-6 md:w-8 md:h-8" /> Swarm Broadcast <span className="text-xs font-mono text-nx-pink ml-2">({currentVideo.id})</span>
                </h3>
                <p className="text-xs md:text-sm text-muted-foreground">
                  Sube el render final y despliégalo simultáneamente en el ecosistema algorítmico.
                </p>
              </div>
              <div className="bg-nx-pink/10 border border-nx-pink/30 px-4 py-2 rounded-squircle flex items-center gap-3">
                <Activity className="w-4 h-4 text-nx-pink" />
                <div>
                  <div className="text-[9px] font-bold uppercase tracking-widest text-nx-pink/80">Cuota Diaria de Red</div>
                  <div className="text-sm font-black text-foreground">Video {currentVideoIndex + 1} de {database.length}</div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8">
              <div className="lg:col-span-4 flex flex-col gap-4">
                <div className="aspect-[9/16] w-full max-w-[320px] mx-auto bg-background/40 border-2 border-dashed border-foreground/10 hover:border-nx-pink/50 rounded-[2.5rem] flex flex-col items-center justify-center p-6 transition-all group cursor-pointer relative overflow-hidden">
                  <div className="absolute top-4 w-1/3 h-6 bg-background rounded-full z-10" />
                  <div className="w-16 h-16 rounded-full bg-foreground/5 flex items-center justify-center mb-4 group-hover:scale-110 transition-transform group-hover:bg-nx-pink/20 group-hover:shadow-[0_0_20px_hsl(330_81%_60%/0.3)] z-10">
                    <Video className="w-8 h-8 text-muted-foreground group-hover:text-nx-pink transition-colors" />
                  </div>
                  <p className="text-sm font-bold text-foreground mb-1 text-center z-10">Subir Render (.MP4)</p>
                  <p className="text-[10px] text-muted-foreground text-center z-10">Optimizado para 1080x1920</p>
                  <button className="mt-6 px-6 py-2 bg-foreground/10 text-foreground backdrop-blur-md rounded-full text-xs font-bold uppercase tracking-widest group-hover:bg-foreground group-hover:text-background transition-all z-10">
                    Seleccionar
                  </button>
                </div>
              </div>

              <div className="lg:col-span-8 flex flex-col gap-6">
                <div className="bg-card/40 backdrop-blur-md border border-foreground/5 rounded-squircle p-5 md:p-6 shadow-xl">
                  <h4 className="text-[10px] md:text-xs font-bold uppercase tracking-widest text-muted-foreground mb-4 flex items-center gap-2">
                    <Hash className="w-4 h-4 text-nx-pink" /> Caption Optimizada ({currentVideo.asset_pair})
                  </h4>
                  <textarea
                    value={generateCaption()}
                    readOnly
                    className="w-full h-32 md:h-40 bg-background/40 border border-foreground/10 rounded-squircle p-4 text-xs md:text-sm text-foreground/80 focus:outline-none transition-all resize-none"
                  />
                  <div className="flex justify-between items-center mt-3">
                    <span className="text-[10px] text-muted-foreground">Generado desde Swarm DB - {currentVideo.id}</span>
                    <button className="text-[10px] text-nx-pink font-bold uppercase tracking-widest hover:text-nx-pink/80">Editar Manualmente</button>
                  </div>
                </div>

                <div className="bg-card/40 backdrop-blur-md border border-foreground/5 rounded-squircle p-5 md:p-6 shadow-xl">
                  <h4 className="text-[10px] md:text-xs font-bold uppercase tracking-widest text-muted-foreground mb-4">Nodos de Distribución</h4>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {['TikTok', 'Reels', 'Shorts', 'X (Twitter)'].map((network, i) => (
                      <label key={network} className={`flex flex-col items-center justify-center p-4 rounded-squircle border cursor-pointer transition-all ${i < 3 ? 'bg-nx-pink/10 border-nx-pink/30 shadow-[0_0_15px_hsl(330_81%_60%/0.1)]' : 'bg-background/40 border-foreground/10 opacity-60 hover:opacity-100'}`}>
                        <input type="checkbox" className="hidden" defaultChecked={i < 3} />
                        <Smartphone className={`w-6 h-6 mb-2 ${i < 3 ? 'text-nx-pink' : 'text-muted-foreground'}`} />
                        <span className={`text-[10px] font-bold uppercase tracking-widest ${i < 3 ? 'text-foreground' : 'text-muted-foreground'}`}>{network}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-4 mt-auto">
                  <div className="flex-1 bg-background/40 border border-foreground/10 rounded-squircle p-1 flex">
                    <button className="flex-1 py-3 bg-foreground/10 rounded-lg text-foreground text-xs font-bold tracking-widest uppercase shadow-sm">Post Inmediato</button>
                    <button className="flex-1 py-3 text-muted-foreground hover:text-foreground text-xs font-bold tracking-widest uppercase flex items-center justify-center gap-2 transition-colors">
                      <CalendarClock className="w-4 h-4" /> Encolar
                    </button>
                  </div>
                  <button
                    onClick={handleDeploy}
                    disabled={isDeploying}
                    className={`sm:w-[240px] py-4 rounded-squircle font-black text-sm tracking-widest uppercase transition-all flex items-center justify-center gap-3 shadow-[0_0_30px_hsl(330_81%_60%/0.4)] ${isDeploying ? 'bg-nx-pink/20 text-nx-pink cursor-not-allowed' : 'bg-gradient-to-r from-nx-pink to-nx-purple hover:brightness-110 text-foreground hover:scale-105'}`}
                  >
                    {isDeploying ? <RefreshCw className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
                    {isDeploying ? 'Transmitiendo...' : 'Deploy Swarm'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default NeuralStudioView;
