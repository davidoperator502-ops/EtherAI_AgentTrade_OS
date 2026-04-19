'use client';

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { 
  ComposedChart, 
  Line, 
  Area, 
  XAxis, 
  YAxis, 
  ResponsiveContainer,
  CartesianGrid,
  ReferenceLine,
  ReferenceArea,
  BarChart,
  Bar
} from 'recharts';
import { calculateRSI, calculateEMA, calculateBollingerBands, calculateMACD, calculateAllIndicators } from '@/src/services/technicalIndicators';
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
  ShieldAlert,
  ShieldCheck,
  Share2,
  Send,
  History,
  Sun,
  Play,
  X,
  AlertCircle,
  Activity,
  BarChart3,
  Lock,
  DollarSign
} from 'lucide-react';

const GlassCard = ({ children, className = "", isAlert = false, threatLevel = null }) => {
  const borderColor = threatLevel === 'high' ? 'border-red-500/50' : threatLevel === 'medium' ? 'border-amber-500/50' : 'border-white/10';
  const shadow = threatLevel === 'high' ? 'shadow-[0_0_30px_rgba(239,68,68,0.2)]' : threatLevel === 'medium' ? 'shadow-[0_0_30px_rgba(251,191,36,0.2)]' : 'shadow-2xl';
  
  return (
    <div className={`relative bg-white/[0.02] backdrop-blur-2xl border ${borderColor} ${shadow} rounded-3xl overflow-hidden transition-all duration-500 ${className}`}>
      {isAlert && <div className="absolute inset-0 bg-red-500/5 animate-pulse pointer-events-none"></div>}
      {children}
    </div>
  );
};

const SectionTitle = ({ title, icon: Icon, color = "text-zinc-400" }) => (
  <div className="flex items-center gap-2 mb-3">
    {Icon && <Icon className={`w-4 h-4 ${color}`} />}
    <h2 className="text-xs font-bold uppercase tracking-widest text-zinc-400">
      {title}
    </h2>
  </div>
);

const globalDataCache = {};

const fetchBinanceHistorical = async (symbol, timeframe = '1h', daysBack = 7) => {
  try {
    const formatSymbol = (asset) => {
      const map = { 'bitcoin': 'BTCUSDT', 'ethereum': 'ETHUSDT', 'solana': 'SOLUSDT' };
      return map[asset.toLowerCase()] || 'BTCUSDT';
    };
    const pair = formatSymbol(symbol);

    let startTime, endTime;
    const cacheKey = `${pair}_${timeframe}_${daysBack}`;
    
    if (globalDataCache[cacheKey]) {
      return globalDataCache[cacheKey];
    }
    
    const nowMs = Date.now();
    const intervalMap = { '1h': 168, '4h': 168, '1d': 30 };
    const hourMultiplier = { '1h': 1, '4h': 4, '1d': 24 };
    const intervals = intervalMap[timeframe] || 168;
    const hoursBack = intervals * hourMultiplier[timeframe];
    startTime = nowMs - (hoursBack * 60 * 60 * 1000);
    endTime = nowMs;

    const intervalMs = {
      '1h': 60 * 60 * 1000,
      '4h': 4 * 60 * 60 * 1000,
      '1d': 24 * 60 * 60 * 1000
    }[timeframe] || (60 * 60 * 1000);

    const totalDuration = endTime - startTime;
    const maxCandles = 500;
    const neededCandles = Math.min(maxCandles, Math.ceil(totalDuration / intervalMs) + 1);
    
    const url = `https://api.binance.com/api/v3/klines?symbol=${pair}&interval=${timeframe}&startTime=${startTime}&endTime=${endTime}&limit=${neededCandles}`;
    
    const response = await fetch(url);
    
    if (!response.ok) {
      throw new Error(`Binance API error: ${response.status}`);
    }
    
    const data = await response.json();
    
    if (!data || data.length === 0) {
      return { error: `No hay datos disponibles`, data: [] };
    }
    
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
          if (change > 0) gains += change;
          else losses += Math.abs(change);
        }
        const avgGain = gains / (slice.length - 1);
        const avgLoss = losses / (slice.length - 1);
        const rsi = avgLoss === 0 ? 100 : 100 - (100 / (1 + avgGain / avgLoss));
        rsiValues.push(rsi);
      } else {
        rsiValues.push(50);
      }
    }
    
    const formattedData = data.map((candle, i) => ({
      timestamp: candle[0],
      time: new Date(candle[0]).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }),
      open: parseFloat(candle[1]),
      high: highs[i],
      low: lows[i],
      price: prices[i],
      volume: volumes[i],
      rsi: rsiValues[i]
    }));
    
    globalDataCache[cacheKey] = { data: formattedData, error: null };
    
    return { data: formattedData, error: null };
  } catch (error) {
    console.error("Error fetching Binance data:", error);
    return { error: `Error de conexión: ${error.message}`, data: [] };
  }
};

const fetchMultiAssetData = async () => {
  const assets = ['bitcoin', 'ethereum', 'solana'];
  const results = {};
  
  for (const asset of assets) {
    const result = await fetchBinanceHistorical(asset, '1h', 7);
    if (result.data && result.data.length > 0) {
      const prices = result.data.map(d => d.price);
      const change = ((prices[prices.length - 1] - prices[0]) / prices[0]) * 100;
      results[asset] = {
        price: prices[prices.length - 1],
        change,
        volume: result.data[result.data.length - 1].volume
      };
    }
  }
  
  const btcChange = results.bitcoin?.change || 0;
  const ethChange = results.ethereum?.change || 0;
  const solChange = results.solana?.change || 0;
  
  results.correlation = {
    btc_eth: btcChange && ethChange ? (1 - Math.abs(btcChange - ethChange) / 100) * 100 : 0,
    btc_sol: btcChange && solChange ? (1 - Math.abs(btcChange - solChange) / 100) * 100 : 0,
    eth_sol: ethChange && solChange ? (1 - Math.abs(ethChange - solChange) / 100) * 100 : 0
  };
  
  return results;
};

const generateWarRoomBriefing = (historicalData, asset, multiAssetData) => {
  if (!historicalData || historicalData.length === 0) {
    return getDefaultWarBriefing(asset);
  }

  const prices = historicalData.map(d => d.price);
  const volumes = historicalData.map(d => d.volume);
  const rsis = historicalData.map(d => d.rsi || 50);
  const highs = historicalData.map(d => d.high || d.price * 1.01);
  const lows = historicalData.map(d => d.low || d.price * 0.99);
  
  const firstPrice = prices[0];
  const lastPrice = prices[prices.length - 1];
  const priceChange = ((lastPrice - firstPrice) / firstPrice) * 100;
  
  const avgVolume = volumes.reduce((a, b) => a + b, 0) / volumes.length;
  const volumeChange = ((volumes[volumes.length - 1] - avgVolume) / avgVolume) * 100;
  
  const volatility = Math.sqrt(prices.reduce((sum, p) => sum + Math.pow(p - (prices.reduce((a, b) => a + b, 0) / prices.length), 2), 0) / prices.length);
  const volatilityPercent = (volatility / lastPrice) * 100;
  
  const recentHighs = historicalData.slice(-7).map(d => d.high);
  const recentLows = historicalData.slice(-7).map(d => d.low);
  const supportLevel = Math.min(...recentLows);
  const resistanceLevel = Math.max(...recentHighs);
  
  const currentRSI = rsis[rsis.length - 1];
  const avgRSI = rsis.slice(-14).reduce((a, b) => a + b, 0) / 14;
  
  const ema9 = calculateEMA(prices, 9);
  const ema21 = calculateEMA(prices, 21);
  const ema9Current = ema9 ? ema9[ema9.length - 1] : null;
  const ema21Current = ema21 ? ema21[ema21.length - 1] : null;
  
  const macd = calculateMACD(prices);
  const macdCurrent = macd ? macd.macd[macd.macd.length - 1] : null;
  const macdSignal = macd ? macd.signal[macd.signal.length - 1] : null;
  const macdHist = macd ? macd.histogram[macd.histogram.length - 1] : null;
  
  const bollinger = calculateBollingerBands(prices, 20, 2);
  const bbUpper = bollinger ? bollinger.upper[bollinger.upper.length - 1] : null;
  const bbLower = bollinger ? bollinger.lower[bollinger.lower.length - 1] : null;
  const bbMiddle = bollinger ? bollinger.middle[bollinger.middle.length - 1] : null;
  
  const trend = priceChange > 2 ? "Bullish" : priceChange < -2 ? "Bearish" : "Neutral";
  const volatilityLevel = volatilityPercent > 5 ? "Alta" : volatilityPercent > 2 ? "Media" : "Baja";
  const riskLevel = volatilityPercent > 5 || Math.abs(priceChange) > 5 ? "High" : volatilityPercent > 2 || Math.abs(priceChange) > 2 ? "Medium" : "Low";
  
  const correlationRisk = multiAssetData?.correlation ? 
    Math.max(multiAssetData.correlation.btc_eth, multiAssetData.correlation.btc_sol, multiAssetData.correlation.eth_sol) : 50;

  const rsiCondition = currentRSI < 30 ? "sobrescrito" : currentRSI > 70 ? "sobrecomprado" : "neutral";
  const volumeCondition = volumeChange > 0 ? "al alza" : "a la baja";
  
  const emaTrend = ema9Current && ema21Current ? (ema9Current > ema21Current ? "alcista" : "bajista") : "neutral";
  const macdTrend = macdCurrent && macdSignal ? (macdCurrent > macdSignal ? "bullish" : "bearish") : "neutral";
  const atBollingerBand = lastPrice > bbUpper ? "sobrecompra" : lastPrice < bbLower ? "sobrescrita" : "normal";
  
  let signalType = "WAIT";
  let signalReason = "Sin señal clara";
  let signalRiskReward = "1:1";
  let signalConfidence = 50;
  let signalIndicators = [];
  
  const longScore = (
    (currentRSI < 35 ? 25 : currentRSI < 45 ? 15 : 0) +
    (priceChange < 0 ? 15 : priceChange < 2 ? 5 : 0) +
    (ema9Current > ema21Current ? 20 : 0) +
    (macdCurrent > macdSignal ? 15 : 0) +
    (lastPrice < bbLower ? 20 : lastPrice < bbMiddle ? 10 : 0) +
    (volumeChange > 0 ? 10 : 0)
  );
  
  const shortScore = (
    (currentRSI > 65 ? 25 : currentRSI > 55 ? 15 : 0) +
    (priceChange > 0 ? 15 : priceChange > 2 ? 5 : 0) +
    (ema9Current < ema21Current ? 20 : 0) +
    (macdCurrent < macdSignal ? 15 : 0) +
    (lastPrice > bbUpper ? 20 : lastPrice > bbMiddle ? 10 : 0) +
    (volumeChange > 0 ? 10 : 0)
  );
  
  if (longScore >= 60) {
    signalType = "LONG";
    signalConfidence = Math.min(95, longScore);
    signalRiskReward = longScore >= 80 ? "1:4" : "1:3";
    signalIndicators = [
      currentRSI < 35 ? "RSI sobrevendido" : null,
      ema9Current > ema21Current ? "EMA9 > EMA21" : null,
      macdCurrent > macdSignal ? "MACD bullish" : null,
      lastPrice < bbLower ? "En Banda Bollinger inferior" : null
    ].filter(Boolean);
    signalReason = `${signalIndicators.join(" + ")}. Potencial rebote desde soporte.`;
  } else if (shortScore >= 60) {
    signalType = "SHORT";
    signalConfidence = Math.min(95, shortScore);
    signalRiskReward = shortScore >= 80 ? "1:4" : "1:3";
    signalIndicators = [
      currentRSI > 65 ? "RSI sobrecomprado" : null,
      ema9Current < ema21Current ? "EMA9 < EMA21" : null,
      macdCurrent < macdSignal ? "MACD bearish" : null,
      lastPrice > bbUpper ? "En Banda Bollinger superior" : null
    ].filter(Boolean);
    signalReason = `${signalIndicators.join(" + ")}. Corrección esperada.`;
  } else if (longScore > shortScore && longScore >= 40) {
    signalType = "LONG";
    signalConfidence = 40 + longScore * 0.3;
    signalRiskReward = "1:2";
    signalReason = `Señal débil: RSI ${currentRSI.toFixed(0)}, EMA ${emaTrend}. Esperar confirmación.`;
  } else if (shortScore > longScore && shortScore >= 40) {
    signalType = "SHORT";
    signalConfidence = 40 + shortScore * 0.3;
    signalRiskReward = "1:2";
    signalReason = `Señal débil: RSI ${currentRSI.toFixed(0)}, EMA ${emaTrend}. Esperar confirmación.`;
  } else {
    signalReason = `Mercado en rango. RSI: ${currentRSI.toFixed(0)}, EMA: ${emaTrend}, MACD: ${macdTrend}. Sin confluencia clara.`;
  }

  return {
    headline: `${riskLevel === 'High' ? '⚠️ ALERTA' : signalType === 'LONG' ? '🟢 SEÑAL LONG' : signalType === 'SHORT' ? '🔴 SEÑAL SHORT' : '⚪ NEUTRAL'} ${asset.toUpperCase()}`,
    executive_summary: riskLevel === 'High' 
      ? `Riesgo alto: volatilidad ${volatilityPercent.toFixed(1)}%. RSI en ${currentRSI.toFixed(0)} (${rsiCondition}). Confianza: ${signalConfidence.toFixed(0)}%.`
      : `Mercado ${trend.toLowerCase()}. RSI ${currentRSI.toFixed(0)} (${rsiCondition}). EMA: ${emaTrend}. MACD: ${macdTrend}. Confianza: ${signalConfidence.toFixed(0)}%.`,
    autopsy: `Durante la última semana, ${asset.toUpperCase()} movió ${priceChange > 0 ? '+' : ''}${priceChange.toFixed(2)}% desde $${firstPrice.toFixed(2)} hasta $${lastPrice.toFixed(2)}. La volatilidad se mantiene en ${volatilityLevel.toLowerCase()} (${volatilityPercent.toFixed(2)}%). Bollinger: precio en zona ${atBollingerBand}.`,
    current_state: `Precio: $${lastPrice.toFixed(2)}. RSI ${currentRSI.toFixed(1)} (${rsiCondition}). EMA9: $${ema9Current?.toFixed(2) || 'N/A'}, EMA21: $${ema21Current?.toFixed(2) || 'N/A'}. MACD: ${macdHist?.toFixed(2) || 'N/A'}. Volumen ${volumeChange > 0 ? 'creciendo' : 'disminuyendo'} (${volumeChange > 0 ? '+' : ''}${volumeChange.toFixed(1)}%).`,
    forecast: `Soporte: $${supportLevel.toFixed(2)}, Resistencia: $${resistanceLevel.toFixed(2)}. BB Superior: $${bbUpper?.toFixed(2) || 'N/A'}, BB Inferior: $${bbLower?.toFixed(2) || 'N/A'}. ${signalType !== 'WAIT' ? `Señal ${signalType} con ${signalConfidence.toFixed(0)}% de confianza. R:R ${signalRiskReward}.` : 'Esperando confirmación de momentum.'}`,
    threat_matrix: {
      risk_level: riskLevel,
      volatility: volatilityLevel,
      correlation_risk: Math.round(correlationRisk)
    },
    actionable_signals: [
      {
        type: signalType,
        price_level: lastPrice,
        confidence: Math.round(signalConfidence),
        reason: signalReason,
        risk_reward: signalRiskReward,
        indicators: signalIndicators,
        stop_loss: signalType === "LONG" ? supportLevel : signalType === "SHORT" ? resistanceLevel : null,
        take_profit: signalType === "LONG" ? resistanceLevel : signalType === "SHORT" ? supportLevel : null
      }
    ],
    annotations: [
      { type: "support", price: supportLevel, label: "SOPORTE" },
      { type: "resistance", price: resistanceLevel, label: "RESISTENCIA" },
      { type: "liquidity", price: lastPrice, label: "PRECIO ACTUAL" },
      { type: "bb_upper", price: bbUpper, label: "BB UPPER" },
      { type: "bb_lower", price: bbLower, label: "BB LOWER" }
    ]
  };
};

const getDefaultWarBriefing = (asset, data = {}) => {
  const { 
    priceChange = 0, currentRSI = 50, volatilityLevel = "Media", 
    riskLevel = "Medium", sentimentScore = 0, supportLevel = 0, 
    resistanceLevel = 0, lastPrice = 0, correlationRisk = 50 
  } = data;
  
  return {
    headline: `${riskLevel === 'High' ? '⚠️ ALERTA' : 'ANÁLISIS'} ${asset.toUpperCase()}`,
    executive_summary: riskLevel === 'High' ? "Riesgo elevado detectado. Precaución máxima." : "Mercado estable. Oportunidades identificadas.",
    autopsy: `El mercado de ${asset.toUpperCase()} presentó un cambio de ${priceChange.toFixed(2)}% durante la última semana. La volatilidad se mantiene en niveles ${volatilityLevel.toLowerCase()}.`,
    current_state: `Precio actual: $${lastPrice.toFixed(2)}. RSI en ${currentRSI.toFixed(1)} indica condición ${currentRSI < 35 ? 'sobrevendida' : currentRSI > 65 ? 'sobrecomprada' : 'neutral'}.`,
    forecast: `Soporte en $${supportLevel.toFixed(2)}, resistencia en $${resistanceLevel.toFixed(2)}. Esperando confirmación de momentum.`,
    threat_matrix: {
      risk_level: riskLevel,
      volatility: volatilityLevel,
      correlation_risk: correlationRisk
    },
    actionable_signals: [
      {
        type: currentRSI < 35 ? "LONG" : currentRSI > 65 ? "SHORT" : "WAIT",
        price_level: lastPrice,
        confidence: Math.min(95, 50 + Math.abs(priceChange) * 2),
        reason: currentRSI < 35 ? "RSI sobrevendido - potencial rebote" : currentRSI > 65 ? "RSI sobrecomprado" : "Esperando señal",
        risk_reward: currentRSI < 35 ? "1:2" : "1:1"
      }
    ],
    annotations: [
      { type: "support", price: supportLevel, label: "SOPORTE" },
      { type: "resistance", price: resistanceLevel, label: "RESISTENCIA" }
    ]
  };
};

function TacticalSnapshot({ data, type = "price", annotations = [], currentPrice }) {
  if (!data || data.length === 0) {
    return (
      <div className="h-[200px] flex items-center justify-center text-zinc-500 text-xs">
        <Lock className="w-4 h-4 mr-2" />
        Datos encriptados
      </div>
    );
  }

  const snapshotData = data.slice(-48).map((d, i) => ({ ...d, index: i }));
  const currentRsi = data[data.length - 1]?.rsi || 50;

  const supportAnnotation = annotations.find(a => a.type === 'support');
  const resistanceAnnotation = annotations.find(a => a.type === 'resistance');
  const liquidityAnnotation = annotations.find(a => a.type === 'liquidity');

  if (type === "rsi") {
    return (
      <ResponsiveContainer width="100%" height={200}>
        <ComposedChart data={snapshotData} margin={{ top: 10, right: 5, bottom: 5, left: 5 }}>
          <defs>
            <linearGradient id="rsiGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#8B5CF6" stopOpacity={0.3}/>
              <stop offset="100%" stopColor="#8B5CF6" stopOpacity={0.02}/>
            </linearGradient>
          </defs>
          <CartesianGrid stroke="#ffffff" strokeOpacity={0.05} vertical={false} />
          <YAxis domain={[0, 100]} hide={true} />
          <XAxis dataKey="time" hide={true} />
          <ReferenceLine y={70} stroke="#EF4444" strokeDasharray="3 3" strokeWidth={1} />
          <ReferenceLine y={30} stroke="#10B981" strokeDasharray="3 3" strokeWidth={1} />
          <ReferenceLine y={50} stroke="#52525b" strokeDasharray="1 1" strokeWidth={0.5} />
          <Area type="monotone" dataKey="rsi" stroke="#8B5CF6" strokeWidth={2} fill="url(#rsiGrad)" isAnimationActive={false} />
          <Line type="monotone" dataKey="rsi" stroke="#8B5CF6" strokeWidth={2} dot={false} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    );
  }

  if (type === "volume") {
    return (
      <ResponsiveContainer width="100%" height={200}>
        <BarChart data={snapshotData} margin={{ top: 10, right: 5, bottom: 5, left: 5 }}>
          <CartesianGrid stroke="#ffffff" strokeOpacity={0.05} vertical={false} />
          <XAxis dataKey="time" hide={true} />
          <YAxis hide={true} />
          <Bar dataKey="volume" fill="#06B6D4" opacity={0.7} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={200}>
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
        
        {supportAnnotation && (
          <ReferenceLine y={supportAnnotation.price} stroke="#10B981" strokeDasharray="4 4" strokeWidth={1.5} label={{ value: supportAnnotation.label, position: 'insideTopLeft', fill: '#10B981', fontSize: 8 }} />
        )}
        {resistanceAnnotation && (
          <ReferenceLine y={resistanceAnnotation.price} stroke="#EF4444" strokeDasharray="4 4" strokeWidth={1.5} label={{ value: resistanceAnnotation.label, position: 'insideBottomLeft', fill: '#EF4444', fontSize: 8 }} />
        )}
        
        <Area type="monotone" dataKey="price" stroke="#06B6D4" strokeWidth={2} fill="url(#priceGrad)" isAnimationActive={false} />
        <Line type="monotone" dataKey="price" stroke="#06B6D4" strokeWidth={2} dot={false} isAnimationActive={false} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

function ThreatMatrix({ threatMatrix, priceChange, volumeChange, correlationRisk }) {
  const getCellColor = (value, type) => {
    if (type === 'risk') {
      return value === 'High' ? 'bg-red-500/30 text-red-400' : value === 'Medium' ? 'bg-amber-500/30 text-amber-400' : 'bg-emerald-500/30 text-emerald-400';
    }
    if (type === 'volatility') {
      return value === 'Alta' ? 'bg-red-500/30 text-red-400' : value === 'Media' ? 'bg-amber-500/30 text-amber-400' : 'bg-emerald-500/30 text-emerald-400';
    }
    return value > 70 ? 'bg-red-500/30 text-red-400' : value > 40 ? 'bg-amber-500/30 text-amber-400' : 'bg-emerald-500/30 text-emerald-400';
  };

  return (
    <div className="grid grid-cols-3 gap-2">
      <div className={`p-3 rounded-lg border border-white/10 ${getCellColor(threatMatrix?.risk_level || 'Low', 'risk')}`}>
        <div className="text-[10px] uppercase tracking-wider mb-1 opacity-70">Riesgo</div>
        <div className="text-sm font-bold">
          {threatMatrix?.risk_level === 'High' ? <><ShieldAlert className="w-4 h-4 inline mr-1" />ALTO</> : 
           threatMatrix?.risk_level === 'Medium' ? <><Shield className="w-4 h-4 inline mr-1" />MEDIO</> : 
           <><ShieldCheck className="w-4 h-4 inline mr-1" />BAJO</>}
        </div>
      </div>
      <div className={`p-3 rounded-lg border border-white/10 ${getCellColor(threatMatrix?.volatility || 'Baja', 'volatility')}`}>
        <div className="text-[10px] uppercase tracking-wider mb-1 opacity-70">Volatilidad</div>
        <div className="text-sm font-bold">{threatMatrix?.volatility || 'Baja'}</div>
      </div>
      <div className={`p-3 rounded-lg border border-white/10 ${getCellColor(correlationRisk || 50, 'correlation')}`}>
        <div className="text-[10px] uppercase tracking-wider mb-1 opacity-70">Correlación</div>
        <div className="text-sm font-bold">{correlationRisk?.toFixed(0) || 50}%</div>
      </div>
    </div>
  );
}

export default function WarRoomOmniscience({ onToggleMode, onToggleCapital, onToggleBroadcast }) {
  const [selectedAsset, setSelectedAsset] = useState('bitcoin');
  const [chartData, setChartData] = useState([]);
  const [multiAssetData, setMultiAssetData] = useState(null);
  const [briefing, setBriefing] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isVoiceOn, setIsVoiceOn] = useState(false);
  const [showAssetDropdown, setShowAssetDropdown] = useState(false);
  const [lastUpdate, setLastUpdate] = useState(null);
  const [briefingHistory, setBriefingHistory] = useState([]);
  const [isStreaming, setIsStreaming] = useState(false);

  const assets = [
    { id: 'bitcoin', symbol: 'BTC', name: 'Bitcoin', icon: '₿' },
    { id: 'ethereum', symbol: 'ETH', name: 'Ethereum', icon: 'Ξ' },
    { id: 'solana', symbol: 'SOL', name: 'Solana', icon: '◎' }
  ];

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setIsGenerating(true);
    setIsStreaming(true);
    
    try {
      const [result, multiData] = await Promise.all([
        fetchBinanceHistorical(selectedAsset, '1h', 7),
        fetchMultiAssetData()
      ]);
      
      setMultiAssetData(multiData);
      
      if (result.data && result.data.length > 0) {
        setChartData(result.data);
        
        const briefingData = generateWarRoomBriefing(result.data, selectedAsset, multiData);
        setBriefing(briefingData);
        setLastUpdate(new Date());
        
        setBriefingHistory(prev => [{
          asset: selectedAsset,
          headline: briefingData.headline,
          timestamp: new Date(),
          summary: briefingData.executive_summary
        }, ...prev].slice(0, 10));
      } else {
        const mockData = [];
        let price = selectedAsset === 'bitcoin' ? 67000 : selectedAsset === 'ethereum' ? 3500 : 150;
        for (let i = 168; i >= 0; i--) {
          const timestamp = Date.now() - (i * 60 * 60 * 1000);
          price = price * (1 + (Math.random() - 0.5) * 0.02);
          mockData.push({
            timestamp,
            time: new Date(timestamp).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }),
            price: Math.round(price * 100) / 100,
            volume: Math.round(1000000000 + Math.random() * 5000000000),
            high: price * 1.01,
            low: price * 0.99,
            rsi: 30 + Math.random() * 40
          });
        }
        setChartData(mockData);
        
        const multiMock = {
          bitcoin: { price: 67000, change: 2.5, volume: 1000000000 },
          ethereum: { price: 3500, change: 1.8, volume: 800000000 },
          solana: { price: 150, change: -1.2, volume: 500000000 },
          correlation: { btc_eth: 75, btc_sol: 62, eth_sol: 58 }
        };
        setMultiAssetData(multiMock);
        
        const briefingData = generateWarRoomBriefing(mockData, selectedAsset, multiMock);
        setBriefing(briefingData);
        setLastUpdate(new Date());
      }
    } catch (error) {
      console.error("Error loading data:", error);
    }
    
    setIsLoading(false);
    setIsGenerating(false);
    setTimeout(() => setIsStreaming(false), 500);
  }, [selectedAsset]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('briefingHistory');
        if (saved) {
          const parsed = JSON.parse(saved);
          const fixed = parsed.map(h => ({
            ...h,
            timestamp: h.timestamp ? new Date(h.timestamp) : new Date()
          }));
          setBriefingHistory(fixed);
        }
      } catch {}
    }
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined' && briefingHistory.length > 0) {
      localStorage.setItem('briefingHistory', JSON.stringify(briefingHistory));
    }
  }, [briefingHistory]);

  const currentPrice = chartData.length > 0 ? chartData[chartData.length - 1].price : 0;
  const currentRSI = chartData.length > 0 ? chartData[chartData.length - 1].rsi || 50 : 50;
  const supportLevel = chartData.length > 0 ? Math.min(...chartData.slice(-7).map(d => d.low)) : 0;
  const resistanceLevel = chartData.length > 0 ? Math.max(...chartData.slice(-7).map(d => d.high)) : 0;

  const toggleVoice = () => {
    if (!isVoiceOn && briefing) {
      const text = `${briefing.executive_summary}. ${briefing.forecast}`;
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'es-ES';
      utterance.rate = 0.85;
      utterance.onend = () => setIsVoiceOn(false);
      window.speechSynthesis.speak(utterance);
      setIsVoiceOn(true);
    } else {
      window.speechSynthesis.cancel();
      setIsVoiceOn(false);
    }
  };

  const shareToTelegram = () => {
    if (!briefing) return;
    const text = `🛡️ *WAR ROOM BRIEFING* 🛡️\n\n*${briefing.headline}*\n\n${briefing.executive_summary}\n\n📊 *Estado:* ${briefing.threat_matrix?.risk_level}\n📈 *Precio:* $${currentPrice.toLocaleString()}\n🎯 *Señal:* ${briefing.actionable_signals?.[0]?.type || 'N/A'}\n\n🔗 *Pronóstico:* ${briefing.forecast?.substring(0, 100)}...\n\n_Generado por EtherAI War Room_`;
    const url = `https://t.me/share/url?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank');
  };

  const getTimeSinceUpdate = () => {
    if (!lastUpdate) return 'Nunca';
    const seconds = Math.floor((Date.now() - lastUpdate.getTime()) / 1000);
    if (seconds < 60) return `${seconds}s`;
    const minutes = Math.floor(seconds / 60);
    return `${minutes}min`;
  };

  const getSentimentColor = (score) => {
    if (score > 50) return 'text-emerald-400';
    if (score > 0) return 'text-emerald-300';
    if (score > -50) return 'text-red-300';
    return 'text-red-400';
  };

  const getRiskColor = (level) => {
    if (level === 'High') return 'text-red-400 border-red-500/50';
    if (level === 'Medium') return 'text-amber-400 border-amber-500/50';
    return 'text-emerald-400 border-emerald-500/50';
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-zinc-100 p-3 md:p-4 font-sans selection:bg-cyan-500/30 overflow-x-hidden">
      <div className="fixed top-0 left-1/2 -translate-x-1/2 w-[1000px] h-[500px] bg-red-900/5 blur-[150px] rounded-full pointer-events-none"></div>
      
      <div className="max-w-[1800px] mx-auto space-y-4 relative z-10">
        
        <header className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3 mb-4 border-b border-white/5 pb-4">
          <div className="flex items-center gap-3">
            <div className={`p-2 rounded-xl border ${briefing?.threat_matrix?.risk_level === 'High' ? 'bg-red-500/20 border-red-500/50' : 'bg-cyan-500/10 border-cyan-500/20'}`}>
              {briefing?.threat_matrix?.risk_level === 'High' ? (
                <ShieldAlert className="w-6 h-6 text-red-400 animate-pulse" />
              ) : (
                <Shield className="w-6 h-6 text-cyan-400" />
              )}
            </div>
            <div>
              <h1 className="text-xl md:text-2xl font-black tracking-tighter text-white flex items-center gap-2">
                WAR <span className="text-red-500 font-light">ROOM</span>
                <span className="text-[10px] bg-red-500/20 px-1.5 py-0.5 rounded text-red-400 font-mono">OMNISCIENCE</span>
              </h1>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="text-[10px] text-zinc-500 tracking-[0.2em] uppercase">
                  Leviathan Strategic Command
                </span>
                <span className="text-[9px] bg-white/10 px-1 rounded font-mono">v153.0</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button 
              onClick={loadData}
              disabled={isGenerating}
              className="flex items-center gap-2 px-3 py-1.5 bg-white/5 hover:bg-white/10 border border-white/10 rounded-full transition-all disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-zinc-400 ${isGenerating ? 'animate-spin' : ''}`} />
              <span className="text-xs font-mono text-zinc-300">
                {isStreaming ? 'DECRYPTING...' : 'REGENERATE'}
              </span>
            </button>

            <button 
              onClick={toggleVoice}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-full border transition-all ${isVoiceOn ? 'bg-cyan-500/20 border-cyan-500/40 text-cyan-400' : 'bg-white/5 border-white/10 text-zinc-500 hover:text-white'}`}
            >
              {isVoiceOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span className="text-xs font-mono">{isVoiceOn ? 'VOICE ON' : 'VOICE'}</span>
            </button>

            <button 
              onClick={shareToTelegram}
              className="flex items-center gap-2 px-3 py-1.5 bg-[#229ED9]/20 hover:bg-[#229ED9]/30 border border-[#229ED9]/40 rounded-full transition-all"
            >
              <Send className="w-3.5 h-3.5 text-[#229ED9]" />
              <span className="text-xs font-mono text-[#229ED9]">TELEGRAM</span>
            </button>

            {onToggleCapital && (
              <button 
                onClick={onToggleCapital}
                className="flex items-center gap-2 px-3 py-1.5 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/20 rounded-full transition-all"
              >
                <DollarSign className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-xs font-mono text-emerald-300">CAPITAL</span>
              </button>
            )}

            {onToggleBroadcast && (
              <button 
                onClick={onToggleBroadcast}
                className="flex items-center gap-2 px-3 py-1.5 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/20 rounded-full transition-all"
              >
                <Zap className="w-3.5 h-3.5 text-cyan-400" />
                <span className="text-xs font-mono text-cyan-300">BROADCAST</span>
              </button>
            )}

            {onToggleMode && (
              <button 
                onClick={onToggleMode}
                className="flex items-center gap-2 px-3 py-1.5 bg-purple-500/10 hover:bg-purple-500/20 border border-purple-500/20 rounded-full transition-all"
              >
                <Radar className="w-3.5 h-3.5 text-purple-400" />
                <span className="text-xs font-mono text-purple-300">LIVE</span>
              </button>
            )}
          </div>
        </header>

        <div className="flex justify-center mb-3">
          <div className="relative">
            <button 
              onClick={() => setShowAssetDropdown(!showAssetDropdown)}
              className="flex items-center gap-3 px-5 py-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-full transition-all"
            >
              <span className="text-lg">{assets.find(a => a.id === selectedAsset)?.icon}</span>
              <span className="text-sm font-mono text-white">{selectedAsset.toUpperCase()}</span>
              <ChevronDown className="w-4 h-4 text-zinc-500" />
            </button>
            
            {showAssetDropdown && (
              <div className="absolute top-full mt-2 left-1/2 -translate-x-1/2 bg-zinc-900 border border-white/10 rounded-xl overflow-hidden shadow-2xl z-50">
                {assets.map(asset => (
                  <button
                    key={asset.id}
                    onClick={() => {
                      setSelectedAsset(asset.id);
                      setShowAssetDropdown(false);
                    }}
                    className={`w-full px-5 py-2.5 flex items-center gap-3 hover:bg-white/10 transition-all ${selectedAsset === asset.id ? 'bg-cyan-500/20' : ''}`}
                  >
                    <span className="text-lg">{asset.icon}</span>
                    <span className="text-sm font-mono text-white">{asset.symbol}</span>
                    <span className="text-xs text-zinc-500">{asset.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {isLoading ? (
          <GlassCard className="p-8 flex flex-col items-center justify-center min-h-[400px]" threatLevel={null}>
            <div className="space-y-4 w-full max-w-lg">
              <div className="h-10 bg-zinc-800/50 rounded animate-pulse"></div>
              <div className="h-4 bg-zinc-800/50 rounded animate-pulse w-3/4"></div>
              <div className="h-4 bg-zinc-800/50 rounded animate-pulse w-1/2"></div>
              <div className="grid grid-cols-3 gap-4 mt-6">
                <div className="h-24 bg-zinc-800/30 rounded animate-pulse"></div>
                <div className="h-24 bg-zinc-800/30 rounded animate-pulse"></div>
                <div className="h-24 bg-zinc-800/30 rounded animate-pulse"></div>
              </div>
            </div>
            <div className="flex items-center gap-2 mt-6 text-cyan-400">
              <Loader2 className="w-5 h-5 animate-spin" />
              <span className="text-xs font-mono tracking-widest">DECRYPTING INTELLIGENCE...</span>
            </div>
          </GlassCard>
        ) : briefing ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            
            <div className="lg:col-span-3 space-y-4">
              <GlassCard className="p-4" threatLevel={briefing.threat_matrix?.risk_level?.toLowerCase()}>
                <SectionTitle title="Executive Summary" icon={AlertCircle} color="text-zinc-400" />
                <div className={`text-lg font-black tracking-tight mb-2 ${getRiskColor(briefing.threat_matrix?.risk_level)}`}>
                  {briefing.headline}
                </div>
                <p className="text-sm text-zinc-300 font-light leading-relaxed">
                  {briefing.executive_summary}
                </p>
                
                <div className="mt-4 pt-4 border-t border-white/10">
                  <ThreatMatrix 
                    threatMatrix={briefing.threat_matrix}
                    priceChange={multiAssetData?.[selectedAsset]?.change || 0}
                    volumeChange={0}
                    correlationRisk={multiAssetData?.correlation ? Math.max(multiAssetData.correlation.btc_eth, multiAssetData.correlation.btc_sol, multiAssetData.correlation.eth_sol) : 50}
                  />
                </div>
              </GlassCard>

              {multiAssetData && (
                <GlassCard className="p-4">
                  <SectionTitle title="Multi-Asset Correlation" icon={BarChart3} color="text-zinc-400" />
                  <div className="space-y-2">
                    {Object.entries(multiAssetData).filter(([k]) => k !== 'correlation').map(([key, val]) => (
                      <div key={key} className="flex justify-between items-center p-2 bg-white/5 rounded-lg">
                        <span className="text-xs text-zinc-400 uppercase">{key}</span>
                        <div className="text-right">
                          <div className="text-sm font-mono text-white">${val.price?.toLocaleString()}</div>
                          <div className={`text-[10px] font-mono ${val.change > 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                            {val.change > 0 ? '+' : ''}{val.change?.toFixed(2)}%
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 pt-3 border-t border-white/10 grid grid-cols-3 gap-2 text-[10px]">
                    <div className="text-center">
                      <div className="text-zinc-500">BTC-ETH</div>
                      <div className="text-cyan-400 font-mono">{multiAssetData.correlation?.btc_eth?.toFixed(0)}%</div>
                    </div>
                    <div className="text-center">
                      <div className="text-zinc-500">BTC-SOL</div>
                      <div className="text-cyan-400 font-mono">{multiAssetData.correlation?.btc_sol?.toFixed(0)}%</div>
                    </div>
                    <div className="text-center">
                      <div className="text-zinc-500">ETH-SOL</div>
                      <div className="text-cyan-400 font-mono">{multiAssetData.correlation?.eth_sol?.toFixed(0)}%</div>
                    </div>
                  </div>
                </GlassCard>
              )}

              <GlassCard className="p-4">
                <SectionTitle title="Briefing History" icon={History} color="text-zinc-400" />
                <div className="space-y-2 max-h-[200px] overflow-y-auto">
                  {briefingHistory.length > 0 ? (
                    briefingHistory.map((h, idx) => {
                      const ts = h.timestamp instanceof Date ? h.timestamp : (h.timestamp ? new Date(h.timestamp) : null);
                      return (
                        <div key={idx} className="p-2 bg-white/5 rounded-lg text-xs">
                          <div className="flex justify-between mb-1">
                            <span className="text-cyan-400 font-mono">{h.asset?.toUpperCase()}</span>
                            <span className="text-zinc-500">{ts ? ts.toLocaleTimeString() : 'N/A'}</span>
                          </div>
                          <div className="text-zinc-300 truncate">{h.headline}</div>
                        </div>
                      );
                    })
                  ) : (
                    <p className="text-xs text-zinc-500 text-center py-4">Sin historial</p>
                  )}
                </div>
              </GlassCard>
            </div>

            <div className="lg:col-span-6 space-y-4">
              <GlassCard className="p-4 md:p-6" threatLevel={briefing.threat_matrix?.risk_level?.toLowerCase()}>
                <div className="flex items-center gap-3 mb-4 flex-wrap">
                  <div className={`px-2 py-1 rounded text-[10px] font-mono tracking-widest ${
                    briefing.threat_matrix?.risk_level === 'High' ? 'bg-red-500/20 text-red-400' :
                    briefing.threat_matrix?.risk_level === 'Medium' ? 'bg-amber-500/20 text-amber-400' :
                    'bg-emerald-500/20 text-emerald-400'
                  }`}>
                    {briefing.threat_matrix?.risk_level === 'High' ? '⚠️ THREAT DETECTED' : 
                     briefing.threat_matrix?.risk_level === 'Medium' ? '⚡ ELEVATED ALERT' : 
                     '✅ ALL CLEAR'}
                  </div>
                  <span className="text-xs text-zinc-500 font-mono">
                    {selectedAsset.toUpperCase()}/USD • {new Date().toLocaleDateString('es-CO')}
                  </span>
                </div>

                <div className="flex items-center gap-4 py-3 border-y border-white/10 overflow-x-auto">
                  <div className="min-w-[80px]">
                    <span className="text-[10px] text-zinc-500 uppercase tracking-wider block mb-1">Precio</span>
                    <span className="text-lg font-mono text-white">${currentPrice.toLocaleString()}</span>
                  </div>
                  <div className="min-w-[80px]">
                    <span className="text-[10px] text-zinc-500 uppercase tracking-wider block mb-1">Soporte</span>
                    <span className="text-lg font-mono text-emerald-400">${supportLevel.toLocaleString()}</span>
                  </div>
                  <div className="min-w-[80px]">
                    <span className="text-[10px] text-zinc-500 uppercase tracking-wider block mb-1">Resistencia</span>
                    <span className="text-lg font-mono text-red-400">${resistanceLevel.toLocaleString()}</span>
                  </div>
                  <div className="min-w-[80px]">
                    <span className="text-[10px] text-zinc-500 uppercase tracking-wider block mb-1">RSI</span>
                    <span className={`text-lg font-mono ${
                      currentRSI < 30 ? 'text-emerald-400' : currentRSI > 70 ? 'text-red-400' : 'text-amber-400'
                    }`}>{currentRSI.toFixed(1)}</span>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4">
                  <div className="relative pl-3 border-l-2 border-red-500/50">
                    <SectionTitle title="⏪ Autopsy" icon={AlertTriangle} color="text-red-400" />
                    <p className="text-xs text-zinc-300 leading-relaxed">{briefing.autopsy}</p>
                  </div>

                  <div className="relative pl-3 border-l-2 border-cyan-500/50">
                    <SectionTitle title="🎯 Current State" icon={Target} color="text-cyan-400" />
                    <p className="text-xs text-zinc-300 leading-relaxed">{briefing.current_state}</p>
                  </div>

                  <div className="relative pl-3 border-l-2 border-purple-500/50">
                    <SectionTitle title="🔮 Forecast" icon={Zap} color="text-purple-400" />
                    <p className="text-xs text-zinc-300 leading-relaxed">{briefing.forecast}</p>
                  </div>
                </div>
              </GlassCard>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <GlassCard className="p-3">
                  <div className="bg-black/30 rounded-lg overflow-hidden border border-cyan-400/30 shadow-[0_0_15px_-5px_rgba(6,182,212,0.15)]">
                    <div className="bg-white/5 px-3 py-1.5 border-b border-white/10">
                      <span className="text-[10px] text-cyan-400 font-mono">PRICE ACTION</span>
                    </div>
                    <TacticalSnapshot 
                      data={chartData} 
                      type="price"
                      annotations={briefing.annotations || []}
                      currentPrice={currentPrice}
                    />
                  </div>
                </GlassCard>

                <GlassCard className="p-3">
                  <div className="bg-black/30 rounded-lg overflow-hidden border border-purple-400/30 shadow-[0_0_15px_-5px_rgba(139,92,246,0.15)]">
                    <div className="bg-white/5 px-3 py-1.5 border-b border-white/10">
                      <span className="text-[10px] text-purple-400 font-mono">RSI (14)</span>
                    </div>
                    <TacticalSnapshot 
                      data={chartData} 
                      type="rsi"
                      rsi={currentRSI}
                    />
                  </div>
                </GlassCard>

                <GlassCard className="p-3">
                  <div className="bg-black/30 rounded-lg overflow-hidden border border-amber-400/30 shadow-[0_0_15px_-5px_rgba(251,191,36,0.15)]">
                    <div className="bg-white/5 px-3 py-1.5 border-b border-white/10">
                      <span className="text-[10px] text-amber-400 font-mono">VOLUME</span>
                    </div>
                    <TacticalSnapshot 
                      data={chartData} 
                      type="volume"
                    />
                  </div>
                </GlassCard>
              </div>
            </div>

            <div className="lg:col-span-3 space-y-4">
              <GlassCard className="p-4">
                <SectionTitle title="Actionable Signals" icon={Target} color="text-zinc-400" />
                <div className="space-y-3">
                  {briefing.actionable_signals && briefing.actionable_signals.length > 0 ? (
                    briefing.actionable_signals.map((signal, idx) => (
                      <div 
                        key={idx}
                        className={`p-3 rounded-lg border ${
                          signal.type === 'LONG' ? 'bg-emerald-500/10 border-emerald-500/30' :
                          signal.type === 'SHORT' ? 'bg-red-500/10 border-red-500/30' :
                          signal.type === 'WAIT' ? 'bg-amber-500/10 border-amber-500/30' :
                          'bg-white/5 border-white/10'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-2">
                          <span className={`text-xs font-bold ${
                            signal.type === 'LONG' ? 'text-emerald-400' :
                            signal.type === 'SHORT' ? 'text-red-400' :
                            signal.type === 'WAIT' ? 'text-amber-400' :
                            'text-zinc-400'
                          }`}>
                            {signal.type === 'LONG' && <TrendingUp className="w-3 h-3 inline mr-1" />}
                            {signal.type === 'SHORT' && <TrendingDown className="w-3 h-3 inline mr-1" />}
                            {signal.type}
                          </span>
                          <span className="text-[10px] text-zinc-500">{signal.confidence}% conf.</span>
                        </div>
                        <div className="text-sm font-mono text-white mb-1">${signal.price_level?.toLocaleString()}</div>
                        <div className="text-[10px] text-zinc-500 mb-2">{signal.reason}</div>
                        {signal.risk_reward && (
                          <div className="text-[10px] bg-white/5 px-2 py-1 rounded inline-block">
                            <span className="text-zinc-500">R/R:</span> <span className="text-cyan-400 font-mono">{signal.risk_reward}</span>
                          </div>
                        )}
                      </div>
                    ))
                  ) : (
                    <p className="text-xs text-zinc-500 text-center py-4">Sin señales</p>
                  )}
                </div>
              </GlassCard>

              <GlassCard className="p-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className={`w-2 h-2 rounded-full ${isGenerating ? 'bg-amber-400 animate-pulse' : 'bg-emerald-400'}`}></div>
                    <span className="text-xs text-emerald-400 font-mono">GROQ {isGenerating ? 'PROCESSING' : 'ONLINE'}</span>
                  </div>
                  <span className="text-[10px] text-zinc-500">{getTimeSinceUpdate()}</span>
                </div>
                <div className="text-[10px] text-zinc-500 mt-2">
                  Modelo: Llama3-70B-8192<br/>
                  {lastUpdate ? lastUpdate.toLocaleString('es-CO') : 'N/A'}
                </div>
              </GlassCard>

              <GlassCard className="p-4">
                <SectionTitle title="Quick Actions" icon={Zap} color="text-zinc-400" />
                <div className="space-y-2">
                  <button 
                    onClick={() => {
                      const now = new Date();
                      const isMorning = now.getUTCHours() >= 12 && now.getUTCHours() < 14;
                      if (isMorning) {
                        alert('Morning Brief ya está activo. El briefing se actualiza automáticamente.');
                      } else {
                        alert('Morning Brief se ejecutará a las 07:00 UTC.');
                      }
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 rounded-lg transition-all"
                  >
                    <Sun className="w-4 h-4 text-amber-400" />
                    <span className="text-xs text-amber-400">☀️ Morning Brief</span>
                  </button>
                  
                  <button 
                    onClick={shareToTelegram}
                    className="w-full flex items-center gap-2 px-3 py-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg transition-all"
                  >
                    <Share2 className="w-4 h-4 text-zinc-400" />
                    <span className="text-xs text-zinc-300">Share Briefing</span>
                  </button>
                </div>
              </GlassCard>
            </div>

          </div>
        ) : (
          <GlassCard className="p-12 flex flex-col items-center justify-center min-h-[400px]">
            <AlertTriangle className="w-12 h-12 text-red-500 mb-4" />
            <p className="text-zinc-500 font-mono text-sm mb-4">Error al generar briefing</p>
            <button 
              onClick={loadData}
              className="px-4 py-2 bg-cyan-500/20 border border-cyan-500/30 text-cyan-400 rounded-full text-xs font-mono"
            >
              REINTENTAR
            </button>
          </GlassCard>
        )}
      </div>
    </div>
  );
}
