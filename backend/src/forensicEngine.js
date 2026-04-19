import { v4 as uuidv4 } from 'uuid';
import pino from 'pino';
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import cron from 'node-cron';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(process.cwd(), 'backend', '.env.local') });
dotenv.config();

const logger = pino({ level: 'info' });

const supabaseUrl = 'https://agagjyeedkacydgyctwf.supabase.co';
const supabaseServiceKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFnYWdqeWVlZGthY3lkZ3ljdHdmIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3NDc5NzQ5MSwiZXhwIjoyMDkwMzczNDkxfQ.3N8YQqPx8iDBRZVCMK-B6Y98THl4cWEAmRNGc8Jnf8w';

const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

const BLOCKERS = {
    PAPER_MODE: 'isPaperTrading o DRY_RUN activado',
    CUPOS_LLENO: 'shadowState.positions.length >= 10',
    RISK_DRAW_DOWN: 'drawdown > 8%',
    BINANCE_LOT_SIZE: 'order size no cumple LOT_SIZE / MIN_NOTIONAL',
    ASYNC_RACE: 'race condition en Redis write',
    NO_SIGNAL: 'ENTRY_VOTE nunca llega al listener',
    SPREAD_KILL: 'spread > umbral interno',
    NO_PRICE: 'precio no disponible en currentPrices',
    INSUFFICIENT_BALANCE: 'balance insuficiente para la orden'
};

export const recordSignalDeath = async (signal, reason, line = 'unknown') => {
    try {
        const death = {
            id: uuidv4(),
            timestamp: new Date().toISOString(),
            symbol: signal?.symbol || 'UNKNOWN',
            hotScore: signal?.hotScore || 0,
            reason,
            suspectedFile: line,
            shadowStateSnapshot: { 
                positions: global.shadowState?.positions?.length || 0, 
                equity: global.shadowState?.bank?.equity || global.shadowState?.bank?.balance || 0 
            }
        };

        await supabaseAdmin.from('execution_blackbox').insert([death]);
        logger.error(`[DEATH] ${reason} | ${signal?.symbol || 'UNKNOWN'}`);

        if (global.dispatchQuantLog) {
            global.dispatchQuantLog('ERROR', `🚨 SEÑAL MUERTA: ${reason} | ${signal?.symbol || 'UNKNOWN'}`);
        }

        return death;
    } catch (err) {
        logger.error(`[FORENSIC] Error recording death: ${err.message}`);
        return null;
    }
};

export const recordExecutionSuccess = async (trade) => {
    try {
        const success = {
            id: uuidv4(),
            timestamp: new Date().toISOString(),
            symbol: trade.symbol,
            side: trade.side,
            size: trade.size,
            entryPrice: trade.entryPrice,
            executionMode: process.env.LIVE_TRADING === 'true' ? 'LIVE' : 'PAPER',
            hotScore: trade.hotScore || 0
        };

        await supabaseAdmin.from('execution_success').insert([success]);
        logger.info(`[SUCCESS] Trade ejecutado: ${trade.symbol} | Modo: ${success.executionMode}`);

        return success;
    } catch (err) {
        logger.error(`[FORENSIC] Error recording success: ${err.message}`);
        return null;
    }
};

const testBinanceConnection = async () => {
    try {
        const response = await fetch('https://fapi.binance.com/fapi/v1/exchangeInfo');
        if (!response.ok) {
            return { ok: false, error: `HTTP ${response.status}` };
        }
        return { ok: true };
    } catch (e) {
        return { ok: false, error: e.message };
    }
};

export const runForensicAudit = async () => {
    const state = global.shadowState || {};
    const diagnostics = [];

    if (process.env.DRY_RUN === 'true' || process.env.LIVE_TRADING !== 'true') {
        diagnostics.push({ 
            blocker: BLOCKERS.PAPER_MODE, 
            file: '.env', 
            line: 'LIVE_TRADING no está en true', 
            fix: 'Cambia LIVE_TRADING=true y reinicia' 
        });
    }

    if (state.positions?.length >= 10) {
        diagnostics.push({ 
            blocker: BLOCKERS.CUPOS_LLENO, 
            fix: 'Aumentar cupos o esperar cierres' 
        });
    }

    const currentEquity = state.bank?.equity || state.bank?.balance || 1000;
    const peakEquity = state.peakEquity || currentEquity;
    const drawdown = peakEquity > 0 ? (peakEquity - currentEquity) / peakEquity : 0;
    
    if (drawdown > 0.08) {
        diagnostics.push({ 
            blocker: BLOCKERS.RISK_DRAW_DOWN, 
            fix: 'Esperar recuperación o reiniciar equity' 
        });
    }

    const binanceTest = await testBinanceConnection();
    if (!binanceTest.ok) {
        diagnostics.push({ 
            blocker: 'BINANCE_CONNECT_FAIL', 
            fix: `Verificar API keys y red: ${binanceTest.error}` 
        });
    }

    if (!global.wsConnected) {
        diagnostics.push({ 
            blocker: 'WEBSOCKET_DISCONNECTED', 
            fix: 'Revisar conexión WebSocket Binance' 
        });
    }

    const execMode = process.env.LIVE_TRADING === 'true' ? 'LIVE' : 'PAPER';

    const report = {
        id: uuidv4(),
        timestamp: new Date().toISOString(),
        status: diagnostics.length === 0 ? 'GREEN - Listo para live' : 'RED - Bloqueado',
        diagnostics,
        executionHeatmap: {
            execMode,
            totalPositions: state.positions?.length || 0,
            equity: currentEquity.toFixed(2),
            peakEquity: peakEquity.toFixed(2),
            drawdownPct: (drawdown * 100).toFixed(2),
            wsConnected: global.wsConnected || false
        }
    };

    try {
        await supabaseAdmin.from('forensic_reports').insert([report]);
        logger.info(`[FORENSIC] Audit completado → ${report.status}`);
    } catch (err) {
        logger.error(`[FORENSIC] Error guardando reporte: ${err.message}`);
    }

    return report;
};

cron.schedule('*/15 * * * *', async () => {
    const report = await runForensicAudit();
    console.log(`[FORENSIC] 🔍 Audit completado → ${report.status} | Posiciones: ${report.executionHeatmap?.totalPositions}`);
}, { timezone: 'America/Bogota' });

export { BLOCKERS };