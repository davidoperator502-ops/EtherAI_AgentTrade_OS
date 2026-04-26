import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { PhantomCursorProvider, usePhantomCursor } from './PhantomCursor';
import { 
  Hexagon, TerminalSquare, LineChart, ShieldAlert, Cpu, Mic,
  ArrowRight, Activity, User, Zap, Lock, CheckCircle2, Loader2,
  Play, Pause, AlertTriangle, Layers, History, FileAudio, ArrowUpRight,
  ArrowDownRight, BarChart2, Volume2, Radio, Unlock, Crosshair,
  TrendingUp, BarChart3, Database, ShieldCheck, Search, Video,
  Sparkles, Compass, MessageSquare, Headphones, UploadCloud, Copy, Settings,
  ChevronDown, Send, BookOpen, Network, Server, Archive, FlaskConical, Radar, Target, Clock, Shield, Calendar
} from 'lucide-react';
import PhalanxDashboard from './PhalanxDashboard';
import { LearningHubView } from './LearningHubView';
import { SwarmAnalyticsView } from './SwarmAnalyticsView';
import SwarmDashboardView from './SwarmDashboardView';
import { BlueprintView } from './BlueprintView';
import QuantArchiveView from './QuantArchiveView';
import MetricCard from './MetricCard';
import NeuralStudioView from './NeuralStudioView';
import QuantAuditView from './QuantAuditView';
import HoloChartsView from './HoloChartsView';
import VoiceOSView from './VoiceOSView';
import AlgorithmicVaultView from './AlgorithmicVaultView';
import { MiniChart } from './MiniChart';
import { QuantumBroadcastMatrix } from './QuantumBroadcastMatrix';
import { QuantumLedgerView } from './QuantumLedgerView';
import { HomeView } from './HomeView';
import { AdminPanelView } from './AdminPanelView';
import SysOpsControlView from './SysOpsControlView';
import { StreamHUDView } from './StreamHUDView';
import MacroForecastView from './MacroForecastView';
import DebianTerminalView from './DebianTerminalView';
import QuantumIntelligenceView from './QuantumIntelligenceView';
import IntradayForecastView from './IntradayForecastView';
import BacktesterView from './BacktesterView';
import QuantumBrainView from './QuantumBrainView';
import OracleSentinelView from './OracleSentinelView';
import { useBinanceWebSocket } from '@/hooks/useBinanceWebSocket';
import { useBinanceOrderBook, calculateOrderBookImbalance, calculateSpread } from '@/hooks/useBinanceOrderBook';
import { useBinanceKlines } from '@/hooks/useBinanceKlines';
import PrecogRoomView from './PrecogRoomView';
import MemoryRadarWidget from './MemoryRadarWidget';
import QuantumRadarView from './QuantumRadarView';
import OmniVolatilityRadarView from './OmniVolatilityRadarView';
import GlobalHealthView from './GlobalHealthView.tsx';
import NexusChronosMatrix from './NexusChronosMatrix';
import ChronosForecastView from './ChronosForecastView';
import OmniMatrixView from './OmniMatrixView';
import PlaneacionDiaria from './PlaneacionDiaria';
import CortexXAIView from './CortexXAIView';
import TaskReplayView from './TaskReplayView';
import RadarSMC from './RadarSMC';
import HistorialForense from './HistorialForense';
import SoberaniaStatus from './SoberaniaStatus';

interface ViralScript {
  hook: string;
  body: string;
  call_to_action: string;
}

interface QuantAnalysis {
  pair: string;
  bias: string;
  logic: string;
  confidence_score: string;
}

interface RiskParameters {
  entry: string;
  stop_loss: string;
  take_profit: string;
  var_allocation: string;
}

interface MasterContent {
  status_code: string;
  terminal_log: string;
  quant_analysis: QuantAnalysis;
  risk_parameters: RiskParameters;
  voice_briefing: string;
  viral_script?: ViralScript;
}

interface Message {
  id: number;
  role: 'user' | 'master';
  title: string;
  time?: string;
  content: string | MasterContent;
  icon: React.ElementType;
  color: string;
}

const navItems = [
  { id: 'home', path: '/', label: 'Ether Core', icon: Sparkles },
  { id: 'precog', path: '/precog', label: '🔮 PreCog Room', icon: Radio },
  { id: 'quantum_brain', path: '/quantum-brain', label: '🧠 Quantum Brain', icon: Cpu },
  { id: 'oracle_sentinel', path: '/oracle-sentinel', label: '🔮 Oracle Sentinel', icon: Sparkles },
  { id: 'terminal', path: '/terminal', label: 'Terminal', icon: TerminalSquare },
  { id: 'stream_hud', path: '/stream-hud', label: '◈ Stream HUD', icon: Radio, requiresAdmin: true },
  { id: 'charts', path: '/charts', label: 'Holo-Charts', icon: LineChart },
  { id: 'learning', path: '/learning', label: 'Learning Hub', icon: BookOpen },
  { id: 'swarm', path: '/swarm-analytics', label: 'Swarm Analytics', icon: Network },
  { id: 'swarm_dashboard', path: '/swarm-dashboard', label: 'Swarm Dashboard', icon: FlaskConical },
  { id: 'replay', path: '/replay', label: 'NEXUS Replay', icon: History },
  { id: 'audit', path: '/audit', label: 'Quant Audit', icon: History },
  { id: 'foresight', path: '/foresight', label: 'Foresight', icon: TrendingUp },
  { id: 'omni_audit', path: '/omni-audit', label: '👁️‍🗨️ Omni-Audit', icon: Target, requiresAdmin: true },
  { id: 'backtester', path: '/backtester', label: '⏳ Time Simulator', icon: FlaskConical },
  { id: 'quantum_intel', path: '/intelligence', label: '🔮 Intelligence Hub', icon: Compass },
  { id: 'sysops', path: '/sysops', label: '⚙️ SysOps Control', icon: Server },
  { id: 'archive', path: '/archive', label: 'Quant Archive', icon: Archive },
  { id: 'broadcast', path: '/broadcast', label: 'Broadcast Matrix', icon: Send, requiresAdmin: true },
  { id: 'ledger', path: '/ledger', label: 'Quantum Ledger', icon: ShieldCheck, requiresAdmin: true },
  { id: 'studio', path: '/studio', label: 'Neural Studio', icon: FileAudio, requiresAdmin: true },
  { id: 'voice_os', path: '/voice-os', label: 'Voice OS', icon: Headphones, requiresAdmin: true },
  { id: 'algo', path: '/vault', label: 'Vault', icon: Cpu },
  { id: 'debian_terminal', path: '/debian-terminal', label: '>_ System Terminal', icon: TerminalSquare, requiresAdmin: true },
  { id: 'radar', path: '/radar', label: '📡 Holo-Radar', icon: Radar, requiresAdmin: true },
  { id: 'omni_radar', path: '/omni-radar', label: '◈ Omni-Volatility', icon: Crosshair, requiresAdmin: true },
  { id: 'phalanx', path: '/phalanx', label: '🛡️ Phalanx Dashboard', icon: Shield, requiresAdmin: true },
  { id: 'system_health', path: '/system-health', label: '🩺 System Health', icon: Activity, requiresAdmin: true },
  { id: 'omni_dashboard', path: '/omni-dashboard', label: '🦅 Omni-Dashboard', icon: Crosshair, requiresAdmin: true },
  { id: 'radar_smc', path: '/radar-smc', label: '📡 Radar SMC', icon: Radar, requiresAdmin: true },
  { id: 'historial_forense', path: '/historial-forense', label: '📜 Auditoría Forense', icon: History, requiresAdmin: true },
  { id: 'soberania', path: '/soberania', label: '🛡️ Soberanía', icon: ShieldCheck, requiresAdmin: true },
  { id: 'chronos', path: '/chronos', label: '⏳ Chronos Matrix', icon: Clock, requiresAdmin: true },
  { id: 'chronos_forecast', path: '/chronos-forecast', label: '🔮 Chronos Forecast', icon: Target, requiresAdmin: true },
  { id: 'planeacion_diaria', path: '/planeacion-diaria', label: '📅 Planeación Diaria', icon: Calendar, requiresAdmin: true },
  { id: 'cortex_xai', path: '/cortex-xai', label: '🧠 Cortex XAI', icon: Cpu, requiresAdmin: true },
  { id: 'omni_matrix', path: '/omni-matrix', label: '⬡ Omni-Matrix', icon: Layers, requiresAdmin: true },
  { id: 'combat_hud', path: '/combat-hud', label: '⚔️ Combat HUD', icon: Crosshair, requiresAdmin: true },
];

interface NexusLayoutProps {
  children?: React.ReactNode;
  tokens: number;
  setTokens: React.Dispatch<React.SetStateAction<number>>;
  unlockedBlueprints: string[];
  setUnlockedBlueprints: React.Dispatch<React.SetStateAction<string[]>>;
  currentSystemVoice: string | null;
  setCurrentSystemVoice: React.Dispatch<React.SetStateAction<string | null>>;
  voiceScript: string;
  playVoice: (audioId: string) => void;
  isAdmin: boolean;
  currentUser: { name: string; email: string };
}

const NexusLayout: React.FC<NexusLayoutProps> = ({ 
  children, 
  tokens, 
  setTokens, 
  unlockedBlueprints, 
  setUnlockedBlueprints,
  currentSystemVoice,
  setCurrentSystemVoice,
  voiceScript,
  playVoice,
  isAdmin,
  currentUser
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const cursor = usePhantomCursor();
  const [inputValue, setInputValue] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [isDemoRunning, setIsDemoRunning] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 1, role: 'master', title: 'Marcus V. (Lead Quant)', time: 'Ahora', color: 'cyan', icon: Hexagon,
      content: {
        status_code: "EXECUTION_READY",
        terminal_log: ">_ Bienvenido a EtherAI. Sistema operativo. Escaneando dark pools...",
        quant_analysis: { pair: "BTC/USD", bias: "LONG", logic: "Toma de liquidez de retailers.", confidence_score: "89%" },
        risk_parameters: { entry: "62,450.00", stop_loss: "61,200.00", take_profit: "65,800.00", var_allocation: "1.5%" },
        voice_briefing: "Bienvenido Davicho. Estoy operativo y monitoreando 47 activos en tiempo real."
      }
    }
  ]);

  const latestMasterMsg = [...messages].reverse().find(m => m.role === 'master');
  const latestTradeData = latestMasterMsg && typeof latestMasterMsg.content !== 'string' ? latestMasterMsg.content : null;

  const visibleNavItems = navItems.filter(item => !item.requiresAdmin || isAdmin);

  const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

  const triggerDemoMode = async () => {
    if (isDemoRunning) return;
    
    setIsDemoRunning(true);
    console.log("🎬 [AUTO-PILOT] Secuencia Maestra Iniciada - Phantom Cursor Engine Activo...");
    
    cursor.show();
    await sleep(800);

    // 📍 PASO 1: El cursor se mueve a la tarjeta de Holo-Charts
    console.log("🎬 [PHANTOM] Moviendo cursor a btn-holocharts");
    await cursor.moveTo('btn-holocharts');
    await cursor.click();
    
    navigate('/charts');
    window.dispatchEvent(new CustomEvent('marcusNarrate', { 
      detail: "Detectando compresión de liquidez institucional en Bitcoin. Ejecutando análisis volumétrico de dark pools..." 
    }));
    
    await sleep(4000);

    // 📍 PASO 2: El cursor regresa al Ether Core
    console.log("🎬 [PHANTOM] Moviendo cursor a btn-home");
    await cursor.moveTo('btn-home');
    await cursor.click();
    
    navigate('/');
    await sleep(1500);

    // 📍 PASO 3: El cursor va a Blueprint para desplegar capital
    console.log("🎬 [PHANTOM] Moviendo cursor a btn-blueprint");
    await cursor.moveTo('btn-blueprint');
    await cursor.click();
    
    window.dispatchEvent(new CustomEvent('marcusNarrate', { 
      detail: "Desplegando 1,250 TKN en el Motor de Capital Autónomo. Configurando parámetros de riesgo..." 
    }));
    
    await sleep(1000);

    // 📍 PASO 4: Ir al Blueprint (usando state para pre-llenar el capital)
    navigate('/blueprint', { state: { capital: 1250 } });
    
    await sleep(3000);

    // 📍 PASO 5: Autorizar e ir al Ledger
    window.dispatchEvent(new CustomEvent('blueprintAuthorized', { 
      detail: { 
        tranches: [
          { id: 'T1', type: 'LIMIT', target: 61237, pct: 40, amount: 2000, name: 'Tramo 1 (Entry)' },
          { id: 'T2', type: 'YIELD', target: 'Spread Pasivo', pct: 60, amount: 3000, name: 'Tramo 2 (Maker)' }
        ], 
        asset: 'BTC/USD', 
        confidence: 96 
      } 
    }));
    navigate('/ledger');
    
    await sleep(2500);

    // 📍 PASO 6: Ejecución del Trade (El climax)
    window.dispatchEvent(new CustomEvent('triggerDemoModeExecution'));
    
    await sleep(6500);

    // 📍 PASO 7: El Cierre Financiero (Swarm Analytics)
    window.dispatchEvent(new CustomEvent('marcusNarrate', { 
      detail: "Operación finalizada con +2.34% de rentabilidad. Conectando con la red Swarm para viralizar los resultados." 
    }));
    navigate('/swarm-analytics');
    
    await sleep(1500);
    cursor.hide();
    
    console.log("🎬 [AUTO-PILOT] Coreografía Finalizada - Phantom Cursor oculta.");
    setIsDemoRunning(false);
  };

  const handleVoiceCommand = (e?: React.KeyboardEvent, explicitCommand?: string | null) => {
    const textToProcess = explicitCommand || inputValue;
    if ((!e || e.key === 'Enter') && textToProcess.trim()) {
      setMessages(prev => [...prev, { id: Date.now(), role: 'user', title: 'Davicho', content: textToProcess, icon: User, color: 'neutral' }]);
      setInputValue('');
      setIsListening(false);
      navigate('/terminal');
      setTimeout(() => {
        setMessages(prev => [...prev, { 
          id: Date.now() + 1, role: 'master', title: 'Marcus V. (Lead Quant)', time: 'Ahora', icon: Hexagon, color: 'cyan',
          content: {
            status_code: "ANALYSIS_COMPLETE",
            terminal_log: `>_ Procesando: "${textToProcess.substring(0, 30)}..."`,
            quant_analysis: { pair: "BTC/USD", bias: "LONG", logic: "Analizando estructura.", confidence_score: "91%" },
            risk_parameters: { entry: "62,450.00", stop_loss: "61,200.00", take_profit: "65,800.00", var_allocation: "1.5%" },
            voice_briefing: "Recibido. Analizando los flujos de volumen institucionales."
          }
        }]);
      }, 1500);
    }
  };

  const toggleListening = () => {
    setIsListening(!isListening);
    if (!isListening) setInputValue('');
  };

  const isHome = location.pathname === '/';

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-black text-white">
      
      <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] bg-cyan-500/5 blur-[140px] rounded-full pointer-events-none" />
      <div className="absolute bottom-[-20%] right-[-10%] w-[50%] h-[50%] bg-purple-500/5 blur-[140px] rounded-full pointer-events-none" />

      <aside className="w-64 h-full flex-shrink-0 hidden md:flex flex-col bg-white/[0.01] backdrop-blur-3xl border-r border-white/[0.05] z-20">
        <div className="p-8 flex items-center gap-3">
          <div className="relative flex items-center justify-center">
            <Hexagon className="w-8 h-8 text-cyan-400" strokeWidth={1.5} />
            <div className="absolute w-2 h-2 bg-cyan-400 rounded-full animate-pulse shadow-[0_0_12px_rgba(34,211,238,1)]" />
          </div>
          <div>
            <span className="text-xl font-semibold tracking-tight text-white/90 block leading-tight">EtherAI</span>
            {isAdmin && <span className="text-[9px] font-bold text-purple-400 tracking-widest uppercase">Admin Mode</span>}
          </div>
        </div>

        <nav className="flex-1 px-4 space-y-1 overflow-y-auto custom-scrollbar p-6">
          <div className="text-[10px] font-bold tracking-widest text-neutral-500 uppercase px-4 mb-3 mt-2">Agent OS</div>
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.path;

            return (
              <button 
                key={item.id} 
                data-testid={item.id === 'home' ? 'btn-home' : undefined}
                onClick={() => navigate(item.path)} 
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-[1.2rem] transition-all duration-300 relative overflow-hidden ${isActive ? 'bg-white/10 text-white shadow-[0_2px_10px_rgba(0,0,0,0.1)] border border-white/5' : 'text-neutral-500 hover:text-neutral-200 hover:bg-white/[0.02]'}`}
              >
                <Icon className={`w-5 h-5 shrink-0 ${isActive ? 'text-cyan-400' : ''} ${item.requiresAdmin ? 'text-purple-500/70' : ''}`} strokeWidth={isActive ? 2 : 1.5} />
                <span className="font-medium tracking-wide text-sm">{item.label}</span>
                {item.requiresAdmin && <Lock className="w-3 h-3 ml-auto text-purple-500/50" />}
              </button>
            );
          })}
        </nav>

        {currentSystemVoice && (
          <div className="p-4 mx-3 mb-3 bg-purple-500/10 border border-purple-500/30 rounded-2xl animate-pulse">
            <div className="flex items-center gap-2 mb-1">
              <Volume2 className="w-4 h-4 text-purple-400" />
              <span className="text-[10px] font-bold uppercase tracking-widest text-purple-400">Marcus V.</span>
            </div>
            <p className="text-xs text-neutral-300 leading-tight italic">"{voiceScript}"</p>
          </div>
        )}

        <div className="px-4 mb-4">
          <button
            onClick={triggerDemoMode}
            className="w-full flex items-center gap-3 px-4 py-3 rounded-[1.2rem] bg-gradient-to-r from-amber-500/20 to-orange-500/20 border border-amber-500/40 hover:from-amber-500/30 hover:to-orange-500/30 transition-all duration-300 group"
          >
            <Video className="w-5 h-5 text-amber-400 group-hover:animate-pulse" />
            <div className="text-left">
              <span className="font-medium tracking-wide text-sm text-amber-300 block">Demo Director</span>
              <span className="text-[10px] text-amber-500/70">Alt+X o click aquí</span>
            </div>
          </button>
        </div>

        <div className="p-6 mt-auto">
          <div className="p-5 rounded-[1.5rem] bg-black/40 border border-white/[0.05] shadow-lg">
            <div className="text-[10px] text-neutral-500 font-bold tracking-widest uppercase mb-1 flex justify-between">
              Poder de Cómputo <Zap className="w-3 h-3 text-cyan-400" />
            </div>
            <div className="flex items-baseline gap-1 mb-3">
              <span className="text-xl font-bold text-white tracking-tight">{tokens}</span>
              <span className="text-[10px] text-neutral-500 font-medium">TKN</span>
            </div>
            <div className="w-full bg-white/5 rounded-full h-1 overflow-hidden">
              <div className="bg-gradient-to-r from-cyan-400 to-purple-500 h-full rounded-full" style={{ width: `${Math.min(100, (tokens / 5000) * 100)}%` }} />
            </div>
          </div>
        </div>
      </aside>

        <main className="flex-1 h-full overflow-y-auto relative flex flex-col">
        
        {!isHome && (
          <header className="px-4 py-4 md:px-8 md:py-6 flex justify-between items-center shrink-0 border-b border-white/[0.05] bg-black/20 backdrop-blur-2xl z-30 pt-safe">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-cyan-500/20 to-purple-500/20 border border-white/10 flex items-center justify-center shrink-0">
                <User className="w-4 h-4 text-cyan-100" />
              </div>
              <div>
                <h1 className="text-sm font-semibold tracking-tight text-white">{currentUser.name}</h1>
                <div className="flex items-center gap-1">
                  <div className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse shadow-[0_0_8px_rgba(34,197,94,0.8)]" />
                  <span className="text-[9px] font-bold text-neutral-400 tracking-widest uppercase">{currentUser.email}</span>
                </div>
              </div>
            </div>
            <button className="md:hidden w-8 h-8 rounded-full bg-white/5 flex items-center justify-center text-neutral-400"><Layers className="w-4 h-4" /></button>
          </header>
        )}

        <div className="flex-1 relative">
          {isHome ? (
            <HomeView 
              navigate={navigate}
              handleVoiceCommand={handleVoiceCommand}
              playVoice={playVoice}
              currentSystemVoice={currentSystemVoice}
            />
          ) : location.pathname === '/terminal' ? (
            <TerminalView 
              inputValue={inputValue} 
              setInputValue={setInputValue} 
              handleVoiceCommand={handleVoiceCommand}
              messages={messages} 
              isListening={isListening} 
              toggleListening={toggleListening}
              playVoice={playVoice}
              currentSystemVoice={currentSystemVoice}
            />
          ) : location.pathname === '/stream-hud' ? (
            <StreamHUDView />
          ) : location.pathname === '/charts' ? (
            <HoloChartsView />
          ) : location.pathname === '/learning' ? (
            <LearningHubView />
          ) : location.pathname === '/swarm-analytics' ? (
            <SwarmAnalyticsView />
          ) : location.pathname === '/swarm-dashboard' ? (
            <SwarmDashboardView />
          ) : location.pathname === '/blueprint' ? (
            <BlueprintView />
          ) : location.pathname === '/replay' ? (
            <TaskReplayView playVoice={playVoice} />
          ) : location.pathname === '/audit' ? (
            <QuantAuditView 
              latestTradeData={latestTradeData || { quant_analysis: { pair: "BTC/USD", bias: "LONG", logic: "Barrida de liquidez.", confidence_score: "89%" }, risk_parameters: { entry: "62,450.00", stop_loss: "61,200.00", take_profit: "65,800.00", var_allocation: "1.5%" } }}
              playVoice={playVoice}
            />
          ) : location.pathname === '/foresight' ? (
            <MacroForecastView />
          ) : location.pathname === '/backtester' ? (
            <BacktesterView />
          ) : location.pathname === '/intelligence' ? (
            <QuantumIntelligenceView />
          ) : location.pathname === '/sysops' ? (
            <SysOpsControlView />
          ) : location.pathname === '/archive' ? (
            <QuantArchiveView />
          ) : location.pathname.startsWith('/intelligence/intraday') ? (
            <IntradayForecastView />
          ) : location.pathname === '/vault' ? (
            <AlgorithmicVaultView 
              tokens={tokens} 
              setTokens={setTokens} 
              unlockedBlueprints={unlockedBlueprints} 
              setUnlockedBlueprints={setUnlockedBlueprints}
              playVoice={playVoice}
              playVoiceAndRedirect={() => {}}
            />
          ) : location.pathname === '/studio' ? (
            <NeuralStudioView latestTradeData={latestTradeData} />
          ) : location.pathname === '/voice-os' ? (
            <VoiceOSView />
          ) : location.pathname === '/broadcast' ? (
            <QuantumBroadcastMatrix />
          ) : location.pathname === '/ledger' ? (
            <QuantumLedgerView />
          ) : location.pathname === '/admin-panel' ? (
            <AdminPanelView />
          ) : location.pathname === '/stream-hud' ? (
            <StreamHUDView />
          ) : location.pathname === '/quantum-brain' ? (
            <QuantumBrainView />
          ) : location.pathname === '/oracle-sentinel' ? (
            <OracleSentinelView />
          ) : location.pathname === '/precog' ? (
            <PrecogRoomView />
          ) : location.pathname === '/debian-terminal' ? (
            <DebianTerminalView />
          ) : location.pathname === '/system-health' ? (
            <GlobalHealthView playVoice={playVoice} currentSystemVoice={currentSystemVoice} />
          ) : location.pathname === '/chronos' ? (
            <NexusChronosMatrix />
          ) : location.pathname === '/chronos-forecast' ? (
            <ChronosForecastView />
          ) : location.pathname === '/phalanx' ? (
            <PhalanxDashboard />
          ) : location.pathname === '/planeacion-diaria' ? (
            <PlaneacionDiaria tokens={tokens} setTokens={setTokens} isAdmin={isAdmin} />
          ) : location.pathname === '/omni-matrix' ? (
            <OmniMatrixView />
          ) : location.pathname === '/radar-smc' ? (
            <RadarSMC />
          ) : location.pathname === '/historial-forense' ? (
            <HistorialForense />
          ) : location.pathname === '/soberania' ? (
            <SoberaniaStatus />
          ) : (
            children
          )}
        </div>
      </main>

      <nav className="md:hidden fixed bottom-0 left-0 right-0 bg-neutral-950/80 backdrop-blur-[40px] border-t border-white/[0.05] z-50 pb-safe">
        <div className="flex items-center justify-around h-[68px] px-1 max-w-md mx-auto overflow-x-auto hide-scrollbar-mobile gap-1">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.path;
            return (
              <button key={item.id} onClick={() => navigate(item.path)} className={`flex flex-col items-center justify-center w-[60px] shrink-0 h-full gap-1 transition-all duration-300 ${isActive ? 'text-cyan-400' : 'text-neutral-500 hover:text-neutral-300'}`}>
                <div className={`p-1.5 rounded-[12px] transition-all ${isActive ? 'bg-cyan-500/10' : ''}`}>
                  <Icon className="w-[20px] h-[20px]" strokeWidth={isActive ? 2 : 1.5} />
                </div>
                <span className={`text-[8px] font-medium tracking-tight whitespace-nowrap ${isActive ? 'opacity-100' : 'opacity-0 h-0 overflow-hidden'}`}>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* 🔴 INDICADOR VISUAL DE AUTO-PILOT */}
      {isDemoRunning && (
        <div className="fixed inset-0 pointer-events-none z-[9999]">
          <div className="absolute inset-0 border-[3px] border-red-500/40 animate-pulse shadow-[inset_0_0_60px_rgba(220,38,38,0.1)]"></div>
          <div className="absolute top-6 right-6 flex items-center gap-2 px-4 py-1.5 bg-red-500/10 border border-red-500/50 rounded-full backdrop-blur-md">
            <div className="w-2.5 h-2.5 bg-red-500 rounded-full animate-pulse shadow-[0_0_10px_rgba(220,38,38,0.8)]"></div>
            <span className="text-red-500 font-mono text-xs font-bold uppercase tracking-widest">Auto-Pilot Active</span>
          </div>
        </div>
      )}
    </div>
  );
};

const TerminalView: React.FC<{
  messages: Message[];
  inputValue: string;
  setInputValue: (v: string) => void;
  handleVoiceCommand: (e?: React.KeyboardEvent, explicitCommand?: string | null) => void;
  isListening: boolean;
  toggleListening: () => void;
  playVoice: (audioId: string) => void;
  currentSystemVoice: string | null;
}> = ({ messages, inputValue, setInputValue, handleVoiceCommand, isListening, toggleListening, playVoice, currentSystemVoice }) => {
  const [playingId, setPlayingId] = useState<number | null>(null);
  const [selectedSymbol, setSelectedSymbol] = useState('btcusdt');
  
  const symbols = [
    { id: 'btcusdt', name: 'BTC', label: 'Bitcoin', color: 'text-orange-400' },
    { id: 'ethusdt', name: 'ETH', label: 'Ethereum', color: 'text-purple-400' },
    { id: 'solusdt', name: 'SOL', label: 'Solana', color: 'text-cyan-400' },
    { id: 'bnbusdt', name: 'BNB', label: 'BNB', color: 'text-yellow-400' },
    { id: 'xrpusdt', name: 'XRP', label: 'Ripple', color: 'text-gray-400' },
    { id: 'adausdt', name: 'ADA', label: 'Cardano', color: 'text-blue-400' },
  ];
  
  const currentSymbol = symbols.find(s => s.id === selectedSymbol) || symbols[0];
  const { price, prevPrice, isUp, status } = useBinanceWebSocket(selectedSymbol);
  const { bids, asks, status: orderBookStatus } = useBinanceOrderBook(selectedSymbol, 15);
  const candles = useBinanceKlines(selectedSymbol, '1m', 60);
  
  const imbalance = calculateOrderBookImbalance(bids, asks);
  const spread = calculateSpread(bids, asks);
  const spreadPercent = price > 0 ? (spread / price) * 100 : 0;
  
  const formattedPrice = price > 0 
    ? new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(price)
    : 'Cargando...';
  const priceDiff = price - prevPrice;

  const priceThresholds = {
    btcusdt: { upper: 100000, lower: 50000 },
    ethusdt: { upper: 5000, lower: 2000 },
    solusdt: { upper: 300, lower: 100 },
    bnbusdt: { upper: 800, lower: 400 },
    xrpusdt: { upper: 5, lower: 1 },
    adausdt: { upper: 2, lower: 0.3 },
  };

  const currentThreshold = priceThresholds[selectedSymbol as keyof typeof priceThresholds];
  
  const lastAlertRef = useRef<string | null>(null);
  
  useEffect(() => {
    if (price === 0 || !currentThreshold || currentSystemVoice) return;
    
    const thresholdKey = `${selectedSymbol}-${price > currentThreshold.upper ? 'upper' : price < currentThreshold.lower ? 'lower' : 'neutral'}`;
    
    if (thresholdKey !== lastAlertRef.current) {
      lastAlertRef.current = thresholdKey;
      
      if (price > currentThreshold.upper) {
        const script = `Alerta: ${currentSymbol.name} supera resistencia en $${currentThreshold.upper.toLocaleString()}. Presión compradora detectada en dark pools.`;
        playVoice('terminal_alert_upper');
        console.log(`🎙️ [MARCUS]: "${script}"`);
      } else if (price < currentThreshold.lower) {
        const script = `Alerta: ${currentSymbol.name} pierde soporte en $${currentThreshold.lower.toLocaleString()}. Liquidez de retailers siendo barrida.`;
        playVoice('terminal_alert_lower');
        console.log(`🎙️ [MARCUS]: "${script}"`);
      }
    }
  }, [price, selectedSymbol, currentThreshold, playVoice, currentSystemVoice, currentSymbol]);

  const toggleAudio = (id: number) => {
    if (playingId === id) {
      setPlayingId(null);
    } else {
      setPlayingId(id);
      setTimeout(() => setPlayingId((current) => current === id ? null : current), 8000);
    }
  };

  return (
    <section className="flex flex-col h-full max-w-5xl mx-auto w-full animate-in fade-in duration-700 relative pb-4 md:pb-0 px-4 md:px-8">
      <style>{`
        .text-shadow-green { text-shadow: 0 0 20px rgba(74, 222, 128, 0.4); }
        .text-shadow-red { text-shadow: 0 0 20px rgba(248, 113, 113, 0.4); }
      `}</style>
      
      <div className="pt-6 pb-2 flex justify-between items-end border-b border-white/5 mb-4">
        <div>
          <h2 className="text-xl font-black text-white tracking-tight flex items-center gap-2">
            <Radio className="w-5 h-5 text-cyan-400" /> Live Quant Feed
          </h2>
          <p className="text-xs text-neutral-500 mt-1">Señales de red neuronal controladas por voz.</p>
        </div>
        <div className="flex items-center gap-3">
          <div className={`px-3 py-1.5 rounded-full text-[10px] font-bold tracking-widest uppercase flex items-center gap-2 border ${status === 'LIVE DATA' || status === 'SYSTEM ONLINE' ? 'bg-green-500/10 text-green-400 border-green-500/20' : 'bg-amber-500/10 text-amber-500 border-amber-500/20'}`}>
            <div className={`w-1.5 h-1.5 rounded-full ${status === 'LIVE DATA' ? 'bg-green-400 animate-pulse' : 'bg-amber-400'}`}></div>
            {status}
          </div>
          <div className="px-2 py-1 rounded flex items-center gap-1 bg-amber-500/10 border border-amber-500/30 text-amber-500 font-mono text-[10px]">
            <ShieldCheck className="w-3 h-3" />
            SHADOW MODE
          </div>
        </div>
      </div>

      {price > 0 && (
        <div className="mb-6 bg-black/40 border border-white/5 rounded-2xl p-4 backdrop-blur-md">
          <div className="flex justify-between items-start mb-3">
            <div className="flex items-center gap-3">
              <div className="relative">
                <select 
                  value={selectedSymbol}
                  onChange={(e) => setSelectedSymbol(e.target.value)}
                  className="appearance-none bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 pr-8 text-xs font-bold text-white cursor-pointer focus:outline-none focus:border-cyan-500/50"
                >
                  {symbols.map(s => (
                    <option key={s.id} value={s.id}>{s.name}/USD</option>
                  ))}
                </select>
                <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3 h-3 text-neutral-400 pointer-events-none" />
              </div>
              <span className="text-xs text-neutral-500">{currentSymbol.label}</span>
            </div>
            <span className="text-[10px] font-mono text-neutral-500 bg-white/5 px-2 py-1 rounded border border-white/10">L2 Order Flow</span>
          </div>
          <div className="flex items-baseline gap-3">
            <h1 className={`text-4xl md:text-5xl font-black font-mono tracking-tight transition-colors duration-75 ${price === 0 ? 'text-neutral-700' : isUp ? 'text-green-400 text-shadow-green' : 'text-red-400 text-shadow-red'}`}>
              {formattedPrice}
            </h1>
            {price > 0 && (
              <div className={`flex items-center gap-1 text-sm font-bold ${isUp ? 'text-green-400' : 'text-red-400'}`}>
                {isUp ? '▲' : '▼'} 
                {Math.abs(priceDiff).toFixed(2)}
              </div>
            )}
          </div>
        </div>
      )}

      {bids.length > 0 && asks.length > 0 && (
        <div className="mb-6 grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-1 bg-black/40 border border-white/5 rounded-2xl p-4 backdrop-blur-md">
            <div className="text-[10px] font-bold text-neutral-500 tracking-widest uppercase mb-3">Order Book L2</div>
            <div className="flex items-center justify-between mb-2">
              <div className="text-xs">
                <span className="text-neutral-500">Spread: </span>
                <span className="text-white font-mono">{spread.toFixed(2)}</span>
                <span className="text-neutral-500 ml-1">({spreadPercent.toFixed(3)}%)</span>
              </div>
            </div>
            <div className="mb-2">
              <div className="text-[9px] text-neutral-500 mb-1">IMBALANCE</div>
              <div className="flex items-center gap-2">
                <div className="flex-1 h-2 bg-neutral-800 rounded-full overflow-hidden">
                  <div 
                    className={`h-full rounded-full transition-all ${imbalance > 0 ? 'bg-green-500' : imbalance < 0 ? 'bg-red-500' : 'bg-neutral-500'}`}
                    style={{ width: `${Math.min(100, Math.abs(imbalance) + 50)}%`, marginLeft: imbalance > 0 ? '50%' : `${50 - Math.min(50, Math.abs(imbalance))}%` }}
                  />
                </div>
                <span className={`text-xs font-bold ${imbalance > 0 ? 'text-green-400' : imbalance < 0 ? 'text-red-400' : 'text-neutral-400'}`}>
                  {imbalance > 0 ? 'BUY' : imbalance < 0 ? 'SELL' : 'NEUTRAL'} {Math.abs(imbalance).toFixed(1)}%
                </span>
              </div>
            </div>
          </div>

          <div className="md:col-span-2 grid grid-cols-2 gap-2">
            <div className="bg-black/40 border border-green-500/10 rounded-xl p-3 backdrop-blur-md">
              <div className="text-[9px] text-green-500/70 font-bold tracking-widest uppercase mb-2">BID (Buy)</div>
              <div className="space-y-1">
                {bids.slice(0, 5).map((bid, i) => {
                  const qty = parseFloat(bid[1]);
                  const maxQty = Math.max(...bids.slice(0, 5).map(b => parseFloat(b[1])));
                  const width = (qty / maxQty) * 100;
                  return (
                    <div key={i} className="relative flex items-center justify-between text-xs">
                      <div className="absolute inset-0 bg-green-500/10 rounded-sm" style={{ width: `${width}%`, right: 0 }} />
                      <span className="font-mono text-green-400 relative z-10">{parseFloat(bid[0]).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                      <span className="font-mono text-neutral-400 relative z-10">{qty.toFixed(4)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="bg-black/40 border border-red-500/10 rounded-xl p-3 backdrop-blur-md">
              <div className="text-[9px] text-red-500/70 font-bold tracking-widest uppercase mb-2">ASK (Sell)</div>
              <div className="space-y-1">
                {asks.slice(0, 5).map((ask, i) => {
                  const qty = parseFloat(ask[1]);
                  const maxQty = Math.max(...asks.slice(0, 5).map(a => parseFloat(a[1])));
                  const width = (qty / maxQty) * 100;
                  return (
                    <div key={i} className="relative flex items-center justify-between text-xs">
                      <div className="absolute inset-0 bg-red-500/10 rounded-sm" style={{ width: `${width}%`, right: 0 }} />
                      <span className="font-mono text-red-400 relative z-10">{parseFloat(ask[0]).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                      <span className="font-mono text-neutral-400 relative z-10">{qty.toFixed(4)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {candles.length > 0 && (
        <div className="mb-6 bg-black/40 border border-white/5 rounded-2xl p-4 backdrop-blur-md">
          <div className="flex justify-between items-center mb-3">
            <span className="text-[10px] font-bold text-neutral-500 tracking-widest uppercase">1M Chart</span>
            <span className="text-[10px] font-mono text-neutral-500">{currentSymbol.name}/USD</span>
          </div>
          <MiniChart candles={candles} />
        </div>
      )}

      <div className="flex-1 overflow-y-auto flex flex-col gap-6 pb-[120px] md:pb-[140px] hide-scrollbar-mobile scroll-smooth">
        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          const isStructured = typeof msg.content === 'object' && msg.content !== null;
          const isPlaying = playingId === msg.id;

          if (isUser || !isStructured) {
            return (
              <div key={msg.id} className="flex gap-3 md:gap-4 items-end self-end max-w-[85%] md:max-w-xl flex-row-reverse text-right animate-in fade-in slide-in-from-right-4">
                <div className="relative w-8 h-8 md:w-10 md:h-10 rounded-full border bg-neutral-800 border-white/10 flex items-center justify-center shrink-0 shadow-lg">
                  <User className="w-4 h-4 md:w-5 md:h-5 text-neutral-300" />
                </div>
                <div className="backdrop-blur-2xl rounded-3xl rounded-br-sm px-5 py-4 text-sm leading-relaxed shadow-md transition-all bg-white/10 border border-white/10 text-white">
                  {typeof msg.content === 'string' ? msg.content : "Procesando directriz..."}
                </div>
              </div>
            );
          }

          const data = msg.content as MasterContent;
          const isWarning = data.status_code === 'RISK_WARNING';
          const isProfitLocked = data.status_code === 'PROFIT_LOCKED';
          const cardColor = isWarning ? 'red' : msg.color === 'amber' ? 'amber' : 'cyan';
          
          return (
            <div key={msg.id} className="flex flex-col md:flex-row gap-4 items-start w-full self-start animate-in fade-in slide-in-from-bottom-4 duration-500">
              
              <div className={`relative w-10 h-10 md:w-12 md:h-12 rounded-full border flex items-center justify-center shrink-0 shadow-[0_0_15px_rgba(0,0,0,0.5)] mt-1
                ${cardColor === 'cyan' ? 'bg-gradient-to-br from-cyan-500/20 to-cyan-900/40 border-cyan-500/40 text-cyan-400' : 
                  cardColor === 'amber' ? 'bg-gradient-to-br from-amber-500/20 to-amber-900/40 border-amber-500/40 text-amber-500' : 
                  'bg-gradient-to-br from-red-500/20 to-red-900/40 border-red-500/40 text-red-400'}`}
              >
                <Hexagon className="w-5 h-5 md:w-6 md:h-6" />
                {isPlaying && <div className="absolute inset-0 rounded-full border-2 border-cyan-400 animate-ping opacity-20 pointer-events-none" />}
              </div>

              <div className="flex-1 w-full max-w-4xl bg-white/[0.02] border border-white/5 rounded-3xl overflow-hidden shadow-xl backdrop-blur-md">
                
                <div className="p-4 md:p-5 border-b border-white/5 bg-black/40">
                  <div className="flex justify-between items-center mb-3">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-black text-white tracking-tight">{msg.title}</span>
                      <span className="text-[10px] text-neutral-500 font-mono">{msg.time}</span>
                    </div>
                    <div className={`px-2.5 py-1 rounded-md text-[9px] font-black tracking-widest uppercase flex items-center gap-1.5 
                      ${isWarning ? 'bg-red-500/20 text-red-400 border border-red-500/30' : 
                        isProfitLocked ? 'bg-amber-500/20 text-amber-500 border border-amber-500/30' : 
                        'bg-cyan-500/20 text-cyan-400 border border-cyan-500/30'}`}>
                      {isWarning ? <AlertTriangle className="w-3 h-3" /> : <CheckCircle2 className="w-3 h-3" />}
                      {data.status_code}
                    </div>
                  </div>
                  <div className={`font-mono text-[11px] p-3 rounded-lg border bg-black/60
                    ${isWarning ? 'text-red-400 border-red-500/20' : 'text-cyan-400 border-cyan-500/20'}`}>
                    {data.terminal_log}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-0 border-b border-white/5">
                  <div className="md:col-span-5 p-4 md:p-5 border-b md:border-b-0 md:border-r border-white/5">
                    <div className="flex gap-2 items-center mb-2">
                      <span className="text-xl font-black text-white">{data.quant_analysis.pair}</span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold border 
                        ${data.quant_analysis.bias === 'LONG' ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-400' : 
                          data.quant_analysis.bias === 'SHORT' ? 'bg-pink-500/10 border-pink-500/30 text-pink-400' : 
                          'bg-neutral-800 border-neutral-600 text-neutral-400'}`}>
                        {data.quant_analysis.bias}
                      </span>
                    </div>
                    <p className="text-[11px] text-neutral-400 leading-relaxed">"{data.quant_analysis.logic}"</p>
                    <div className="mt-3 flex items-center gap-2">
                      <span className="text-[10px] text-neutral-500 font-bold uppercase tracking-widest">Confianza IA:</span>
                      <span className={`text-xs font-black ${isWarning ? 'text-red-400' : 'text-amber-500'}`}>{data.quant_analysis.confidence_score}</span>
                    </div>
                  </div>

                  <div className="md:col-span-7 p-4 md:p-5 bg-white/[0.01]">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 h-full">
                      <div className="bg-black/40 p-3 rounded-xl border border-white/5 flex flex-col justify-center">
                        <span className="text-[9px] text-neutral-500 font-bold uppercase tracking-widest mb-1">Entry</span>
                        <span className="font-mono text-sm text-white font-bold">{data.risk_parameters.entry}</span>
                      </div>
                      <div className="bg-black/40 p-3 rounded-xl border border-white/5 flex flex-col justify-center">
                        <span className="text-[9px] text-neutral-500 font-bold uppercase tracking-widest mb-1">VaR</span>
                        <span className="font-mono text-sm text-amber-500 font-bold">{data.risk_parameters.var_allocation}</span>
                      </div>
                      <div className="bg-red-500/5 p-3 rounded-xl border border-red-500/10 flex flex-col justify-center">
                        <span className="text-[9px] text-red-500/70 font-bold uppercase tracking-widest mb-1">Stop Loss</span>
                        <span className="font-mono text-sm text-red-400 font-bold">{data.risk_parameters.stop_loss}</span>
                      </div>
                      <div className="bg-cyan-500/5 p-3 rounded-xl border border-cyan-500/10 flex flex-col justify-center">
                        <span className="text-[9px] text-cyan-500/70 font-bold uppercase tracking-widest mb-1">Target</span>
                        <span className="font-mono text-sm text-cyan-400 font-bold">{data.risk_parameters.take_profit}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="p-4 bg-gradient-to-r from-neutral-900 to-black/80">
                  <div className="flex items-start md:items-center gap-4">
                    <button onClick={() => toggleAudio(msg.id)} className={`w-10 h-10 md:w-12 md:h-12 shrink-0 rounded-full flex items-center justify-center transition-all shadow-lg border
                      ${isPlaying ? 'bg-cyan-400 border-cyan-400 text-black' : 'bg-white/10 border-white/20 text-white hover:bg-white/20 hover:scale-105'}`}>
                      {isPlaying ? <Pause className="w-4 h-4 md:w-5 md:h-5 fill-current" /> : <Play className="w-4 h-4 md:w-5 md:h-5 fill-current ml-1" />}
                    </button>
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <Volume2 className={`w-3 h-3 ${isPlaying ? 'text-cyan-400' : 'text-neutral-500'}`} />
                        <span className="text-[10px] font-bold uppercase tracking-widest text-neutral-400">Marcus Voice Briefing</span>
                        {isPlaying && <span className="text-[9px] text-cyan-400 font-mono animate-pulse ml-auto">Reproduciendo...</span>}
                      </div>
                      <p className={`text-xs md:text-sm leading-relaxed transition-colors duration-300 ${isPlaying ? 'text-white' : 'text-neutral-400'}`}>
                        "{data.voice_briefing}"
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="absolute bottom-6 md:bottom-8 left-4 right-4 md:left-8 md:right-8 z-20">
        <div className={`relative flex items-center bg-neutral-900/90 border backdrop-blur-[40px] rounded-[2rem] p-2 transition-all duration-500 shadow-2xl
          ${isListening ? 'border-cyan-500/50 shadow-[0_10px_50px_rgba(34,211,238,0.2)] animate-aura' : 'border-white/10 hover:border-white/20 focus-within:border-amber-500/40'}`}>
          {isListening && (
            <div className="absolute inset-0 rounded-[2rem] overflow-hidden pointer-events-none">
              <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-32 h-1 bg-cyan-400 blur-md opacity-50"></div>
            </div>
          )}
          <input type="text" value={inputValue} onChange={(e) => setInputValue(e.target.value)} onKeyDown={(e) => handleVoiceCommand(e, null)}
            placeholder={isListening ? "Escuchando directrices..." : "Marcus, ejecuta un grid en Solana..."}
            className={`w-full bg-transparent border-none py-3 md:py-4 px-6 text-sm md:text-base text-white focus:outline-none transition-all ${isListening ? 'placeholder:text-cyan-400/50' : 'placeholder:text-neutral-500'}`}
          />
          <button onClick={toggleListening} className={`p-3 md:p-4 rounded-full transition-all duration-300 shadow-lg shrink-0 flex items-center justify-center
            ${isListening ? 'bg-cyan-400 text-neutral-950 scale-105' : 'bg-white text-black hover:bg-neutral-200'}`}>
            {isListening ? <Loader2 className="w-5 h-5 animate-spin" /> : <Mic className="w-5 h-5" />}
          </button>
        </div>
      </div>
    </section>
  );
};

const PlaceholderView: React.FC<{ title: string; icon: React.ElementType; description: string }> = ({ title, icon: Icon, description }) => (
  <div className="flex flex-col items-center justify-center h-full p-8 text-center">
    <div className="w-20 h-20 rounded-2xl bg-white/[0.02] border border-white/5 flex items-center justify-center mb-6">
      <Icon className="w-10 h-10 text-neutral-500/40" />
    </div>
    <h2 className="text-xl font-black text-white mb-2">{title}</h2>
    <p className="text-sm text-neutral-500 max-w-md">{description}</p>
  </div>
);

export default NexusLayout;
