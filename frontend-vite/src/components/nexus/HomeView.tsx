import React, { useState } from 'react';
import { LineChart, BookOpen, History, Briefcase, Search, Mic, Sparkles } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { ChronosForecastWidget } from './ChronosForecastWidget';

interface HomeViewProps {
  navigate?: (path: string) => void;
  handleVoiceCommand?: (e?: React.KeyboardEvent, explicitCommand?: string | null) => void;
  playVoice?: (audioId: string) => void;
  currentSystemVoice?: string | null;
}

export const HomeView: React.FC<HomeViewProps> = ({ navigate: navigateProp, handleVoiceCommand }) => {
  const navigate = useNavigate();
  const [searchValue, setSearchValue] = useState('');
  const [isListening, setIsListening] = useState(false);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchValue.trim()) {
      handleVoiceCommand?.(undefined, searchValue);
    }
  };

  const handleVoiceToggle = () => {
    setIsListening(!isListening);
    if (!isListening) {
      handleVoiceCommand?.(undefined, null);
    }
  };

  const handleBlueprintDeploy = () => {
    const amount = window.prompt("¿Cuánto capital TKN asignaremos al nodo operativo?", "1250");
    if (amount && !isNaN(parseFloat(amount)) && parseFloat(amount) > 0) {
      navigate('/blueprint', { state: { capital: parseFloat(amount) } });
    }
  };

  return (
    <div className="relative w-full h-full p-4 md:p-6 bg-neutral-950 pt-safe overflow-hidden flex">
      
      {/* Left Panel: Chronos Forecast Widget */}
      <div className="w-full md:w-[400px] lg:w-[450px] shrink-0 mr-0 md:mr-6 mb-6 md:mb-0">
        <ChronosForecastWidget />
      </div>

      {/* Right Panel: Main Content */}
      <div className="flex-1 flex flex-col items-center justify-center">
        
        <div className="mb-12 text-center">
          <h1 className="text-4xl md:text-5xl lg:text-6xl font-black tracking-tighter text-white mb-3">
            Hola, <span className="bg-clip-text text-transparent bg-gradient-to-r from-cyan-400 to-purple-500">Davicho</span>
          </h1>
          <p className="text-base md:text-lg text-neutral-500 font-medium tracking-wide">
            ¿En qué vamos a operar hoy?
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-2 xl:grid-cols-4 gap-4 md:gap-6 w-full max-w-5xl">
          
          <button 
            data-testid="btn-holocharts"
            onClick={() => navigate('/charts')}
            className="flex flex-col text-left p-6 h-48 rounded-3xl bg-black/40 border border-white/5 hover:bg-white/5 hover:border-white/10 transition-all group"
          >
            <div className="p-3 bg-neutral-900 rounded-xl w-max mb-auto group-hover:scale-110 transition-transform">
              <LineChart className="w-5 h-5 text-neutral-400 group-hover:text-white" />
            </div>
            <p className="text-sm font-bold text-neutral-300 leading-snug">
              Analiza el panorama macro de Bitcoin
            </p>
          </button>

          <button 
            onClick={() => navigate('/learning')}
            className="flex flex-col text-left p-6 h-48 rounded-3xl bg-black/40 border border-cyan-500/20 hover:bg-cyan-500/5 hover:border-cyan-500/40 transition-all group relative"
          >
            <div className="absolute top-3 right-3">
              <Sparkles className="w-4 h-4 text-cyan-400" />
            </div>
            <div className="p-3 bg-neutral-900 rounded-xl w-max mb-auto group-hover:scale-110 transition-transform">
              <BookOpen className="w-5 h-5 text-cyan-400 group-hover:text-cyan-300" />
            </div>
            <p className="text-sm font-bold text-neutral-300 leading-snug">
              Learning Tutor. Aprende trading con el Tutor de IA
            </p>
          </button>

          <button 
            onClick={() => navigate('/audit')}
            className="flex flex-col text-left p-6 h-48 rounded-3xl bg-black/40 border border-white/5 hover:bg-white/5 hover:border-white/10 transition-all group"
          >
            <div className="p-3 bg-neutral-900 rounded-xl w-max mb-auto group-hover:scale-110 transition-transform">
              <History className="w-5 h-5 text-neutral-400 group-hover:text-white" />
            </div>
            <p className="text-sm font-bold text-neutral-300 leading-snug">
              Auditar mi último trade en Solana
            </p>
          </button>

          <button 
            data-testid="btn-blueprint"
            onClick={handleBlueprintDeploy}
            className="flex flex-col text-left p-6 h-48 rounded-3xl bg-black/40 border border-white/5 hover:bg-cyan-500/5 hover:border-cyan-500/30 transition-all group relative overflow-hidden"
          >
            <div className="absolute inset-0 bg-gradient-to-br from-cyan-500/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
            <div className="p-3 bg-neutral-900 rounded-xl w-max mb-auto group-hover:scale-110 transition-transform relative z-10 border border-white/5 group-hover:border-cyan-500/50">
              <Briefcase className="w-5 h-5 text-cyan-400" />
            </div>
            <p className="text-sm font-bold text-white relative z-10">Desplegar Capital Autónomo</p>
            <p className="text-[10px] text-neutral-500 font-mono mt-1 relative z-10 uppercase tracking-widest">Quantum Blueprint Engine</p>
          </button>

        </div>

        <form onSubmit={handleSearchSubmit} className="w-full max-w-2xl">
          <div className="relative flex items-center">
            <Search className="absolute left-5 w-5 h-5 text-neutral-500" />
            <input
              type="text"
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
              placeholder="Pide a Marcus un análisis, un video, o una ejecución..."
              className="w-full bg-black/60 border border-white/10 rounded-full py-4 pl-14 pr-20 text-white placeholder-neutral-500 focus:outline-none focus:border-cyan-500/30 focus:ring-1 focus:ring-cyan-500/20 transition-all"
            />
            <button
              type="button"
              onClick={handleVoiceToggle}
              className={`absolute right-2 p-2.5 rounded-full transition-all ${
                isListening 
                  ? 'bg-cyan-500/20 text-cyan-400' 
                  : 'bg-white/5 text-neutral-400 hover:text-white hover:bg-white/10'
              }`}
            >
              <Mic className="w-5 h-5" />
            </button>
          </div>
          <p className="text-center text-[10px] text-neutral-600 mt-4 font-mono">
            Marcus V. puede cometer errores. Verifica la información financiera generada por la IA.
          </p>
        </form>

      </div>
    </div>
  );
};

export default HomeView;
