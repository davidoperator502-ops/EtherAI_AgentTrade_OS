/**
 * ETHERAI TRADE JOURNAL SERVICE v10.0
 * ===================================
 * Registro completo de operaciones para análisis institucional
 * 
 * @author EtherAI Lead AI Architect
 * @date 2026-04-25
 */

import Redis from 'ioredis';
import { createClient } from '@supabase/supabase-js';

// ═══════════════════════════════════════════════════════════════════
// CONFIGURACIÓN
// ═══════════════════════════════════════════════════════════════════

const SUPABASE_URL = process.env.SUPABASE_URL || '';
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_KEY || '';

// Solo inicializar Supabase si hay credenciales válidas
let supabase = null;
if (SUPABASE_URL && SUPABASE_ANON_KEY) {
  try {
    supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    console.log('[JOURNAL] ✅ Supabase conectado');
  } catch (e) {
    console.log('[JOURNAL] ⚠️ Supabase no disponible, modo Redis-only');
  }
} else {
  console.log('[JOURNAL] ⚠️ Supabase no configurado, modo Redis-only');
}

const EXECUTOR_MODE = process.env.EXECUTOR_MODE || 'PAPER';
const REDIS_PREFIX = (EXECUTOR_MODE === 'LIVE' || EXECUTOR_MODE === 'LIVE_SIMULATED') 
  ? `journal:${EXECUTOR_MODE.toLowerCase()}` 
  : 'journal:paper';
const JOURNAL_TTL = 60 * 60 * 24 * 365; // 1 año en segundos

// ═══════════════════════════════════════════════════════════════════════════
// CLASE: TRADE JOURNAL SERVICE
// ═══════════════════════════════════════════════════════════════════════════

class TradeJournalService {
  constructor() {
    this.redis = new Redis({
      host: process.env.REDIS_HOST || '127.0.0.1',
      port: process.env.REDIS_PORT || 6379,
      lazyConnect: true
    });
    this.initialized = false;
    this.init();
  }

  async init() {
    try {
      await this.redis.connect();
      this.initialized = true;
      console.log('[JOURNAL] ✅ Redis conectado');
    } catch (e) {
      console.log('[JOURNAL] ⚠️ Redis fallback (lazy)');
    }
  }

  /**
   * Registra un nuevo trade
   */
  async logTrade(tradeData) {
    const tradeId = tradeData.id || tradeData.tradeId || `trade_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    const journalEntry = {
      id: tradeId,
      symbol: tradeData.symbol,
      side: tradeData.side || tradeData.direction,
      entryPrice: tradeData.entryPrice || tradeData.price,
      exitPrice: tradeData.exitPrice || null,
      size: tradeData.size || tradeData.quantity,
      pnlUSD: tradeData.pnlUSD || 0,
      pnlPct: tradeData.pnlPct || 0,
      status: tradeData.status || 'open', // open, closed, cancelled
      mode: tradeData.mode || process.env.EXECUTOR_MODE || 'PAPER',
      openedAt: tradeData.openedAt || new Date().toISOString(),
      closedAt: tradeData.closedAt || null,
      holdingTime: tradeData.holdingTime || 0,
      // Metadatos adicionales
      strategy: tradeData.strategy || 'neural-v10',
      timeframe: tradeData.timeframe || '1h',
      neuralScore: tradeData.neuralScore || 0,
      signalSource: tradeData.signalSource || 'oracle',
      ...tradeData
    };

    // Guardar en Redis
    try {
      const key = `${REDIS_PREFIX}:trade:${tradeId}`;
      await this.redis.setex(key, JOURNAL_TTL, JSON.stringify(journalEntry));
      
      console.log(`[TRADE JOURNAL] 📝 Trade registrado: ${tradeId} | ${journalEntry.symbol} | ${journalEntry.side} | ${journalEntry.status}`);
    } catch (e) {
      console.error('[TRADE JOURNAL] ❌ Error guardando en Redis:', e.message);
    }

    // Guardar en Supabase (persistencia) - solo si está disponible
    if (supabase) {
      try {
        const { error } = await supabase
          .from('trade_journal')
          .insert([journalEntry])
          .select()
          .single();
        
        if (error) {
          console.log('[JOURNAL] ⚠️ Supabase insert error:', error.message);
        } else {
          console.log(`[JOURNAL] ✅ Supabase persisted: ${tradeId}`);
        }
      } catch (e) {
        // Silently fail
      }
    }

    // Publicar evento para otros servicios
    try {
      await this.redis.publish('TRADE_JOURNAL_NEW', JSON.stringify(journalEntry));
    } catch (e) { /* Ignore */ }

    return journalEntry;
  }

  /**
   * Actualiza el estado de un trade (cierre)
   */
  async updateTrade(tradeId, updateData) {
    const key = `${REDIS_PREFIX}:trade:${tradeId}`;
    
    try {
      const existing = await this.redis.get(key);
      if (!existing) {
        console.log(`[JOURNAL] ⚠️ Trade no encontrado: ${tradeId}`);
        return null;
      }

      const updatedTrade = {
        ...JSON.parse(existing),
        ...updateData,
        closedAt: updateData.closedAt || new Date().toISOString()
      };

      // Calcular holding time
      if (updatedTrade.openedAt && updatedTrade.closedAt) {
        const opened = new Date(updatedTrade.openedAt).getTime();
        const closed = new Date(updatedTrade.closedAt).getTime();
        updatedTrade.holdingTime = closed - opened;
        updatedTrade.holdingTimeHours = Math.round(updatedTrade.holdingTime / (1000 * 60 * 60) * 100) / 100;
      }
      
      // Actualizar en Redis
      await this.redis.setex(key, JOURNAL_TTL, JSON.stringify(updatedTrade));

      // ━━ ETHERAI v10.0: Maintain a list of resolved trades for HUD sync ━━
      try {
        const resolvedListKey = `${REDIS_PREFIX}:resolved_trades`;
        await this.redis.lpush(resolvedListKey, JSON.stringify(updatedTrade));
        await this.redis.ltrim(resolvedListKey, 0, 99); // Mantener solo los últimos 100
      } catch (e) {
        console.error('[JOURNAL] ⚠️ Error actualizando lista de resueltos:', e.message);
      }

      // Actualizar en Supabase - solo si está disponible
      if (supabase) {
        try {
          await supabase
            .from('trade_journal')
            .update(updatedTrade)
            .eq('id', tradeId);
        } catch (e) { /* Ignore */ }
      }

      console.log(`[JOURNAL] 🔄 Trade actualizado: ${tradeId} | PnL: $${updatedTrade.pnlUSD?.toFixed(2) || 'N/A'}`);
      
      return updatedTrade;
    } catch (e) {
      console.error('[JOURNAL] ❌ Error actualizando trade:', e.message);
      return null;
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // CONSULTA DE DATOS
  // ═══════════════════════════════════════════════════════════════════

  /**
   * Obtiene un trade específico
   */
  async getTrade(tradeId) {
    // Intentar Supabase primero
    if (supabase) {
      try {
        const { data } = await supabase
          .from('trade_journal')
          .select('*')
          .eq('id', tradeId)
          .single();
        
        if (data) return data;
      } catch (e) { /* Ignore */ }
    }
    
    // Fallback Redis
    const key = `${REDIS_PREFIX}:trade:${tradeId}`;
    const redisData = await this.redis.get(key);
    return redisData ? JSON.parse(redisData) : null;
  }

  /**
   * Obtiene trades con filtros
   */
  async getTrades(filters = {}) {
    const { limit = 50, offset = 0, status, symbol, mode } = filters;
    
    const queryStatus = status ? status.toUpperCase() : null;

    // Intentar Supabase primero
    if (supabase) {
      let query = supabase.from('trade_journal').select('*');
      
      if (queryStatus) query = query.eq('status', queryStatus);
      if (symbol) query = query.eq('symbol', symbol);
      if (mode) query = query.eq('mode', mode);
      
      query = query.order('openedAt', { ascending: false })
        .range(offset, offset + limit - 1);
      
      const { data } = await query;
      if (data?.length) return data;
    }

    // Fallback: Scan Redis
    const targetMode = mode || process.env.EXECUTOR_MODE || 'PAPER';
    const dynamicPrefix = (targetMode.toUpperCase() === 'LIVE' || targetMode.toUpperCase() === 'LIVE_SIMULATED') ? 'journal:live' : 'journal:paper';
    const Pattern = `${dynamicPrefix}:trade:*`;
    const trades = [];
    console.log(`[JOURNAL] 🔍 Buscando en Redis con patrón: ${Pattern} | status: ${queryStatus} | mode: ${mode}`);
    
    try {
      let cursor = '0';
      let scannedKeys = 0;
      do {
        const [newCursor, keys] = await this.redis.scan(cursor, 'MATCH', Pattern, 'COUNT', 100);
        cursor = newCursor;
        scannedKeys += keys.length;
        
        for (const key of keys) {
          const data = await this.redis.get(key);
          if (data) {
            const trade = JSON.parse(data);
            if (
              (!queryStatus || (trade.status && trade.status.toUpperCase() === queryStatus)) &&
              (!symbol || (trade.symbol && trade.symbol.toUpperCase() === symbol.toUpperCase())) &&
              (!mode || (trade.mode && trade.mode.toUpperCase() === mode.toUpperCase()))
            ) {
              trades.push(trade);
            }
          }
        }
      } while (cursor !== '0' && trades.length < limit + offset);
      console.log(`[JOURNAL] 📊 Scan completado. Keys scaneadas: ${scannedKeys}. Trades encontrados que cumplen filtros: ${trades.length}`);
    } catch (e) {
      console.log('[JOURNAL] ⚠️ Redis scan error:', e.message);
    }

    trades.sort((a, b) => new Date(b.openedAt) - new Date(a.openedAt));
    return trades.slice(offset, offset + limit);
  }

  /**
   * Obtiene métricas agregadas
   */
  async getMetrics(days = 30) {
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
    
    const trades = await this.getTrades({ limit: 1000, status: 'closed' });
    const filteredTrades = trades.filter(t => t.closedAt && t.closedAt >= since);

    if (filteredTrades.length === 0) {
      return { totalTrades: 0, winRate: 0, avgWin: 0, avgLoss: 0, profitFactor: 0 };
    }

    const winning = filteredTrades.filter(t => t.pnlUSD > 0);
    const losing = filteredTrades.filter(t => t.pnlUSD <= 0);

    const totalPnl = filteredTrades.reduce((sum, t) => sum + (t.pnlUSD || 0), 0);
    const wins = winning.reduce((sum, t) => sum + t.pnlUSD, 0);
    const losses = Math.abs(losing.reduce((sum, t) => sum + t.pnlUSD, 0));

    return {
      totalTrades: filteredTrades.length,
      winningTrades: winning.length,
      losingTrades: losing.length,
      winRate: (winning.length / filteredTrades.length * 100).toFixed(2),
      totalPnl: totalPnl.toFixed(2),
      avgWin: winning.length ? (wins / winning.length).toFixed(2) : 0,
      avgLoss: losing.length ? (losses / losing.length).toFixed(2) : 0,
      profitFactor: losses > 0 ? (wins / losses).toFixed(2) : 0,
      bestTrade: Math.max(...filteredTrades.map(t => t.pnlUSD || 0)).toFixed(2),
      worstTrade: Math.min(...filteredTrades.map(t => t.pnlUSD || 0)).toFixed(2)
    };
  }

  /**
   * Rankings por símbolo
   */
  async getSymbolRankings(days = 30) {
    const trades = await this.getTrades({ limit: 1000, status: 'closed' });
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
    
    const filtered = trades.filter(t => t.closedAt && t.closedAt >= since);
    const bySymbol = {};

    for (const trade of filtered) {
      const sym = trade.symbol;
      if (!bySymbol[sym]) {
        bySymbol[sym] = { trades: 0, pnl: 0, wins: 0, losses: 0 };
      }
      bySymbol[sym].trades++;
      bySymbol[sym].pnl += trade.pnlUSD || 0;
      if (trade.pnlUSD > 0) {
        bySymbol[sym].wins++;
      } else {
        bySymbol[sym].losses++;
      }
    }

    return Object.entries(bySymbol)
      .map(([symbol, data]) => ({
        symbol,
        ...data,
        winRate: ((data.wins / data.trades) * 100).toFixed(1)
      }))
      .sort((a, b) => b.pnl - a.pnl);
  }

  /**
   * Rankings por día de la semana
   */
  async getDayOfWeekAnalysis(days = 30) {
    const trades = await this.getTrades({ limit: 1000, status: 'closed' });
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
    
    const filtered = trades.filter(t => t.closedAt && t.closedAt >= since);
    const byDay = { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };

    for (const trade of filtered) {
      const day = new Date(trade.closedAt).getDay();
      byDay[day].push(trade.pnlUSD || 0);
    }

    const daysMap = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
    
    return Object.entries(byDay)
      .map(([dayIdx, pnls], idx) => ({
        day: daysMap[idx],
        trades: pnls.length,
        pnl: pnls.reduce((s, v) => s + v, 0).toFixed(2),
        winRate: pnls.length ? (pnls.filter(p => p > 0).length / pnls.length * 100).toFixed(1) : 0
      }))
      .filter(d => d.trades > 0);
  }

  /**
   * Exporta trades a CSV
   */
  async exportToCSV(trades) {
    const headers = ['id', 'symbol', 'side', 'entryPrice', 'exitPrice', 'size', 'pnlUSD', 'pnlPct', 'status', 'mode', 'openedAt', 'closedAt', 'holdingTimeHours', 'strategy', 'timeframe'];
    
    const rows = [headers.join(',')];
    
    for (const trade of trades) {
      const row = headers.map(h => {
        const val = trade[h];
        if (val === undefined || val === null) return '';
        if (typeof val === 'string' && val.includes(',')) return `"${val}"`;
        return val;
      });
      rows.push(row.join(','));
    }

    return rows.join('\n');
  }

  /**
   * Cierra conexiones
   */
  async shutdown() {
    try {
      await this.redis.quit();
    } catch (e) { /* Ignore */ }
  }
}

// ═══════════════════════════════════════════════════════════════════
// EXPORT
// ═══════════════════════════════════════════════════════════════════

export default new TradeJournalService();
export { TradeJournalService };