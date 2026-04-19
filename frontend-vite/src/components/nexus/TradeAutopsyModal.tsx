import React, { useEffect, useState, useMemo, useCallback } from 'react';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { X, Target, Activity, ShieldAlert, Crosshair, Clock, DollarSign, TrendingUp, TrendingDown, Camera, FileText, Zap, Download } from 'lucide-react';
import SniperScopeView from './SniperScopeView';

interface Trade {
  id: string;
  symbol?: string;
  direction: string;
  status: string;
  entryPrice?: number;
  exitPrice?: number;
  limitPrice?: number;
  currentPrice?: number;
  pnl?: number;
  pnlPercent?: number;
  confidence?: number;
  macroCondition?: string;
  reason?: string;
  size?: number;
  stopLoss?: number;
  takeProfit?: number;
  slPercent?: number;
  tpPercent?: number;
  entryTime?: string | number;
  exitTime?: string | number;
  openedAt?: string | number;
  closedAt?: string | number;
  side?: string;
  type?: string;
  mlConfidence?: number;
  time?: string | number;
}

interface TradeAutopsyModalProps {
  trade: Trade | null;
  onClose: () => void;
  initialShowDailyReport?: boolean;
}

export default function TradeAutopsyModal({ trade, onClose, initialShowDailyReport = false }: TradeAutopsyModalProps) {
  const [klines, setKlines] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [tradeHistory, setTradeHistory] = useState<Trade[]>([]);
  const [showDailyReport, setShowDailyReport] = useState(initialShowDailyReport);
  const [periodFilter, setPeriodFilter] = useState<'today' | '7days' | '30days'>('today');

  const getFilteredTrades = useCallback((period: 'today' | '7days' | '30days') => {
    const nowMs = Date.now();
    const last24hMs = nowMs - (24 * 60 * 60 * 1000);
    const last7dMs = nowMs - (7 * 24 * 60 * 60 * 1000);
    const last30dMs = nowMs - (30 * 24 * 60 * 60 * 1000);
    
    let startMs: number;
    if (period === 'today') {
      startMs = last24hMs;
    } else if (period === '7days') {
      startMs = last7dMs;
    } else {
      startMs = last30dMs;
    }

    return tradeHistory.filter(t => {
      let tradeTime = t.exitTime || t.entryTime || t.closedAt || t.time || 0;
      
      if (typeof tradeTime === 'string') {
        tradeTime = new Date(tradeTime).getTime();
      } else if (tradeTime && typeof tradeTime === 'number' && tradeTime > 0 && tradeTime < 1000000000000) {
        tradeTime = tradeTime * 1000;
      }
      
      return tradeTime >= startMs;
    });
  }, [tradeHistory]);

  const dailyMetrics = useMemo(() => {
    const filteredTrades = getFilteredTrades(periodFilter);
    
    const pnl = filteredTrades.reduce((sum, t) => sum + (t.pnl || 0), 0);
    const wins = filteredTrades.filter(t => (t.pnl || 0) > 0).length;
    const winRate = filteredTrades.length > 0 ? (wins / filteredTrades.length) * 100 : 0;
    const bestTrade = filteredTrades.reduce((best, t) => ((t.pnl || 0) > (best?.pnl || 0) ? t : best), null as Trade | null);
    const worstTrade = filteredTrades.reduce((worst, t) => ((t.pnl || 0) < (worst?.pnl || 0) ? t : worst), null as Trade | null);

    return {
      todayPnL: pnl,
      todayWinRate: winRate,
      totalTradesToday: filteredTrades.length,
      bestTrade,
      worstTrade,
      winningTrades: wins,
      losingTrades: filteredTrades.length - wins
    };
  }, [tradeHistory, periodFilter, getFilteredTrades]);

  useEffect(() => {
    async function fetchTradeHistory() {
      try {
        const res = await fetch('http://158.180.47.254:3001/api/shadow/trades');
        if (res.ok) {
          const data = await res.json();
          if (data.trades && Array.isArray(data.trades)) {
            const mapped: Trade[] = data.trades.map((t: any) => ({
              id: t.id || `trade-${Date.now()}`,
              symbol: t.symbol || 'BTCUSDT',
              direction: (t.side === 'buy' || t.side === 'LONG') ? 'LONG' : 'SHORT',
              status: 'CLOSED',
              entryPrice: t.entryPrice || t.execPrice || 0,
              exitPrice: t.exitPrice || t.execPrice || 0,
              pnl: t.realizedPnl || t.netPnl || t.pnl || 0,
              pnlPercent: ((t.realizedPnl || 0) / (t.entryPrice || 1)) * 100,
              openedAt: t.openedAt || t.entryTime || t.time || Date.now() - 86400000,
              closedAt: t.closedAt || t.exitTime || t.time || Date.now(),
              exitTime: t.exitTime || t.time || Date.now(),
              entryTime: t.entryTime || t.time || Date.now() - 3600000
            }));
            console.log('Trades recibidos:', mapped.length, '| Primer trade exitTime:', mapped[0]?.exitTime);
            setTradeHistory(mapped);
          }
        }
      } catch (err) {
        console.warn('Trade history fetch error:', err);
      }
    }
    fetchTradeHistory();
  }, []);

  useEffect(() => {
    if (!trade) return;

    async function fetchHistoricalData() {
      try {
        const symbol = trade.symbol?.replace('USDT', '') || 'BTC';
        const res = await fetch(`/api/ohlcv/${symbol}?timeframe=15m&limit=200`);
        if (res.ok) {
          const data = await res.json();
          setKlines(data);
        }
      } catch (error) {
        console.error("Error fetching context data:", error);
      } finally {
        setIsLoading(false);
      }
    }
    fetchHistoricalData();
  }, [trade]);

  if (!trade) return null;

  const isOpen = trade.status === 'OPEN';
  const isPending = trade.status === 'PENDING';
  const isClosed = trade.status === 'CLOSED';
  const isProfit = trade.pnl !== undefined ? trade.pnl >= 0 : false;
  const pnlColor = isProfit ? 'text-[#00ff41]' : 'text-[#ff3333]';
  const typeColor = (trade.direction || trade.side || trade.type) === 'LONG' ? 'text-[#00ff41]' : 'text-[#ff3333]';
  
  const displayPrice = trade.currentPrice ?? trade.exitPrice ?? trade.limitPrice ?? 0;
  const entryDisplay = trade.entryPrice ?? trade.limitPrice ?? 0;
  const pnlDisplay = trade.pnl ?? (trade.entryPrice && trade.currentPrice ? trade.currentPrice - trade.entryPrice : 0);
  const timeDisplay = trade.entryTime || trade.openedAt ? new Date(trade.entryTime || trade.openedAt as string).toLocaleString('es-CO') : 'N/A';

  const tradeDirection = (trade.direction || trade.side || trade.type) as 'LONG' | 'SHORT';

  const entryTime = typeof (trade.openedAt || trade.entryTime) === 'string' 
    ? new Date(trade.openedAt as string).getTime() 
    : Number(trade.openedAt || trade.entryTime || Date.now());

  const exitTime = isClosed && (trade.closedAt || trade.exitTime) 
    ? (typeof (trade.closedAt || trade.exitTime) === 'string' 
        ? new Date(trade.closedAt as string).getTime() 
        : Number(trade.closedAt || trade.exitTime))
    : Date.now();

  const tradeMarkers = useMemo(() => {
    if (!trade) return [];
    
    const markers: any[] = [];
    const side = trade.side || trade.type || tradeDirection;

    const getValidUnixSeconds = (dateValue: any) => {
      if (!dateValue || dateValue === 'N/A') return null;
      const ms = typeof dateValue === 'string' ? new Date(dateValue).getTime() : dateValue;
      if (isNaN(ms) || ms < 1000000000000) return null;
      return Math.floor(ms / 1000);
    };

    const entryTime = getValidUnixSeconds(trade.openedAt || trade.entryTime);
    if (entryTime) {
      const pnlText = isProfit && trade.pnlPercent ? ` +${trade.pnlPercent.toFixed(2)}%` : '';
      markers.push({
        time: entryTime,
        position: side === 'LONG' ? 'belowBar' : 'aboveBar',
        color: side === 'LONG' ? '#00ff88' : '#ffea00',
        shape: side === 'LONG' ? 'arrowUp' : 'arrowDown',
        size: 2,
        text: `🚀 ${side} ENTRY${pnlText ? `\nPnL:${pnlText}` : ''}`
      });
    }

    const exitTime = getValidUnixSeconds(trade.closedAt || trade.exitTime);
    if ((trade.status === 'CLOSED' || trade.exitPrice) && exitTime) {
      const pnlText = trade.pnlPercent ? (trade.pnlPercent >= 0 ? ` +${trade.pnlPercent.toFixed(2)}%` : ` ${trade.pnlPercent.toFixed(2)}%`) : '';
      markers.push({
        time: exitTime,
        position: side === 'LONG' ? 'aboveBar' : 'belowBar',
        color: trade.pnlPercent && trade.pnlPercent >= 0 ? '#00ff88' : '#ff3333',
        shape: side === 'LONG' ? 'arrowDown' : 'arrowUp',
        size: 2,
        text: `🎯 EXIT${pnlText}`
      });
    }

    return markers.sort((a: any, b: any) => a.time - b.time);
  }, [trade, tradeDirection, entryDisplay]);

  const handleExportPng = useCallback(() => {
    const chartContainer = document.querySelector('.lightweight-charts-container') as HTMLElement;
    if (!chartContainer) {
      const sniperChart = document.querySelector('.TVChartContainer') as HTMLElement;
      if (!sniperChart) {
        alert('Chart not found. Try opening the chart first.');
        return;
      }
      html2canvas(sniperChart, { backgroundColor: '#000000' }).then(canvas => {
        addWatermarkAndDownload(canvas, `trade-${trade?.id || 'autopsy'}`);
      });
      return;
    }
    html2canvas(chartContainer, { backgroundColor: '#000000' }).then(canvas => {
      addWatermarkAndDownload(canvas, `trade-${trade?.id || 'autopsy'}`);
    });
  }, [trade]);

  const addWatermarkAndDownload = (canvas: HTMLCanvasElement, filename: string) => {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      downloadCanvas(canvas, filename);
      return;
    }
    
    const watermark = 'EtherAI Leviathan v160 | Demo | NFA';
    ctx.font = 'bold 14px JetBrains Mono, monospace';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.textAlign = 'right';
    ctx.fillText(watermark, canvas.width - 20, canvas.height - 20);
    
    const date = new Date().toISOString().slice(0,10);
    ctx.font = '12px JetBrains Mono, monospace';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.fillText(`Exported: ${date}`, canvas.width - 20, canvas.height - 40);
    
    downloadCanvas(canvas, filename);
  };

  const downloadCanvas = (canvas: HTMLCanvasElement, filename: string) => {
    const link = document.createElement('a');
    link.download = `${filename}-${new Date().toISOString().slice(0,10)}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  const handleExportDailyReportPDF = useCallback(() => {
    const doc = new jsPDF('p', 'mm', 'a4');
    const pageWidth = doc.internal.pageSize.getWidth();
    const margin = 15;
    let y = 20;

    doc.setFillColor(10, 10, 10);
    doc.rect(0, 0, pageWidth, 297, 'F');
    
    doc.setTextColor(139, 92, 246);
    doc.setFontSize(18);
    doc.setFont('helvetica', 'bold');
    doc.text('ETHERAI LEVIATHAN v160', margin, y);
    
    y += 10;
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(14);
    const periodLabel = periodFilter === 'today' ? 'RESUMEN DEL DÍA' : periodFilter === '7days' ? 'RESUMEN SEMANAL (7 DÍAS)' : 'RESUMEN MENSUAL (30 DÍAS)';
    doc.text(`SITREP: ${periodLabel}`, margin, y);
    
    y += 8;
    doc.setFontSize(10);
    doc.setTextColor(150, 150, 150);
    const dateStr = new Date().toLocaleDateString('es-CO', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    doc.text(dateStr, margin, y);
    
    y += 15;
    doc.setDrawColor(139, 92, 246);
    doc.setLineWidth(0.5);
    doc.line(margin, y, pageWidth - margin, y);
    
    y += 15;
    doc.setFontSize(12);
    doc.setTextColor(255, 255, 255);
    doc.text('MÉTRICAS DEL DÍA', margin, y);
    
    y += 10;
    doc.setFontSize(10);
    const pnlColor = dailyMetrics.todayPnL >= 0 ? [0, 255, 65] : [255, 51, 51];
    doc.setTextColor(...pnlColor as [number, number, number]);
    doc.text(`PNL DEL DÍA: ${dailyMetrics.todayPnL >= 0 ? '+' : ''}$${dailyMetrics.todayPnL.toFixed(2)} USD`, margin, y);
    
    y += 6;
    doc.setTextColor(255, 234, 0);
    doc.text(`WIN RATE: ${dailyMetrics.todayWinRate.toFixed(1)}%`, margin, y);
    
    y += 6;
    doc.setTextColor(255, 255, 255);
    doc.text(`OPERACIONES TOTALES: ${dailyMetrics.totalTradesToday}`, margin, y);
    
    y += 6;
    doc.setTextColor(150, 150, 150);
    doc.text(`VICTORIAS: ${dailyMetrics.winningTrades} | DERROTAS: ${dailyMetrics.losingTrades}`, margin, y);
    
    y += 15;
    doc.setDrawColor(139, 92, 246);
    doc.line(margin, y, pageWidth - margin, y);
    
    y += 10;
    doc.setTextColor(139, 92, 246);
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text('ANÁLISIS SINTÉTICO DE LA IA', margin, y);
    
    y += 8;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(200, 200, 200);
    const lines = doc.splitTextToSize(
      dailyMetrics.totalTradesToday === 0 
        ? "No se ejecutaron operaciones durante las últimas 24 horas. El sistema se encuentra en modo de espera, monitoreando oportunidades de mercado."
        : dailyMetrics.todayPnL >= 0 
          ? `El sistema navegó un mercado de alta volatilidad. La protección de capital (Stop Loss) se activó ${dailyMetrics.losingTrades} vez(es), mientras que el algoritmo cuántico asegurarón${dailyMetrics.winningTrades} victoria(s), consolidando un PnL neto de ${dailyMetrics.todayPnL >= 0 ? '+' : ''}$${dailyMetrics.todayPnL.toFixed(2)} USD. La tasa de éxito diaria alcanza el ${dailyMetrics.todayWinRate.toFixed(1)}%.`
          : `El sistema ejecutó ${dailyMetrics.totalTradesToday} operaciones en un mercado desafiante. La protección de capital (Stop Loss) se activó ${dailyMetrics.losingTrades} vez(es) para proteger el capital. El balance neto refleja una pérdida controlada de $${Math.abs(dailyMetrics.todayPnL).toFixed(2)} USD.`,
      pageWidth - (margin * 2)
    );
    doc.text(lines, margin, y);
    
    y += 20;
    doc.setDrawColor(139, 92, 246);
    doc.line(margin, y, pageWidth - margin, y);
    
    y += 10;
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text('TOP OPERACIONES DEL DÍA', margin, y);
    
    y += 8;
    doc.setFontSize(9);
    
    if (dailyMetrics.bestTrade) {
      doc.setTextColor(0, 255, 65);
      doc.text(`MEJOR TRADE: ${dailyMetrics.bestTrade.symbol?.replace('USDT', '')} | PnL: +$${dailyMetrics.bestTrade.pnl?.toFixed(2) || '0.00'} USD`, margin, y);
      y += 6;
    }
    
    if (dailyMetrics.worstTrade && (dailyMetrics.worstTrade.pnl || 0) < 0) {
      doc.setTextColor(255, 51, 51);
      doc.text(`PEOR TRADE: ${dailyMetrics.worstTrade.symbol?.replace('USDT', '')} | PnL: -$${Math.abs(dailyMetrics.worstTrade.pnl || 0).toFixed(2)} USD`, margin, y);
    }
    
    y += 15;
    doc.setFontSize(8);
    doc.setTextColor(100, 100, 100);
    doc.text('EtherAI Leviathan v160 | Demo | NFA', margin, y);
    doc.text(`Generado: ${new Date().toISOString().slice(0,10)}`, pageWidth - margin - 30, y);
    
    doc.save(`etherai-${periodFilter}-report-${new Date().toISOString().slice(0,10)}.pdf`);
  }, [dailyMetrics, periodFilter]);

  const chartInnerRef = useCallback((node: HTMLDivElement) => {
    if (node) {
      node.style.overflow = 'visible';
      node.style.overscrollBehavior = 'contain';
    }
  }, []);

  const tradePriceLines = useMemo(() => {
    if (!trade) return null;
    return {
      entryPrice: trade.entryPrice ?? trade.limitPrice ?? 0,
      stopLoss: trade.stopLoss ?? 0,
      takeProfit: trade.takeProfit ?? 0,
      direction: tradeDirection
    };
  }, [trade, tradeDirection]);

  return (
    <div 
      className="fixed inset-0 z-[100] ml-[250px] bg-black/95 backdrop-blur-3xl flex flex-col p-4 md:p-8 animate-fade-in w-[calc(100%-250px)] h-screen"
      style={{ overflow: 'auto', overscrollBehavior: 'contain' }}
    >
      {/* Contenedor interno con scroll propio si es necesario */}
      <div ref={chartInnerRef} className="flex-1 flex flex-col" style={{ pointerEvents: 'auto' }}>
      {/* Header del Modal */}
      <div className="flex justify-between items-center mb-4 md:mb-6 border-b border-[#333] pb-4 flex-shrink-0">
        <div>
          <h2 className="text-2xl md:text-3xl font-bold font-mono text-[#00e5ff]">
            AUTOPSIA TÁCTICA: {trade.symbol || 'BTCUSDT'}
          </h2>
          <p className="text-gray-400 font-mono mt-1 text-sm md:text-base">
            {tradeDirection} | Entrada: ${Number(entryDisplay).toFixed(2)} | {isClosed ? `Salida: $${Number(trade.exitPrice || 0).toFixed(2)}` : isOpen ? 'ESTADO: ABIERTO' : 'ESTADO: PENDIENTE'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button 
            onClick={() => setShowDailyReport(true)}
            className="flex items-center gap-2 px-4 py-2 bg-[#8b5cf6]/20 text-[#8b5cf6] hover:bg-[#8b5cf6]/30 border border-[#8b5cf6]/50 rounded transition-colors text-sm font-bold"
            title="Ver reporte diario de operaciones"
          >
            <FileText size={18} />
            REPORTE DEL DÍA
          </button>
          <button 
            onClick={handleExportPng}
            className="flex items-center gap-2 px-4 py-2 bg-purple-500/20 text-purple-400 hover:bg-purple-500/30 border border-purple-500/50 rounded transition-colors text-sm font-bold"
            title="Exportar screenshot para TikTok/Reels"
          >
            <Camera size={18} />
            EXPORT PNG
          </button>
          <button 
            onClick={onClose} 
            className="p-3 bg-red-500/10 text-red-500 hover:bg-red-500 hover:text-white rounded transition-colors"
          >
            <X size={32} />
          </button>
        </div>
      </div>

      {/* Panel Superior: Razones de IA y Métricas */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4 mb-4 md:mb-6 font-mono">
        <div className="bg-[#111] p-3 md:p-4 rounded border border-[#333]">
          <div className="text-xs text-gray-500 mb-1">MOTIVO DE ENTRADA (IA)</div>
          <div className="text-sm text-[#ffea00]">{trade.reason || 'Confluencia detectada por Oráculo'}</div>
        </div>
        <div className="bg-[#111] p-3 md:p-4 rounded border border-[#333]">
          <div className="text-xs text-gray-500 mb-1">PNL NETO</div>
          <div className={`text-xl md:text-2xl font-bold ${pnlColor}`}>
            {isProfit ? '+' : ''}${Number(pnlDisplay).toFixed(2)}
          </div>
        </div>
        <div className="bg-[#111] p-3 md:p-4 rounded border border-[#333]">
          <div className="text-xs text-gray-500 mb-1">CONFIANZA ML</div>
          <div className="text-xl md:text-2xl font-bold text-[#ffea00]">{trade.confidence || trade.mlConfidence || 85}%</div>
        </div>
        <div className="bg-[#111] p-3 md:p-4 rounded border border-[#333]">
          <div className="text-xs text-gray-500 mb-1">TIPO OPERACIÓN</div>
          <div className={`text-xl md:text-2xl font-bold ${typeColor} flex items-center gap-2`}>
            {tradeDirection === 'LONG' ? <TrendingUp size={20} /> : <TrendingDown size={20} />}
            {tradeDirection}
          </div>
        </div>
      </div>

      {/* Contenedor MASIVO del Gráfico */}
      <div className="flex-1 w-full bg-[#050505] rounded-xl border border-[#222] overflow-hidden relative min-h-[500px] md:min-h-[600px] lg:min-h-[700px]">
        {isLoading ? (
          <div className="absolute inset-0 flex items-center justify-center text-[#00e5ff] font-mono text-xl animate-pulse">
            Sincronizando telemetría temporal...
          </div>
        ) : (
          <SniperScopeView 
            klines={klines} 
            trades={tradeMarkers} 
            symbol={trade.symbol || 'BTCUSDT'} 
            timeframe="15m" 
            currentRegime={isClosed ? (isProfit ? 'BULL REVERSAL' : 'BEAR TRAP') : 'LIVE MONITORING'} 
            activeStrategy="REVISIÓN HISTÓRICA" 
            mlConfidence={trade.confidence || trade.mlConfidence || 85}
            priceLines={tradePriceLines}
          />
        )}
      </div>

      {/* Panel Inferior: Parámetros de Riesgo */}
      <div className="mt-4 md:mt-6 grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4 font-mono flex-shrink-0">
        <div className="bg-[#111] p-3 md:p-4 rounded border border-[#333]">
          <div className="text-xs text-gray-500 mb-1 flex items-center gap-1"><Crosshair size={12}/> STOP LOSS</div>
          <div className="text-[#ff3333] font-bold">${Number(trade.stopLoss || 0).toFixed(2)}</div>
          <div className="text-xs text-gray-500">({trade.slPercent || 1.5}%)</div>
        </div>
        <div className="bg-[#111] p-3 md:p-4 rounded border border-[#333]">
          <div className="text-xs text-gray-500 mb-1 flex items-center gap-1"><Target size={12}/> TAKE PROFIT</div>
          <div className="text-[#00ff41] font-bold">${Number(trade.takeProfit || 0).toFixed(2)}</div>
          <div className="text-xs text-gray-500">({trade.tpPercent || 2.0}%)</div>
        </div>
        <div className="bg-[#111] p-3 md:p-4 rounded border border-[#333]">
          <div className="text-xs text-gray-500 mb-1 flex items-center gap-1"><DollarSign size={12}/> TAMAÑO POSICIÓN</div>
          <div className="text-white font-bold">${Number(trade.size || 0).toFixed(2)}</div>
        </div>
        <div className="bg-[#111] p-3 md:p-4 rounded border border-[#333]">
          <div className="text-xs text-gray-500 mb-1 flex items-center gap-1"><Clock size={12}/> FECHA APERTURA</div>
          <div className="text-white font-bold text-xs">{timeDisplay}</div>
        </div>
      </div>

      {/* QUANTUM LEDGER: Historial de Operaciones */}
      <div className="mt-6 border-t border-[#333] pt-4 flex-1 min-h-[250px] overflow-y-auto">
        <h3 className="text-sm font-bold text-gray-400 mb-3 tracking-wider">
          📊 QUANTUM LEDGER: HISTORIAL DE OPERACIONES
        </h3>
        
        <div className="bg-[#0a0a0a] border border-[#222] rounded-lg overflow-hidden">
          <div className="overflow-x-auto max-h-48">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#111] border-b border-[#333] text-xs text-gray-500 tracking-wider">
                  <th className="p-2 font-normal">HORA</th>
                  <th className="p-2 font-normal">PAR</th>
                  <th className="p-2 font-normal">TIPO</th>
                  <th className="p-2 font-normal">ENTRY</th>
                  <th className="p-2 font-normal">EXIT</th>
                  <th className="p-2 font-normal">PNL</th>
                </tr>
              </thead>
              <tbody className="text-sm">
                {tradeHistory.length > 0 ? tradeHistory.slice(0, 10).map((t) => (
                  <tr 
                    key={t.id}
                    className="border-b border-[#222] hover:bg-[#151515] cursor-pointer"
                  >
                    <td className="p-2 text-gray-400 font-mono text-xs">
                      {t.closedAt ? new Date(t.closedAt).toLocaleTimeString('es-CO', { hour12: false, hour: '2-digit', minute: '2-digit' }) : '--:--'}
                    </td>
                    <td className="p-2 font-bold text-white">{t.symbol?.replace('USDT', '') || 'BTC'}</td>
                    <td className="p-2">
                      <span className={`px-2 py-0.5 rounded text-xs font-bold ${t.direction === 'LONG' ? 'bg-[#00ff41]/10 text-[#00ff41]' : 'bg-[#ff3333]/10 text-[#ff3333]'}`}>
                        {t.direction}
                      </span>
                    </td>
                    <td className="p-2 text-gray-300 font-mono text-xs">${t.entryPrice?.toLocaleString() || '0'}</td>
                    <td className="p-2 text-gray-300 font-mono text-xs">${t.exitPrice?.toLocaleString() || '0'}</td>
                    <td className={`p-2 font-bold font-mono text-xs ${(t.pnl || 0) >= 0 ? 'text-[#00ff41]' : 'text-[#ff3333]'}`}>
                      {(t.pnl || 0) >= 0 ? '+' : ''}${(t.pnl || 0).toFixed(2)}
                    </td>
                  </tr>
                )) : (
                  <tr>
                    <td colSpan={6} className="p-4 text-center text-gray-500 text-xs">
                      Sin operaciones en el historial
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      </div>

      {showDailyReport && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/80 backdrop-blur-xl animate-fade-in">
          <div className="bg-[#0a0a0a]/95 border border-[#8b5cf6]/30 rounded-2xl p-6 md:p-8 max-w-3xl w-full mx-4 max-h-[90vh] overflow-y-auto shadow-2xl shadow-[#8b5cf6]/10">
            <div className="flex justify-between items-start mb-6">
              <div>
                <h2 className="text-2xl md:text-3xl font-bold font-mono text-[#8b5cf6] flex items-center gap-3">
                  <FileText size={28} />
                  SITREP DIARIO: RESUMEN DE OPERACIONES
                </h2>
                <p className="text-gray-400 font-mono mt-2">
                  {new Date().toLocaleDateString('es-CO', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button 
                  onClick={handleExportDailyReportPDF}
                  className="flex items-center gap-2 px-4 py-2 bg-[#8b5cf6]/20 text-[#8b5cf6] hover:bg-[#8b5cf6]/30 border border-[#8b5cf6]/50 rounded-lg transition-colors text-sm font-bold"
                  title="Exportar reporte PDF"
                >
                  <Download size={18} />
                  EXPORT PDF
                </button>
                <button 
                  onClick={() => setShowDailyReport(false)}
                  className="p-2 bg-[#222] text-gray-400 hover:text-white hover:bg-[#333] rounded-lg transition-colors"
                >
                  <X size={24} />
                </button>
              </div>
            </div>

            <div className="flex gap-2 mb-6">
              {(['today', '7days', '30days'] as const).map((period) => (
                <button
                  key={period}
                  onClick={() => setPeriodFilter(period)}
                  className={`px-4 py-2 rounded-lg font-mono text-sm font-bold transition-colors ${
                    periodFilter === period 
                      ? 'bg-[#8b5cf6] text-white' 
                      : 'bg-[#222] text-gray-400 hover:bg-[#333] hover:text-white'
                  }`}
                >
                  {period === 'today' ? 'HOY' : period === '7days' ? '7 DÍAS' : '30 DÍAS'}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
              <div className="bg-[#111] p-4 rounded-xl border border-[#333]">
                <div className="text-xs text-gray-500 mb-2 font-mono">
                  {periodFilter === 'today' ? 'PNL HOY' : periodFilter === '7days' ? 'PNL 7 DÍAS' : 'PNL 30 DÍAS'}
                </div>
                <div className={`text-2xl font-bold font-mono ${dailyMetrics.todayPnL >= 0 ? 'text-[#00ff41]' : 'text-[#ff3333]'}`}>
                  {dailyMetrics.todayPnL >= 0 ? '+' : ''}${dailyMetrics.todayPnL.toFixed(2)}
                </div>
              </div>
              <div className="bg-[#111] p-4 rounded-xl border border-[#333]">
                <div className="text-xs text-gray-500 mb-2 font-mono">WIN RATE</div>
                <div className="text-2xl font-bold font-mono text-[#ffea00]">
                  {dailyMetrics.todayWinRate.toFixed(1)}%
                </div>
              </div>
              <div className="bg-[#111] p-4 rounded-xl border border-[#333]">
                <div className="text-xs text-gray-500 mb-2 font-mono">OPERACIONES</div>
                <div className="text-2xl font-bold font-mono text-white">
                  {dailyMetrics.totalTradesToday}
                </div>
              </div>
              <div className="bg-[#111] p-4 rounded-xl border border-[#333]">
                <div className="text-xs text-gray-500 mb-2 font-mono">WIN/LOSS</div>
                <div className="text-2xl font-bold font-mono">
                  <span className="text-[#00ff41]">{dailyMetrics.winningTrades}</span>
                  <span className="text-gray-600">/</span>
                  <span className="text-[#ff3333]">{dailyMetrics.losingTrades}</span>
                </div>
              </div>
            </div>

            <div className="bg-[#111] p-5 rounded-xl border border-[#8b5cf6]/20 mb-6">
              <div className="flex items-center gap-2 mb-3">
                <Zap size={18} className="text-[#8b5cf6]" />
                <span className="text-sm font-bold text-[#8b5cf6] font-mono">ANÁLISIS SINTÉTICO DE LA IA</span>
              </div>
              <p className="text-gray-300 font-mono text-sm leading-relaxed">
                {dailyMetrics.totalTradesToday === 0 ? (
                  "No se ejecutaron operaciones durante las últimas 24 horas. El sistema se encuentra en modo de espera, monitoreando oportunidades de mercado."
                ) : dailyMetrics.todayPnL >= 0 ? (
                  `El sistema navegó un mercado de alta volatilidad. La protección de capital (Stop Loss) se activó ${dailyMetrics.losingTrades} vez${dailyMetrics.losingTrades !== 1 ? 'es' : ''}, mientras que el algoritmo cuántico aseguró ${dailyMetrics.winningTrades} victoria${dailyMetrics.winningTrades !== 1 ? 's' : ''}, consolidando un PnL neto de ${dailyMetrics.todayPnL >= 0 ? '+' : ''}$${dailyMetrics.todayPnL.toFixed(2)} USD. La tasa de éxito diaria alcanza el ${dailyMetrics.todayWinRate.toFixed(1)}%. ${dailyMetrics.bestTrade ? `La operación táctica más rentable fue en ${dailyMetrics.bestTrade.symbol?.replace('USDT', '')} con +$${dailyMetrics.bestTrade.pnl?.toFixed(2) || '0.00'} USD.` : ''}`
                ) : (
                  `El sistema ejecutó ${dailyMetrics.totalTradesToday} operaciones en un mercado desafiante. La protección de capital (Stop Loss) se activó ${dailyMetrics.losingTrades} vez${dailyMetrics.losingTrades !== 1 ? 'es' : ''} para proteger el capital. El balance neto refleja una pérdida controlada de $${Math.abs(dailyMetrics.todayPnL).toFixed(2)} USD. ${dailyMetrics.worstTrade ? `La peor operación fue en ${dailyMetrics.worstTrade.symbol?.replace('USDT', '')} con -$${Math.abs(dailyMetrics.worstTrade.pnl || 0).toFixed(2)} USD. Se recomienda revisar los parámetros de riesgo.` : 'El algoritmo aprendió de las pérdidas y se prepara para recuperar terreno.'}`
                )}
              </p>
            </div>

            {dailyMetrics.totalTradesToday > 0 && (
              <div>
                <h3 className="text-sm font-bold text-gray-400 mb-3 font-mono tracking-wider">
                  TOP OPERACIONES DEL DÍA
                </h3>
                <div className="space-y-2">
                  {dailyMetrics.bestTrade && (
                    <div className="bg-[#111] p-3 rounded-lg border border-[#00ff41]/20 flex justify-between items-center">
                      <div className="flex items-center gap-3">
                        <TrendingUp size={18} className="text-[#00ff41]" />
                        <span className="text-white font-mono text-sm">Mejor Trade</span>
                      </div>
                      <span className="text-[#00ff41] font-bold font-mono">+${(dailyMetrics.bestTrade.pnl || 0).toFixed(2)}</span>
                    </div>
                  )}
                  {dailyMetrics.worstTrade && dailyMetrics.worstTrade.pnl !== undefined && dailyMetrics.worstTrade.pnl < 0 && (
                    <div className="bg-[#111] p-3 rounded-lg border border-[#ff3333]/20 flex justify-between items-center">
                      <div className="flex items-center gap-3">
                        <TrendingDown size={18} className="text-[#ff3333]" />
                        <span className="text-white font-mono text-sm">Peor Trade</span>
                      </div>
                      <span className="text-[#ff3333] font-bold font-mono">${(dailyMetrics.worstTrade.pnl || 0).toFixed(2)}</span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
