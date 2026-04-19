import React, { useState, useEffect } from 'react';
import { RefreshCw, Target, TrendingUp, TrendingDown, Clock, Activity, BarChart3, Zap, Shield, Ghost, Radio, Play, Pause, Volume2, Download, Settings, Bell, User, Search, Filter, ArrowUpRight, ArrowDownRight, Wallet, Coins, LineChart as LineChartIcon, Brain, Cpu, Gauge, Eye, Zap as ZapFast, AlertTriangle, CheckCircle, XCircle, Info, ChevronRight, Terminal, Database, Globe, Signal, Flame, Hexagon, TrendingDown as TrendingDownIcon, Layers, Maximize2, Minimize2, Layers as LayersIcon, EyeOff, Mic, MicOff, VolumeX, Volume1, Wifi, WifiOff, ZapOff, Search as SearchIcon, Hash, Star, CircleDollarSign, PieChart, BarChart2, ArrowRight, ArrowLeft, Timer, Calendar, Clock3, Activity as ActivityIcon, Hexagon as HexagonIcon, Crosshair, Grid3X3, MoreHorizontal, MoreVertical, ChevronDown, ChevronUp, Package, Box, Trello, Kanban, List, ListOrdered, Table, LayoutGrid, AppWindow, Monitor, Smartphone, Tablet, Maximize, Minimize, X, ZoomIn, ZoomOut, RotateCcw, RotateCw, Move, MousePointer, Hand, Edit3, Edit2, Trash2, Save, Folder, FolderPlus, File, FilePlus, FileText, Image, Video, Music, Mic as MicIcon, MicOff as MicOffIcon, Headphones, Speaker, Volume, VolumeX as VolumeXIcon } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, ComposedChart, Area, ReferenceDot, AreaChart, BarChart, Bar, Cell, PieChart as RechartsPieChart, Pie, Legend, Radar, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis } from 'recharts';

const ASSETS = ['BTC', 'ETH', 'SOL', 'AVAX', 'LINK', 'NEAR', 'WIF', 'DOGE', 'ADA', 'XRP', 'DOT', 'MATIC', 'ATOM', 'UNI', 'LTC'];

const mockChartData = [
  { time: '00:00', price: 0 },
  { time: '04:00', price: 0.8 },
  { time: '08:00', price: 1.2 },
  { time: '12:00', price: 0.5 },
  { time: '16:00', price: 2.1 },
  { time: '20:00', price: 1.8 },
  { time: '24:00', price: 3.2 },
];

const ghostData = [
  { ticker: 'SOL', pnl: '+12.4%', status: 'PERDIDO', reason: 'RiskManager: Sin Cupo', time: '2h ago', impact: 'CRÍTICO', severity: 'high', type: 'CAP_EXCEEDED', possibleWin: '$1,240' },
  { ticker: 'ETH', pnl: '+8.2%', status: 'PERDIDO', reason: 'Liquidez insuficiente', time: '4h ago', impact: 'MEDIO', severity: 'medium', type: 'LIQUIDITY', possibleWin: '$820' },
  { ticker: 'BTC', pnl: '+5.1%', status: 'PERDIDO', reason: 'Slippage exceed', time: '6h ago', impact: 'BAJO', severity: 'low', type: 'SLIPPAGE', possibleWin: '$510' },
  { ticker: 'ADA', pnl: '+15.3%', status: 'PERDIDO', reason: 'Spread demasiado alto', time: '8h ago', impact: 'ALTO', severity: 'high', type: 'SPREAD', possibleWin: '$1,530' },
  { ticker: 'XRP', pnl: '+6.8%', status: 'PERDIDO', reason: 'Orden límite no tocada', time: '12h ago', impact: 'BAJO', severity: 'low', type: 'LIMIT_NOT_HIT', possibleWin: '$680' },
];

const radarData = [
  { ticker: 'SOL', target: 86.50, confidence: 92, signal: 'LONG', reason: 'RSI diverge + volumen', timeframe: '2-4h', rsi: 32, volume: 2.4, trend: 'bullish', support: 82.50, resistance: 88.00, volumeProfile: 'accumulation', orderFlow: 'buying', sma20: 84.2, sma50: 81.5, ema12: 85.1, ema26: 83.8, atr: 3.2, volatility: 'baja', momentum: 'fuerte', marketStructure: 'bullish', fibLevel: '61.8%' },
  { ticker: 'ETH', target: 2250, confidence: 87, signal: 'LONG', reason: 'Breakout resistencia', timeframe: '6-12h', rsi: 45, volume: 1.8, trend: 'bullish', support: 2150, resistance: 2280, volumeProfile: 'neutral', orderFlow: 'balanced', sma20: 2200, sma50: 2150, ema12: 2220, ema26: 2180, atr: 45, volatility: 'media', momentum: 'moderado', marketStructure: 'breaking', fibLevel: '78.6%' },
  { ticker: 'AVAX', target: 9.80, confidence: 78, signal: 'SHORT', reason: 'Double top forming', timeframe: '24h', rsi: 72, volume: 1.2, trend: 'bearish', support: 9.20, resistance: 10.50, volumeProfile: 'distribution', orderFlow: 'selling', sma20: 10.2, sma50: 10.8, ema12: 9.95, ema26: 10.1, atr: 0.45, volatility: 'alta', momentum: 'debil', marketStructure: 'bearish', fibLevel: '38.2%' },
  { ticker: 'BTC', target: 67200, confidence: 85, signal: 'SHORT', reason: 'Sobrecompra RSI 70+', timeframe: '6-8h', rsi: 72, volume: 1.1, trend: 'neutral', support: 64000, resistance: 67500, volumeProfile: 'neutral', orderFlow: 'selling', sma20: 66500, sma50: 65800, ema12: 67200, ema26: 66500, atr: 1200, volatility: 'media', momentum: 'débil', marketStructure: 'consolidating', fibLevel: '50%' },
  { ticker: 'ADA', target: 0.58, confidence: 83, signal: 'LONG', reason: 'Soporte horizontal confirmado', timeframe: '4-8h', rsi: 38, volume: 1.6, trend: 'bullish', support: 0.52, resistance: 0.60, volumeProfile: 'accumulation', orderFlow: 'buying', sma20: 0.55, sma50: 0.53, ema12: 0.56, ema26: 0.54, atr: 0.02, volatility: 'baja', momentum: 'fuerte', marketStructure: 'bullish', fibLevel: '61.8%' },
  { ticker: 'DOT', target: 7.80, confidence: 76, signal: 'LONG', reason: 'Reversal desde soporte', timeframe: '12-24h', rsi: 42, volume: 1.3, trend: 'bullish', support: 7.20, resistance: 8.00, volumeProfile: 'neutral', orderFlow: 'buying', sma20: 7.50, sma50: 7.30, ema12: 7.60, ema26: 7.45, atr: 0.25, volatility: 'media', momentum: 'moderado', marketStructure: 'reversing', fibLevel: '50%' },
  { ticker: 'LINK', target: 15.20, confidence: 81, signal: 'LONG', reason: 'Breakout de bandera', timeframe: '8-12h', rsi: 48, volume: 1.9, trend: 'bullish', support: 14.50, resistance: 15.80, volumeProfile: 'accumulation', orderFlow: 'buying', sma20: 14.80, sma50: 14.20, ema12: 15.00, ema26: 14.60, atr: 0.60, volatility: 'media', momentum: 'fuerte', marketStructure: 'breaking', fibLevel: '61.8%' },
  { ticker: 'NEAR', target: 5.20, confidence: 79, signal: 'SHORT', reason: 'Distribución institucional', timeframe: '24h', rsi: 65, volume: 0.9, trend: 'bearish', support: 4.80, resistance: 5.50, volumeProfile: 'distribution', orderFlow: 'selling', sma20: 5.30, sma50: 5.50, ema12: 5.25, ema26: 5.35, atr: 0.20, volatility: 'alta', momentum: 'debil', marketStructure: 'bearish', fibLevel: '78.6%' },
];

const predictions = [
  { ticker: 'SOL/USDT', direction: 'LONG', price: 86.50, confidence: 92, time: '2-4h', reason: 'Ruptura EMA 20 + Volumen', aiReasoning: 'RSI en sobreventa (32), divergencia bullish en 4H. Volumen 2.4x media móvil. Soporte en $82.50 confirmado por múltiples ondas. Orden flow mostrando buying pressure. Struktur mercado bullish con break acima de $85.', risk: 'BAJO', potential: '+15%', indicators: ['RSI 32', 'EMA 20↑', 'VOL 2.4x', 'MACD cross', 'OBV +'], timeframe: '4H', sentiment: 'bullish', entryZone: '84.50-86.00', stopLoss: 82.00, riskReward: '1:4.5', aiModel: 'LSTM-4H-BTC-CORRELATION' },
  { ticker: 'BTC/USDT', direction: 'SHORT', price: 67200, confidence: 85, time: '6-8h', reason: 'Sobrecompra RSI 70+', aiReasoning: 'RSI sobrecompra extrema (72). Precio en resistencia histórica $67,500. Formación de doble techo en gráfico 4H. Pullback esperado. Whale activity mostrando distribución.', risk: 'MEDIO', potential: '+8%', indicators: ['RSI 72', 'RES 67500', 'Dbl Top', 'MACD div', 'VOL -'], timeframe: '4H', sentiment: 'bearish', entryZone: '67000-67500', stopLoss: 68200, riskReward: '1:2.8', aiModel: 'TRANSFORMER-4H-SENTIMENT' },
  { ticker: 'ETH/USDT', direction: 'LONG', price: 2250, confidence: 87, time: '12-18h', reason: 'Soporte fuerte $2150', aiReasoning: 'Zona de demanda validada 3 veces ($2,150). Ascenso de volumen institucional. ETHBTC mostrando fuerza relativa. On-chain metrics positivos con reducción de exchange reserves.', risk: 'BAJO', potential: '+12%', indicators: ['Sup 2150', 'VOL inst', 'ETHBTC ↑', 'On-chain +', 'CVD +'], timeframe: '1D', sentiment: 'bullish', entryZone: '2180-2220', stopLoss: 2120, riskReward: '1:3.2', aiModel: 'ON-CHAIN-AGGREGATOR' },
  { ticker: 'AVAX/USDT', direction: 'SHORT', price: 9.80, confidence: 78, time: '24h', reason: 'Patrón reversal', aiReasoning: 'Double top confirmado en $10.50. RSI divergencia negativa. Soporte roto en $9.20. Próximo soporte $8.50. Volume profile mostrando distribution. Selling pressure incrementando.', risk: 'ALTO', potential: '+18%', indicators: ['Dbl Top', 'RSI div', 'Sup broken', 'Vol -', 'OBV -'], timeframe: '1D', sentiment: 'bearish', entryZone: '9.90-10.20', stopLoss: 10.60, riskReward: '1:2.5', aiModel: 'PATTERN-RECOGNITION-V2' },
  { ticker: 'ADA/USDT', direction: 'LONG', price: 0.58, confidence: 83, time: '4-8h', reason: 'Soporte horizontal confirmado', aiReasoning: 'Soporte en $0.52 validado 4 veces. RSI saliendo de sobreventa. Breakout de bandera bullish. Target mínimo $0.60. Risk/Reward favorable 1:3.5.', risk: 'BAJO', potential: '+14%', indicators: ['Sup horiz', 'RSI 38', 'Flag break', 'VOL +', 'SMA 20↑'], timeframe: '1H', sentiment: 'bullish', entryZone: '0.54-0.56', stopLoss: 0.50, riskReward: '1:3.5', aiModel: 'MOMENTUM-1H-ALTCOINS' },
  { ticker: 'LINK/USDT', direction: 'LONG', price: 15.20, confidence: 81, time: '8-12h', reason: 'Breakout de bandera', aiReasoning: 'Bandera bullish formándose. Volume accumulating. Breakout probable hacia $15.80. RSI saludable en 48. Next resistance $16.50.', risk: 'MEDIO', potential: '+11%', indicators: ['Flag', 'VOL +', 'RSI 48', 'Breakout', 'SMA cross'], timeframe: '2H', sentiment: 'bullish', entryZone: '14.70-15.00', stopLoss: 14.20, riskReward: '1:3.0', aiModel: 'BREAKOUT-DETECTOR' },
  { ticker: 'DOT/USDT', direction: 'LONG', price: 7.80, confidence: 76, time: '12-24h', reason: 'Reversal desde soporte', aiReasoning: 'Soporte crítico en $7.20. Rebote的手法 con higher lows. RSI recuperándose. Target: $7.80-8.00 zone.', risk: 'MEDIO', potential: '+9%', indicators: ['Sup 7.20', 'HL form', 'RSI rec', 'VOL +', 'Trend +'], timeframe: '4H', sentiment: 'bullish', entryZone: '7.30-7.50', stopLoss: 7.00, riskReward: '1:2.8', aiModel: 'REVERSAL-SCANNER' },
  { ticker: 'NEAR/USDT', direction: 'SHORT', price: 5.20, confidence: 79, time: '24h', reason: 'Distribución institucional', aiReasoning: 'Distribution clara con lower highs. Selling pressure desde institucionales. RSI en sobrecompra 65. Next support $4.80.', risk: 'MEDIO', potential: '+13%', indicators: ['Dist', 'LH form', 'RSI 65', 'VOL -', 'Whales -'], timeframe: '1D', sentiment: 'bearish', entryZone: '5.30-5.45', stopLoss: 5.60, riskReward: '1:2.4', aiModel: 'INSTITUTIONAL-FLOW' },
];

const technicalIndicators = [
  { name: 'RSI 14', value: '32', status: 'oversold', color: 'green', desc: 'Sobreventa extrema' },
  { name: 'RSI 28', value: '38', status: 'neutral', color: 'yellow', desc: 'Zona neutra' },
  { name: 'EMA 9', value: '↑', status: 'bullish', color: 'green', desc: 'Tendencia alcista' },
  { name: 'EMA 20', value: '↑', status: 'bullish', color: 'green', desc: 'Media móvil alza' },
  { name: 'EMA 50', value: '↓', status: 'bearish', color: 'red', desc: 'Resistencia dinámica' },
  { name: 'EMA 200', value: '↓', status: 'bearish', color: 'red', desc: 'Tendencia utama' },
  { name: 'MACD', value: '▲', status: 'bullish', color: 'green', desc: 'Cross positivo' },
  { name: 'MACD Signal', value: '▲', status: 'bullish', color: 'green', desc: 'Señal positiva' },
  { name: 'BB Upper', value: '89.2', status: 'resistance', color: 'red', desc: 'Banda superior' },
  { name: 'BB Middle', value: '85.4', status: 'neutral', color: 'zinc', desc: 'Banda media' },
  { name: 'BB Lower', value: '81.5', status: 'support', color: 'green', desc: 'Banda inferior' },
  { name: 'Volume', value: '2.4x', status: 'high', color: 'cyan', desc: 'Volumen alto' },
  { name: 'ATR', value: '3.2', status: 'normal', color: 'zinc', desc: 'Volatilidad normal' },
  { name: 'ADX', value: '28', status: 'strong', color: 'green', desc: 'Fuerza tendencia' },
  { name: 'CCI', value: '-85', status: 'oversold', color: 'green', desc: 'Sobreventa' },
  { name: 'STOCH %K', value: '18', status: 'oversold', color: 'green', desc: 'Sobreventa' },
  { name: 'STOCH %D', value: '22', status: 'oversold', color: 'green', desc: 'Sobreventa' },
  { name: 'WILLR', value: '-85', status: 'oversold', color: 'green', desc: 'Williams %R' },
  { name: 'CMF', value: '+0.15', status: 'bullish', color: 'green', desc: 'Flujo dinero +' },
  { name: 'OBV', value: '↑', status: 'bullish', color: 'green', desc: 'Balance volumen +' },
];

const marketOverview = [
  { name: 'BTC', price: '67,245', change: '+2.3%', signal: 'neutral', dominance: 52.4 },
  { name: 'ETH', price: '2,245', change: '+1.8%', signal: 'bullish', dominance: 18.2 },
  { name: 'SOL', price: '86.50', change: '+4.2%', signal: 'bullish', dominance: 5.1 },
  { name: 'Total', volume: '$42.8B', fearGreed: 65, funding: '0.01%', openInterest: '$18.2B' },
];

const signalDistribution = [
  { name: 'Strong LONG', value: 35, color: '#00d4aa' },
  { name: 'Moderate LONG', value: 20, color: '#00d4aa80' },
  { name: 'Neutral', value: 15, color: '#666' },
  { name: 'Moderate SHORT', value: 18, color: '#ef444480' },
  { name: 'Strong SHORT', value: 12, color: '#ef4444' },
];

export const OmniAuditView: React.FC = () => {
  const [activeAsset, setActiveAsset] = useState('BTC');
  const [loading, setLoading] = useState(false);
  const [chartData] = useState(mockChartData);
  const [selectedPrediction, setSelectedPrediction] = useState<number | null>(null);
  const [showAllPredictions, setShowAllPredictions] = useState(false);
  const [showAllGhost, setShowAllGhost] = useState(false);
  const [activeTab, setActiveTab] = useState<'predictions' | 'radar' | 'indicators'>('predictions');
  const [timeframeFilter, setTimeframeFilter] = useState('ALL');

  const handleRefresh = () => {
    setLoading(true);
    setTimeout(() => setLoading(false), 1500);
  };

  const formatPrice = (value: number) => `$${value.toFixed(2)}`;

  const getConfidenceColor = (confidence: number) => {
    if (confidence >= 85) return 'text-green-400';
    if (confidence >= 70) return 'text-yellow-400';
    return 'text-orange-400';
  };

  const getRiskBadge = (risk: string) => {
    switch(risk) {
      case 'BAJO': return 'bg-green-500/20 text-green-400 border-green-500/30';
      case 'MEDIO': return 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30';
      case 'ALTO': return 'bg-red-500/20 text-red-400 border-red-500/30';
      default: return 'bg-zinc-500/20 text-zinc-400 border-zinc-500/30';
    }
  };

  const getSignalBadge = (signal: string) => {
    return signal === 'LONG' 
      ? 'bg-green-500/10 text-green-400 border-green-500/20' 
      : 'bg-red-500/10 text-red-400 border-red-500/20';
  };

  const getSeverityColor = (severity: string) => {
    switch(severity) {
      case 'high': return 'text-red-400';
      case 'medium': return 'text-yellow-400';
      case 'low': return 'text-zinc-400';
      default: return 'text-zinc-400';
    }
  };

  const getIndicatorStatus = (status: string) => {
    switch(status) {
      case 'bullish':
      case 'oversold':
      case 'high':
      case 'strong':
      case 'support':
        return 'text-green-400';
      case 'bearish':
      case 'overbought':
      case 'resistance':
        return 'text-red-400';
      default:
        return 'text-zinc-400';
    }
  };

  const filteredPredictions = timeframeFilter === 'ALL' 
    ? predictions 
    : predictions.filter(p => p.timeframe === timeframeFilter);

  const displayedPredictions = showAllPredictions ? filteredPredictions : filteredPredictions.slice(0, 4);
  const displayedGhost = showAllGhost ? ghostData : ghostData.slice(0, 3);

  return (
    <div className="min-h-screen bg-[#030305] text-white p-4 md:p-6 overflow-x-hidden">
      {/* === TOP BAR === */}
      <div className="flex items-center justify-between mb-6 pb-4 border-b border-white/5">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[#00d4aa] to-[#00896b] flex items-center justify-center shadow-lg shadow-[#00d4aa]/20">
            <Activity className="w-6 h-6 text-black" />
          </div>
          <div>
            <h1 className="text-xl font-bold flex items-center gap-2">
              <span className="text-zinc-400">OMNI</span>
              <span className="text-[#00d4aa]">AUDIT</span>
              <span className="text-[10px] bg-[#00d4aa]/10 text-[#00d4aa] px-2 py-0.5 rounded-full font-mono">V275.0</span>
            </h1>
            <p className="text-[10px] text-zinc-500 font-mono tracking-wider">CRYSTAL BOX • AUDITORÍA PREDICTIVA MULTI-ACTIVO</p>
          </div>
        </div>
        
        <div className="flex items-center gap-3">
          <button 
            onClick={handleRefresh}
            disabled={loading}
            className="flex items-center gap-2 px-4 py-2 bg-[#111] hover:bg-[#1a1a1a] rounded-lg border border-white/10 transition-all hover:border-[#00d4aa]/30"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-[#00d4aa]' : 'text-zinc-400'}`} />
            <span className="text-xs text-zinc-300 font-medium">{loading ? 'Sincronizando...' : 'Actualizar'}</span>
          </button>
          <div className="w-8 h-8 rounded-lg bg-[#111] border border-white/10 flex items-center justify-center cursor-pointer hover:border-[#00d4aa]/30 transition-all">
            <Settings className="w-4 h-4 text-zinc-400" />
          </div>
          <div className="w-8 h-8 rounded-lg bg-[#111] border border-white/10 flex items-center justify-center relative cursor-pointer hover:border-yellow-500/30 transition-all">
            <Bell className="w-4 h-4 text-zinc-400" />
            <span className="absolute -top-1 -right-1 w-2 h-2 bg-red-500 rounded-full animate-pulse"></span>
          </div>
        </div>
      </div>

      {/* === MARKET OVERVIEW === */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-3 mb-6">
        {marketOverview.map((m, i) => (
          <div key={i} className="bg-[#0a0a0a] border border-white/5 rounded-xl p-3 hover:border-[#00d4aa]/20 transition-all cursor-pointer">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-bold text-white">{m.name}</span>
              {m.signal && (
                <span className={`text-[9px] px-1.5 py-0.5 rounded ${m.signal === 'bullish' ? 'bg-green-500/10 text-green-400' : m.signal === 'bearish' ? 'bg-red-500/10 text-red-400' : 'bg-zinc-500/10 text-zinc-400'}`}>
                  {m.signal.toUpperCase()}
                </span>
              )}
            </div>
            <p className="text-sm font-bold text-white">{m.price || m.volume}</p>
            {m.change && <p className="text-[10px] text-green-400">{m.change}</p>}
            {m.dominance && <p className="text-[9px] text-zinc-500">{m.dominance}% dom.</p>}
            {m.fearGreed && (
              <div className="flex items-center gap-2 mt-1">
                <div className="flex-1 h-1.5 bg-[#1a1a1a] rounded-full overflow-hidden">
                  <div className="h-full bg-yellow-500" style={{ width: `${m.fearGreed}%` }}></div>
                </div>
                <span className="text-[9px] text-yellow-400">{m.fearGreed}</span>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* === ASSET SELECTOR === */}
      <div className="flex flex-wrap items-center gap-3 mb-6 p-4 bg-[#0a0a0a]/50 rounded-2xl border border-white/5">
        <div className="flex items-center gap-2">
          <Wallet className="w-4 h-4 text-zinc-500" />
          <span className="text-xs text-zinc-400 font-mono">ACTIVO:</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {ASSETS.map(asset => (
            <button
              key={asset}
              onClick={() => setActiveAsset(asset)}
              className={`px-4 py-1.5 rounded-lg text-sm font-bold transition-all ${
                activeAsset === asset 
                  ? 'bg-[#00d4aa] text-black shadow-[0_0_15px_rgba(0,212,170,0.4)]' 
                  : 'bg-[#111] text-zinc-400 hover:bg-[#1a1a1a] hover:text-white border border-white/5'
              }`}
            >
              {asset}/USDT
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-4">
          <div className="flex items-center gap-2 text-xs text-green-400">
            <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></span>
            <span className="font-mono">LIVE</span>
          </div>
          <div className="flex items-center gap-2 text-xs text-purple-400">
            <Brain className="w-4 h-4" />
            <span className="font-mono">ORACLE CORTEX</span>
          </div>
        </div>
      </div>

      {/* === AI ENGINE STATUS === */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3 mb-6">
        <div className="bg-[#0a0a0a] border border-green-500/20 rounded-xl p-3 flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-green-500/10 flex items-center justify-center">
            <Brain className="w-4 h-4 text-green-400" />
          </div>
          <div>
            <p className="text-[10px] text-zinc-500 uppercase">Oracle Cortex</p>
            <p className="text-xs font-bold text-green-400">ONLINE</p>
          </div>
        </div>
        <div className="bg-[#0a0a0a] border border-blue-500/20 rounded-xl p-3 flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-blue-500/10 flex items-center justify-center">
            <Cpu className="w-4 h-4 text-blue-400" />
          </div>
          <div>
            <p className="text-[10px] text-zinc-500 uppercase">Modelos ML</p>
            <p className="text-xs font-bold text-blue-400">8 ACTIVOS</p>
          </div>
        </div>
        <div className="bg-[#0a0a0a] border border-purple-500/20 rounded-xl p-3 flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-purple-500/10 flex items-center justify-center">
            <Signal className="w-4 h-4 text-purple-400" />
          </div>
          <div>
            <p className="text-[10px] text-zinc-500 uppercase">Señales/Hora</p>
            <p className="text-xs font-bold text-white">24.8</p>
          </div>
        </div>
        <div className="bg-[#0a0a0a] border border-yellow-500/20 rounded-xl p-3 flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-yellow-500/10 flex items-center justify-center">
            <Gauge className="w-4 h-4 text-yellow-400" />
          </div>
          <div>
            <p className="text-[10px] text-zinc-500 uppercase">Confianza Prom</p>
            <p className="text-xs font-bold text-white">82.3%</p>
          </div>
        </div>
        <div className="bg-[#0a0a0a] border border-cyan-500/20 rounded-xl p-3 flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-cyan-500/10 flex items-center justify-center">
            <Eye className="w-4 h-4 text-cyan-400" />
          </div>
          <div>
            <p className="text-[10px] text-zinc-500 uppercase">Scanning</p>
            <p className="text-xs font-bold text-cyan-400">15 ACTIVOS</p>
          </div>
        </div>
        <div className="bg-[#0a0a0a] border border-orange-500/20 rounded-xl p-3 flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-orange-500/10 flex items-center justify-center">
            <Flame className="w-4 h-4 text-orange-400" />
          </div>
          <div>
            <p className="text-[10px] text-zinc-500 uppercase">Señales Frías</p>
            <p className="text-xs font-bold text-white">5</p>
          </div>
        </div>
      </div>

      {/* === MAIN GRID === */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* === LEFT COLUMN === */}
        <div className="lg:col-span-8 space-y-6">
          
          {/* CHART CARD */}
          <div className="bg-[#0a0a0a] border border-white/5 rounded-2xl p-5">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-[#00d4aa]/10 rounded-lg">
                  <LineChartIcon className="w-5 h-5 text-[#00d4aa]" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-white">RENDIMIENTO DE EJECUCIÓN</h2>
                  <p className="text-[10px] text-zinc-500 font-mono">{activeAsset}/USDT • Hoy</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2 text-xs">
                  <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#00d4aa]"></span> Win</span>
                  <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#ef4444]"></span> Loss</span>
                  <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-[#fbbf24]"></span> Missed</span>
                </div>
              </div>
            </div>
            
            <div className="h-[280px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 10, right: 0, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="chartGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#00d4aa" stopOpacity={0.3}/>
                      <stop offset="100%" stopColor="#00d4aa" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#ffffff08" vertical={false} />
                  <XAxis dataKey="time" stroke="#444" tick={{ fill: '#666', fontSize: 10 }} axisLine={false} tickLine={false} />
                  <YAxis stroke="#444" tick={{ fill: '#666', fontSize: 10 }} axisLine={false} tickLine={false} tickFormatter={formatPrice} />
                  <Tooltip 
                    contentStyle={{ backgroundColor: '#111', border: '1px solid #222', borderRadius: '8px', fontSize: '12px' }}
                    formatter={(value: number) => [`$${value.toFixed(2)}`, 'PnL']}
                  />
                  <Area type="monotone" dataKey="price" stroke="#00d4aa" strokeWidth={2} fill="url(#chartGradient)" />
                  <Line type="monotone" dataKey="price" stroke="#00d4aa" strokeWidth={2} dot={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* PREDICTIONS CARD - ENHANCED */}
          <div className="bg-[#0a0a0a] border border-purple-500/20 rounded-2xl p-5">
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-purple-500/10 rounded-lg">
                  <Brain className="w-5 h-5 text-purple-400" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-white">ANÁLISIS PREDICTIVO ORACLE CORTEX</h2>
                  <p className="text-[10px] text-purple-400 font-mono">8 MODELOS ML + ON-CHAIN + SENTIMENT</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 bg-purple-500 rounded-full animate-pulse"></span>
                <span className="text-xs text-zinc-500 font-mono">IA ACTIVO</span>
              </div>
            </div>

            {/* Timeframe Filter */}
            <div className="flex items-center gap-2 mb-4">
              <span className="text-[10px] text-zinc-500">TIMEFRAME:</span>
              {['ALL', '1H', '2H', '4H', '1D'].map(tf => (
                <button
                  key={tf}
                  onClick={() => setTimeframeFilter(tf)}
                  className={`px-2 py-1 rounded text-[10px] font-mono transition-all ${
                    timeframeFilter === tf 
                      ? 'bg-purple-500 text-white' 
                      : 'bg-[#111] text-zinc-400 hover:bg-[#1a1a1a]'
                  }`}
                >
                  {tf}
                </button>
              ))}
            </div>

            {/* Signal Distribution Bar */}
            <div className="mb-6 p-3 bg-[#111] rounded-lg border border-white/5">
              <p className="text-[10px] text-zinc-500 mb-2 uppercase tracking-wider">Distribución de Señales del Mercado</p>
              <div className="h-4 bg-[#1a1a1a] rounded-full overflow-hidden flex">
                {signalDistribution.map((item, i) => (
                  <div 
                    key={i} 
                    className="h-full transition-all hover:opacity-80 cursor-pointer relative group"
                    style={{ width: `${item.value}%`, backgroundColor: item.color }}
                    title={`${item.name}: ${item.value}%`}
                  />
                ))}
              </div>
              <div className="flex justify-between mt-2 text-[9px] text-zinc-500">
                <span>STRONG LONG 35%</span>
                <span>NEUTRAL 15%</span>
                <span>STRONG SHORT 12%</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {displayedPredictions.map((pred, i) => (
                <div 
                  key={i} 
                  onClick={() => setSelectedPrediction(selectedPrediction === i ? null : i)}
                  className={`bg-[#111] border rounded-xl p-4 transition-all cursor-pointer group ${
                    selectedPrediction === i 
                      ? 'border-purple-500 shadow-[0_0_20px_rgba(168,85,247,0.2)]' 
                      : 'border-white/5 hover:border-purple-500/30'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <span className={`text-[10px] font-bold px-2 py-1 rounded ${pred.direction === 'LONG' ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'}`}>
                        {pred.direction}
                      </span>
                      <span className={`text-[9px] font-bold px-2 py-0.5 rounded border ${getRiskBadge(pred.risk)}`}>
                        {pred.risk}
                      </span>
                      <span className="text-[9px] text-zinc-500 font-mono">{pred.timeframe}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Zap className="w-3 h-3 text-yellow-400" />
                      <span className={`text-xs font-bold ${getConfidenceColor(pred.confidence)}`}>{pred.confidence}%</span>
                    </div>
                  </div>
                  
                  <div className="flex items-baseline justify-between mb-1">
                    <div className="text-lg font-bold text-white">{pred.ticker}</div>
                    <div className="text-xs text-green-400 font-bold">+{pred.potential}</div>
                  </div>
                  
                  <div className="text-xs text-zinc-400 font-mono mb-2">Target: ${pred.price.toLocaleString()}</div>
                  
                  <div className="flex flex-wrap gap-1 mb-2">
                    {pred.indicators.map((ind, j) => (
                      <span key={j} className="text-[8px] px-1.5 py-0.5 bg-zinc-800 text-zinc-400 rounded">{ind}</span>
                    ))}
                  </div>

                  {/* Expanded AI Reasoning */}
                  {selectedPrediction === i && (
                    <div className="mt-3 pt-3 border-t border-purple-500/20 animate-in fade-in slide-in-from-top-2">
                      <div className="flex items-center gap-2 mb-2">
                        <Terminal className="w-3 h-3 text-purple-400" />
                        <span className="text-[10px] text-purple-400 font-bold">ANÁLISIS IA DETALLADO</span>
                        <span className="text-[8px] text-zinc-500 ml-auto">{pred.aiModel}</span>
                      </div>
                      <p className="text-[10px] text-zinc-400 leading-relaxed">{pred.aiReasoning}</p>
                      
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mt-3">
                        <div className="bg-[#0a0a0a] rounded p-2">
                          <p className="text-[8px] text-zinc-500">Entry Zone</p>
                          <p className="text-xs font-bold text-cyan-400">{pred.entryZone}</p>
                        </div>
                        <div className="bg-[#0a0a0a] rounded p-2">
                          <p className="text-[8px] text-zinc-500">Stop Loss</p>
                          <p className="text-xs font-bold text-red-400">{pred.stopLoss}</p>
                        </div>
                        <div className="bg-[#0a0a0a] rounded p-2">
                          <p className="text-[8px] text-zinc-500">Risk/Reward</p>
                          <p className="text-xs font-bold text-green-400">{pred.riskReward}</p>
                        </div>
                        <div className="bg-[#0a0a0a] rounded p-2">
                          <p className="text-[8px] text-zinc-500">Sentimiento</p>
                          <p className={`text-xs font-bold ${pred.sentiment === 'bullish' ? 'text-green-400' : 'text-red-400'}`}>{pred.sentiment}</p>
                        </div>
                      </div>
                    </div>
                  )}
                  
                  <div className="mt-3 h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-gradient-to-r from-purple-500 to-pink-400 transition-all" 
                      style={{ width: `${pred.confidence}%` }}
                    />
                  </div>
                  
                  <div className="flex items-center justify-between mt-2 text-[9px] text-zinc-500">
                    <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> {pred.time}</span>
                    <span className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <ChevronRight className="w-3 h-3" /> VER ANÁLISIS
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {filteredPredictions.length > 4 && (
              <button 
                onClick={() => setShowAllPredictions(!showAllPredictions)}
                className="w-full mt-4 py-2 text-xs text-zinc-400 hover:text-white transition-colors border border-white/5 hover:border-purple-500/30 rounded-lg"
              >
                {showAllPredictions ? 'Ver menos' : `Ver todas las señales (${filteredPredictions.length})`}
              </button>
            )}
          </div>

          {/* TECHNICAL INDICATORS PANEL */}
          <div className="bg-[#0a0a0a] border border-cyan-500/20 rounded-2xl p-5">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2 bg-cyan-500/10 rounded-lg">
                <BarChart3 className="w-5 h-5 text-cyan-400" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-white">INDICADORES TÉCNICOS EN VIVO</h2>
                <p className="text-[10px] text-cyan-400 font-mono">MÚLTIPLES TIMEFRAMES Y OSCILADORES</p>
              </div>
            </div>
            
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-3">
              {technicalIndicators.map((ind, i) => (
                <div key={i} className="bg-[#111] border border-white/5 rounded-lg p-3 hover:border-cyan-500/30 transition-all cursor-pointer group">
                  <div className="flex items-center justify-between mb-1">
                    <p className="text-[9px] text-zinc-500">{ind.name}</p>
                    <div className={`w-2 h-2 rounded-full ${
                      ind.color === 'green' ? 'bg-green-500' : 
                      ind.color === 'red' ? 'bg-red-500' : 
                      ind.color === 'cyan' ? 'bg-cyan-500' : 'bg-zinc-500'
                    }`}></div>
                  </div>
                  <p className={`text-sm font-bold ${getIndicatorStatus(ind.status)}`}>{ind.value}</p>
                  <p className="text-[8px] text-zinc-600 mt-1">{ind.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* === RIGHT COLUMN === */}
        <div className="lg:col-span-4 space-y-6">
          
          {/* METRICS CARD - ENHANCED */}
          <div className="bg-[#0a0a0a] border border-white/5 rounded-2xl p-5">
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-zinc-400" />
                <h3 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">RENDIMIENTO GLOBAL</h3>
              </div>
              <div className="text-[10px] text-zinc-500 font-mono">HOY</div>
            </div>
            
            <div className="space-y-3">
              <div className="bg-[#111] rounded-xl p-4 border border-white/5">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-[10px] text-zinc-500 uppercase">Capture Rate</p>
                  <Gauge className="w-4 h-4 text-zinc-600" />
                </div>
                <p className="text-2xl font-bold text-white">0.0%</p>
                <div className="flex items-center gap-2 mt-1">
                  <div className="h-1 flex-1 bg-zinc-800 rounded-full overflow-hidden">
                    <div className="h-full bg-[#00d4aa] w-[0%]"></div>
                  </div>
                  <span className="text-[9px] text-zinc-600">0/0 señales</span>
                </div>
              </div>
              
              <div className="bg-[#111] rounded-xl p-4 border border-white/5">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-[10px] text-zinc-500 uppercase">Net PnL Realizado</p>
                  <TrendingUp className="w-4 h-4 text-zinc-600" />
                </div>
                <p className="text-2xl font-bold text-green-400">$0.00</p>
                <p className="text-[10px] text-zinc-600">0.00% del potencial</p>
              </div>
              
              <div className="bg-[#111] rounded-xl p-4 border border-white/5">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-[10px] text-zinc-500 uppercase">Hit Rate Operativo</p>
                  <Target className="w-4 h-4 text-zinc-600" />
                </div>
                <p className="text-2xl font-bold text-white">0%</p>
                <p className="text-[10px] text-zinc-600">0 ejecutadas / 0 señales</p>
              </div>

              <div className="grid grid-cols-2 gap-3 mt-4">
                <div className="bg-[#111] rounded-lg p-3 border border-white/5">
                  <p className="text-[9px] text-zinc-500">Win/Loss</p>
                  <p className="text-lg font-bold text-white">0.0</p>
                </div>
                <div className="bg-[#111] rounded-lg p-3 border border-white/5">
                  <p className="text-[9px] text-zinc-500">Avg Win</p>
                  <p className="text-lg font-bold text-green-400">$0</p>
                </div>
                <div className="bg-[#111] rounded-lg p-3 border border-white/5">
                  <p className="text-[9px] text-zinc-500">Avg Loss</p>
                  <p className="text-lg font-bold text-red-400">$0</p>
                </div>
                <div className="bg-[#111] rounded-lg p-3 border border-white/5">
                  <p className="text-[9px] text-zinc-500">Rendimiento</p>
                  <p className="text-lg font-bold text-white">0%</p>
                </div>
              </div>
            </div>
          </div>

          {/* GHOST LEDGER - ENHANCED */}
          <div className="bg-[#0a0a0a] border border-yellow-500/20 rounded-2xl p-5">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Ghost className="w-4 h-4 text-yellow-500" />
                <h3 className="text-xs font-semibold text-yellow-500 uppercase tracking-wider">GHOST LEDGER</h3>
              </div>
              <span className="text-[10px] text-zinc-500 font-mono">{ghostData.length} señales perdidas</span>
            </div>
            
            <div className="space-y-3">
              {displayedGhost.map((g, i) => (
                <div key={i} className="bg-[#111] border border-white/5 rounded-lg p-3 hover:border-yellow-500/30 transition-colors">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-white">{g.ticker}</span>
                      <span className={`text-[9px] px-1.5 py-0.5 rounded border ${g.severity === 'high' ? 'border-red-500/30 text-red-400' : g.severity === 'medium' ? 'border-yellow-500/30 text-yellow-400' : 'border-zinc-500/30 text-zinc-400'}`}>
                        {g.impact}
                      </span>
                    </div>
                    <span className="text-xs font-mono text-yellow-400">{g.pnl}</span>
                  </div>
                  <div className="flex items-center gap-2 mb-1">
                    <AlertTriangle className={`w-3 h-3 ${getSeverityColor(g.severity)}`} />
                    <div className="text-[10px] text-zinc-400">{g.reason}</div>
                  </div>
                  <div className="flex items-center justify-between text-[9px] text-zinc-600">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3" /> {g.time}
                    </span>
                    <span className="text-green-400">{g.possibleWin}</span>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <button className="flex items-center gap-1 text-[9px] text-cyan-400 hover:text-cyan-300 transition-colors">
                      <ZapFast className="w-3 h-3" /> REINTENTAR
                    </button>
                    <button className="flex items-center gap-1 text-[9px] text-zinc-500 hover:text-zinc-400 transition-colors">
                      <XCircle className="w-3 h-3" /> DESCARTAR
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {ghostData.length > 3 && (
              <button 
                onClick={() => setShowAllGhost(!showAllGhost)}
                className="w-full mt-3 py-2 text-xs text-zinc-400 hover:text-white transition-colors border border-white/5 hover:border-yellow-500/30 rounded-lg"
              >
                {showAllGhost ? 'Ver menos' : `Ver todas las señales perdidas (${ghostData.length})`}
              </button>
            )}

            <div className="mt-4 pt-3 border-t border-yellow-500/10">
              <div className="flex items-center justify-between text-[10px]">
                <span className="text-zinc-500">Pérdida total no ejecutada:</span>
                <span className="text-yellow-400 font-bold">$4,780</span>
              </div>
            </div>
          </div>

          {/* VANGUARD RADAR - ENHANCED */}
          <div className="bg-[#0a0a0a] border border-green-500/20 rounded-2xl p-5">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Radio className="w-4 h-4 text-green-500" />
                <h3 className="text-xs font-semibold text-green-500 uppercase tracking-wider">VANGUARD RADAR</h3>
              </div>
              <span className="flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-500 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-green-500"></span>
              </span>
            </div>
            
            <div className="space-y-3">
              {radarData.slice(0, 5).map((r, i) => (
                <div key={i} className="bg-[#111] border border-green-500/10 rounded-lg p-3 hover:border-green-500/30 transition-all cursor-pointer group">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-white">{r.ticker}</span>
                      <span className={`text-[9px] px-1.5 py-0.5 rounded ${getSignalBadge(r.signal)}`}>
                        {r.signal}
                      </span>
                      <span className="text-[9px] text-zinc-500 font-mono">{r.timeframe}</span>
                    </div>
                    <span className="text-[10px] bg-green-500/10 text-green-400 px-2 py-0.5 rounded border border-green-500/20">{r.confidence}%</span>
                  </div>
                  
                  <div className="grid grid-cols-2 gap-2 mb-2">
                    <div className="text-[9px]">
                      <span className="text-zinc-500">Target:</span>
                      <span className="text-white ml-1">${typeof r.target === 'number' ? r.target.toLocaleString() : r.target}</span>
                    </div>
                    <div className="text-[9px]">
                      <span className="text-zinc-500">RSI:</span>
                      <span className={r.rsi < 40 ? 'text-green-400 ml-1' : r.rsi > 60 ? 'text-red-400 ml-1' : 'text-zinc-400 ml-1'}>{r.rsi}</span>
                    </div>
                    <div className="text-[9px]">
                      <span className="text-zinc-500">VOL:</span>
                      <span className="text-zinc-400 ml-1">{r.volume}x</span>
                    </div>
                    <div className="text-[9px]">
                      <span className="text-zinc-500">Trend:</span>
                      <span className={r.trend === 'bullish' ? 'text-green-400 ml-1' : r.trend === 'bearish' ? 'text-red-400 ml-1' : 'text-zinc-400 ml-1'}>{r.trend}</span>
                    </div>
                  </div>
                  
                  <div className="text-[9px] text-zinc-500 mb-2">{r.reason}</div>
                  
                  <div className="flex items-center gap-3 text-[8px] text-zinc-600">
                    <span className="flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-green-500"></span>
                      Sup: ${typeof r.support === 'number' ? r.support.toLocaleString() : r.support}
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-red-500"></span>
                      Res: ${typeof r.resistance === 'number' ? r.resistance.toLocaleString() : r.resistance}
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-purple-500"></span>
                      Fib: {r.fibLevel}
                    </span>
                  </div>
                  
                  <div className="mt-3 flex items-center gap-2">
                    <div className="text-[10px] font-bold text-green-500 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer">
                      <ZapFast className="w-3 h-3" /> FORZAR SEÑAL
                    </div>
                    <div className="text-[10px] font-bold text-cyan-500 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer">
                      <Maximize2 className="w-3 h-3" /> DETALLE
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* QUICK ACTIONS */}
          <div className="bg-[#0a0a0a] border border-white/5 rounded-2xl p-5">
            <h3 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-4">ACCIONES RÁPIDAS</h3>
            <div className="grid grid-cols-2 gap-2">
              <button className="flex items-center justify-center gap-2 p-3 bg-[#111] border border-white/5 rounded-lg text-xs text-zinc-300 hover:bg-[#1a1a1a] hover:border-[#00d4aa]/30 transition-all">
                <Download className="w-4 h-4" />
                Exportar
              </button>
              <button className="flex items-center justify-center gap-2 p-3 bg-[#111] border border-white/5 rounded-lg text-xs text-zinc-300 hover:bg-[#1a1a1a] hover:border-purple-500/30 transition-all">
                <Database className="w-4 h-4" />
                Historial
              </button>
              <button className="flex items-center justify-center gap-2 p-3 bg-[#111] border border-white/5 rounded-lg text-xs text-zinc-300 hover:bg-[#1a1a1a] hover:border-cyan-500/30 transition-all">
                <Globe className="w-4 h-4" />
                Conexiones
              </button>
              <button className="flex items-center justify-center gap-2 p-3 bg-[#111] border border-white/5 rounded-lg text-xs text-zinc-300 hover:bg-[#1a1a1a] hover:border-yellow-500/30 transition-all">
                <Hexagon className="w-4 h-4" />
                Configurar
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* === LEGEND & INFO === */}
      <div className="mt-6 pt-4 border-t border-white/5">
        <div className="flex flex-wrap gap-4 text-[10px] text-zinc-500 mb-3">
          <div className="flex items-center gap-2"><span className="w-3 h-3 rounded bg-green-500"></span> LONG: Entrada en compra</div>
          <div className="flex items-center gap-2"><span className="w-3 h-3 rounded bg-red-500"></span> SHORT: Entrada en venta</div>
          <div className="flex items-center gap-2"><span className="w-3 h-3 rounded bg-yellow-500"></span> MISSED: Señal no ejecutada</div>
          <div className="flex items-center gap-2"><Zap className="w-3 h-3 text-yellow-400" /> %: Confianza de la señal</div>
          <div className="flex items-center gap-2"><Brain className="w-3 h-3 text-purple-400" /> AI: Análisis de Oracle Cortex</div>
          <div className="flex items-center gap-2"><Target className="w-3 h-3 text-cyan-400" /> Entry Zone: Precio de entrada óptimo</div>
          <div className="flex items-center gap-2"><TrendingDownIcon className="w-3 h-3 text-red-400" /> Stop Loss: Precio de protección</div>
        </div>
        
        <div className="flex items-center gap-2 text-[9px] text-zinc-600">
          <Info className="w-3 h-3" />
          <span>Los datos predictivos son generados por 8 modelos de ML especializados (LSTM, Transformer, Pattern Recognition, On-Chain, etc.). Always verify with your own analysis.</span>
        </div>
      </div>
    </div>
  );
};

export default OmniAuditView;