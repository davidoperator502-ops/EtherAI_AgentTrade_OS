'use client';

import { useState, useEffect } from 'react';
import EtherAIForesight from '../components/EtherAIForesight';
import ChronosArchive from '../components/ChronosArchive';
import OmniResearch from '../components/OmniResearch';
import OmniResearchNexus from '../components/OmniResearchNexus';
import WarRoomOmniscience from '../components/WarRoomOmniscience';
import DeepResearchCapitalMatrix from '../components/DeepResearchCapitalMatrix';
import LivePredictiveBroadcast from '../components/LivePredictiveBroadcast';

export default function Home() {
  const [mode, setMode] = useState('warroom');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return (
      <main className="min-h-screen bg-black flex items-center justify-center">
        <div className="animate-pulse text-purple-500 text-xl">Cargando...</div>
      </main>
    );
  }

  const handleToggleLive = () => setMode('live');
  const handleToggleArchive = () => setMode('archive');
  const handleToggleResearch = () => setMode('research');
  const handleToggleNexus = () => setMode('nexus');
  const handleToggleWarRoom = () => setMode('warroom');
  const handleToggleCapital = () => setMode('capital');
  const handleToggleBroadcast = () => setMode('broadcast');

  return (
    <main>
      {mode === 'broadcast' ? (
        <LivePredictiveBroadcast 
          onToggleMode={handleToggleArchive}
        />
      ) : mode === 'capital' ? (
        <DeepResearchCapitalMatrix 
          onToggleMode={handleToggleArchive}
        />
      ) : mode === 'warroom' ? (
        <WarRoomOmniscience 
          onToggleMode={handleToggleArchive}
          onToggleCapital={handleToggleCapital}
          onToggleBroadcast={handleToggleBroadcast}
        />
      ) : mode === 'live' ? (
        <EtherAIForesight 
          onToggleMode={handleToggleArchive}
          onToggleResearch={handleToggleCapital}
        />
      ) : mode === 'nexus' ? (
        <OmniResearchNexus 
          onToggleMode={handleToggleArchive}
        />
      ) : mode === 'research' ? (
        <OmniResearch 
          onToggleMode={handleToggleArchive}
        />
      ) : (
        <ChronosArchive 
          onToggleMode={handleToggleLive}
          onToggleResearch={handleToggleCapital}
          onToggleBroadcast={handleToggleBroadcast}
        />
      )}
    </main>
  );
}
