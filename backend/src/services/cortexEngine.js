// backend/src/services/cortexEngine.js — AUTONOMOUS ORACLE V247.0
// Deterministic Data Pipeline — Zero LLM Dependency
// Collects free API data, evaluates Scout predictions vs reality,
// tracks ghost trades, and generates structured JSON reports.

import axios from 'axios';
import yahooFinance from 'yahoo-finance2';
import { supabaseAdmin } from '../config/supabase.js';

// ==========================================
// 📡 PHASE 1: FREE API DATA COLLECTION
// ==========================================

/**
 * Fetch Crypto Fear & Greed Index from Alternative.me (no API key)
 * @returns {{ value: number, classification: string, timestamp: number }}
 */
async function fetchFearAndGreed() {
    try {
        const res = await axios.get('https://api.alternative.me/fng/', { timeout: 8000 });
        const entry = res.data?.data?.[0];
        if (!entry) throw new Error('Empty response');
        return {
            value: parseInt(entry.value, 10) || 50,
            classification: entry.value_classification || 'Neutral (fallback)', // e.g. "Fear", "Greed", "Extreme Greed"
            timestamp: parseInt(entry.timestamp, 10) * 1000 || Date.now(),
        };
    } catch (err) {
        console.warn('[ORACLE] ⚠️ Fear & Greed fetch failed:', err.message);
        return { value: 50, classification: 'Neutral (fallback)', timestamp: Date.now() };
    }
}

/**
 * Fetch Binance public futures data (no API key)
 * - Open Interest for BTCUSDT
 * - 24h Ticker stats for BTCUSDT
 * - Global Long/Short Account Ratio for BTCUSDT (4h period)
 */
async function fetchBinanceMarketData() {
    const result = {
        openInterest: null,
        ticker24h: null,
        longShortRatio: null,
    };

    try {
        const [oiRes, tickerRes, lsRes] = await Promise.allSettled([
            axios.get('https://fapi.binance.com/fapi/v1/openInterest', {
                params: { symbol: 'BTCUSDT' },
                timeout: 8000,
            }),
            axios.get('https://fapi.binance.com/fapi/v1/ticker/24hr', {
                params: { symbol: 'BTCUSDT' },
                timeout: 8000,
            }),
            axios.get('https://fapi.binance.com/futures/data/globalLongShortAccountRatio', {
                params: { symbol: 'BTCUSDT', period: '4h', limit: 1 },
                timeout: 8000,
            }),
        ]);

        if (oiRes.status === 'fulfilled' && oiRes.value.data) {
            result.openInterest = {
                symbol: oiRes.value.data.symbol || 'BTCUSDT',
                openInterest: parseFloat(oiRes.value.data.openInterest) || 0,
                time: oiRes.value.data.time || Date.now(),
            };
        }

        if (tickerRes.status === 'fulfilled' && tickerRes.value.data) {
            const t = tickerRes.value.data;
            result.ticker24h = {
                symbol: t.symbol || 'BTCUSDT',
                lastPrice: parseFloat(t.lastPrice) || 0,
                priceChangePercent: parseFloat(t.priceChangePercent) || 0,
                volume: parseFloat(t.volume) || 0,
                quoteVolume: parseFloat(t.quoteVolume) || 0,
                highPrice: parseFloat(t.highPrice) || 0,
                lowPrice: parseFloat(t.lowPrice) || 0,
                weightedAvgPrice: parseFloat(t.weightedAvgPrice) || 0,
            };
        }

        if (lsRes.status === 'fulfilled' && Array.isArray(lsRes.value.data) && lsRes.value.data.length > 0) {
            const ls = lsRes.value.data[0];
            result.longShortRatio = {
                longAccount: parseFloat(ls.longAccount) || 0,
                shortAccount: parseFloat(ls.shortAccount) || 0,
                longShortRatio: parseFloat(ls.longShortRatio) || 0,
                timestamp: ls.timestamp || Date.now(),
            };
        }
    } catch (err) {
        console.warn('[ORACLE] ⚠️ Binance market data partial failure:', err.message);
    }

    return result;
}

/**
 * Fetch macro data from Yahoo Finance (SPY, DXY)
 * @returns {Array<{ symbol: string, price: number, change: number, changePercent: number, trend: string }>}
 */
async function fetchMacroData() {
    try {
        const symbols = ['SPY', 'DX-Y.NYB'];
        const quotes = await Promise.all(
            symbols.map(sym => yahooFinance.quote(sym).catch(() => null))
        );

        return quotes.filter(Boolean).map(q => ({
            symbol: q.symbol,
            price: q.regularMarketPrice || 0,
            change: q.regularMarketChange || 0,
            changePercent: q.regularMarketChangePercent || 0,
            trend: (q.regularMarketChangePercent || 0) > 0.1
                ? 'BULLISH'
                : (q.regularMarketChangePercent || 0) < -0.1
                    ? 'BEARISH'
                    : 'NEUTRAL',
        }));
    } catch (err) {
        console.warn('[ORACLE] ⚠️ Yahoo Finance fetch failed:', err.message);
        return [
            { symbol: 'SPY', price: 0, change: 0, changePercent: 0, trend: 'UNKNOWN' },
            { symbol: 'DX-Y.NYB', price: 0, change: 0, changePercent: 0, trend: 'UNKNOWN' },
        ];
    }
}

// ==========================================
// 📊 PHASE 2: PREDICTION MATRIX & GHOST TRADES
// ==========================================

/**
 * Compute Ghost Ledger — Tracks rejected targets and calculates missed PnL.
 * Takes the rejected targets from global.rejectedTargets, fetches current prices,
 * and computes what the fund WOULD have earned if those trades were accepted.
 */
async function computeGhostLedger() {
    const rejected = global.rejectedTargets || [];
    if (rejected.length === 0) {
        return {
            missedTrades: 0,
            missedPnL: 0,
            ghostTrades: [],
            summary: 'No rejected targets in current session.',
        };
    }

    const ghostTrades = [];
    let totalMissedPnL = 0;

    for (const target of rejected) {
        const symbol = (target.symbol || '').replace('/', '');
        const rejectedPrice = target.price || 0;

        if (!rejectedPrice || rejectedPrice === 0) continue;

        // Fetch current price from Binance
        let currentPrice = 0;
        try {
            // Try from shadowState first (faster)
            currentPrice = global.shadowState?.currentPrices?.[symbol] || 0;

            // If not in shadowState, fetch from Binance
            if (currentPrice === 0) {
                const res = await axios.get('https://fapi.binance.com/fapi/v1/ticker/price', {
                    params: { symbol },
                    timeout: 5000,
                });
                currentPrice = parseFloat(res.data?.price || 0);
            }
        } catch (e) {
            // Use last known price from shadowState as ultimate fallback
            currentPrice = rejectedPrice;
        }

        // Calculate hypothetical PnL (assuming LONG entry at rejected price)
        const priceChange = currentPrice - rejectedPrice;
        const percentChange = rejectedPrice > 0 ? (priceChange / rejectedPrice) * 100 : 0;

        // Simulate with 10% of equity and 10x leverage (matching Phalanx sizing)
        const equity = global.shadowState?.bank?.equity || global.shadowState?.bank?.balance || 1000;
        const hypotheticalMargin = equity * 0.10;
        const hypotheticalNotional = hypotheticalMargin * 10; // 10x leverage
        const hypotheticalSize = hypotheticalNotional / rejectedPrice;
        const hypotheticalPnL = priceChange * hypotheticalSize;

        totalMissedPnL += hypotheticalPnL;

        const elapsed = Date.now() - (target.timestamp || Date.now());
        const hoursElapsed = (elapsed / 3600000).toFixed(1);

        ghostTrades.push({
            symbol,
            rejectedPrice: parseFloat(rejectedPrice.toFixed(4)),
            currentPrice: parseFloat(currentPrice.toFixed(4)),
            priceChange: parseFloat(priceChange.toFixed(4)),
            percentChange: parseFloat(percentChange.toFixed(2)),
            hypotheticalPnL: parseFloat(hypotheticalPnL.toFixed(4)),
            rejectReason: target.rejectReason || 'RiskManager',
            hotScore: target.hotScore || 0,
            hoursElapsed: parseFloat(hoursElapsed),
            timestamp: target.timestamp,
        });
    }

    return {
        missedTrades: ghostTrades.length,
        missedPnL: parseFloat(totalMissedPnL.toFixed(4)),
        ghostTrades: ghostTrades.sort((a, b) => Math.abs(b.hypotheticalPnL) - Math.abs(a.hypotheticalPnL)),
        summary: totalMissedPnL > 0
            ? `Dejaste de ganar $${totalMissedPnL.toFixed(2)} USD por no tener cupo o por bloqueo del RiskManager.`
            : totalMissedPnL < 0
                ? `El RiskManager te ahorró $${Math.abs(totalMissedPnL).toFixed(2)} USD en trades perdedores.`
                : 'Trades fantasma sin variación significativa.',
    };
}

/**
 * Compute Scout Accuracy — Evaluates how well the Scout predicts entries.
 * Analyzes real trades: predictedEntry vs entryPrice (slippage) and win/loss.
 */
function computeScoutAccuracy() {
    const trades = global.shadowState?.tradesHistory || [];
    if (trades.length === 0) {
        return {
            totalSignals: 0,
            hitRate: 0,
            avgSlippage: 0,
            winCount: 0,
            lossCount: 0,
            bestTrade: null,
            worstTrade: null,
        };
    }

    const completedTrades = trades.filter(t => t.exitPrice && t.exitPrice > 0);
    const winCount = completedTrades.filter(t => (t.realizedPnl || 0) > 0).length;
    const lossCount = completedTrades.filter(t => (t.realizedPnl || 0) <= 0).length;
    const hitRate = completedTrades.length > 0 ? (winCount / completedTrades.length) * 100 : 0;

    // Calculate average slippage
    let totalSlippage = 0;
    let slippageCount = 0;
    completedTrades.forEach(t => {
        if (t.predictedEntry && t.entryPrice) {
            totalSlippage += Math.abs((t.entryPrice - t.predictedEntry) / t.predictedEntry) * 100;
            slippageCount++;
        }
    });
    const avgSlippage = slippageCount > 0 ? totalSlippage / slippageCount : 0;

    // Best and worst trades
    const sorted = [...completedTrades].sort((a, b) => (b.realizedPnl || 0) - (a.realizedPnl || 0));
    const bestTrade = sorted.length > 0 ? {
        symbol: sorted[0].symbol,
        pnl: sorted[0].realizedPnl || 0,
        side: sorted[0].side,
    } : null;
    const worstTrade = sorted.length > 0 ? {
        symbol: sorted[sorted.length - 1].symbol,
        pnl: sorted[sorted.length - 1].realizedPnl || 0,
        side: sorted[sorted.length - 1].side,
    } : null;

    return {
        totalSignals: trades.length,
        completedTrades: completedTrades.length,
        hitRate: parseFloat(hitRate.toFixed(1)),
        avgSlippage: parseFloat(avgSlippage.toFixed(3)),
        winCount,
        lossCount,
        bestTrade,
        worstTrade,
    };
}

// ==========================================
// 🏗️ PHASE 3: AUTONOMOUS REPORT BUILDER
// ==========================================

/**
 * Session detector (UTC-5 / COT timezone)
 */
function getCurrentSession() {
    const now = new Date();
    const cotHour = (now.getUTCHours() - 5 + 24) % 24;
    if (cotHour >= 17 || cotHour < 1) return 'ASIAN';
    if (cotHour >= 1 && cotHour < 8) return 'EUROPEAN';
    if (cotHour >= 8 && cotHour < 16) return 'US';
    return 'AFTER_HOURS';
}

let cachedDailyReport = null;
let cacheTimestamp = 0;
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutos

/**
 * Build deterministic autonomous report — NO LLM CALLS.
 * @param {'DAILY' | 'WEEKLY_OUTLOOK'} type
 * @returns {Object} Structured report JSON
 */
async function buildAutonomousReport(type = 'DAILY', force = false) {
    if (type === 'DAILY' && !force && cachedDailyReport && (Date.now() - cacheTimestamp < CACHE_TTL_MS)) {
        console.log(`[ORACLE] ⚡ Serving ${type} from ultra-fast memory cache...`);
        return cachedDailyReport;
    }

    console.log(`[ORACLE] 🔮 Building ${type} autonomous report...`);

    // Parallel fetch all data sources
    const [fearAndGreed, binanceData, macroData, ghostLedger] = await Promise.all([
        fetchFearAndGreed(),
        fetchBinanceMarketData(),
        fetchMacroData(),
        computeGhostLedger(),
    ]);

    const scoutAccuracy = computeScoutAccuracy();

    // Portfolio snapshot
    const shadowState = global.shadowState || {};
    const balance = shadowState.bank?.balance || 0;
    const equity = shadowState.bank?.equity || balance;
    const positions = shadowState.positions || [];
    const totalRealizedPnL = shadowState.totalRealizedPnL || 0;

    // Drawdown calculation
    const peakEquity = shadowState.peakEquity || equity;
    const currentDrawdown = peakEquity > 0 ? ((peakEquity - equity) / peakEquity * 100) : 0;

    // Session info
    const session = getCurrentSession();
    const now = new Date();
    const cotTime = now.toLocaleTimeString('es-CO', { hour12: false, timeZone: 'America/Bogota' });

    // Compute execution metrics from recent trades (last 24h)
    const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000;
    const recentTrades = (shadowState.tradesHistory || []).filter(t => (t.time || 0) > oneDayAgo);
    const recentPnL = recentTrades.reduce((sum, t) => sum + (t.realizedPnl || 0), 0);
    const recentWins = recentTrades.filter(t => (t.realizedPnl || 0) > 0).length;
    const recentHitRate = recentTrades.length > 0 ? (recentWins / recentTrades.length * 100) : 0;
    const avgSlippage = scoutAccuracy.avgSlippage;

    // Determine market posture based on data
    let posture = 'NEUTRAL';
    if (fearAndGreed.value >= 75 && binanceData.longShortRatio?.longShortRatio > 1.2) {
        posture = 'AGGRESSIVELY_BULLISH';
    } else if (fearAndGreed.value >= 55 && binanceData.longShortRatio?.longShortRatio > 1.0) {
        posture = 'BULLISH';
    } else if (fearAndGreed.value <= 25) {
        posture = 'EXTREME_FEAR';
    } else if (fearAndGreed.value <= 40) {
        posture = 'BEARISH';
    }

    // Risk level assessment
    let riskLevel = 'MODERATE';
    if (currentDrawdown > 5) riskLevel = 'HIGH';
    if (currentDrawdown > 8) riskLevel = 'CRITICAL';
    if (currentDrawdown < 2 && positions.length < 5) riskLevel = 'LOW';

    // SPY and DXY trends
    const spyData = macroData.find(m => m.symbol === 'SPY') || { trend: 'UNKNOWN', changePercent: 0 };
    const dxyData = macroData.find(m => m.symbol === 'DX-Y.NYB') || { trend: 'UNKNOWN', changePercent: 0 };

    // Build the deterministic markdown briefing
    const briefingLines = [
        `## AUTONOMOUS ORACLE — ${type === 'WEEKLY_OUTLOOK' ? 'WEEKLY OUTLOOK' : 'DAILY BRIEFING'}`,
        `**Sesión:** ${session} | **Hora COT:** ${cotTime} | **Tipo:** ${type}`,
        '',
        `### 1. SENTIMIENTO DE MERCADO`,
        `- Fear & Greed Index: **${fearAndGreed.value}** (${fearAndGreed.classification})`,
        `- Postura derivada: **${posture}**`,
        binanceData.longShortRatio ? `- Long/Short Ratio (4h): **${binanceData.longShortRatio.longShortRatio.toFixed(2)}** (L: ${(binanceData.longShortRatio.longAccount * 100).toFixed(1)}% / S: ${(binanceData.longShortRatio.shortAccount * 100).toFixed(1)}%)` : '- Long/Short Ratio: No disponible',
        binanceData.openInterest ? `- Open Interest BTC: **${binanceData.openInterest.openInterest.toLocaleString()} BTC**` : '',
        binanceData.ticker24h ? `- BTC 24h: **$${binanceData.ticker24h.lastPrice.toLocaleString()}** (${binanceData.ticker24h.priceChangePercent >= 0 ? '+' : ''}${binanceData.ticker24h.priceChangePercent.toFixed(2)}%) | Vol: $${(binanceData.ticker24h.quoteVolume / 1e9).toFixed(2)}B` : '',
        '',
        `### 2. MACRO (WALL STREET)`,
        `- SPY: ${spyData.trend} (${spyData.changePercent >= 0 ? '+' : ''}${spyData.changePercent.toFixed(2)}%)`,
        `- DXY: ${dxyData.trend} (${dxyData.changePercent >= 0 ? '+' : ''}${dxyData.changePercent.toFixed(2)}%)`,
        '',
        `### 3. PORTAFOLIO`,
        `- Balance: **$${balance.toFixed(2)}** | Equity: **$${equity.toFixed(2)}**`,
        `- Posiciones: **${positions.length}/10** (${(positions.length / 10 * 100).toFixed(0)}% utilización)`,
        `- Drawdown desde pico: **${currentDrawdown.toFixed(2)}%** | Nivel de riesgo: **${riskLevel}**`,
        `- PnL Total Realizado: **$${totalRealizedPnL.toFixed(2)}**`,
        '',
        `### 4. SCOUT ACCURACY`,
        `- Total señales: **${scoutAccuracy.totalSignals}** | Completados: **${scoutAccuracy.completedTrades || 0}**`,
        `- Hit Rate: **${scoutAccuracy.hitRate.toFixed(1)}%** (${scoutAccuracy.winCount}W / ${scoutAccuracy.lossCount}L)`,
        `- Slippage Promedio: **${scoutAccuracy.avgSlippage.toFixed(3)}%**`,
        scoutAccuracy.bestTrade ? `- Mejor trade: **${scoutAccuracy.bestTrade.symbol}** +$${scoutAccuracy.bestTrade.pnl.toFixed(2)}` : '',
        scoutAccuracy.worstTrade ? `- Peor trade: **${scoutAccuracy.worstTrade.symbol}** $${scoutAccuracy.worstTrade.pnl.toFixed(2)}` : '',
        '',
        `### 5. GHOST LEDGER (TRADES FANTASMA)`,
        `- Trades rechazados: **${ghostLedger.missedTrades}**`,
        `- PnL Fantasma: **${ghostLedger.missedPnL >= 0 ? '+' : ''}$${ghostLedger.missedPnL.toFixed(2)}**`,
        `- Veredicto: ${ghostLedger.summary}`,
        '',
        `### 6. EJECUCIÓN ÚLTIMAS 24H`,
        `- Trades: **${recentTrades.length}** | PnL: **$${recentPnL.toFixed(2)}** | Hit Rate: **${recentHitRate.toFixed(1)}%**`,
        `- Slippage Promedio: **${avgSlippage.toFixed(3)}%**`,
    ].filter(line => line !== '').join('\n');

    // Build structured JSON payload
    const reportPayload = {
        type,
        session,
        timestamp: Date.now(),
        generatedAt: now.toISOString(),
        cotTime,

        // Data sources
        sessionData: {
            fearAndGreed: fearAndGreed.value,
            fearAndGreedLabel: fearAndGreed.classification,
            spyTrend: spyData.trend,
            spyChange: spyData.changePercent,
            dxyTrend: dxyData.trend,
            dxyChange: dxyData.changePercent,
            btcPrice: binanceData.ticker24h?.lastPrice || 0,
            btcChange24h: binanceData.ticker24h?.priceChangePercent || 0,
            openInterest: binanceData.openInterest?.openInterest || 0,
            longShortRatio: binanceData.longShortRatio?.longShortRatio || 0,
            posture,
        },

        scoutAccuracy: {
            totalSignals: scoutAccuracy.totalSignals,
            completedTrades: scoutAccuracy.completedTrades || 0,
            hitRate: scoutAccuracy.hitRate,
            avgSlippage: scoutAccuracy.avgSlippage,
            winCount: scoutAccuracy.winCount,
            lossCount: scoutAccuracy.lossCount,
            bestTrade: scoutAccuracy.bestTrade,
            worstTrade: scoutAccuracy.worstTrade,
        },

        ghostLedger: {
            missedTrades: ghostLedger.missedTrades,
            missedPnL: ghostLedger.missedPnL,
            ghostTrades: ghostLedger.ghostTrades.slice(0, 20), // Cap at 20 for storage
            summary: ghostLedger.summary,
        },

        execution: {
            totalTrades: recentTrades.length,
            realizedPnL: parseFloat(recentPnL.toFixed(4)),
            hitRate24h: parseFloat(recentHitRate.toFixed(1)),
            avgSlippage: parseFloat(avgSlippage.toFixed(3)),
        },

        portfolio: {
            balance: parseFloat(balance.toFixed(2)),
            equity: parseFloat(equity.toFixed(2)),
            positions: positions.length,
            maxPositions: 10,
            drawdown: parseFloat(currentDrawdown.toFixed(2)),
            riskLevel,
            totalRealizedPnL: parseFloat(totalRealizedPnL.toFixed(2)),
        },

        // Human-readable markdown briefing
        briefing: briefingLines,
    };

    console.log(`[ORACLE] ✅ ${type} report assembled — FG: ${fearAndGreed.value}, BTC: $${binanceData.ticker24h?.lastPrice || 'N/A'}, Ghost PnL: $${ghostLedger.missedPnL.toFixed(2)}`);

    if (type === 'DAILY') {
        cachedDailyReport = reportPayload;
        cacheTimestamp = Date.now();
    }

    return reportPayload;
}

// ==========================================
// 💾 PHASE 4: SUPABASE PERSISTENCE
// ==========================================

/**
 * Save autonomous report to Supabase cortex_briefings table.
 * Uses report_type = 'AUTONOMOUS_ORACLE' to distinguish from LLM reports.
 */
async function saveToSupabaseCortex(reportData) {
    try {
        const insertPayload = {
            report: reportData.briefing,
            session: reportData.session,
            macro_data: JSON.stringify({
                sessionData: reportData.sessionData,
                ghostLedger: reportData.ghostLedger,
                scoutAccuracy: reportData.scoutAccuracy,
                execution: reportData.execution,
                portfolio: reportData.portfolio,
            }),
            trades_count: reportData.execution.totalTrades,
            win_rate: reportData.scoutAccuracy.hitRate,
            total_pnl: reportData.execution.realizedPnL,
            rejected_count: reportData.ghostLedger.missedTrades,
            report_type: 'AUTONOMOUS_ORACLE',
            created_at: reportData.generatedAt,
        };

        const { error } = await supabaseAdmin
            .from('cortex_briefings')
            .insert(insertPayload);

        if (error) {
            if (error.code === '42P01') {
                console.warn('[ORACLE] ⚠️ Tabla cortex_briefings no existe. El reporte se generó pero no se persistió.');
                return false;
            }
            // If report_type column doesn't exist, retry without it
            if (error.message?.includes('report_type')) {
                console.warn('[ORACLE] ⚠️ Columna report_type no existe, insertando sin ella.');
                delete insertPayload.report_type;
                const { error: retryError } = await supabaseAdmin
                    .from('cortex_briefings')
                    .insert(insertPayload);
                if (retryError) throw retryError;
            } else {
                throw error;
            }
        }

        console.log('[ORACLE] 💾 Autonomous report guardado en Supabase cortex_briefings');
        return true;
    } catch (err) {
        console.error('[ORACLE] ❌ Error guardando en Supabase:', err.message);
        return false;
    }
}

// ==========================================
// 🔮 PUBLIC API
// ==========================================

const cortexEngine = {
    fetchFearAndGreed,
    fetchBinanceMarketData,
    fetchMacroData,
    computeGhostLedger,
    computeScoutAccuracy,
    buildAutonomousReport,
    saveToSupabaseCortex,
    getCurrentSession,
};

export default cortexEngine;

export {
    fetchFearAndGreed,
    fetchBinanceMarketData,
    fetchMacroData,
    computeGhostLedger,
    computeScoutAccuracy,
    buildAutonomousReport,
    saveToSupabaseCortex,
    getCurrentSession,
};
