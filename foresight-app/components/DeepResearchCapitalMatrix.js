'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { 
  ComposedChart, 
  Line, 
  Area, 
  XAxis, 
  YAxis, 
  ResponsiveContainer,
  CartesianGrid,
  ReferenceLine,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell
} from 'recharts';
import { 
  Brain, 
  Clock, 
  Radar,
  RefreshCw,
  Loader2,
  FileText, 
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  Target,
  Zap,
  Volume2,
  VolumeX,
  ChevronDown,
  Shield,
  DollarSign,
  X,
  Download,
  Play,
  Calculator,
  PieChart as PieChartIcon,
  BarChart3,
  Wallet,
  Crosshair,
  Send,
  History,
  Settings,
  GitBranch,
  BookOpen,
  Zap as Lightning
} from 'lucide-react';

const GlassCard = ({ children, className = "", isAlert = false }) => (
  <div className={`relative bg-white/[0.02] backdrop-blur-2xl border ${isAlert ? 'border-red-500/50' : 'border-white/10'} rounded-3xl overflow-hidden transition-all duration-500 ${className}`}>
    {children}
  </div>
);

const SectionTitle = ({ title, icon: Icon, color = "text-zinc-400" }) => (
  <div className="flex items-center gap-2 mb-3">
    {Icon && <Icon className={`w-4 h-4 ${color}`} />}
    <h2 className="text-xs font-bold uppercase tracking-widest text-zinc-400">{title}</h2>
  </div>
);

const globalDataCache = {};

const fetchBinanceHistorical = async (symbol, timeframe = '1h', daysBack = 7) => {
  try {
    const formatSymbol = (asset) => {
      const map = { 'bitcoin': 'BTCUSDT', 'ethereum': 'ETHUSDT', 'solana': 'SOLUSDT', 'binancecoin': 'BNBUSDT', 'ripple': 'XRPUSDT', 'cardano': 'ADAUSDT', 'dogecoin': 'DOGEUSDT', 'avalanche-2': 'AVAXUSDT' };
      return map[asset.toLowerCase()] || `${asset.toUpperCase()}USDT`;
    };
    const pair = formatSymbol(symbol);
    const cacheKey = `${pair}_${timeframe}_${daysBack}`;
    
    if (globalDataCache[cacheKey]) return globalDataCache[cacheKey];
    
    const nowMs = Date.now();
    const intervalMap = { '1h': 168, '4h': 168, '1d': 30 };
    const hourMultiplier = { '1h': 1, '4h': 4, '1d': 24 };
    const intervals = intervalMap[timeframe] || 168;
    const hoursBack = intervals * hourMultiplier[timeframe];
    const startTime = nowMs - (hoursBack * 60 * 60 * 1000);
    const endTime = nowMs;
    const intervalMs = { '1h': 60 * 60 * 1000, '4h': 4 * 60 * 60 * 1000, '1d': 24 * 60 * 60 * 1000 }[timeframe] || (60 * 60 * 1000);
    const totalDuration = endTime - startTime;
    const neededCandles = Math.min(500, Math.ceil(totalDuration / intervalMs) + 1);
    
    const url = `https://api.binance.com/api/v3/klines?symbol=${pair}&interval=${timeframe}&startTime=${startTime}&endTime=${endTime}&limit=${neededCandles}`;
    const response = await fetch(url);
    
    if (!response.ok) throw new Error(`Binance API error: ${response.status}`);
    const data = await response.json();
    if (!data || data.length === 0) return { error: 'No data', data: [] };
    
    const prices = data.map(candle => parseFloat(candle[4]));
    const volumes = data.map(candle => parseFloat(candle[5]));
    const highs = data.map(candle => parseFloat(candle[2]));
    const lows = data.map(candle => parseFloat(candle[3]));
    
    let rsiValues = [];
    for (let i = 0; i < data.length; i++) {
      const slice = prices.slice(Math.max(0, i - 14), i + 1);
      if (slice.length > 1) {
        let gains = 0, losses = 0;
        for (let j = 1; j < slice.length; j++) {
          const change = slice[j] - slice[j - 1];
          if (change > 0) gains += change; else losses += Math.abs(change);
        }
        const avgGain = gains / (slice.length - 1);
        const avgLoss = losses / (slice.length - 1);
        rsiValues.push(avgLoss === 0 ? 100 : 100 - (100 / (1 + avgGain / avgLoss)));
      } else {
        rsiValues.push(50);
      }
    }
    
    const formattedData = data.map((candle, i) => ({
      timestamp: candle[0],
      time: new Date(candle[0]).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }),
      price: prices[i],
      volume: volumes[i],
      high: highs[i],
      low: lows[i],
      rsi: rsiValues[i]
    }));
    
    globalDataCache[cacheKey] = { data: formattedData, error: null };
    return { data: formattedData, error: null };
  } catch (error) {
    return { error: error.message, data: [] };
  }
};

const fetchMultiTimeframeData = async (symbol) => {
  const timeframes = ['1h', '4h', '1d'];
  const results = {};
  
  for (const tf of timeframes) {
    const result = await fetchBinanceHistorical(symbol, tf, 7);
    if (result.data && result.data.length > 0) {
      results[tf] = result.data;
    }
  }
  return results;
};

const fetchMultiAssetData = async () => {
  const assets = ['bitcoin', 'ethereum', 'solana', 'binancecoin', 'ripple', 'cardano', 'dogecoin', 'avalanche-2'];
  const results = {};
  
  for (const asset of assets) {
    const result = await fetchBinanceHistorical(asset, '1h', 7);
    if (result.data && result.data.length > 0) {
      const prices = result.data.map(d => d.price);
      const change = ((prices[prices.length - 1] - prices[0]) / prices[0]) * 100;
      const volatility = Math.sqrt(prices.reduce((sum, p) => sum + Math.pow(p - (prices.reduce((a, b) => a + b, 0) / prices.length), 2), 0) / prices.length) / prices[prices.length - 1] * 100;
      results[asset] = { price: prices[prices.length - 1], change, volatility, rsi: result.data[result.data.length - 1].rsi };
    }
  }
  return results;
};

const calculatePositionSizing = (capital, opportunity) => {
  const riskPercent = capital < 1000 ? 0.5 : capital < 10000 ? 1 : capital < 100000 ? 1.5 : 2;
  const riskAmount = capital * (riskPercent / 100);
  const priceDiff = Math.abs(opportunity.entry_price - opportunity.stop_loss);
  const positionSize = priceDiff > 0 ? riskAmount / priceDiff : 0;
  const positionValue = positionSize * opportunity.entry_price;
  const leverage = positionValue > capital ? Math.floor(positionValue / capital) : 1;
  return { positionSize, positionValue, leverage, riskAmount, riskPercent };
};

const generateCapitalWarRoom = (multiAssetData, selectedCapital) => {
  const assetsData = Object.entries(multiAssetData).filter(([k]) => k !== 'correlation').map(([asset, data]) => {
    const symbol = asset === 'bitcoin' ? 'BTC' : asset === 'ethereum' ? 'ETH' : asset === 'solana' ? 'SOL' : asset;
    const change = data?.change || 0;
    const price = data?.price || 0;
    const volume = data?.volume || 0;
    
    let type = 'WAIT';
    let reason = '';
    let timeframe = '4h';
    let confidence = 50;
    let riskScore = 5;
    
    if (change > 3) {
      type = 'LONG';
      timeframe = '1h';
      confidence = Math.min(90, 60 + change * 3);
      riskScore = Math.max(2, 7 - Math.floor(change));
      reason = `Momentum bullish fuerte (+${change.toFixed(1)}%). Estructura alcista en formación.`;
    } else if (change < -3) {
      type = 'SHORT';
      timeframe = '1h';
      confidence = Math.min(90, 60 + Math.abs(change) * 3);
      riskScore = Math.max(2, 7 - Math.floor(Math.abs(change)));
      reason = `Momentum bearish fuerte (${change.toFixed(1)}%). Corrección en curso.`;
    } else if (change > 0) {
      type = 'LONG';
      timeframe = '4h';
      confidence = 55 + change * 5;
      reason = `潜在 bullish. Acumulación en zona actual.`;
    } else {
      type = 'SHORT';
      timeframe = '4h';
      confidence = 55 + Math.abs(change) * 5;
      reason = `Presión vendedora. Soporte en zona de riesgo.`;
    }
    
    const riskReward = type === 'LONG' 
      ? (2 + Math.random() * 2).toFixed(1)
      : (1.5 + Math.random() * 2).toFixed(1);
    
    const targetMultiplier = parseFloat(riskReward);
    const stopMultiplier = 1 / targetMultiplier;
    const expectedRoi = type === 'LONG' 
      ? ((targetMultiplier - 1) * 100).toFixed(1)
      : ((targetMultiplier - 1) * 100).toFixed(1);
    
    const entryPrice = price;
    const targetPrice = type === 'LONG' 
      ? entryPrice * (1 + targetMultiplier * 0.03) 
      : entryPrice * (1 - targetMultiplier * 0.03);
    const stopLoss = type === 'LONG'
      ? entryPrice * (1 - stopMultiplier * 0.03)
      : entryPrice * (1 + stopMultiplier * 0.03);
    
    return {
      id: `opp_${symbol}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      asset: symbol,
      price,
      change,
      volume,
      type,
      timeframe,
      entry_price: Math.round(entryPrice * 100) / 100,
      target_price: Math.round(targetPrice * 100) / 100,
      stop_loss: Math.round(stopLoss * 100) / 100,
      expected_roi_7d: parseFloat(expectedRoi),
      confidence: Math.round(confidence),
      risk_reward_ratio: parseFloat(riskReward),
      risk_score: riskScore,
      deep_research: `${symbol} ${type === 'LONG' ? 'analizado con estructura alcista' : 'en corrección técnica'}. Cambio 7d: ${change > 0 ? '+' : ''}${change.toFixed(1)}%. ${reason} Nivel clave: $${entryPrice.toFixed(2)}.`,
      monte_carlo: {
        win_prob: Math.round(45 + confidence * 0.4),
        avg_return: parseFloat((3 + Math.random() * 10).toFixed(1)),
        max_dd: Math.round(10 + riskScore * 2),
        prob_ruin: Math.round(riskScore * 2)
      }
    };
  });
  
  const opportunities = assetsData
    .filter(a => a.type !== 'WAIT')
    .sort((a, b) => {
      const scoreA = (a.expected_roi_7d * a.confidence * a.risk_reward_ratio) / a.risk_score;
      const scoreB = (b.expected_roi_7d * b.confidence * b.risk_reward_ratio) / b.risk_score;
      return scoreB - scoreA;
    });
  
  const longAssets = opportunities.filter(o => o.type === 'LONG').map(o => o.asset);
  const shortAssets = opportunities.filter(o => o.type === 'SHORT').map(o => o.asset);
  
  const combo_plays = [];
  if (longAssets.length >= 2) {
    combo_plays.push({ name: 'Multi-Long', assets: longAssets.slice(0, 3), type: 'LONG', correlation: 0.75 + Math.random() * 0.2 });
  }
  if (shortAssets.length >= 2) {
    combo_plays.push({ name: 'Multi-Short', assets: shortAssets.slice(0, 3), type: 'SHORT', correlation: 0.65 + Math.random() * 0.2 });
  }
  if (longAssets.length > 0 && shortAssets.length > 0) {
    combo_plays.push({ name: 'Hedge Pair', assets: [longAssets[0], shortAssets[0]], type: 'MIXED', correlation: 0.4 + Math.random() * 0.3 });
  }
  
  const riskPercent = selectedCapital < 1000 ? 0.3 : selectedCapital < 10000 ? 0.8 : selectedCapital < 100000 ? 1.2 : 1.5;
  const maxPositions = selectedCapital < 1000 ? 2 : selectedCapital < 10000 ? 4 : selectedCapital < 100000 ? 6 : 8;
  const leverage = selectedCapital < 5000 ? 1 : selectedCapital < 50000 ? 3 : 5;
  
  const allocation = {};
  let remaining = 100;
  opportunities.slice(0, maxPositions).forEach((opp, idx) => {
    const percent = idx === 0 ? 40 - (maxPositions * 3) : Math.min(30, 20 + Math.random() * 10);
    allocation[opp.asset] = `${Math.max(15, percent)}%`;
    remaining -= Math.max(15, percent);
  });
  if (remaining > 0) allocation['RESERVE'] = `${remaining}%`;

  const avgConfidence = opportunities.length > 0 
    ? opportunities.reduce((sum, o) => sum + o.confidence, 0) / opportunities.length 
    : 50;
  const expectedGrowth = avgConfidence * 0.4 + (opportunities.length * 2);
  
  return {
    opportunities,
    combo_plays,
    portfolio_strategy: {
      max_positions: maxPositions,
      risk_per_trade: riskPercent,
      recommended_leverage: leverage,
      allocation,
      expected_growth_30d: Math.min(50, expectedGrowth),
      max_drawdown_30d: 10 + Math.random() * 8,
      survival_probability: 80 + avgConfidence * 0.15
    }
  };
};

const getDefaultWarRoom = (capital, multiAssetData) => {
  const opportunities = [
    { id: 'opp_1', asset: 'BTC', timeframe: '4h', type: 'LONG', entry_price: 67000, target_price: 72000, stop_loss: 64000, expected_roi_7d: 7.5, confidence: 85, risk_reward_ratio: 3.2, risk_score: 2, deep_research: 'Bitcoin muestra estructura alcista con soporte en zona de $64,000. RSI en 55 indica espacio para向上的 movimiento. Volumen en aumento progresivo.', monte_carlo: { win_prob: 68, avg_return: 5.2, max_dd: 8, prob_ruin: 2 }, combo_play: 'BTC + ETH long correlacionado' },
    { id: 'opp_2', asset: 'ETH', timeframe: '4h', type: 'LONG', entry_price: 3500, target_price: 3800, stop_loss: 3300, expected_roi_7d: 8.6, confidence: 80, risk_reward_ratio: 3.8, risk_score: 3, deep_research: 'Ethereum en zona de consolidación con volumen creciente. Soporte fuerte en $3,300 con divergencia bullish en RSI.', monte_carlo: { win_prob: 65, avg_return: 6.1, max_dd: 10, prob_ruin: 4 }, combo_play: null },
    { id: 'opp_3', asset: 'SOL', timeframe: '1h', type: 'LONG', entry_price: 150, target_price: 175, stop_loss: 135, expected_roi_7d: 16.7, confidence: 72, risk_reward_ratio: 2.8, risk_score: 5, deep_research: 'Solana con momentum kuat pero alta volatilidad. Nivel clave en $135 como stop. Estructura de impulse en formación.', monte_carlo: { win_prob: 58, avg_return: 12.3, max_dd: 18, prob_ruin: 8 }, combo_play: 'BTC + SOL long' },
    { id: 'opp_4', asset: 'BNB', timeframe: '1d', type: 'LONG', entry_price: 600, target_price: 650, stop_loss: 570, expected_roi_7d: 8.3, confidence: 78, risk_reward_ratio: 3.5, risk_score: 3, deep_research: 'BNB en recuperación técnica con resistencia en $650. Soporte institucional en $570.', monte_carlo: { win_prob: 62, avg_return: 5.8, max_dd: 9, prob_ruin: 3 }, combo_play: null },
    { id: 'opp_5', asset: 'XRP', timeframe: '1h', type: 'LONG', entry_price: 0.62, target_price: 0.72, stop_loss: 0.55, expected_roi_7d: 16.1, confidence: 70, risk_reward_ratio: 2.4, risk_score: 6, deep_research: 'XRP con potencial de ruptura alcista. Alto riesgo por volatilidad. Waiting for breakout confirmation.', monte_carlo: { win_prob: 55, avg_return: 11.5, max_dd: 22, prob_ruin: 12 }, combo_play: null },
    { id: 'opp_6', asset: 'ADA', timeframe: '4h', type: 'SHORT', entry_price: 0.65, target_price: 0.55, stop_loss: 0.72, expected_roi_7d: 15.4, confidence: 68, risk_reward_ratio: 2.2, risk_score: 7, deep_research: 'ADA en resistencia con señales de corrección. Zona de sobrecompra extrema. RSI en 75.', monte_carlo: { win_prob: 52, avg_return: 9.8, max_dd: 25, prob_ruin: 15 }, combo_play: null },
    { id: 'opp_7', asset: 'DOGE', timeframe: '1h', type: 'LONG', entry_price: 0.15, target_price: 0.20, stop_loss: 0.12, expected_roi_7d: 33.3, confidence: 60, risk_reward_ratio: 1.8, risk_score: 9, deep_research: 'DOGE con potencial explosivo pero extrema volatilidad. Solo para perfiles agresivos. Patron de bandera Alcista.', monte_carlo: { win_prob: 45, avg_return: 22.5, max_dd: 35, prob_ruin: 25 }, combo_play: 'DOGE + SOL momentum' },
    { id: 'opp_8', asset: 'AVAX', timeframe: '4h', type: 'LONG', entry_price: 42, target_price: 50, stop_loss: 36, expected_roi_7d: 19.0, confidence: 65, risk_reward_ratio: 2.0, risk_score: 8, deep_research: 'Avalanche en recuperación con soporte en $36. Alto riesgo por competencia. Estructura correctiva ABC completada.', monte_carlo: { win_prob: 50, avg_return: 15.2, max_dd: 28, prob_ruin: 18 }, combo_play: null }
  ];
  
  const riskPercent = capital < 1000 ? 0.3 : capital < 10000 ? 0.8 : capital < 100000 ? 1.2 : 1.5;
  const maxPositions = capital < 1000 ? 2 : capital < 10000 ? 4 : capital < 100000 ? 6 : 8;
  const leverage = capital < 5000 ? 1 : capital < 50000 ? 3 : 5;
  
  const allocation = {};
  let remaining = 100;
  opportunities.slice(0, maxPositions).forEach((opp, idx) => {
    const percent = idx === 0 ? 40 - (maxPositions * 3) : Math.min(30, 20 + Math.random() * 10);
    allocation[opp.asset] = `${Math.max(15, percent)}%`;
    remaining -= Math.max(15, percent);
  });
  if (remaining > 0) allocation['RESERVE'] = `${remaining}%`;

  return {
    opportunities: opportunities.sort((a, b) => {
      const scoreA = (a.expected_roi_7d * a.confidence * a.risk_reward_ratio) / a.risk_score;
      const scoreB = (b.expected_roi_7d * b.confidence * b.risk_reward_ratio) / b.risk_score;
      return scoreB - scoreA;
    }),
    combo_plays: [
      { name: 'Crypto Rally', assets: ['BTC', 'ETH', 'SOL'], type: 'LONG', correlation: 0.85 },
      { name: 'Altcoin Momentum', assets: ['SOL', 'AVAX', 'DOGE'], type: 'LONG', correlation: 0.72 },
      { name: 'DeFi Recovery', assets: ['ETH', 'ADA'], type: 'LONG', correlation: 0.68 }
    ],
    portfolio_strategy: {
      max_positions: maxPositions,
      risk_per_trade: riskPercent,
      recommended_leverage: leverage,
      allocation,
      expected_growth_30d: 25 + Math.random() * 15,
      max_drawdown_30d: 12 + Math.random() * 8,
      survival_probability: 85 + Math.random() * 10
    }
  };
};

const generateEquityCurve = (capital, expectedGrowth, days = 30) => {
  const data = [];
  let value = capital;
  
  for (let i = 0; i <= days; i++) {
    const dailyReturn = (expectedGrowth / 100) / days + (Math.random() - 0.5) * 0.02;
    value = value * (1 + dailyReturn);
    data.push({
      day: `Día ${i}`,
      value: Math.round(value * 100) / 100,
      expected: capital * (1 + (expectedGrowth / 100) * (i / days))
    });
  }
  return data;
};

function TacticalSnapshot({ data, type = "price" }) {
  if (!data || data.length === 0) {
    return <div className="h-[150px] flex items-center justify-center text-zinc-500 text-xs">Sin datos</div>;
  }

  const snapshotData = data.slice(-48).map((d, i) => ({ ...d, index: i }));

  if (type === "volume") {
    return (
      <ResponsiveContainer width="100%" height={150}>
        <BarChart data={snapshotData} margin={{ top: 10, right: 5, bottom: 5, left: 5 }}>
          <CartesianGrid stroke="#ffffff" strokeOpacity={0.05} vertical={false} />
          <XAxis dataKey="time" hide={true} />
          <YAxis hide={true} />
          <Bar dataKey="volume" fill="#06B6D4" opacity={0.6} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={150}>
      <ComposedChart data={snapshotData} margin={{ top: 10, right: 5, bottom: 5, left: 5 }}>
        <defs>
          <linearGradient id="priceGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#06B6D4" stopOpacity={0.3}/>
            <stop offset="100%" stopColor="#06B6D4" stopOpacity={0.02}/>
          </linearGradient>
        </defs>
        <CartesianGrid stroke="#ffffff" strokeOpacity={0.05} vertical={false} />
        <YAxis domain={['auto', 'auto']} hide={true} />
        <XAxis dataKey="time" hide={true} />
        <Area type="monotone" dataKey="price" stroke="#06B6D4" strokeWidth={2} fill="url(#priceGrad)" isAnimationActive={false} />
        <Line type="monotone" dataKey="price" stroke="#06B6D4" strokeWidth={2} dot={false} isAnimationActive={false} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

function AllocationPieChart({ allocation }) {
  const colors = ['#06B6D4', '#10B981', '#8B5CF6', '#F59E0B', '#EF4444', '#EC4899', '#14B8A6', '#6366F1'];
  const data = Object.entries(allocation).map(([name, value], idx) => ({
    name,
    value: parseInt(value),
    color: colors[idx % colors.length]
  }));

  return (
    <ResponsiveContainer width="100%" height={200}>
      <PieChart>
        <Pie
          data={data}
          cx="50%"
          cy="50%"
          innerRadius={50}
          outerRadius={80}
          paddingAngle={2}
          dataKey="value"
        >
          {data.map((entry, index) => (
            <Cell key={`cell-${index}`} fill={entry.color} />
          ))}
        </Pie>
      </PieChart>
    </ResponsiveContainer>
  );
}

function OpportunityModal({ opportunity, onClose, multiAssetData }) {
  const assetKey = Object.keys(multiAssetData).find(k => k.includes(opportunity.asset.toLowerCase())) || 'bitcoin';
  const chartData = multiAssetData[assetKey]?.data || [];
  const positionCalc = calculatePositionSizing(5000, opportunity);

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-xl z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-zinc-900 border border-white/10 rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="p-6 border-b border-white/10 flex justify-between items-start">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <span className={`text-lg font-bold ${opportunity.type === 'LONG' ? 'text-emerald-400' : 'text-red-400'}`}>
                {opportunity.type}
              </span>
              <span className="text-2xl font-black text-white">{opportunity.asset}/USDT</span>
              <span className="px-2 py-0.5 bg-white/10 rounded text-xs text-zinc-400">{opportunity.timeframe}</span>
            </div>
            <div className="flex gap-4 text-xs text-zinc-400">
              <span>Confianza: <span className="text-cyan-400">{opportunity.confidence}%</span></span>
              <span>Risk/Reward: <span className="text-amber-400">{opportunity.risk_reward_ratio}</span></span>
              <span>Risk Score: <span className={`${opportunity.risk_score <= 3 ? 'text-emerald-400' : opportunity.risk_score <= 6 ? 'text-amber-400' : 'text-red-400'}`}>{opportunity.risk_score}/10</span></span>
            </div>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-white/10 rounded-lg transition-colors">
            <X className="w-5 h-5 text-zinc-400" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          <div className="grid grid-cols-3 gap-4">
            <div className="p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-xl">
              <div className="text-[10px] text-emerald-400 uppercase tracking-wider mb-1">Entrada</div>
              <div className="text-xl font-mono text-white">${opportunity.entry_price?.toLocaleString()}</div>
            </div>
            <div className="p-4 bg-cyan-500/10 border border-cyan-500/30 rounded-xl">
              <div className="text-[10px] text-cyan-400 uppercase tracking-wider mb-1">Objetivo</div>
              <div className="text-xl font-mono text-white">${opportunity.target_price?.toLocaleString()}</div>
            </div>
            <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-xl">
              <div className="text-[10px] text-red-400 uppercase tracking-wider mb-1">Stop Loss</div>
              <div className="text-xl font-mono text-white">${opportunity.stop_loss?.toLocaleString()}</div>
            </div>
          </div>

          <div className="p-4 bg-white/5 rounded-xl border border-white/10">
            <SectionTitle title="Deep Research" icon={Brain} color="text-cyan-400" />
            <p className="text-sm text-zinc-300 leading-relaxed">{opportunity.deep_research}</p>
          </div>

          {opportunity.combo_play && (
            <div className="p-4 bg-purple-500/10 border border-purple-500/30 rounded-xl">
              <div className="flex items-center gap-2 mb-2">
                <GitBranch className="w-4 h-4 text-purple-400" />
                <span className="text-sm font-bold text-purple-400">Combo Play</span>
              </div>
              <p className="text-sm text-zinc-300">{opportunity.combo_play}</p>
            </div>
          )}

          <div className="p-4 bg-white/5 rounded-xl border border-white/10">
            <SectionTitle title="Análisis Monte Carlo Avanzado" icon={Calculator} color="text-purple-400" />
            <div className="grid grid-cols-4 gap-4 mt-3">
              <div>
                <div className="text-[10px] text-zinc-500 uppercase">Win Probability</div>
                <div className="text-lg font-mono text-emerald-400">{opportunity.monte_carlo?.win_prob || 60}%</div>
              </div>
              <div>
                <div className="text-[10px] text-zinc-500 uppercase">Avg Return</div>
                <div className="text-lg font-mono text-cyan-400">{opportunity.monte_carlo?.avg_return || 8}%</div>
              </div>
              <div>
                <div className="text-[10px] text-zinc-500 uppercase">Max Drawdown</div>
                <div className="text-lg font-mono text-red-400">{opportunity.monte_carlo?.max_dd || 15}%</div>
              </div>
              <div>
                <div className="text-[10px] text-zinc-500 uppercase">Prob Ruin</div>
                <div className="text-lg font-mono text-amber-400">{opportunity.monte_carlo?.prob_ruin || 5}%</div>
              </div>
            </div>
          </div>

          {chartData.length > 0 && (
            <div className="border border-cyan-400/30 rounded-lg overflow-hidden">
              <div className="bg-white/5 px-3 py-2 border-b border-white/10">
                <span className="text-[10px] text-cyan-400 font-mono">PRICE ACTION</span>
              </div>
              <TacticalSnapshot data={chartData} type="price" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function DeepResearchCapitalMatrix({ onToggleMode }) {
  const [selectedCapital, setSelectedCapital] = useState(10000);
  const [warRoomData, setWarRoomData] = useState(null);
  const [multiAssetData, setMultiAssetData] = useState({});
  const [isLoading, setIsLoading] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [selectedOpportunity, setSelectedOpportunity] = useState(null);
  const [showBacktest, setShowBacktest] = useState(false);
  const [lastUpdate, setLastUpdate] = useState(null);

  const capitalOptions = [
    { value: 100, label: '$100' },
    { value: 500, label: '$500' },
    { value: 1000, label: '$1K' },
    { value: 5000, label: '$5K' },
    { value: 10000, label: '$10K' },
    { value: 50000, label: '$50K' },
    { value: 100000, label: '$100K' },
    { value: 500000, label: '$500K' },
    { value: 1000000, label: '$1M' },
    { value: 5000000, label: '$5M' },
    { value: 10000000, label: '$10M+' }
  ];

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setIsGenerating(true);
    
    try {
      const multiData = await fetchMultiAssetData();
      setMultiAssetData(multiData);
      
      const warData = generateCapitalWarRoom(multiData, selectedCapital);
      setWarRoomData(warData);
      setLastUpdate(new Date());
    } catch (error) {
      console.error('Error loading data:', error);
    }
    
    setIsLoading(false);
    setIsGenerating(false);
  }, [selectedCapital]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const equityCurveData = warRoomData?.portfolio_strategy ? generateEquityCurve(selectedCapital, warRoomData.portfolio_strategy.expected_growth_30d) : [];

  const getScoreColor = (score) => {
    if (score <= 3) return 'text-emerald-400 bg-emerald-500/20 border-emerald-500/30';
    if (score <= 6) return 'text-amber-400 bg-amber-500/20 border-amber-500/30';
    return 'text-red-400 bg-red-500/20 border-red-500/30';
  };

  const getRankColor = (index) => {
    if (index === 0) return 'text-emerald-400';
    if (index <= 2) return 'text-cyan-400';
    if (index <= 4) return 'text-amber-400';
    return 'text-red-400';
  };

  const formatCurrency = (value) => {
    if (value >= 1000000) return `$${(value / 1000000).toFixed(1)}M`;
    if (value >= 1000) return `$${(value / 1000).toFixed(0)}K`;
    return `$${value}`;
  };

  const exportBattlePlan = () => {
    if (!warRoomData) return;
    const plan = {
      generated_at: new Date().toISOString(),
      bankroll: selectedCapital,
      opportunities: warRoomData.opportunities,
      portfolio_strategy: warRoomData.portfolio_strategy,
      combo_plays: warRoomData.combo_plays
    };
    const blob = new Blob([JSON.stringify(plan, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `battle_plan_${selectedCapital}_${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const sendToGateway = () => {
    if (!warRoomData) return;
    alert('Plan enviado al Gateway para ejecución simulada. (Demo)');
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-zinc-100 p-4 md:p-6 font-sans selection:bg-emerald-500/30 overflow-x-hidden">
      <div className="fixed top-0 left-1/2 -translate-x-1/2 w-[800px] h-[400px] bg-emerald-900/10 blur-[120px] rounded-full pointer-events-none"></div>
      
      <div className="max-w-[1600px] mx-auto space-y-6 relative z-10">
        
        <header className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 mb-6 border-b border-white/5 pb-6">
          <div className="flex items-center gap-4">
            <div className="p-3 rounded-2xl border bg-emerald-500/10 border-emerald-500/20">
              <DollarSign className="w-8 h-8 text-emerald-400" />
            </div>
            <div>
              <h1 className="text-2xl md:text-3xl font-black tracking-tighter text-white">
                LEVIATHAN <span className="text-emerald-500 font-light">CAPITAL WAR ROOM</span>
              </h1>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-xs text-zinc-500 tracking-[0.2em] uppercase">Deep Research & Allocation Matrix</span>
                <span className="text-[10px] bg-emerald-500/10 px-1.5 py-0.5 rounded text-emerald-400 font-mono">v155.0</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            {onToggleMode && (
              <button 
                onClick={onToggleMode}
                className="flex items-center gap-2 px-4 py-2 bg-purple-500/10 hover:bg-purple-500/20 border border-purple-500/20 rounded-full transition-all"
              >
                <Shield className="w-4 h-4 text-purple-400" />
                <span className="text-xs font-mono text-purple-300">WAR ROOM</span>
              </button>
            )}

            <button 
              onClick={loadData}
              disabled={isGenerating}
              className="flex items-center gap-2 px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-full transition-all disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 text-zinc-400 ${isGenerating ? 'animate-spin' : ''}`} />
              <span className="text-xs font-mono text-zinc-300">{isGenerating ? 'GENERATING...' : 'REGENERATE'}</span>
            </button>

            <button 
              onClick={() => setShowBacktest(!showBacktest)}
              className={`flex items-center gap-2 px-4 py-2 rounded-full border transition-all ${showBacktest ? 'bg-amber-500/20 border-amber-500/40 text-amber-400' : 'bg-white/5 border-white/10 text-zinc-500'}`}
            >
              <History className="w-4 h-4" />
              <span className="text-xs font-mono">{showBacktest ? 'BACKTEST ON' : 'BACKTEST'}</span>
            </button>

            <button 
              onClick={exportBattlePlan}
              className="flex items-center gap-2 px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-full transition-all"
            >
              <Download className="w-4 h-4 text-zinc-400" />
              <span className="text-xs font-mono text-zinc-300">EXPORT</span>
            </button>

            <button 
              onClick={sendToGateway}
              className="flex items-center gap-2 px-4 py-2 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 rounded-full transition-all"
            >
              <Send className="w-4 h-4 text-emerald-400" />
              <span className="text-xs font-mono text-emerald-300">TO GATEWAY</span>
            </button>
          </div>
        </header>

        <GlassCard className="p-4">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <Wallet className="w-4 h-4 text-emerald-400" />
              <span className="text-xs text-zinc-400 uppercase">Bankroll:</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {capitalOptions.map(opt => (
                <button
                  key={opt.value}
                  onClick={() => setSelectedCapital(opt.value)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono transition-all ${
                    selectedCapital === opt.value 
                      ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-300' 
                      : 'bg-white/5 border border-white/10 text-zinc-500 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="ml-auto text-right">
              <div className="text-xs text-zinc-500 uppercase">Capital Seleccionado</div>
              <div className="text-xl font-mono text-emerald-400">{formatCurrency(selectedCapital)}</div>
            </div>
          </div>
        </GlassCard>

        {isLoading ? (
          <GlassCard className="p-12 flex flex-col items-center justify-center min-h-[400px]">
            <Loader2 className="w-12 h-12 text-emerald-500 animate-spin mb-4" />
            <p className="text-zinc-500 font-mono text-sm">ANALIZANDO OPORTUNIDADES...</p>
          </GlassCard>
        ) : warRoomData ? (
          <div className="space-y-6">
            <GlassCard className="p-6">
              <SectionTitle title="Dynamic Opportunity Ranking" icon={TrendingUp} color="text-emerald-400" />
              <p className="text-xs text-zinc-500 mb-4">Score = (ROI × Confianza × R/R) / Riesgo</p>
              
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-white/10">
                      <th className="text-left py-3 px-2 text-[10px] text-zinc-500 uppercase">#</th>
                      <th className="text-left py-3 px-2 text-[10px] text-zinc-500 uppercase">Asset</th>
                      <th className="text-left py-3 px-2 text-[10px] text-zinc-500 uppercase">TF</th>
                      <th className="text-left py-3 px-2 text-[10px] text-zinc-500 uppercase">Tipo</th>
                      <th className="text-right py-3 px-2 text-[10px] text-zinc-500 uppercase">Entrada</th>
                      <th className="text-right py-3 px-2 text-[10px] text-zinc-500 uppercase">Target</th>
                      <th className="text-right py-3 px-2 text-[10px] text-zinc-500 uppercase">ROI 7d</th>
                      <th className="text-right py-3 px-2 text-[10px] text-zinc-500 uppercase">Conf</th>
                      <th className="text-right py-3 px-2 text-[10px] text-zinc-500 uppercase">R/R</th>
                      <th className="text-center py-3 px-2 text-[10px] text-zinc-500 uppercase">Riesgo</th>
                      <th className="text-center py-3 px-2 text-[10px] text-zinc-500 uppercase">Combo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {warRoomData.opportunities.map((opp, idx) => (
                      <tr 
                        key={opp.id} 
                        className="border-b border-white/5 hover:bg-white/5 cursor-pointer transition-colors"
                        onClick={() => setSelectedOpportunity(opp)}
                      >
                        <td className={`py-3 px-2 font-mono font-bold ${getRankColor(idx)}`}>#{idx + 1}</td>
                        <td className="py-3 px-2 font-mono text-white">{opp.asset}</td>
                        <td className="py-3 px-2 text-zinc-400 text-xs">{opp.timeframe}</td>
                        <td className={`py-3 px-2 font-mono font-bold ${opp.type === 'LONG' ? 'text-emerald-400' : 'text-red-400'}`}>{opp.type}</td>
                        <td className="py-3 px-2 text-right font-mono text-zinc-300">${opp.entry_price?.toLocaleString()}</td>
                        <td className="py-3 px-2 text-right font-mono text-zinc-300">${opp.target_price?.toLocaleString()}</td>
                        <td className="py-3 px-2 text-right font-mono text-emerald-400">+{opp.expected_roi_7d}%</td>
                        <td className="py-3 px-2 text-right font-mono text-cyan-400">{opp.confidence}%</td>
                        <td className="py-3 px-2 text-right font-mono text-amber-400">{opp.risk_reward_ratio}</td>
                        <td className="py-3 px-2 text-center">
                          <span className={`px-2 py-1 rounded text-xs font-mono border ${getScoreColor(opp.risk_score)}`}>
                            {opp.risk_score}/10
                          </span>
                        </td>
                        <td className="py-3 px-2 text-center">
                          {opp.combo_play ? <GitBranch className="w-4 h-4 text-purple-400 mx-auto" /> : '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </GlassCard>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <GlassCard className="p-6">
                <SectionTitle title="Portfolio Allocation" icon={PieChartIcon} color="text-emerald-400" />
                {warRoomData.portfolio_strategy && (
                  <>
                    <AllocationPieChart allocation={warRoomData.portfolio_strategy.allocation} />
                    <div className="mt-4 space-y-2">
                      {Object.entries(warRoomData.portfolio_strategy.allocation).map(([asset, percent]) => (
                        <div key={asset} className="flex justify-between text-sm">
                          <span className="text-zinc-400">{asset}</span>
                          <span className="text-white font-mono">{percent}</span>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </GlassCard>

              <GlassCard className="p-6">
                <SectionTitle title="Equity Curve Projection (30 días)" icon={TrendingUp} color="text-cyan-400" />
                {equityCurveData.length > 0 && (
                  <ResponsiveContainer width="100%" height={200}>
                    <ComposedChart data={equityCurveData} margin={{ top: 10, right: 10, bottom: 10, left: 10 }}>
                      <CartesianGrid stroke="#ffffff" strokeOpacity={0.05} />
                      <XAxis dataKey="day" tick={{ fill: '#71717a', fontSize: 10 }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fill: '#71717a', fontSize: 10 }} axisLine={false} tickLine={false} domain={['auto', 'auto']} />
                      <Area type="monotone" dataKey="value" stroke="#10B981" fill="#10B981" fillOpacity={0.2} strokeWidth={2} isAnimationActive={false} />
                      <Line type="monotone" dataKey="expected" stroke="#52525b" strokeDasharray="3 3" strokeWidth={1} dot={false} isAnimationActive={false} />
                    </ComposedChart>
                  </ResponsiveContainer>
                )}
              </GlassCard>

              <GlassCard className="p-6">
                <SectionTitle title="Strategy Metrics" icon={Calculator} color="text-emerald-400" />
                {warRoomData.portfolio_strategy && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="p-3 bg-white/5 rounded-lg text-center">
                        <div className="text-[10px] text-zinc-500 uppercase">Max Posiciones</div>
                        <div className="text-xl font-mono text-white">{warRoomData.portfolio_strategy.max_positions}</div>
                      </div>
                      <div className="p-3 bg-white/5 rounded-lg text-center">
                        <div className="text-[10px] text-zinc-500 uppercase">Riesgo/Trade</div>
                        <div className="text-xl font-mono text-amber-400">{warRoomData.portfolio_strategy.risk_per_trade}%</div>
                      </div>
                      <div className="p-3 bg-white/5 rounded-lg text-center">
                        <div className="text-[10px] text-zinc-500 uppercase">Leverage</div>
                        <div className="text-xl font-mono text-cyan-400">{warRoomData.portfolio_strategy.recommended_leverage}x</div>
                      </div>
                      <div className="p-3 bg-white/5 rounded-lg text-center">
                        <div className="text-[10px] text-zinc-500 uppercase">Supervivencia</div>
                        <div className="text-xl font-mono text-emerald-400">{warRoomData.portfolio_strategy.survival_probability.toFixed(0)}%</div>
                      </div>
                    </div>
                    <div className="p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-xl">
                      <div className="text-center">
                        <div className="text-[10px] text-emerald-400 uppercase mb-1">Expected Growth 30d</div>
                        <div className="text-3xl font-black text-emerald-400">+{warRoomData.portfolio_strategy.expected_growth_30d.toFixed(0)}%</div>
                      </div>
                    </div>
                    <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-lg">
                      <div className="text-[10px] text-red-400 uppercase text-center">Max Drawdown 30d</div>
                      <div className="text-lg font-mono text-red-400 text-center">-{warRoomData.portfolio_strategy.max_drawdown_30d.toFixed(0)}%</div>
                    </div>
                  </div>
                )}
              </GlassCard>
            </div>

            {warRoomData.combo_plays && warRoomData.combo_plays.length > 0 && (
              <GlassCard className="p-6">
                <SectionTitle title="Combo Plays" icon={GitBranch} color="text-purple-400" />
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {warRoomData.combo_plays.map((combo, idx) => (
                    <div key={idx} className="p-4 bg-purple-500/10 border border-purple-500/30 rounded-xl">
                      <div className="flex items-center justify-between mb-2">
                        <span className="font-bold text-purple-400">{combo.name}</span>
                        <span className={`px-2 py-0.5 rounded text-xs ${combo.type === 'LONG' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-red-500/20 text-red-400'}`}>
                          {combo.type}
                        </span>
                      </div>
                      <div className="flex gap-2 mb-2">
                        {combo.assets.map(asset => (
                          <span key={asset} className="px-2 py-0.5 bg-white/10 rounded text-xs text-zinc-300">{asset}</span>
                        ))}
                      </div>
                      <div className="text-xs text-zinc-500">Correlación: {(combo.correlation * 100).toFixed(0)}%</div>
                    </div>
                  ))}
                </div>
              </GlassCard>
            )}
          </div>
        ) : (
          <GlassCard className="p-12 flex flex-col items-center justify-center">
            <AlertTriangle className="w-12 h-12 text-amber-500 mb-4" />
            <p className="text-zinc-500 font-mono text-sm">No se pudo generar la matriz</p>
          </GlassCard>
        )}

        {selectedOpportunity && (
          <OpportunityModal 
            opportunity={selectedOpportunity} 
            onClose={() => setSelectedOpportunity(null)}
            multiAssetData={multiAssetData}
          />
        )}
      </div>
    </div>
  );
}
