import React, { useState, useEffect } from 'react';
import { 
  History, Save, Trash2, RefreshCw, TrendingUp, TrendingDown, 
  DollarSign, Activity, Download, Upload, Copy, CheckCircle, XCircle,
  BarChart3, PieChart, LineChart, Mic, Bell, Zap, AlertTriangle, Clock,
  Play, Volume2, Lightbulb, Target
} from 'lucide-react';

const AVAILABLE_MODES = ['Conservative', 'Balanced', 'Aggressive'];
const QUICK_FUNDS = [100, 500, 1000, 5000, 10000, 50000, 100000, 1000000];
const ASSETS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'ADAUSDT', 'XRPUSDT'];

interface FleetConfig {
  activeCapital: number;
  activeSymbols: string[];
  mode: string;
  isRunning: boolean;
  lastUpdated?: number;
}

interface FleetHistory {
  id: number;
  timestamp: string;
  activeCapital: number;
  activeSymbols: string[];
  mode: string;
  isRunning: boolean;
}

interface FleetMetrics {
  modeStats: { [key: string]: { trades: number; pnl: number } };
  totalChanges: number;
  currentMode: string;
  currentCapital: number;
  winRates: { [key: string]: string };
  activePositions: number;
  balance: number;
}

interface BacktestResult {
  period: string;
  mode: string;
  totalTrades: number;
  wins: number;
  losses: number;
  winRate: string;
  totalPnl: string;
  avgWin: string;
  avgLoss: string;
  profitFactor: string;
  dailyPnl: { date: string; pnl: number }[];
}

interface MarketAlert {
  volatilityHigh: boolean;
  recommendedMode: string;
  lastAlert: number;
}

interface VoiceCommand {
  command: string;
  action: string;
  description: string;
}

interface SimResult {
  expectedReturn: string;
  maxDrawdown: string;
  riskLevel: string;
}

export default function FleetControlWidgetUltimate() {
  const [fleet, setFleet] = useState<FleetConfig>({ 
    activeCapital: 1000, 
    activeSymbols: ['BTCUSDT'], 
    mode: 'Balanced',
    isRunning: true 
  });
  const [isSimulating, setIsSimulating] = useState(false);
  const [simResult, setSimResult] = useState<SimResult | null>(null);
  const [isDeploying, setIsDeploying] = useState(false);
  const [activeTab, setActiveTab] = useState<'control' | 'history' | 'profiles' | 'metrics' | 'analyze' | 'backtest' | 'voice' | 'alerts'>('control');
  const [history, setHistory] = useState<FleetHistory[]>([]);
  const [profiles, setProfiles] = useState<{ [key: string]: FleetConfig }>({});
  const [metrics, setMetrics] = useState<FleetMetrics | null>(null);
  const [newProfileName, setNewProfileName] = useState('');
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [editingProfile, setEditingProfile] = useState<string | null>(null);
  const [editProfileData, setEditProfileData] = useState<FleetConfig>(fleet);
  const [importText, setImportText] = useState('');
  const [showImport, setShowImport] = useState(false);
  const [backtestResult, setBacktestResult] = useState<BacktestResult | null>(null);
  const [backtestLoading, setBacktestLoading] = useState(false);
  const [marketAlert, setMarketAlert] = useState<MarketAlert | null>(null);
  const [commandText, setCommandText] = useState('');
  const [commandResult, setCommandResult] = useState<string | null>(null);
  const [commandHistory, setCommandHistory] = useState<VoiceCommand[]>([
    { command: 'modo agresivo', action: 'setMode:Aggressive', description: 'Cambiar a modo agresivo' },
    { command: 'modo conservador', action: 'setMode:Conservative', description: 'Cambiar a modo conservador' },
    { command: 'aplica perfil night', action: 'applyProfile:Night Mode', description: 'Aplicar perfil Night Mode' },
    { command: 'aumentar capital 10000', action: 'setCapital:10000', description: 'Establecer capital en $10,000' },
    { command: 'detener flota', action: 'stopFleet', description: 'Detener operaciones' },
  ]);

  useEffect(() => {
    fetch('http://158.180.47.254:3001/api/admin/fleet/config')
      .then(res => res.json())
      .then(data => { if (data.config) setFleet(data.config); })
      .catch(console.error);

    fetch('http://158.180.47.254:3001/api/admin/fleet/market-alert')
      .then(res => res.json())
      .then(data => { if (data.alert) setMarketAlert(data.alert); })
      .catch(console.error);

    const socket = (window as any).io?.('');
    if (socket) {
      socket.on('fleet_config_updated', (data: FleetConfig) => setFleet(data));
      socket.on('fleet_profiles_updated', (data: any) => setProfiles(data));
      socket.on('fleet_market_alert', (data: MarketAlert) => setMarketAlert(data));
      return () => { 
        socket.off('fleet_config_updated'); 
        socket.off('fleet_profiles_updated');
        socket.off('fleet_market_alert');
      };
    }
  }, []);

  const fetchHistory = () => {
    fetch('http://158.180.47.254:3001/api/admin/fleet/history')
      .then(res => res.json())
      .then(data => { if (data.history) setHistory(data.history); })
      .catch(console.error);
  };

  const fetchProfiles = () => {
    fetch('http://158.180.47.254:3001/api/admin/fleet/profiles')
      .then(res => res.json())
      .then(data => { if (data.profiles) setProfiles(data.profiles); })
      .catch(console.error);
  };

  const fetchMetrics = () => {
    fetch('http://158.180.47.254:3001/api/admin/fleet/metrics')
      .then(res => res.json())
      .then(data => { if (data.metrics) setMetrics(data.metrics); })
      .catch(console.error);
  };

  useEffect(() => {
    if (activeTab === 'history') fetchHistory();
    if (activeTab === 'profiles') fetchProfiles();
    if (activeTab === 'metrics' || activeTab === 'analyze') fetchMetrics();
  }, [activeTab]);

  const toggleAsset = (asset: string) => {
    setFleet(prev => ({
      ...prev,
      activeSymbols: prev.activeSymbols.includes(asset) 
        ? prev.activeSymbols.filter(a => a !== asset) 
        : [...prev.activeSymbols, asset]
    }));
  };

  const simulate = () => {
    setIsSimulating(true);
    setSimResult(null);
    setTimeout(() => {
      const riskMult = fleet.mode === 'Aggressive' ? 0.15 : (fleet.mode === 'Conservative' ? 0.05 : 0.10);
      setSimResult({
        expectedReturn: (fleet.activeCapital * riskMult).toFixed(2),
        maxDrawdown: (fleet.activeCapital * (riskMult * 0.7)).toFixed(2),
        riskLevel: fleet.mode.toUpperCase()
      });
      setIsSimulating(false);
    }, 800);
  };

  const deploy = async () => {
    setIsDeploying(true);
    try {
      const res = await fetch('http://158.180.47.254:3001/api/admin/fleet/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          capital: fleet.activeCapital, 
          symbols: fleet.activeSymbols, 
          mode: fleet.mode, 
          isRunning: true 
        })
      });
      const data = await res.json();
      if (data.success) {
        alert('🚀 Flota desplegada con éxito.');
      } else {
        alert('❌ Error: ' + (data.error || 'Unknown error'));
      }
    } catch (e) { 
      console.error(e); 
      alert('❌ Error de conexión');
    }
    setIsDeploying(false);
  };

  const saveProfile = async () => {
    if (!newProfileName.trim()) { alert('Ingresa un nombre para el perfil'); return; }
    setIsSavingProfile(true);
    try {
      const res = await fetch('http://158.180.47.254:3001/api/admin/fleet/profiles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newProfileName, profile: fleet })
      });
      const data = await res.json();
      if (data.success) { setProfiles(data.profiles); setNewProfileName(''); alert('✅ Perfil guardado'); }
    } catch (e) { console.error(e); }
    setIsSavingProfile(false);
  };

  const applyProfile = async (name: string) => {
    try {
      const res = await fetch(`/api/admin/fleet/profiles/${name}/apply`, { method: 'POST' });
      const data = await res.json();
      if (data.success) { setFleet(data.config); alert(`✅ Perfil "${name}" aplicado`); }
    } catch (e) { console.error(e); }
  };

  const deleteProfile = async (name: string) => {
    if (!confirm(`¿Eliminar perfil "${name}"?`)) return;
    try {
      const res = await fetch(`/api/admin/fleet/profiles/${name}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) setProfiles(data.profiles);
    } catch (e) { console.error(e); }
  };

  const startEditProfile = (name: string, profile: FleetConfig) => {
    setEditingProfile(name);
    setEditProfileData(profile);
  };

  const saveEditProfile = async () => {
    if (!editingProfile) return;
    try {
      const res = await fetch('http://158.180.47.254:3001/api/admin/fleet/profiles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: editingProfile, profile: editProfileData })
      });
      const data = await res.json();
      if (data.success) { setProfiles(data.profiles); setEditingProfile(null); alert('✅ Perfil actualizado'); }
    } catch (e) { console.error(e); }
  };

  const exportProfiles = async () => {
    try {
      const res = await fetch('http://158.180.47.254:3001/api/admin/fleet/export', { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        const blob = new Blob([JSON.stringify(data.data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `fleet-config-${new Date().toISOString().split('T')[0]}.json`;
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch (e) { console.error(e); }
  };

  const handleImport = async () => {
    try {
      const parsed = JSON.parse(importText);
      if (parsed.profiles) {
        const res = await fetch('http://158.180.47.254:3001/api/admin/fleet/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ profiles: parsed.profiles })
        });
        const data = await res.json();
        if (data.success) { setProfiles(data.profiles); setShowImport(false); setImportText(''); alert('✅ Perfiles importados'); }
      } else { alert('❌ Formato inválido'); }
    } catch (e) { alert('❌ Error: JSON inválido'); }
  };

  const runBacktest = async (days: number = 30, mode?: string) => {
    setBacktestLoading(true);
    try {
      const url = `/api/admin/fleet/backtest?days=${days}${mode ? `&mode=${mode}` : ''}`;
      const res = await fetch(url);
      const data = await res.json();
      if (data.backtest) setBacktestResult(data.backtest);
    } catch (e) { console.error(e); }
    setBacktestLoading(false);
  };

  const executeVoiceCommand = async () => {
    if (!commandText.trim()) return;
    const cmd = commandText.toLowerCase().trim();
    setCommandResult(null);

    try {
      if (cmd.includes('modo') && cmd.includes('agresivo')) {
        await fetch('http://158.180.47.254:3001/api/admin/fleet/config', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: 'Aggressive' })
        });
        setCommandResult('✅ Cambiado a modo AGGRESSIVE');
        setFleet(prev => ({ ...prev, mode: 'Aggressive' }));
      } else if (cmd.includes('modo') && cmd.includes('conservador')) {
        await fetch('http://158.180.47.254:3001/api/admin/fleet/config', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: 'Conservative' })
        });
        setCommandResult('✅ Cambiado a modo CONSERVATIVE');
        setFleet(prev => ({ ...prev, mode: 'Conservative' }));
      } else if (cmd.includes('modo') && cmd.includes('balanceado')) {
        await fetch('http://158.180.47.254:3001/api/admin/fleet/config', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: 'Balanced' })
        });
        setCommandResult('✅ Cambiado a modo BALANCED');
        setFleet(prev => ({ ...prev, mode: 'Balanced' }));
      } else if (cmd.includes('perfil') || cmd.includes('night')) {
        await applyProfile('Night Mode');
        setCommandResult('✅ Perfil NIGHT MODE aplicado');
      } else if (cmd.includes('us market') || cmd.includes('usmarket')) {
        await applyProfile('US Market');
        setCommandResult('✅ Perfil US MARKET aplicado');
      } else if (cmd.includes('capital')) {
        const num = cmd.match(/\d+/)?.[0];
        if (num) {
          await fetch('http://158.180.47.254:3001/api/admin/fleet/config', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ capital: parseInt(num) })
          });
          setCommandResult(`✅ Capital actualizado a $${parseInt(num).toLocaleString()}`);
          setFleet(prev => ({ ...prev, activeCapital: parseInt(num) }));
        } else {
          setCommandResult('❌ No se detectó número de capital');
        }
      } else if (cmd.includes('detener') || cmd.includes('stop')) {
        await fetch('http://158.180.47.254:3001/api/admin/fleet/config', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isRunning: false })
        });
        setCommandResult('✅ Flota DETENIDA');
        setFleet(prev => ({ ...prev, isRunning: false }));
      } else if (cmd.includes('iniciar') || cmd.includes('start')) {
        await fetch('http://158.180.47.254:3001/api/admin/fleet/config', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isRunning: true })
        });
        setCommandResult('✅ Flota INICIADA');
        setFleet(prev => ({ ...prev, isRunning: true }));
      } else {
        setCommandResult('❌ Comando no reconocido. Prueba: "modo agresivo", "aplica perfil night", "detener flota"');
      }
    } catch (e) {
      setCommandResult('❌ Error ejecutando comando');
    }
    setCommandText('');
  };

  const renderControlTab = () => (
    <>
      <div className="flex gap-2 mb-4">
        {AVAILABLE_MODES.map(m => (
          <button key={m} onClick={() => setFleet({...fleet, mode: m})}
            className={`flex-1 py-2 text-xs font-mono rounded-xl transition-all ${
              fleet.mode === m ? 'bg-[#FFD60A] text-black font-bold' : 'bg-transparent border border-[#2C2C2E] text-gray-400 hover:border-[#FFD60A]'
            }`}>
            {m}
          </button>
        ))}
      </div>
      <div className="mb-4">
        <span className="text-xs text-[#8E8E93] block mb-2">CAPITAL ASIGNADO (USD)</span>
        <div className="flex flex-wrap gap-2">
          {QUICK_FUNDS.map(f => (
            <button key={f} onClick={() => setFleet({...fleet, activeCapital: f})}
              className={`px-3 py-1 text-xs font-mono rounded-lg border transition-all ${
                fleet.activeCapital === f ? 'bg-[#32D74B]/20 border-[#32D74B] text-[#32D74B]' : 'border-[#2C2C2E] text-gray-400 hover:border-[#32D74B]'
              }`}>
              ${f >= 1000000 ? `${f/1000000}M` : f >= 1000 ? `${f/1000}K` : f}
            </button>
          ))}
        </div>
      </div>
      <div className="mb-4">
        <span className="text-xs text-[#8E8E93] block mb-2">TARGET ASSETS</span>
        <div className="flex flex-wrap gap-2">
          {ASSETS.map(a => (
            <button key={a} onClick={() => toggleAsset(a)}
              className={`px-3 py-1 text-xs font-mono rounded-lg border transition-all ${
                fleet.activeSymbols.includes(a) ? 'bg-[#0A84FF]/20 border-[#0A84FF] text-[#0A84FF]' : 'border-[#2C2C2E] text-gray-400 hover:border-[#0A84FF]'
              }`}>
              {a.replace('USDT','')}
            </button>
          ))}
        </div>
      </div>
      <div className="flex gap-3 mb-4">
        <button onClick={simulate} disabled={isSimulating} className="flex-1 bg-[#2C2C2E] text-white py-3 rounded-xl font-bold text-xs hover:bg-[#3A3A3C] disabled:opacity-50">
          {isSimulating ? 'SIMULANDO...' : '🔮 SIMULAR'}
        </button>
        <button onClick={deploy} disabled={isDeploying} className="flex-1 bg-[#FF453A] text-white py-3 rounded-xl font-bold text-xs hover:bg-[#FF3B30] disabled:opacity-50">
          {isDeploying ? 'DEPLOYING...' : '🚀 DEPLOY'}
        </button>
      </div>
      {simResult && (
        <div className="bg-black/40 p-3 rounded-xl text-xs font-mono">
          <p>Expected 30D Return: <span className="text-[#32D74B]">+${simResult.expectedReturn}</span></p>
          <p>Est. Max Drawdown: <span className="text-[#FF453A]">-${simResult.maxDrawdown}</span></p>
          <p>Risk Profile: <span className="text-[#FFD60A]">{simResult.riskLevel}</span></p>
        </div>
      )}
    </>
  );

  const renderHistoryTab = () => (
    <div className="space-y-2 max-h-80 overflow-y-auto">
      {history.length === 0 ? <p className="text-gray-500 text-center py-4">Sin historial</p> : (
        history.map((h, i) => (
          <div key={h.id} className="bg-black/30 p-3 rounded-xl text-xs">
            <div className="flex justify-between items-center">
              <span className={`font-bold ${h.mode === 'Aggressive' ? 'text-[#FF453A]' : h.mode === 'Conservative' ? 'text-[#0A84FF]' : 'text-[#FFD60A]'}`}>{h.mode}</span>
              <span className="text-gray-500">{new Date(h.timestamp).toLocaleString()}</span>
            </div>
            <div className="flex justify-between mt-1">
              <span className="text-[#32D74B]">${h.activeCapital.toLocaleString()}</span>
              <span className="text-[#0A84FF]">{h.activeSymbols.join(', ')}</span>
            </div>
          </div>
        ))
      )}
    </div>
  );

  const renderProfilesTab = () => (
    <div className="space-y-3">
      <div className="flex gap-2">
        <input type="text" value={newProfileName} onChange={(e) => setNewProfileName(e.target.value)}
          placeholder="Nombre del perfil..." className="flex-1 bg-black/50 border border-[#2C2C2E] rounded-lg px-3 py-2 text-xs text-white" />
        <button onClick={saveProfile} disabled={isSavingProfile} className="bg-[#0A84FF] px-3 rounded-lg text-white">
          <Save className="w-4 h-4" />
        </button>
      </div>
      <div className="flex gap-2 mb-3">
        <button onClick={exportProfiles} className="flex-1 bg-[#2C2C2E] text-white py-2 rounded-lg text-xs flex items-center justify-center gap-2">
          <Download className="w-3 h-3" /> Exportar
        </button>
        <button onClick={() => setShowImport(!showImport)} className="flex-1 bg-[#2C2C2E] text-white py-2 rounded-lg text-xs flex items-center justify-center gap-2">
          <Upload className="w-3 h-3" /> Importar
        </button>
      </div>
      {showImport && (
        <div className="bg-black/30 p-3 rounded-xl">
          <textarea value={importText} onChange={(e) => setImportText(e.target.value)}
            placeholder='{"profiles": {"Mi Perfil": {...}}}'
            className="w-full bg-black/50 border border-[#2C2C2E] rounded-lg px-3 py-2 text-xs text-white h-24" />
          <button onClick={handleImport} className="mt-2 w-full bg-[#32D74B] text-black py-2 rounded-lg text-xs font-bold">
            Importar Perfiles
          </button>
        </div>
      )}
      <div className="grid grid-cols-1 gap-2 max-h-48 overflow-y-auto">
        {Object.entries(profiles).map(([name, profile]) => (
          <div key={name} className="bg-black/30 p-3 rounded-xl">
            {editingProfile === name ? (
              <div className="space-y-2">
                <div className="flex gap-1">
                  {AVAILABLE_MODES.map(m => (
                    <button key={m} onClick={() => setEditProfileData({...editProfileData, mode: m})}
                      className={`flex-1 py-1 text-xs rounded ${editProfileData.mode === m ? 'bg-[#FFD60A] text-black' : 'bg-[#2C2C2E] text-gray-400'}`}>
                      {m.charAt(0)}
                    </button>
                  ))}
                </div>
                <div className="flex gap-1">
                  {[100, 1000, 10000, 100000].map(f => (
                    <button key={f} onClick={() => setEditProfileData({...editProfileData, activeCapital: f})}
                      className={`flex-1 py-1 text-xs rounded ${editProfileData.activeCapital === f ? 'bg-[#32D74B]/20 text-[#32D74B]' : 'bg-[#2C2C2E] text-gray-400'}`}>
                      ${f >= 1000 ? `${f/1000}K` : f}
                    </button>
                  ))}
                </div>
                <div className="flex gap-1">
                  <button onClick={saveEditProfile} className="flex-1 bg-[#32D74B] text-black py-1 rounded text-xs">💾</button>
                  <button onClick={() => setEditingProfile(null)} className="flex-1 bg-[#FF453A] text-white py-1 rounded text-xs">✕</button>
                </div>
              </div>
            ) : (
              <div className="flex justify-between items-center">
                <div>
                  <p className="text-white text-xs font-bold">{name}</p>
                  <p className="text-gray-500 text-xs">${profile.activeCapital.toLocaleString()} • {profile.mode}</p>
                </div>
                <div className="flex gap-1">
                  <button onClick={() => startEditProfile(name, profile)} className="p-2 bg-[#FFD60A]/20 rounded-lg text-[#FFD60A]"><Save className="w-3 h-3" /></button>
                  <button onClick={() => applyProfile(name)} className="p-2 bg-[#32D74B]/20 rounded-lg text-[#32D74B]"><RefreshCw className="w-3 h-3" /></button>
                  <button onClick={() => deleteProfile(name)} className="p-2 bg-[#FF453A]/20 rounded-lg text-[#FF453A]"><Trash2 className="w-3 h-3" /></button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );

  const renderMetricsTab = () => (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        {['Conservative', 'Balanced', 'Aggressive'].map(mode => {
          const stats = metrics?.modeStats?.[mode] || { trades: 0, pnl: 0 };
          const winRate = metrics?.winRates?.[mode] || '0';
          return (
            <div key={mode} className={`p-3 rounded-xl text-center ${fleet.mode === mode ? 'border-2 border-[#FFD60A]' : 'bg-black/30'}`}>
              <p className="text-[#8E8E93] text-xs">{mode}</p>
              <p className="text-white font-bold text-lg">{stats.trades}</p>
              <p className={`text-xs ${Number(stats.pnl) >= 0 ? 'text-[#32D74B]' : 'text-[#FF453A]'}`}>
                {Number(stats.pnl) >= 0 ? '+' : ''}{Number(stats.pnl).toFixed(4)}
              </p>
              <p className="text-[#0A84FF] text-xs">{winRate}% WR</p>
            </div>
          );
        })}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="bg-black/30 p-3 rounded-xl text-center">
          <p className="text-[#8E8E93] text-xs">Cambios Config</p>
          <p className="text-white font-bold">{metrics?.totalChanges || 0}</p>
        </div>
        <div className="bg-black/30 p-3 rounded-xl text-center">
          <p className="text-[#8E8E93] text-xs">Posiciones Activas</p>
          <p className="text-white font-bold">{metrics?.activePositions || 0}</p>
        </div>
      </div>
      <div className="bg-black/30 p-3 rounded-xl">
        <p className="text-[#8E8E93] text-xs mb-2">Balance Actual</p>
        <p className="text-[#32D74B] text-xl font-bold">${(metrics?.balance || 0).toFixed(2)}</p>
      </div>
    </div>
  );

  const renderAnalyzeTab = () => {
    const modeData = metrics?.modeStats || {};
    const maxPnl = Math.max(...Object.values(modeData).map(m => Math.abs(m.pnl || 0)), 1);
    return (
      <div className="space-y-4">
        <div className="bg-black/30 p-4 rounded-xl">
          <p className="text-[#8E8E93] text-xs mb-3">DISTRIBUCIÓN DE PnL POR MODO</p>
          {Object.entries(modeData).map(([mode, data]) => {
            const width = Math.max(5, (Math.abs(data.pnl || 0) / maxPnl) * 100);
            const color = mode === 'Aggressive' ? '#FF453A' : mode === 'Conservative' ? '#0A84FF' : '#FFD60A';
            return (
              <div key={mode} className="mb-2">
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-white">{mode}</span>
                  <span className={Number(data.pnl) >= 0 ? 'text-[#32D74B]' : 'text-[#FF453A]'}>
                    {Number(data.pnl) >= 0 ? '+' : ''}{Number(data.pnl).toFixed(4)}
                  </span>
                </div>
                <div className="h-2 bg-[#2C2C2E] rounded-full overflow-hidden">
                  <div className="h-full rounded-full transition-all" style={{ width: `${width}%`, backgroundColor: color }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderBacktestTab = () => (
    <div className="space-y-4">
      <div className="flex gap-2">
        <button onClick={() => runBacktest(7)} disabled={backtestLoading} className="flex-1 bg-[#2C2C2E] text-white py-2 rounded-lg text-xs">
          7 Días
        </button>
        <button onClick={() => runBacktest(30)} disabled={backtestLoading} className="flex-1 bg-[#2C2C2E] text-white py-2 rounded-lg text-xs">
          30 Días
        </button>
        <button onClick={() => runBacktest(90)} disabled={backtestLoading} className="flex-1 bg-[#2C2C2E] text-white py-2 rounded-lg text-xs">
          90 Días
        </button>
      </div>
      <div className="flex gap-2">
        {AVAILABLE_MODES.map(m => (
          <button key={m} onClick={() => runBacktest(30, m)} disabled={backtestLoading}
            className="flex-1 bg-[#2C2C2E] text-white py-2 rounded-lg text-xs">
            {m}
          </button>
        ))}
      </div>
      {backtestLoading ? (
        <div className="text-center py-4 text-gray-500">Ejecutando backtest...</div>
      ) : backtestResult ? (
        <div className="space-y-2">
          <div className="bg-black/30 p-3 rounded-xl">
            <p className="text-[#8E8E93] text-xs">Período</p>
            <p className="text-white font-bold">{backtestResult.period} • {backtestResult.mode}</p>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className="bg-black/30 p-3 rounded-xl text-center">
              <p className="text-[#8E8E93] text-xs">Trades</p>
              <p className="text-white font-bold">{backtestResult.totalTrades}</p>
            </div>
            <div className="bg-black/30 p-3 rounded-xl text-center">
              <p className="text-[#8E8E93] text-xs">Win Rate</p>
              <p className="text-white font-bold">{backtestResult.winRate}%</p>
            </div>
            <div className="bg-black/30 p-3 rounded-xl text-center">
              <p className="text-[#8E8E93] text-xs">Profit Factor</p>
              <p className="text-white font-bold">{backtestResult.profitFactor}</p>
            </div>
          </div>
          <div className="bg-black/30 p-3 rounded-xl">
            <p className="text-[#8E8E93] text-xs">PnL Total</p>
            <p className={`text-xl font-bold ${Number(backtestResult.totalPnl) >= 0 ? 'text-[#32D74B]' : 'text-[#FF453A]'}`}>
              {Number(backtestResult.totalPnl) >= 0 ? '+' : ''}{backtestResult.totalPnl}
            </p>
          </div>
        </div>
      ) : (
        <div className="text-center py-4 text-gray-500">Selecciona período y modo para ejecutar backtest</div>
      )}
    </div>
  );

  const renderVoiceTab = () => (
    <div className="space-y-4">
      <div className="bg-black/30 p-3 rounded-xl">
        <p className="text-[#8E8E93] text-xs mb-2">🎤 Comando de Voz</p>
        <div className="flex gap-2">
          <input type="text" value={commandText} onChange={(e) => setCommandText(e.target.value)}
            placeholder='Ej: "modo agresivo", "aplica perfil night"'
            className="flex-1 bg-black/50 border border-[#2C2C2E] rounded-lg px-3 py-2 text-xs text-white"
            onKeyDown={(e) => e.key === 'Enter' && executeVoiceCommand()} />
          <button onClick={executeVoiceCommand} className="bg-[#0A84FF] px-3 rounded-lg text-white">
            <Mic className="w-4 h-4" />
          </button>
        </div>
        {commandResult && (
          <div className={`mt-2 p-2 rounded-lg text-xs ${commandResult.includes('✅') ? 'bg-[#32D74B]/20 text-[#32D74B]' : 'bg-[#FF453A]/20 text-[#FF453A]'}`}>
            {commandResult}
          </div>
        )}
      </div>
      <div className="bg-black/30 p-3 rounded-xl">
        <p className="text-[#8E8E93] text-xs mb-2">📋 Comandos Disponibles</p>
        <div className="space-y-1 max-h-48 overflow-y-auto">
          {commandHistory.map((cmd, i) => (
            <div key={i} className="flex justify-between text-xs p-2 bg-black/20 rounded">
              <span className="text-white">"{cmd.command}"</span>
              <span className="text-gray-500">{cmd.description}</span>
            </div>
          ))}
        </div>
      </div>
      {marketAlert?.volatilityHigh && (
        <div className="bg-[#FF453A]/20 border border-[#FF453A]/50 p-3 rounded-xl">
          <div className="flex items-center gap-2 text-[#FF453A] text-xs font-bold">
            <AlertTriangle className="w-4 h-4" /> ALERTA DE VOLATILIDAD
          </div>
          <p className="text-white text-xs mt-1">Modo recomendado: {marketAlert.recommendedMode}</p>
        </div>
      )}
    </div>
  );

  const renderAlertsTab = () => (
    <div className="space-y-4">
      <div className={`p-4 rounded-xl ${marketAlert?.volatilityHigh ? 'bg-[#FF453A]/20 border border-[#FF453A]/50' : 'bg-black/30'}`}>
        <div className="flex items-center gap-2 mb-2">
          {marketAlert?.volatilityHigh ? (
            <AlertTriangle className="w-5 h-5 text-[#FF453A]" />
          ) : (
            <Bell className="w-5 h-5 text-[#32D74B]" />
          )}
          <span className={`text-xs font-bold ${marketAlert?.volatilityHigh ? 'text-[#FF453A]' : 'text-[#32D74B]'}`}>
            {marketAlert?.volatilityHigh ? 'VOLATILIDAD ALTA' : 'MERCADO ESTABLE'}
          </span>
        </div>
        <p className="text-white text-xs">
          {marketAlert?.volatilityHigh 
            ? 'Se recomienda cambiar a modo CONSERVATIVE debido a alta volatilidad del mercado.'
            : 'El mercado está estable. Cualquier modo es seguro.'}
        </p>
        {marketAlert?.recommendedMode && marketAlert.recommendedMode !== fleet.mode && (
          <button onClick={() => setFleet({...fleet, mode: marketAlert.recommendedMode})}
            className="mt-3 w-full bg-[#FFD60A] text-black py-2 rounded-lg text-xs font-bold">
            Cambiar a {marketAlert.recommendedMode}
          </button>
        )}
      </div>
      <div className="bg-black/30 p-3 rounded-xl">
        <p className="text-[#8E8E93] text-xs mb-2">📊 Estado Actual</p>
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div><span className="text-gray-500">Modo:</span> <span className="text-white">{fleet.mode}</span></div>
          <div><span className="text-gray-500">Capital:</span> <span className="text-white">${fleet.activeCapital.toLocaleString()}</span></div>
          <div><span className="text-gray-500">Activos:</span> <span className="text-white">{fleet.activeSymbols.length}</span></div>
          <div><span className="text-gray-500">Status:</span> <span className={fleet.isRunning ? 'text-[#32D74B]' : 'text-[#FF453A]'}>{fleet.isRunning ? 'ACTIVO' : 'DETENIDO'}</span></div>
        </div>
      </div>
    </div>
  );

  const renderTab = () => {
    switch (activeTab) {
      case 'control': return renderControlTab();
      case 'history': return renderHistoryTab();
      case 'profiles': return renderProfilesTab();
      case 'metrics': return renderMetricsTab();
      case 'analyze': return renderAnalyzeTab();
      case 'backtest': return renderBacktestTab();
      case 'voice': return renderVoiceTab();
      case 'alerts': return renderAlertsTab();
      default: return null;
    }
  };

  return (
    <div className="bg-[#1C1C1E] border border-[#2C2C2E] rounded-3xl p-6 shadow-2xl">
      <div className="flex justify-between items-center mb-4">
        <h3 className="text-sm font-bold text-white">🎛️ FLEET COMMAND V89.1</h3>
        <div className="flex gap-1">
          {[
            { id: 'control', icon: Activity },
            { id: 'history', icon: History },
            { id: 'profiles', icon: Save },
            { id: 'metrics', icon: BarChart3 },
            { id: 'analyze', icon: PieChart },
            { id: 'backtest', icon: LineChart },
            { id: 'voice', icon: Mic },
            { id: 'alerts', icon: Bell }
          ].map(tab => (
            <button key={tab.id} onClick={() => setActiveTab(tab.id as any)}
              className={`p-2 rounded-lg ${activeTab === tab.id ? 'bg-[#FFD60A]/20 text-[#FFD60A]' : 'text-gray-500 hover:text-white'}`}>
              <tab.icon className="w-4 h-4" />
            </button>
          ))}
        </div>
      </div>
      {renderTab()}
    </div>
  );
}
