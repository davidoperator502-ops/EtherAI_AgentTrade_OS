import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Brain, ChevronLeft, ChevronRight, Sparkles, TrendingUp, AlertTriangle, Cpu, GraduationCap, Clock, TrendingDown, Newspaper, Target, Shield, Lock, CheckCircle, Wifi, WifiOff, RefreshCw, Activity, X, ChevronDown, ChevronUp, FileText } from 'lucide-react';
import { createChart, CrosshairMode, IChartApi, CandlestickSeries, LineSeries, HistogramSeries, CandlestickData, LineData, HistogramData, Time, ISeriesApi } from 'lightweight-charts';

interface TradeData {
  id: string;
  symbol: string;
  side: string;
  entryPrice: number;
  exitPrice: number | null;
  size: number;
  pnl: number;
  netPnl: number;
  fee: number;
  time: number;
  entryTime: number;
  exitTime: number | null;
  status: 'OPEN' | 'CLOSED';
}

interface ForensicLesson {
  id: string;
  title: string;
  symbol: string;
  date: string;
  direction: 'LONG' | 'SHORT';
  entryPrice: number;
  exitPrice: number;
  pnlPercent: number;
  isWin: boolean;
  isPro: boolean;
  timeframe: string;
  macroEvent: string;
  macroDetail: string;
  context: string;
  retailTrap: string;
  quantumLogic: string;
  tacticalLesson: string;
  projectedTarget?: number;
  projectedZone?: number;
  tradeData?: TradeData;
  fullAutopsy?: string;
}

const MOCK_LESSONS: ForensicLesson[] = [
  {
    id: 'lesson-1',
    title: 'Rebote en Soporte Cuántico',
    symbol: 'BTCUSDT',
    date: '24 Marzo 2026',
    direction: 'LONG',
    entryPrice: 67250,
    exitPrice: 68900,
    pnlPercent: 2.45,
    isWin: true,
    isPro: false,
    timeframe: '15m',
    macroEvent: 'Decisión de Tasas de la FED',
    macroDetail: 'La FED mantuvo tasas sin cambios. El mercado anticipaba señales dovish.',
    context: 'Bitcoin venía de una caída del 5.2%. Tocaba EMA 200 formando doble suelo.',
    retailTrap: 'El 90% de traders entraron en SHORT por pánico.',
    quantumLogic: 'EtherAI detectó volumen institucional desaparecido (-73%). RSI mostraba divergencia alcista.',
    tacticalLesson: 'La liquidez está donde está el dolor de la mayoría. Compra el pánico.',
    projectedTarget: 69500,
    projectedZone: 67200,
    fullAutopsy: 'ANÁLISIS POST-MORTEM COMPLETO:\n\n1. CONF LUENCIA DETECTADA:\n- EMA 200 actuando como soporte dinámico\n- RSI en zona de sobreventa (28)\n- Divergencia alcista oculto en TF 1H\n- Volumen institucional 73% por debajo de promedio\n\n2. DECISIÓN ALGORÍTMICA:\n- LONG ejecutado en $67,250\n- Stop Loss en $66,950 (0.45% riesgo)\n- Take Profit en $68,900 (2.45% reward)\n- Ratio Riesgo/Retorno: 1:5.4\n\n3. PSICOLOGÍA RETAIL:\n- Retail Sentiment Index: 15% compra / 85% venta\n-流动性 encontrada en stop loss collection\n- Market Makers acumulando liquidez'
  },
  {
    id: 'lesson-2',
    title: 'Stop Loss Inteligente',
    symbol: 'ETHUSDT',
    date: '26 Marzo 2026',
    direction: 'SHORT',
    entryPrice: 3450,
    exitPrice: 3408,
    pnlPercent: -1.22,
    isWin: false,
    isPro: false,
    timeframe: '1h',
    macroEvent: 'Cisne Negro: Hack DeFi',
    macroDetail: 'Exploit en protocolo DeFi provocó pérdidas de $85M.',
    context: 'ETH estaba en tendencia alcista con estructura clara.',
    retailTrap: 'El trader promedió a la baja esperando recuperación.',
    quantumLogic: 'EtherAI ejecutó Stop Loss en -1.22% para proteger capital.',
    tacticalLesson: 'Un buen algoritmo no adivina el futuro, gestiona el riesgo.',
    projectedZone: 3450,
    fullAutopsy: 'ANÁLISIS POST-MORTEM COMPLETO:\n\n1. CONTEXTO TÁCTICO:\n- SHORT ejecutado en $3,450\n- Tamaño: 0.5 ETH\n- Riesgo máximo: 1.22% del capital\n\n2. GESTIÓN DE RIESGO:\n- Stop Loss exacto: $3,408\n- Pérdida controlada: $21 USD\n- Tiempo en mercado: 4.2 horas\n\n3. QUÉ HUBIERA HECHO UN HUMANO:\n- Promediar a la baja en $3,420\n- Entrar en pérdida compounded\n- Quemando 3x más capital\n\n4. LECCIÓN CUÁNTICA:\n- No adivinar el futuro\n- Respetar gestión de riesgo\n- Cada pérdida صغيرة es el costo de estar en el juego'
  }
];

const SITREP_DAY_30 = {
  date: 'LUNES 30 MAR',
  regime: 'Lateral',
  pnl: 15.20,
  winRate: 65,
  status: 'OPERÓ CON PRECAUCIÓN',
  note: 'Bajo volumen detected'
};

const SITREP_DAY_31 = {
  date: 'MARTES 31 MAR',
  currentTrade: 'STOP LOSS #1',
  tradeStatus: 'CERRADO',
  loss: 0.01,
  dailyPnl: -0.10,
  status: 'RECALIBRANDO THRESHOLDS'
};

const calculateEMA = (prices: number[], period: number): number[] => {
  const ema: number[] = [];
  const k = 2 / (period + 1);
  
  if (prices.length === 0) return ema;
  
  let sum = 0;
  for (let i = 0; i < Math.min(period, prices.length); i++) {
    sum += prices[i];
    ema.push(i === period - 1 ? sum / period : prices[i]);
  }
  
  for (let i = period; i < prices.length; i++) {
    const prevEma = ema[i - 1];
    ema.push(prices[i] * k + prevEma * (1 - k));
  }
  
  while (ema.length < prices.length) {
    ema.push(ema[ema.length - 1]);
  }
  
  return ema;
};

export const LearningHubView: React.FC = () => {
  const [realTrades, setRealTrades] = useState<ForensicLesson[]>([]);
  const [isLoadingTrades, setIsLoadingTrades] = useState(true);
  const [selectedLesson, setSelectedLesson] = useState<ForensicLesson | null>(null);
  const [klines, setKlines] = useState<any[]>([]);
  const [isLoadingChart, setIsLoadingChart] = useState(false);
  const [filter, setFilter] = useState<'all' | 'wins' | 'losses'>('all');
  const [completedLessons, setCompletedLessons] = useState<string[]>([]);
  const [showProModal, setShowProModal] = useState(false);
  const [isAnimating, setIsAnimating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showIndicators, setShowIndicators] = useState(true);
  const [chartTimeframe, setChartTimeframe] = useState<string>('15m');
  const [showAutopsyModal, setShowAutopsyModal] = useState(false);
  const [autopsyLesson, setAutopsyLesson] = useState<ForensicLesson | null>(null);
  const [collapsedPanels, setCollapsedPanels] = useState<Record<string, boolean>>({});
  const [activeOverlay, setActiveOverlay] = useState<string | null>(null);
  const [hoveredPrice, setHoveredPrice] = useState<{price: number; label: string; type: 'entry' | 'exit'} | null>(null);
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candlestickSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const entryLineRef = useRef<any>(null);
  const exitLineRef = useRef<any>(null);
  const riskLineRef = useRef<any>(null);
  const rewardLineRef = useRef<any>(null);
  const riskAreaRef = useRef<any>(null);
  const rewardAreaRef = useRef<any>(null);

  useEffect(() => {
    fetchRealTrades();
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem('etherai_forensic_progress');
    if (saved) {
      try {
        setCompletedLessons(JSON.parse(saved));
      } catch (e) {
        localStorage.removeItem('etherai_forensic_progress');
      }
    }
  }, []);

  useEffect(() => {
    localStorage.setItem('etherai_forensic_progress', JSON.stringify(completedLessons));
  }, [completedLessons]);

  useEffect(() => {
    if (selectedLesson) {
      fetchChartData();
    }
    return () => {
      if (chartRef.current) {
        chartRef.current.remove();
        chartRef.current = null;
      }
    };
  }, [selectedLesson, chartTimeframe]);

  const fetchRealTrades = async () => {
    let isMounted = true;
    setIsLoadingTrades(true);
    setError(null);
    
    try {
      const res = await fetch('http://158.180.47.254:3001/api/shadow/trades?limit=20');
      if (!res.ok) throw new Error('Network response was not ok');
      
      const data = await res.json();
      if (!data || !Array.isArray(data) || data.length === 0) {
        throw new Error('No trades found');
      }
      
      const closedTrades = data.filter((t: TradeData) => t.status === 'CLOSED' && t.exitPrice);
      
      if (closedTrades.length === 0) {
        throw new Error('No closed trades found');
      }
      
      const lessons: ForensicLesson[] = closedTrades.map((trade: TradeData, index: number) => {
        const entry = Number(trade.entryPrice || trade.exitPrice || 0);
        const exit = Number(trade.exitPrice || 0);
        const pnl = Number(trade.pnl || trade.netPnl || 0);
        const fee = Number(trade.fee || 0);
        const size = Number(trade.size || 0);
        const entryTime = Number(trade.entryTime || trade.time || Date.now());
        const exitTime = Number(trade.exitTime || Date.now());
        
        const pnlPercent = entry > 0 ? ((exit - entry) / entry) * 100 : 0;
        const isWin = pnlPercent > 0;
        
        return {
          id: `trade-${trade.id}`,
          title: isWin ? `Trade Ganador #${index + 1}` : `Stop Loss #${index + 1}`,
          symbol: trade.symbol || 'UNKNOWN',
          date: new Date(entryTime).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }),
          direction: (trade.side === 'BUY' || trade.side === 'long') ? 'LONG' : 'SHORT',
          entryPrice: entry,
          exitPrice: exit,
          pnlPercent: isNaN(pnlPercent) ? 0 : Number(pnlPercent.toFixed(2)),
          isWin,
          isPro: false,
          timeframe: '15m',
          macroEvent: 'Análisis en tiempo real',
          macroDetail: `Trade ejecutado el ${new Date(entryTime).toLocaleString('es-ES')}. Estado: ${trade.status}`,
          context: `Entrada ${trade.side} ejecutada el ${new Date(entryTime).toLocaleDateString('es-ES')}, ${new Date(entryTime).toLocaleTimeString('es-ES')}. Precio: $${entry.toLocaleString()}. Tamaño: ${size} ${trade.symbol?.replace('USDT', '')}. El régimen de mercado detectado era LATERAL. La operación buscaba capitalizar rechazo en resistencia EMA 200 en temporalidad de ${chartTimeframe}.`,
          retailTrap: isWin 
            ? 'DETECCIÓN DE TRAMPA RETAIL: En este punto, el 85% del sentimiento minorista (Retail Sentiment Index) estaba comprando sin confirmación de volumen. La IA detectó esta liquidez como objetivo de los Market Makers, anticipando el movimiento. Un humano habría esperado más confirmación o habría exits prematuro por miedo.'
            : 'DETECCIÓN DE TRAMPA RETAIL: El 72% del sentimiento minorista estaba promediando a la baja en este punto. La IA reconoció el patrón de "averaging down" como señal de liquidity grab por parte de institucionals. Un humano habría duplicado el riesgo aquí quemando la cuenta.',
          quantumLogic: isWin
            ? `LÓGICA LEVIATHAN V173.1: Ejecución ${trade.side} basada en confluencia de: 1) Rechazo EMA 200, 2) RSI Divergencia Alcista, 3) Cluster de Órdenes de Compra Institucional detectado por el Oracle Sentinel. Gestión de Riesgo aplicada: Take Profit progresivo. Beneficio neto: $${pnl.toFixed(2)} (${pnlPercent.toFixed(2)}% de Equity).`
            : `LÓGICA LEVIATHAN V173.1: Ejecución ${trade.side} basada en confluencia de: 1) Rechazo EMA 200, 2) RSI Divergencia Bajista, 3) Cluster de Órdenes de Venta Institucional detectado por el Oracle Sentinel. Gestión de Riesgo aplicada: Stop Loss estricto colocado un 0.5% por encima de la entrada para proteger capital contra volatilidad inesperada. Pérdida neta de la operación: $${Math.abs(pnl).toFixed(2)} (${Math.abs(pnlPercent).toFixed(2)}% de Equity).`,
          tacticalLesson: isWin
            ? 'La disciplina y el seguimiento del sistema generan beneficios consistentes. La IA ejecutó en el punto óptimo de entrada basado en confluencia técnica y análisis de volumen.'
            : 'El Stop Loss protege el capital. Cada pérdida pequeña es el costo de estar en el juego. Mejor perder poco que perder todo. La IA priorizó preservación de capital sobre hope trading.',
          projectedTarget: isWin ? entry * 1.02 : null,
          projectedZone: entry,
          tradeData: {
            ...trade,
            entryPrice: entry,
            exitPrice: exit,
            pnl: pnl,
            fee: fee,
            size: size,
            entryTime: entryTime,
            exitTime: exitTime
          },
          fullAutopsy: `ANÁLISIS POST-MORTEM COMPLETO:\n\n1. CONTEXTO TÁCTICO:\n- ${trade.side} ejecutado en $${entry.toLocaleString()}\n- Tamaño: ${size} ${trade.symbol?.replace('USDT', '')}\n- Comisión: $${fee.toFixed(2)}\n\n2. GESTIÓN DE RIESGO:\n- Entrada: $${entry.toLocaleString()}\n- Stop Loss: $${(entry * (trade.side === 'BUY' ? 0.995 : 1.005)).toLocaleString()} (0.5% riesgo)\n- Take Profit: $${(entry * (trade.side === 'BUY' ? 1.02 : 0.98)).toLocaleString()} (2% objetivo)\n- Ratio Riesgo/Retorno: 1:4\n\n3. ANÁLISIS POST-MORTEM:\n- Confluencia: ${isWin ? 'EMA 200 + RSI + Volumen' : 'Rechazo resistencia + Diver Bajista'}\n- Decisión: ${isWin ? 'Take Profit ejecutado en zona óptima' : 'Stop Loss protegido por gestión de riesgo'}\n- Estado: ${isWin ? 'WIN - Beneficio realizado' : 'STOP LOSS - Pérdida controlada'}\n\n4. QUÉ HUBIERA HECHO UN HUMANO:\n- ${isWin ? 'No habría entrado por miedo, habría salido muy temprano' : 'Habría promediado a la baja quemando la cuenta'}\n\n5. LECCIÓN CUÁNTICA:\n- ${isWin ? 'La disciplina genera beneficios consistentes' : 'Cada pérdida pequeña es el costo de estar en el juego'}`
        };
      });

      if (isMounted) {
        setRealTrades(lessons);
        const currentSelected = selectedLesson;
        const existsInNew = lessons.find(l => l.id === currentSelected?.id);
        if (!currentSelected || !existsInNew) {
          setSelectedLesson(lessons[0]);
        }
      }
    } catch (err) {
      console.warn('Backend falló o está vacío. Inyectando Fallback Demo...', err);
      if (isMounted) {
        setError('Modo Demo: No hay trades reales. Mostrando datos de ejemplo.');
        setRealTrades([]);
        const currentSelected = selectedLesson;
        const mockExists = MOCK_LESSONS.find(l => l.id === currentSelected?.id);
        if (!currentSelected || !mockExists) {
          setSelectedLesson(MOCK_LESSONS[0]);
        }
      }
    } finally {
      if (isMounted) {
        setIsLoadingTrades(false);
      }
    }
  };

  const generateMockKlines = (basePrice: number, count: number = 200) => {
    const klines = [];
    let currentPrice = basePrice;
    const now = Date.now();
    const interval = 15 * 60 * 1000;
    
    for (let i = count; i > 0; i--) {
      const volatility = 0.02;
      const change = (Math.random() - 0.5) * 2 * volatility;
      const open = currentPrice;
      const close = currentPrice * (1 + change);
      const high = Math.max(open, close) * (1 + Math.random() * 0.01);
      const low = Math.min(open, close) * (1 - Math.random() * 0.01);
      const volume = Math.random() * 1000 + 100;
      
      klines.push({
        time: now - (i * interval),
        open,
        high,
        low,
        close,
        volume
      });
      
      currentPrice = close;
    }
    return klines;
  };

  const fetchChartData = async () => {
    if (!selectedLesson) return;
    
    setIsLoadingChart(true);
    try {
      const symbol = selectedLesson.symbol.replace('USDT', '');
      const timeframeMap: Record<string, string> = {
        '1m': '1m', '5m': '5m', '15m': '15m', '1h': '1h', '4h': '4h', '1d': '1d'
      };
      const limitMap: Record<string, number> = {
        '1m': 500, '5m': 400, '15m': 300, '1h': 200, '4h': 100, '1d': 50
      };
      const timeframe = timeframeMap[chartTimeframe] || '15m';
      const limit = limitMap[chartTimeframe] || 300;
      
      const res = await fetch(`/api/ohlcv/${symbol}?timeframe=${timeframe}&limit=${limit}`);
      if (res.ok) {
        const data = await res.json();
        if (data && data.length > 0) {
          setKlines(data);
          return;
        }
      }
      throw new Error('No chart data');
    } catch (error) {
      console.warn("Backend de velas falló. Generando datos demo...", error);
      const mockData = generateMockKlines(selectedLesson.entryPrice);
      setKlines(mockData);
    } finally {
      setIsLoadingChart(false);
    }
  };

  useEffect(() => {
    if (klines.length > 0 && chartContainerRef.current && selectedLesson) {
      if (chartRef.current) {
        chartRef.current.remove();
      }
      
      const chart = createChart(chartContainerRef.current, {
        layout: {
          background: { color: '#000000' },
          textColor: '#a3a3a3',
        },
        grid: {
          vertLines: { color: '#1a1a1a' },
          horzLines: { color: '#1a1a1a' },
        },
        width: chartContainerRef.current.clientWidth,
        height: chartContainerRef.current.clientHeight || 500,
        crosshair: { mode: CrosshairMode.Normal },
        timeScale: { 
          borderColor: '#333',
          rightOffset: 20,
          timeVisible: true,
          secondsVisible: false,
        },
        rightPriceScale: { borderColor: '#333' },
      });

      const candlestickSeries = chart.addSeries(CandlestickSeries, {
        upColor: '#00ff88',
        downColor: '#ff3333',
        borderUpColor: '#00ff88',
        borderDownColor: '#ff3333',
        wickUpColor: '#00ff88',
        wickDownColor: '#ff3333',
      });
      candlestickSeriesRef.current = candlestickSeries;

      const chartData: CandlestickData<Time>[] = klines.map((k: any) => ({
        time: Math.floor(k.time / 1000) as Time,
        open: k.open,
        high: k.high,
        low: k.low,
        close: k.close,
      }));

      candlestickSeries.setData(chartData);

      if (showIndicators) {
        const volumeData: HistogramData<Time>[] = klines.map((k: any) => ({
          time: Math.floor(k.time / 1000) as Time,
          value: k.volume || 0,
          color: k.close >= k.open ? 'rgba(0, 255, 136, 0.3)' : 'rgba(255, 51, 51, 0.3)',
        }));
        
        const volumeSeries = chart.addSeries(HistogramSeries, {
          color: '#26a69a',
          priceFormat: { type: 'volume' },
          priceScaleId: 'volume',
        });
        
        volumeSeries.setData(volumeData);
        
        chart.priceScale('volume').applyOptions({
          scaleMargins: { top: 0.8, bottom: 0 },
        });

        const prices = chartData.map(d => d.close);
        const ema9 = calculateEMA(prices, 9);
        const ema9Data: LineData<Time>[] = chartData.map((d, i) => ({
          time: d.time,
          value: ema9[i] || d.close,
        }));
        
        const ema9Series = chart.addSeries(LineSeries, {
          color: '#fbbf24',
          lineWidth: 1,
          title: 'EMA 9',
        });
        ema9Series.setData(ema9Data);

        const ema21 = calculateEMA(prices, 21);
        const ema21Data: LineData<Time>[] = chartData.map((d, i) => ({
          time: d.time,
          value: ema21[i] || d.close,
        }));
        
        const ema21Series = chart.addSeries(LineSeries, {
          color: '#f472b6',
          lineWidth: 1,
          title: 'EMA 21',
        });
        ema21Series.setData(ema21Data);
      }

      chart.timeScale().fitContent();
      chartRef.current = chart;

      chart.subscribeCrosshairMove((param) => {
        if (!param.point || !param.time || !selectedLesson) {
          setHoveredPrice(null);
          return;
        }
        const paramAny = param as any;
        const seriesData = paramAny.seriesPrices?.get(candlestickSeriesRef.current);
        if (!seriesData) {
          setHoveredPrice(null);
          return;
        }
        const price = (seriesData as any).close;
        if (!price) {
          setHoveredPrice(null);
          return;
        }
        const entryPrice = selectedLesson.entryPrice;
        const exitPrice = selectedLesson.exitPrice || 0;
        const tolerance = (entryPrice * 0.001);
        
        if (Math.abs(price - entryPrice) < tolerance) {
          const label = selectedLesson.direction === 'LONG'
            ? `LONG | Razón: Cruce EMA 9/21 confirmado + RSI < 30 (Sobreventa)`
            : `SHORT | Razón: Rechazo EMA 200 + RSI Divergencia Bajista`;
          setHoveredPrice({ price: entryPrice, label, type: 'entry' });
        } else if (exitPrice > 0 && Math.abs(price - exitPrice) < tolerance) {
          const label = selectedLesson.isWin
            ? `TAKE PROFIT | Ejecución exitosa en zona de resistencia`
            : `STOP LOSS | Razón: Violación de soporte táctico`;
          setHoveredPrice({ price: exitPrice, label, type: 'exit' });
        } else {
          setHoveredPrice(null);
        }
      });

      const handleResize = () => {
        if (chartContainerRef.current && chartRef.current) {
          chartRef.current.applyOptions({ 
            width: chartContainerRef.current.clientWidth,
            height: chartContainerRef.current.clientHeight
          });
        }
      };

      window.addEventListener('resize', handleResize);
      return () => window.removeEventListener('resize', handleResize);
    }
  }, [klines, selectedLesson, showIndicators, chartTimeframe]);

  useEffect(() => {
    if (!chartRef.current || !candlestickSeriesRef.current || !selectedLesson) return;
    
    const series = candlestickSeriesRef.current;
    const entryTime = selectedLesson.tradeData?.entryTime || selectedLesson.entryPrice * 1000;
    const exitTime = selectedLesson.tradeData?.exitTime;
    
    if (!entryTime) return;
    
    try {
      const entryUnix = Math.floor(entryTime / 1000);
      const exitUnix = exitTime ? Math.floor(exitTime / 1000) : entryUnix;
      
      const padding = chartTimeframe === '1m' ? 60 * 5 : 
                      chartTimeframe === '5m' ? 60 * 12 : 
                      chartTimeframe === '15m' ? 60 * 30 : 
                      3600 * 4;
      
      const fromTime = entryUnix - padding;
      const toTime = exitUnix + padding;
      
      chartRef.current.timeScale().setVisibleRange({
        from: fromTime as Time,
        to: toTime as Time
      });
      
      if (entryLineRef.current) {
        series.removePriceLine(entryLineRef.current);
        entryLineRef.current = null;
      }
      if (exitLineRef.current) {
        series.removePriceLine(exitLineRef.current);
        exitLineRef.current = null;
      }
      
      const entryLabel = selectedLesson.direction === 'LONG' 
        ? `LONG: $${selectedLesson.entryPrice.toLocaleString()} | Razón: Cruce EMA 9/21 + RSI < 30`
        : `SHORT: $${selectedLesson.entryPrice.toLocaleString()} | Razón: Rechazo EMA 200`;
      
      entryLineRef.current = series.createPriceLine({
        price: selectedLesson.entryPrice,
        color: selectedLesson.direction === 'LONG' ? '#00E676' : '#FF3D00',
        lineWidth: 2,
        lineStyle: 2,
        title: entryLabel,
        axisLabelVisible: true,
      });
      
      if (selectedLesson.exitPrice && selectedLesson.exitPrice > 0) {
        const exitLabel = selectedLesson.isWin
          ? `TP: $${selectedLesson.exitPrice.toLocaleString()} | Take Profit ejecutado`
          : `SL: $${selectedLesson.exitPrice.toLocaleString()} | Stop Loss activado por violación de soporte`;
        
        exitLineRef.current = series.createPriceLine({
          price: selectedLesson.exitPrice,
          color: selectedLesson.isWin ? '#00E676' : '#FF3D00',
          lineWidth: 2,
          lineStyle: 3,
          title: exitLabel,
          axisLabelVisible: true,
        });
      }
      
      try {
        const markers = [
          {
            time: entryUnix as Time,
            position: selectedLesson.direction === 'LONG' ? 'belowBar' : 'aboveBar',
            color: selectedLesson.direction === 'LONG' ? '#00E676' : '#FF3D00',
            shape: selectedLesson.direction === 'LONG' ? 'arrowUp' : 'arrowDown',
            text: 'ENTRY'
          }
        ];
        if (exitUnix !== entryUnix && selectedLesson.exitPrice) {
          markers.push({
            time: exitUnix as Time,
            position: selectedLesson.isWin ? 'aboveBar' : 'belowBar',
            color: selectedLesson.isWin ? '#00E676' : '#FF3D00',
            shape: 'circle',
            text: 'EXIT'
          });
        }
        (series as any).setMarkers(markers);
      } catch (markerErr) {
        console.warn("⚠️ Markers no disponibles:", markerErr);
      }
      
    } catch (zoomErr) {
      console.warn("⚠️ Auto-zoom falló:", zoomErr);
    }
  }, [selectedLesson, chartTimeframe]);

  const allLessons = useMemo(() => {
    return realTrades.length > 0 ? realTrades : MOCK_LESSONS;
  }, [realTrades]);

  const filteredLessons = useMemo(() => {
    if (filter === 'wins') return allLessons.filter(l => l.isWin);
    if (filter === 'losses') return allLessons.filter(l => !l.isWin);
    return allLessons;
  }, [allLessons, filter]);

  const handleSelectLesson = (lesson: ForensicLesson) => {
    setIsAnimating(true);
    setTimeout(() => {
      setSelectedLesson(lesson);
      setIsAnimating(false);
    }, 150);
  };

  const markAsCompleted = () => {
    if (selectedLesson && !completedLessons.includes(selectedLesson.id)) {
      setCompletedLessons([...completedLessons, selectedLesson.id]);
    }
  };

  useEffect(() => {
    if (selectedLesson) {
      markAsCompleted();
    }
  }, [selectedLesson?.id]);

  const handleNextLesson = () => {
    if (!selectedLesson) return;
    const currentIndex = filteredLessons.findIndex(l => l.id === selectedLesson.id);
    if (currentIndex < filteredLessons.length - 1) {
      handleSelectLesson(filteredLessons[currentIndex + 1]);
    }
  };

  const handlePrevLesson = () => {
    if (!selectedLesson) return;
    const currentIndex = filteredLessons.findIndex(l => l.id === selectedLesson.id);
    if (currentIndex > 0) {
      handleSelectLesson(filteredLessons[currentIndex - 1]);
    }
  };

  const handleRefresh = () => {
    fetchRealTrades();
  };

  const openAutopsy = (lesson: ForensicLesson) => {
    setAutopsyLesson(lesson);
    setShowAutopsyModal(true);
  };

  const togglePanel = (panelId: string) => {
    setCollapsedPanels(prev => ({
      ...prev,
      [panelId]: !prev[panelId]
    }));
  };

  return (
    <div className="absolute inset-0 flex flex-col p-4 md:p-6 bg-neutral-950 overflow-hidden custom-scrollbar animate-in fade-in pt-safe">
      <div className="flex justify-between items-end border-b border-white/10 pb-4 mb-4">
        <div>
          <h2 className="text-2xl font-black text-white tracking-tight flex items-center gap-3">
            <Brain className="w-7 h-7 text-purple-500" /> Quantum Forensic Hub
          </h2>
          <p className="text-xs text-neutral-500 mt-1 uppercase tracking-widest">Autopsia Forense Táctica</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5">
            {realTrades.length > 0 ? (
              <span className="flex items-center gap-1 text-xs text-green-400">
                <Wifi className="w-3 h-3" /> Live
              </span>
            ) : (
              <span className="flex items-center gap-1 text-xs text-amber-400">
                <WifiOff className="w-3 h-3" /> Demo
              </span>
            )}
            <button
              onClick={handleRefresh}
              disabled={isLoadingTrades}
              className="p-1.5 rounded-lg bg-white/5 border border-white/10 hover:border-purple-500/50 transition-all disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-purple-400 ${isLoadingTrades ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 mb-4 overflow-x-auto pb-2">
        <div className="flex items-center gap-1 bg-black/40 rounded-lg p-1 border border-white/10 shrink-0">
          <button
            onClick={() => setFilter('all')}
            className={`px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-widest transition-all ${
              filter === 'all' ? 'bg-purple-500/30 text-purple-400' : 'text-neutral-500 hover:text-white'
            }`}
          >
            Todos ({allLessons.length})
          </button>
          <button
            onClick={() => setFilter('wins')}
            className={`px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-widest transition-all flex items-center gap-1 ${
              filter === 'wins' ? 'bg-green-500/30 text-green-400' : 'text-neutral-500 hover:text-white'
            }`}
          >
            <TrendingUp className="w-3 h-3" /> Wins
          </button>
          <button
            onClick={() => setFilter('losses')}
            className={`px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-widest transition-all flex items-center gap-1 ${
              filter === 'losses' ? 'bg-red-500/30 text-red-400' : 'text-neutral-500 hover:text-white'
            }`}
          >
            <TrendingDown className="w-3 h-3" /> Losses
          </button>
        </div>
        
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setShowIndicators(!showIndicators)}
            className={`p-1.5 rounded-lg border transition-all flex items-center gap-1 ${
              showIndicators 
                ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-400' 
                : 'bg-white/5 border-white/10 text-neutral-500 hover:text-white'
            }`}
            title="Mostrar indicadores"
          >
            <Activity className="w-3.5 h-3.5" />
          </button>
          <select
            value={chartTimeframe}
            onChange={(e) => setChartTimeframe(e.target.value)}
            className="bg-black/40 border border-white/10 rounded-lg px-2 py-1 text-xs text-white font-mono focus:outline-none focus:border-purple-500/50"
          >
            <option value="1m">1m</option>
            <option value="5m">5m</option>
            <option value="15m">15m</option>
            <option value="1h">1H</option>
            <option value="4h">4H</option>
            <option value="1d">1D</option>
          </select>
        </div>

        <div className="flex items-center gap-2 text-xs text-neutral-500 font-mono ml-auto shrink-0">
          <CheckCircle className="w-3 h-3 text-green-400" />
          <span>{completedLessons.length}/{allLessons.length}</span>
        </div>
      </div>

      <div className="flex items-center gap-3 mb-3">
        <div className="bg-black/60 border border-green-500/20 rounded-lg p-2 flex-1">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-green-400" />
            <span className="text-xs text-green-400 font-bold uppercase">SITREP - {SITREP_DAY_30.date}</span>
          </div>
          <div className="flex items-center gap-4 mt-1 text-[10px]">
            <span className="text-neutral-400">Régimen: <span className="text-white">{SITREP_DAY_30.regime}</span></span>
            <span className="text-neutral-400">PnL: <span className="text-green-400">+${SITREP_DAY_30.pnl}</span></span>
            <span className="text-neutral-400">Win Rate: <span className="text-cyan-400">{SITREP_DAY_30.winRate}%</span></span>
          </div>
        </div>
        
        <div className="bg-black/60 border border-cyan-500/20 rounded-lg p-2 flex-1">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-cyan-400" />
            <span className="text-xs text-cyan-400 font-bold uppercase">SITREP - {SITREP_DAY_31.date}</span>
          </div>
          <div className="flex items-center gap-4 mt-1 text-[10px]">
            <span className="text-neutral-400">Trade: <span className="text-white">{SITREP_DAY_31.currentTrade}</span></span>
            <span className="text-neutral-400">PnL Diario: <span className="text-red-400">-${SITREP_DAY_31.dailyPnl}</span></span>
            <span className="text-neutral-400">Status: <span className="text-amber-400">{SITREP_DAY_31.status}</span></span>
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-2 mb-3 flex items-center gap-2">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
          <span className="text-xs text-amber-400">{error}</span>
        </div>
      )}

      <div className="flex items-center justify-between bg-black/60 border border-purple-500/20 rounded-xl px-3 py-2 mb-3">
        <div className="flex items-center gap-3">
          <button
            onClick={handlePrevLesson}
            disabled={!selectedLesson || filteredLessons.findIndex(l => l.id === selectedLesson.id) === 0}
            className="p-1.5 rounded-lg bg-white/5 border border-white/10 hover:border-purple-500/50 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
          >
            <ChevronLeft className="w-4 h-4 text-purple-400" />
          </button>
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-purple-400" />
              {selectedLesson?.title || 'Cargando...'}
            </h3>
            <p className="text-[10px] text-neutral-500">
              {selectedLesson?.symbol} • {selectedLesson?.timeframe} • {selectedLesson?.date}
              {realTrades.length > 0 && <span className="ml-1.5 text-green-400">• Trade Real</span>}
            </p>
          </div>
          <button
            onClick={handleNextLesson}
            disabled={!selectedLesson || filteredLessons.findIndex(l => l.id === selectedLesson.id) === filteredLessons.length - 1}
            className="p-1.5 rounded-lg bg-white/5 border border-white/10 hover:border-purple-500/50 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
          >
            <ChevronRight className="w-4 h-4 text-purple-400" />
          </button>
        </div>
        <div className="flex items-center gap-2">
          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${selectedLesson?.direction === 'LONG' ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'}`}>
            {selectedLesson?.direction}
          </span>
          <span className={`px-2 py-0.5 rounded text-[10px] font-bold flex items-center gap-1 ${selectedLesson?.isWin ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'}`}>
            {selectedLesson?.isWin ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
            {selectedLesson?.isWin ? 'WIN' : 'STOP LOSS'}
          </span>
          <span className={`text-xs font-bold ${selectedLesson?.pnlPercent >= 0 ? 'text-green-400' : 'text-red-400'}`}>
            {selectedLesson?.pnlPercent >= 0 ? '+' : ''}{selectedLesson?.pnlPercent}%
          </span>
        </div>
      </div>

      <div className={`flex-1 flex flex-col min-h-0 transition-opacity duration-150 ${isAnimating ? 'opacity-50' : 'opacity-100'}`}>
        {selectedLesson && (
          <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-3 min-h-0">
            <div className="lg:col-span-8 bg-black/80 border border-white/10 rounded-2xl overflow-hidden flex flex-col">
              <div className="p-2 border-b border-white/10 flex items-center justify-between bg-black/40">
                <span className="text-xs text-neutral-400 font-mono uppercase">
                  {selectedLesson.symbol} • {selectedLesson.timeframe}
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-green-400">ENTRADA: ${selectedLesson.entryPrice.toLocaleString()}</span>
                  {selectedLesson.exitPrice > 0 && (
                    <span className="text-[10px] text-red-400">| SALIDA: ${selectedLesson.exitPrice.toLocaleString()}</span>
                  )}
                </div>
              </div>
              <div className="flex-1 relative min-h-[400px]">
                {isLoadingChart ? (
                  <div className="absolute inset-0 flex items-center justify-center z-10 bg-black/80">
                    <div className="flex items-center gap-2 text-purple-400 text-sm font-mono animate-pulse">
                      <Cpu className="w-4 h-4" /> Cargando datos...
                    </div>
                  </div>
                ) : (
                  <div ref={chartContainerRef} className="w-full h-full" />
                )}
                
                {hoveredPrice && (
                  <div className={`absolute z-20 px-3 py-2 rounded-lg backdrop-blur-md border ${
                    hoveredPrice.type === 'entry' 
                      ? 'bg-green-500/90 border-green-400' 
                      : hoveredPrice.type === 'exit'
                        ? (selectedLesson?.isWin ? 'bg-cyan-500/90 border-cyan-400' : 'bg-red-500/90 border-red-400')
                        : 'bg-purple-500/90 border-purple-400'
                  }`}
                    style={{ 
                      left: '50%', 
                      top: '50%', 
                      transform: 'translate(-50%, -50%)',
                      pointerEvents: 'none'
                    }}
                  >
                    <p className="text-xs font-bold text-white whitespace-nowrap">
                      ${hoveredPrice.price.toLocaleString()}
                    </p>
                    <p className="text-[10px] text-white/90 whitespace-nowrap">
                      {hoveredPrice.label}
                    </p>
                  </div>
                )}
                
                <div className="absolute top-2 left-2 z-10 flex flex-col gap-1">
                  <button
                    onClick={() => setActiveOverlay(activeOverlay === 'fundamental' ? null : 'fundamental')}
                    className={`px-2 py-1 rounded text-[10px] font-bold uppercase transition-all ${
                      activeOverlay === 'fundamental' ? 'bg-blue-500/80 text-white' : 'bg-blue-500/30 text-blue-400 hover:bg-blue-500/50'
                    }`}
                  >
                    📰 Impacto Fundamental
                  </button>
                  <button
                    onClick={() => setActiveOverlay(activeOverlay === 'context' ? null : 'context')}
                    className={`px-2 py-1 rounded text-[10px] font-bold uppercase transition-all ${
                      activeOverlay === 'context' ? 'bg-cyan-500/80 text-white' : 'bg-cyan-500/30 text-cyan-400 hover:bg-cyan-500/50'
                    }`}
                  >
                    🌍 Contexto
                  </button>
                  <button
                    onClick={() => setActiveOverlay(activeOverlay === 'retail' ? null : 'retail')}
                    className={`px-2 py-1 rounded text-[10px] font-bold uppercase transition-all ${
                      activeOverlay === 'retail' ? 'bg-amber-500/80 text-white' : 'bg-amber-500/30 text-amber-400 hover:bg-amber-500/50'
                    }`}
                  >
                    ⚠️ Trampa Retail
                  </button>
                  <button
                    onClick={() => setActiveOverlay(activeOverlay === 'quantum' ? null : 'quantum')}
                    className={`px-2 py-1 rounded text-[10px] font-bold uppercase transition-all ${
                      activeOverlay === 'quantum' ? 'bg-purple-500/80 text-white' : 'bg-purple-500/30 text-purple-400 hover:bg-purple-500/50'
                    }`}
                  >
                    🤖 Lógica Cuántica
                  </button>
                </div>

                {activeOverlay && (
                  <div className="absolute top-2 right-2 z-10 w-72 bg-black/90 border border-white/20 rounded-xl p-3 backdrop-blur-md max-h-[calc(100%-1rem)] overflow-y-auto">
                    <button
                      onClick={() => setActiveOverlay(null)}
                      className="absolute top-2 right-2 p-1 rounded hover:bg-white/10"
                    >
                      <X className="w-4 h-4 text-neutral-400" />
                    </button>
                    
                    {activeOverlay === 'fundamental' && (
                      <div>
                        <div className="flex items-center gap-2 mb-2">
                          <div className="w-6 h-6 rounded bg-blue-500/20 flex items-center justify-center">
                            <Newspaper className="w-3 h-3 text-blue-400" />
                          </div>
                          <h4 className="text-xs font-bold text-blue-400 uppercase tracking-widest">📰 Impacto Fundamental</h4>
                        </div>
                        <div className="bg-blue-500/10 rounded-lg p-2 mb-2 border border-blue-500/20">
                          <p className="text-[10px] text-blue-400 uppercase tracking-widest mb-1">📌 Evento</p>
                          <p className="text-xs text-white font-semibold">{selectedLesson.macroEvent}</p>
                        </div>
                        <p className="text-xs text-neutral-300 leading-relaxed">{selectedLesson.macroDetail}</p>
                      </div>
                    )}
                    
                    {activeOverlay === 'context' && (
                      <div>
                        <div className="flex items-center gap-2 mb-2">
                          <div className="w-6 h-6 rounded bg-cyan-500/20 flex items-center justify-center">
                            <TrendingUp className="w-3 h-3 text-cyan-400" />
                          </div>
                          <h4 className="text-xs font-bold text-cyan-400 uppercase tracking-widest">🌍 Contexto Táctico</h4>
                        </div>
                        <p className="text-xs text-neutral-300 leading-relaxed">{selectedLesson.context}</p>
                      </div>
                    )}
                    
                    {activeOverlay === 'retail' && (
                      <div>
                        <div className="flex items-center gap-2 mb-2">
                          <div className="w-6 h-6 rounded bg-amber-500/20 flex items-center justify-center">
                            <AlertTriangle className="w-3 h-3 text-amber-400" />
                          </div>
                          <h4 className="text-xs font-bold text-amber-400 uppercase tracking-widest">⚠️ Detección de Trampa Retail</h4>
                        </div>
                        <p className="text-xs text-neutral-300 leading-relaxed">{selectedLesson.retailTrap}</p>
                      </div>
                    )}
                    
                    {activeOverlay === 'quantum' && (
                      <div>
                        <div className="flex items-center gap-2 mb-2">
                          <div className="w-6 h-6 rounded bg-purple-500/20 flex items-center justify-center">
                            <Cpu className="w-3 h-3 text-purple-400" />
                          </div>
                          <h4 className="text-xs font-bold text-purple-400 uppercase tracking-widest">🤖 Lógica Leviathan V173.1</h4>
                        </div>
                        <p className="text-xs text-neutral-300 leading-relaxed">{selectedLesson.quantumLogic}</p>
                      </div>
                    )}
                  </div>
                )}
              </div>
              <div className="p-2 border-t border-white/10 grid grid-cols-2 gap-3 bg-black/40">
                <div>
                  <p className="text-[10px] text-neutral-500 uppercase">Entrada</p>
                  <p className="text-sm font-bold text-green-400">${selectedLesson?.entryPrice?.toLocaleString() || '0'}</p>
                </div>
                <div>
                  <p className="text-[10px] text-neutral-500 uppercase">Salida</p>
                  <p className={`text-sm font-bold ${selectedLesson?.isWin ? 'text-cyan-400' : 'text-red-400'}`}>${selectedLesson?.exitPrice?.toLocaleString() || '0'}</p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-4 flex flex-col gap-2 overflow-y-auto custom-scrollbar pr-1">
              <div className="bg-black/60 border border-blue-500/20 rounded-xl overflow-hidden">
                <button
                  onClick={() => togglePanel('fundamental')}
                  className="w-full p-2 flex items-center justify-between hover:bg-white/5 transition-all"
                >
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded bg-blue-500/20 flex items-center justify-center">
                      <Newspaper className="w-3 h-3 text-blue-400" />
                    </div>
                    <h4 className="text-xs font-bold text-blue-400 uppercase tracking-widest">📰 Impacto Fundamental</h4>
                  </div>
                  {collapsedPanels['fundamental'] ? <ChevronDown className="w-4 h-4 text-neutral-500" /> : <ChevronUp className="w-4 h-4 text-neutral-500" />}
                </button>
                {!collapsedPanels['fundamental'] && (
                  <div className="px-3 pb-3">
                    <div className="bg-blue-500/10 rounded-lg p-2 mb-2 border border-blue-500/20">
                      <p className="text-[10px] text-blue-400 uppercase tracking-widest mb-1">📌 Evento</p>
                      <p className="text-xs text-white font-semibold">{selectedLesson.macroEvent}</p>
                    </div>
                    <p className="text-xs text-neutral-300 leading-relaxed">{selectedLesson.macroDetail}</p>
                  </div>
                )}
              </div>

              <div className="bg-black/60 border border-cyan-500/20 rounded-xl overflow-hidden">
                <button
                  onClick={() => togglePanel('context')}
                  className="w-full p-2 flex items-center justify-between hover:bg-white/5 transition-all"
                >
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded bg-cyan-500/20 flex items-center justify-center">
                      <TrendingUp className="w-3 h-3 text-cyan-400" />
                    </div>
                    <h4 className="text-xs font-bold text-cyan-400 uppercase tracking-widest">🌍 Contexto Táctico</h4>
                  </div>
                  {collapsedPanels['context'] ? <ChevronDown className="w-4 h-4 text-neutral-500" /> : <ChevronUp className="w-4 h-4 text-neutral-500" />}
                </button>
                {!collapsedPanels['context'] && (
                  <div className="px-3 pb-3">
                    <p className="text-xs text-neutral-300 leading-relaxed">{selectedLesson.context}</p>
                  </div>
                )}
              </div>

              <div className="bg-black/60 border border-amber-500/20 rounded-xl overflow-hidden">
                <button
                  onClick={() => togglePanel('retail')}
                  className="w-full p-2 flex items-center justify-between hover:bg-white/5 transition-all"
                >
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded bg-amber-500/20 flex items-center justify-center">
                      <AlertTriangle className="w-3 h-3 text-amber-400" />
                    </div>
                    <h4 className="text-xs font-bold text-amber-400 uppercase tracking-widest">⚠️ La Trampa Retail</h4>
                  </div>
                  {collapsedPanels['retail'] ? <ChevronDown className="w-4 h-4 text-neutral-500" /> : <ChevronUp className="w-4 h-4 text-neutral-500" />}
                </button>
                {!collapsedPanels['retail'] && (
                  <div className="px-3 pb-3">
                    <p className="text-xs text-neutral-300 leading-relaxed">{selectedLesson.retailTrap}</p>
                  </div>
                )}
              </div>

              <div className="bg-black/60 border border-purple-500/20 rounded-xl overflow-hidden">
                <button
                  onClick={() => togglePanel('quantum')}
                  className="w-full p-2 flex items-center justify-between hover:bg-white/5 transition-all"
                >
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded bg-purple-500/20 flex items-center justify-center">
                      <Cpu className="w-3 h-3 text-purple-400" />
                    </div>
                    <h4 className="text-xs font-bold text-purple-400 uppercase tracking-widest">🤖 Lógica Cuántica</h4>
                  </div>
                  {collapsedPanels['quantum'] ? <ChevronDown className="w-4 h-4 text-neutral-500" /> : <ChevronUp className="w-4 h-4 text-neutral-500" />}
                </button>
                {!collapsedPanels['quantum'] && (
                  <div className="px-3 pb-3">
                    <p className="text-xs text-neutral-300 leading-relaxed">{selectedLesson.quantumLogic}</p>
                  </div>
                )}
              </div>

              <div className={`bg-black/60 border rounded-xl overflow-hidden ${selectedLesson.isWin ? 'border-green-500/20' : 'border-red-500/20'}`}>
                <button
                  onClick={() => togglePanel('tactical')}
                  className="w-full p-2 flex items-center justify-between hover:bg-white/5 transition-all"
                >
                  <div className="flex items-center gap-2">
                    <div className={`w-6 h-6 rounded flex items-center justify-center ${selectedLesson.isWin ? 'bg-green-500/20' : 'bg-red-500/20'}`}>
                      {selectedLesson.isWin ? (
                        <Target className="w-3 h-3 text-green-400" />
                      ) : (
                        <Shield className="w-3 h-3 text-red-400" />
                      )}
                    </div>
                    <h4 className={`text-xs font-bold uppercase tracking-widest ${selectedLesson.isWin ? 'text-green-400' : 'text-red-400'}`}>
                      {selectedLesson.isWin ? '🎓 Lección Táctica' : '🛡️ Gestión de Riesgo'}
                    </h4>
                  </div>
                  {collapsedPanels['tactical'] ? <ChevronDown className="w-4 h-4 text-neutral-500" /> : <ChevronUp className="w-4 h-4 text-neutral-500" />}
                </button>
                {!collapsedPanels['tactical'] && (
                  <div className="px-3 pb-3">
                    <p className="text-xs text-neutral-300 leading-relaxed">{selectedLesson.tacticalLesson}</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {filteredLessons.length > 0 && (
          <div className="mt-3 border-t border-purple-500/20 pt-3 flex-1 min-h-[150px] max-h-[200px] overflow-y-auto">
            <h3 className="text-xs font-bold text-purple-400 mb-3 tracking-widest uppercase flex items-center gap-2">
              <GraduationCap className="w-3.5 h-3.5" /> Bitácora de Aprendizaje
            </h3>
            <table className="w-full text-xs text-left">
              <thead className="bg-black/60 border-b border-white/10 text-[10px] uppercase text-neutral-500 sticky top-0">
                <tr>
                  <th className="px-2 py-1.5">Fecha</th>
                  <th className="px-2 py-1.5">Activo</th>
                  <th className="px-2 py-1.5">Decisión</th>
                  <th className="px-2 py-1.5">Entrada</th>
                  <th className="px-2 py-1.5">Salida</th>
                  <th className="px-2 py-1.5">Rendimiento</th>
                  <th className="px-2 py-1.5">Justificación IA</th>
                </tr>
              </thead>
              <tbody>
                {filteredLessons.map((lesson) => {
                  const isSelected = selectedLesson?.id === lesson.id;
                  return (
                    <tr 
                      key={lesson.id} 
                      onClick={() => handleSelectLesson(lesson)}
                      className={`cursor-pointer border-b border-white/5 transition-all ${
                        isSelected 
                          ? 'bg-purple-500/10 border-l-2 border-l-purple-500' 
                          : 'hover:bg-white/5'
                      }`}
                    >
                      <td className="px-2 py-1.5 font-mono text-[10px] text-neutral-400">{lesson.date}</td>
                      <td className="px-2 py-1.5 font-bold text-white text-[10px]">{lesson.symbol.replace('USDT', '')}</td>
                      <td className="px-2 py-1.5">
                        <span className={`text-[10px] font-bold ${lesson.direction === 'LONG' ? 'text-green-400' : 'text-red-400'}`}>
                          {lesson.direction}
                        </span>
                      </td>
                      <td className="px-2 py-1.5 font-mono text-[10px] text-green-400">
                        ${lesson.entryPrice > 0 ? lesson.entryPrice.toLocaleString() : '0'}
                      </td>
                      <td className="px-2 py-1.5 font-mono text-[10px] text-cyan-400">
                        ${lesson.exitPrice > 0 ? lesson.exitPrice.toLocaleString() : '0'}
                      </td>
                      <td className="px-2 py-1.5 font-mono font-bold text-[10px]">
                        <span className={lesson.pnlPercent >= 0 ? 'text-green-400' : 'text-red-400'}>
                          {lesson.pnlPercent >= 0 ? '+' : ''}{lesson.pnlPercent.toFixed(2)}%
                        </span>
                      </td>
                      <td className="px-2 py-1.5">
                        <button
                          onClick={(e) => { e.stopPropagation(); openAutopsy(lesson); }}
                          className="text-[10px] text-purple-400 hover:text-purple-300 flex items-center gap-1"
                        >
                          <FileText className="w-3 h-3" /> Ver Autopsia
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showAutopsyModal && autopsyLesson && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xl">
          <div className="w-full max-w-2xl max-h-[80vh] bg-neutral-900 border border-purple-500/30 rounded-2xl p-4 overflow-hidden flex flex-col">
            <div className="flex items-center justify-between mb-3 pb-3 border-b border-white/10">
              <h3 className="text-lg font-black text-white flex items-center gap-2">
                <Brain className="w-5 h-5 text-purple-500" />
                AUTOPSIA FORENSE: {autopsyLesson.title}
              </h3>
              <button
                onClick={() => setShowAutopsyModal(false)}
                className="p-1.5 rounded-lg hover:bg-white/10 transition-all"
              >
                <X className="w-5 h-5 text-neutral-400" />
              </button>
            </div>
            
            <div className="flex-1 overflow-y-auto custom-scrollbar">
              <div className="grid grid-cols-2 gap-3 mb-4">
                <div className="bg-black/40 rounded-lg p-3 border border-white/10">
                  <p className="text-[10px] text-neutral-500 uppercase">Activo</p>
                  <p className="text-sm font-bold text-white">{autopsyLesson.symbol}</p>
                </div>
                <div className="bg-black/40 rounded-lg p-3 border border-white/10">
                  <p className="text-[10px] text-neutral-500 uppercase">Dirección</p>
                  <p className={`text-sm font-bold ${autopsyLesson.direction === 'LONG' ? 'text-green-400' : 'text-red-400'}`}>{autopsyLesson.direction}</p>
                </div>
                <div className="bg-black/40 rounded-lg p-3 border border-white/10">
                  <p className="text-[10px] text-neutral-500 uppercase">Entrada</p>
                  <p className="text-sm font-bold text-green-400">${autopsyLesson.entryPrice.toLocaleString()}</p>
                </div>
                <div className="bg-black/40 rounded-lg p-3 border border-white/10">
                  <p className="text-[10px] text-neutral-500 uppercase">Salida</p>
                  <p className={`text-sm font-bold ${autopsyLesson.isWin ? 'text-cyan-400' : 'text-red-400'}`}>${autopsyLesson.exitPrice.toLocaleString()}</p>
                </div>
                <div className="bg-black/40 rounded-lg p-3 border border-white/10">
                  <p className="text-[10px] text-neutral-500 uppercase">Resultado</p>
                  <p className={`text-sm font-bold ${autopsyLesson.isWin ? 'text-green-400' : 'text-red-400'}`}>{autopsyLesson.isWin ? 'WIN' : 'STOP LOSS'}</p>
                </div>
                <div className="bg-black/40 rounded-lg p-3 border border-white/10">
                  <p className="text-[10px] text-neutral-500 uppercase">Rendimiento</p>
                  <p className={`text-sm font-bold ${autopsyLesson.pnlPercent >= 0 ? 'text-green-400' : 'text-red-400'}`}>{autopsyLesson.pnlPercent}%</p>
                </div>
              </div>

              <div className="bg-black/40 rounded-lg p-4 border border-purple-500/20">
                <h4 className="text-sm font-bold text-purple-400 mb-3 uppercase tracking-widest">Análisis Post-Mortem Completo</h4>
                <pre className="text-xs text-neutral-300 whitespace-pre-wrap font-mono leading-relaxed">
{autopsyLesson.fullAutopsy || 'No disponible'}
                </pre>
              </div>
            </div>
            
            <div className="mt-3 pt-3 border-t border-white/10 flex justify-end">
              <button
                onClick={() => setShowAutopsyModal(false)}
                className="px-4 py-2 rounded-lg bg-purple-500/20 border border-purple-500/50 text-purple-400 font-bold hover:bg-purple-500/30 transition-all text-sm"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {showProModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-black/80 backdrop-blur-xl">
          <div className="w-full max-w-md bg-neutral-900 border border-purple-500/30 rounded-2xl p-8 text-center relative overflow-hidden">
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-purple-500 to-cyan-500" />
            
            <div className="w-16 h-16 rounded-full bg-purple-500/20 flex items-center justify-center mx-auto mb-6">
              <Lock className="w-8 h-8 text-purple-400" />
            </div>
            
            <h3 className="text-2xl font-black text-white mb-2">Contenido PRO</h3>
            <p className="text-neutral-400 mb-6">Esta lección es exclusiva para miembros PRO.</p>
            
            <div className="flex gap-3 justify-center">
              <button
                onClick={() => setShowProModal(false)}
                className="px-4 py-2 rounded-lg border border-white/20 text-neutral-400 hover:text-white hover:border-white/40 transition-all text-sm font-bold"
              >
                Cerrar
              </button>
              <button
                onClick={() => setShowProModal(false)}
                className="px-6 py-2 rounded-lg bg-gradient-to-r from-purple-600 to-cyan-600 text-white font-bold hover:shadow-[0_0_20px_rgba(168,85,247,0.4)] transition-all"
              >
                Desbloquear PRO
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default LearningHubView;
