import { createClient } from '@supabase/supabase-js';
import { supabaseAdmin } from '../config/supabase.js';
import multiExchangeEngine from '../engine/multiExchangeEngine.js';
import { getSharedClient } from '../utils/redisClient.js';
const _reaperRedis = getSharedClient();  // [LEY 10] Reaper metrics

const TAKE_PROFIT_PCT = parseFloat(process.env.TAKE_PROFIT_PCT);
if (isNaN(TAKE_PROFIT_PCT)) throw new Error('ReaperEngine: Missing TAKE_PROFIT_PCT');
const STOP_LOSS_PCT_RAW = parseFloat(process.env.STOP_LOSS_PCT);
if (isNaN(STOP_LOSS_PCT_RAW)) throw new Error('ReaperEngine: Missing STOP_LOSS_PCT');
const RISK_PARAMS = {
    TAKE_PROFIT_PCT,
    STOP_LOSS_PCT: -Math.abs(STOP_LOSS_PCT_RAW),
    MAX_HOLDING_TIME_MS: parseInt(process.env.MAX_HOLDING_TIME_MS) || 3600000,
    REAPER_INTERVAL_MS: parseInt(process.env.REAPER_INTERVAL_MS) || 10000
};

let lastReaperRun = Date.now();
let isReaperRunning = false;

async function runReaper(currentPrices, forceRun = false) {
    if (isReaperRunning && !forceRun) {
        console.log('[REAPER] ⚠️ Reaper ya está ejecutándose, saltando...');
        return;
    }

    isReaperRunning = true;
    const runStart = Date.now();

    try {
        console.log('[REAPER] 🎯 Escaneando posiciones abiertas...');
        
        let openTrades = [];
        
        try {
            const { data, error } = await supabaseAdmin
                .from('execution_success')
                .select('*')
                .eq('status', 'OPEN');

            if (error) {
                if (error.message.includes('status') || error.code === '42703') {
                    console.warn('[REAPER] ⚠️ Columna status no existe. Verificando tabla...');
                    const { data: allTrades, error: fallbackError } = await supabaseAdmin
                        .from('execution_success')
                        .select('*');
                    
                    if (fallbackError) {
                        console.error('[REAPER] ❌ Error consultando trades:', fallbackError.message);
                        return;
                    }
                    
                    openTrades = (allTrades || []).filter(t => 
                        t.status === 'OPEN' || (!t.status && (!t.exit_price || t.exit_price === null))
                    );
                    console.log(`[REAPER] ℹ️ Usando fallback: ${openTrades.length} posiciones activas`);
                } else {
                    console.error('[REAPER] ❌ Error consultando trades:', error.message);
                    return;
                }
            } else {
                openTrades = data || [];
            }
        } catch (err) {
            console.error('[REAPER] ❌ Error en consulta:', err.message);
            return;
        }

        if (!openTrades || openTrades.length === 0) {
            console.log('[REAPER] ✅ No hay posiciones abiertas');
            return;
        }

        console.log(`[REAPER] 📊 Evaluando ${openTrades.length} posición(es) abierta(s)`);

        let closedCount = 0;

        for (const trade of openTrades) {
            try {
                const livePriceData = currentPrices?.[trade.symbol];
                if (!livePriceData) {
                    console.log(`[REAPER] ⚠️ Sin precio vivo para ${trade.symbol}, saltando...`);
                    continue;
                }
                
                const livePrice = parseFloat(livePriceData.price || livePriceData.last);
                const entryPrice = parseFloat(trade.entry_price || trade.price);
                
                if (!entryPrice || !livePrice) {
                    console.log(`[REAPER] ⚠️ Precios inválidos para ${trade.symbol} (entry: ${entryPrice}, live: ${livePrice})`);
                    continue;
                }

                let pnlPct = 0;
                const side = trade.side?.toUpperCase();
                
                if (side === 'LONG' || side === 'BUY') {
                    pnlPct = (livePrice - entryPrice) / entryPrice;
                } else if (side === 'SHORT' || side === 'SELL') {
                    pnlPct = (entryPrice - livePrice) / entryPrice;
                } else {
                    console.warn(`[REAPER] ⚠️ Lado desconocido: ${trade.side}`);
                    continue;
                }

                const pnlUsd = (trade.amount || 100) * pnlPct;
                
                let closeReason = null;
                let shouldClose = false;

                const holdingTime = Date.now() - new Date(trade.entry_time).getTime();

                if (pnlPct >= RISK_PARAMS.TAKE_PROFIT_PCT) {
                    closeReason = 'TAKE_PROFIT';
                    shouldClose = true;
                } else if (pnlPct <= RISK_PARAMS.STOP_LOSS_PCT) {
                    closeReason = 'STOP_LOSS';
                    shouldClose = true;
                } else if (holdingTime > RISK_PARAMS.MAX_HOLDING_TIME_MS) {
                    closeReason = 'TIMEOUT';
                    shouldClose = true;
                }

                if (shouldClose && closeReason) {
                    console.log(`[REAPER] 🔻 CERRANDO ${trade.symbol} | Razón: ${closeReason} | PnL: ${(pnlPct * 100).toFixed(2)}% | Entry: $${entryPrice} | Exit: $${livePrice}`);
                    
                    // [LEY 10] Track reaper close metrics
                    if (closeReason === 'TAKE_PROFIT') {
                        _reaperRedis.incr('metrics:reaper_tp_maker_closes').catch(() => {});
                        const takerFee = Math.abs(trade.amount || trade.size || 1) * livePrice * 0.00035;
                        _reaperRedis.incrbyfloat('metrics:ghost_saved_fees_usd', takerFee).catch(() => {});
                    } else if (closeReason === 'STOP_LOSS') {
                        _reaperRedis.incr('metrics:reaper_sl_market_closes').catch(() => {});
                    } else if (closeReason === 'TIMEOUT') {
                        _reaperRedis.incr('metrics:reaper_timeout_market_closes').catch(() => {});
                    }

                    try {
                        const closeSide = (trade.side === 'LONG' || trade.side === 'buy') ? 'SELL' : 'BUY';
                        // [GHOST-SNIPER] TP closes as Maker (zero-fee), SL/timeout as MARKET (urgency)
                        const orderType = closeReason === 'TAKE_PROFIT' ? 'LIMIT_MAKER_DYNAMIC' : 'MARKET';
                        const orderResult = await multiExchangeEngine.executeOrder(
                            trade.symbol,
                            closeSide,
                            trade.amount || trade.size || 1,
                            livePrice,
                            orderType
                        );
                        
                        const finalExitPrice = orderResult.price || livePrice;
                        
                        console.log(`[REAPER] 📡 Orden de cierre ejecutada: ${orderResult.id} @ $${finalExitPrice}`);
                        
                        await supabaseAdmin
                            .from('execution_success')
                            .update({
                                status: 'CLOSED',
                                exit_price: finalExitPrice,
                                exit_time: new Date().toISOString(),
                                pnl_percent: parseFloat((pnlPct * 100).toFixed(4)),
                                pnl_usd: parseFloat(pnlUsd.toFixed(2)),
                                close_reason: closeReason
                            })
                            .eq('id', trade.id);

                        closedCount++;
                        console.log(`[REAPER] ✅ Trade cerrado y registrado: ${trade.id}`);
                        
                    } catch (closeError) {
                        _reaperRedis.incr('metrics:reaper_error_closes').catch(() => {});
                        console.error(`[REAPER] ❌ Error al cerrar posición para ${trade.symbol}:`, closeError.message);
                        console.log(`[REAPER] ℹ️ Registrando cierre en DB sin orden de exchange...`);
                        
                        await supabaseAdmin
                            .from('execution_success')
                            .update({
                                status: 'CLOSED',
                                exit_price: livePrice,
                                exit_time: new Date().toISOString(),
                                pnl_percent: parseFloat((pnlPct * 100).toFixed(4)),
                                pnl_usd: parseFloat(pnlUsd.toFixed(2)),
                                close_reason: closeReason + '_ERROR'
                            })
                            .eq('id', trade.id);
                        
                        closedCount++;
                    }
                } else {
                    const pnlDisplay = (pnlPct * 100).toFixed(2);
                    const holdingMinutes = Math.floor(holdingTime / 60000);
                    console.log(`[REAPER] 🔵 MONITOREANDO ${trade.symbol} | PnL: ${pnlDisplay}% | Holding: ${holdingMinutes}min | TP: ${(RISK_PARAMS.TAKE_PROFIT_PCT * 100)}% | SL: ${(RISK_PARAMS.STOP_LOSS_PCT * 100)}%`);
                }

            } catch (tradeError) {
                console.error(`[REAPER] ❌ Error evaluando trade ${trade.id}:`, tradeError.message);
            }
        }

        lastReaperRun = Date.now();
        const runDuration = Date.now() - runStart;
        
        if (closedCount > 0) {
            console.log(`[REAPER] ✅ Ciclo completado | Tiempo: ${runDuration}ms | Cerrados: ${closedCount}`);
        } else {
            console.log(`[REAPER] ✅ Ciclo completado | Tiempo: ${runDuration}ms | Sin cierres`);
        }

    } catch (err) {
        console.error('[REAPER] ❌ Error crítico:', err);
    } finally {
        isReaperRunning = false;
    }
}

async function startReaperLoop(currentPricesGetter, intervalMs = null) {
    const interval = intervalMs || RISK_PARAMS.REAPER_INTERVAL_MS;
    
    console.log(`[REAPER] 🚀 Iniciando bucle del Reaper cada ${interval}ms`);
    
    setInterval(async () => {
        try {
            const currentPrices = currentPricesGetter();
            if (currentPrices && Object.keys(currentPrices).length > 0) {
                await runReaper(currentPrices);
            } else {
                console.log('[REAPER] ⚠️ No hay precios disponibles para evaluar');
            }
        } catch (err) {
            console.error('[REAPER] ❌ Error en bucle:', err);
        }
    }, interval);
}

function getReaperStatus() {
    return {
        lastRun: lastReaperRun,
        isRunning: isReaperRunning,
        params: RISK_PARAMS
    };
}

export {
    runReaper,
    startReaperLoop,
    getReaperStatus,
    RISK_PARAMS
};
