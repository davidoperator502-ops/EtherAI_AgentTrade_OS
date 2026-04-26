import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NexusLayout from "./components/nexus/NexusLayout.tsx";
import { PhantomCursorProvider } from "./components/nexus/PhantomCursor.tsx";
import { StreamHUDView } from "./components/nexus/StreamHUDView.tsx";
import { UnifiedWarRoomView } from "./components/nexus/UnifiedWarRoomView.tsx";
import { CombatHudView } from "./components/hud/index.ts";
import QuantumRadarView from "./components/nexus/QuantumRadarView.tsx";
import OmniVolatilityRadarView from "./components/nexus/OmniVolatilityRadarView.tsx";
import PhalanxDashboard from "./components/nexus/PhalanxDashboard.tsx";
import WarRoomView from "./components/nexus/WarRoomView.tsx";
import OmniChartTerminal from "./components/nexus/OmniChartTerminal.tsx";
import PlaneacionDiaria from "./components/nexus/PlaneacionDiaria.tsx";
import CortexXAIView from "./components/nexus/CortexXAIView.tsx";
import TaskReplayView from "./components/nexus/TaskReplayView.tsx";
import Demo from "./pages/Demo.tsx";
import Sentinel from "./pages/Sentinel.tsx";
import GlobalHealthView from "./components/nexus/GlobalHealthView.tsx";
import OmniDashboard from "./components/nexus/OmniDashboard.tsx";
import RadarSMC from "./components/nexus/RadarSMC.tsx";
import HistorialForense from "./components/nexus/HistorialForense.tsx";
import SoberaniaStatus from "./components/nexus/SoberaniaStatus.tsx";
import { useState, useRef } from "react";

const queryClient = new QueryClient();

const CURRENT_USER = {
  name: 'Davicho',
  email: 'davicho4522@gmail.com',
};

const isAdmin = CURRENT_USER.email === 'davicho4522@gmail.com';

const AppLayout = () => {
  const location = useLocation();
  const [tokens, setTokens] = useState(1250);
  const [unlockedBlueprints, setUnlockedBlueprints] = useState(['hft_maker']);
  const [currentSystemVoice, setCurrentSystemVoice] = useState(null);
  const [voiceScript, setVoiceScript] = useState('');
  const voiceTimeoutRef = useRef(null);

  const SYSTEM_AUDIO_MAP = {
    'home_macro_btc': { script: "Iniciando escaneo macroeconómico de Bitcoin. Analizando flujos de Dark Pools.", duration: 3500 },
    'home_create_viral': { script: "Vector de contenido activado. Preparando guion viral sobre Smart Money.", duration: 3200 },
    'home_audit_sol': { script: "Accediendo a la auditoría cuántica de Solana.", duration: 2500 },
    'home_vault_mktmaker': { script: "Abriendo armería cuántica. Solicitando blueprint del HFT Market Maker.", duration: 3000 },
    'nav_terminal': { script: "Abriendo Terminal de ejecución en vivo.", duration: 2000 },
    'nav_charts': { script: "Cargando Holo-Charts. Sincronizando datos.", duration: 2200 },
    'nav_vault': { script: "Accediendo a la Bóveda Algorítmica.", duration: 1800 },
    'audit_step1': { script: "Escaneo de dark pools completado. He detectado un order block de cuatro horas y barrida de liquidez en 62,100 dólares.", duration: 5000 },
    'audit_step2': { script: "Inyección algorítmica confirmada. Entrando al mercado en 62,450 con Value at Risk paramétrico activado.", duration: 4500 },
    'audit_step3': { script: "Vector de salida configurado. Take profit dinámico establecido en la zona de 65,800. Operación bajo control.", duration: 4500 },
    'vault_select_hft': { script: "Inspeccionando modelo High-Frequency Market Maker. Alta exposición a volatilidad intradiaria.", duration: 3500 },
    'vault_select_smc': { script: "Inspeccionando modelo Smart Money. Cazador de liquidez institucional.", duration: 3000 },
    'vault_select_nlp': { script: "Inspeccionando modelo Neural Sentiment. Sensibilidad a catalizadores de noticias.", duration: 3500 },
    'vault_select_delta': { script: "Inspeccionando modelo Delta Neutral Vault. Estrategia de baja volatilidad con prima de opciones.", duration: 4000 },
    'vault_unlock': { script: "Desencriptación exitosa. Blueprint transferido a tu red neuronal, Davicho.", duration: 3500 },
    'terminal_alert_upper': { script: "Alerta: Activo supera resistencia clave. Presión compradora institucional detectada en flujos de dark pools.", duration: 4000 },
    'terminal_alert_lower': { script: "Alerta: Activo pierde soporte crítico. Liquidez de retailers siendo barrida. Posible aceleración bajista.", duration: 4500 },
    'system_critical_failure': { script: "Alerta Roja. Caída crítica detectada en la matriz. Iniciando protocolos de contención y auto-curación cuántica.", duration: 6000 }
  };

  const playVoice = (audioId) => {
    if (currentSystemVoice) return;
    const audioData = SYSTEM_AUDIO_MAP[audioId];
    if (audioData) {
      setCurrentSystemVoice(audioId);
      setVoiceScript(audioData.script);
      console.log(`🎙️ [MARCUS]: "${audioData.script}"`);
      if (voiceTimeoutRef.current) clearTimeout(voiceTimeoutRef.current);
      voiceTimeoutRef.current = setTimeout(() => {
        setCurrentSystemVoice(null);
        setVoiceScript('');
      }, audioData.duration);
    }
  };

  if (location.pathname === '/stream-hud') {
    return (
      <PhantomCursorProvider>
        <StreamHUDView />
      </PhantomCursorProvider>
    );
  }

  return (
    <PhantomCursorProvider>
      <NexusLayout 
        tokens={tokens}
        setTokens={setTokens}
        unlockedBlueprints={unlockedBlueprints}
        setUnlockedBlueprints={setUnlockedBlueprints}
        currentSystemVoice={currentSystemVoice}
        setCurrentSystemVoice={setCurrentSystemVoice}
        voiceScript={voiceScript}
        playVoice={playVoice}
        isAdmin={isAdmin}
        currentUser={CURRENT_USER}
      />
    </PhantomCursorProvider>
  );
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <Routes>
          <Route path="/combat-hud" element={<CombatHudView />} />
          <Route path="/warroom" element={<UnifiedWarRoomView />} />
          <Route path="/radar" element={<QuantumRadarView />} />
          <Route path="/omni-radar" element={<OmniVolatilityRadarView />} />
          <Route path="/phalanx" element={<PhalanxDashboard />} />
          <Route path="/planeacion-diaria" element={<PlaneacionDiaria />} />
          <Route path="/demo" element={<Demo />} />
          <Route path="/sentinel" element={<Sentinel />} />
          <Route path="/omni-chart" element={<OmniChartTerminal />} />
          <Route path="/system-health" element={<GlobalHealthView />} />
          <Route path="/omni-dashboard" element={<OmniDashboard />} />
          <Route path="/radar-smc" element={<RadarSMC />} />
          <Route path="/historial-forense" element={<HistorialForense />} />
          <Route path="/soberania" element={<SoberaniaStatus />} />
          <Route path="/cortex-xai" element={<CortexXAIView />} />
          <Route path="/replay" element={<TaskReplayView />} />
          <Route path="/*" element={<AppLayout />} />
        </Routes>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
