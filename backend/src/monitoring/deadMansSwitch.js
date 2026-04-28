/**
 * Dead Man's Switch v8.2
 * Monitorea métricas críticas y activa rollback si fallan
 */
import Redis from 'ioredis';
import https from 'https';
const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;

const LOG_PREFIX = '[DEADMAN]';

const log = (msg, data = '') => console.log(`${LOG_PREFIX} ${msg}`, data || '');

const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID;

async function sendTelegram(message) {
    if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) {
        log('⚠️ Telegram no configurado — salteando envío');
        return;
    }
    return new Promise((resolve) => {
        const payload = JSON.stringify({
            chat_id: TELEGRAM_CHAT_ID,
            text: message,
            parse_mode: 'Markdown'
        });
        const req = https.request({
            hostname: 'api.telegram.org',
            port: 443,
            path: `/bot${TELEGRAM_BOT_TOKEN}/sendMessage`,
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Content-Length': payload.length }
        }, res => {
            res.on('data', () => {});
            res.on('end', () => resolve(true));
        });
        req.on('error', () => resolve(false));
        req.setTimeout(5000, () => { req.abort(); resolve(false); });
        req.write(payload);
        req.end();
    });
}

const CONFIG = {
    winRateThreshold: 30,
    sortinoThreshold: 0.5,
    sharpeThreshold: 0.3,
    drawdownThreshold: -0.15,
    checkIntervalMs: 300000,
    rollbackCooldownMs: 3600000,
    emergencyCooldownMs: 300000
};

let redis = null;
let lastRollback = 0;
let isEmergency = false;
let consecutiveFailures = 0;

async function init() {
    log('🔒 Iniciando Dead Man\'s Switch...');

    redis = new Redis({
        host: REDIS_HOST,
        port: REDIS_PORT,
        maxRetriesPerRequest: 3,
        enableReadyCheck: true,
        lazyConnect: true
    });

    redis.on('error', (err) => {
      if (err.message.includes('EPIPE') || err.code === 'EPIPE') {
        log('⚠️ [SAFE] Redis EPIPE error atrapado:', err.message);
      } else {
        log('[RISK] Redis error:', err.message);
      }
    });
    redis.on('end', () => {
      log('⚠️ [SAFE] Redis conexión cerrada. ioredis reintentará automáticamente');
    });

    await redis.connect();
    log('✅ Conectado a Redis');

    setInterval(checkDeadManSwitch, CONFIG.checkIntervalMs);
    setInterval(pulse, 60000);

    log('🛡️ Dead Man\'s Switch ACTIVADO');
}

async function checkDeadManSwitch() {
    try {
        const metrics = await fetchMetrics();

        log(`📊 Métricas: WR=${metrics.winRate.toFixed(1)}% | Sortino=${metrics.sortino.toFixed(2)} | DD=${(metrics.drawdown*100).toFixed(1)}%`);

        let trigger = null;
        let severity = 'normal';

        if (metrics.winRate < CONFIG.winRateThreshold) {
            trigger = `winrate_below_${CONFIG.winRateThreshold}`;
            severity = 'critical';
            log('⚠️ WinRate bajo umbral crítico');
        }

        if (metrics.sortino < CONFIG.sortinoThreshold) {
            trigger = `sortino_below_${CONFIG.sortinoThreshold}`;
            severity = severity === 'critical' ? 'critical' : 'warning';
            log('⚠️ Sortino bajo umbral');
        }

        if (metrics.sharpe < CONFIG.sharpeThreshold) {
            trigger = `sharpe_below_${CONFIG.sharpeThreshold}`;
            severity = 'warning';
        }

        if (metrics.drawdown < CONFIG.drawdownThreshold) {
            trigger = `drawdown_below_${CONFIG.drawdownThreshold * 100}%`;
            severity = 'critical';
            log('⚠️ Drawdown crítico');
        }

        if (trigger) {
            consecutiveFailures++;
            await handleTrigger(trigger, severity, metrics);
        } else {
            consecutiveFailures = 0;
            await redis.set('metrics:deadman:status', 'healthy');
        }

    } catch (err) {
        log('❌ Error en check:', err.message);
    }
}

async function fetchMetrics() {
    const [winRate, sortino, sharpe, drawdown, pnlDaily] = await Promise.all([
        redis.get('metrics:winrate'),
        redis.get('metrics:sortino'),
        redis.get('metrics:sharpe'),
        redis.get('metrics:max_drawdown'),
        redis.get('metrics:pnl:daily')
    ]);

    return {
        winRate: parseFloat(winRate) || 50,
        sortino: parseFloat(sortino) || 1.0,
        sharpe: parseFloat(sharpe) || 0.5,
        drawdown: parseFloat(drawdown) || 0,
        pnlDaily: parseFloat(pnlDaily) || 0
    };
}

async function handleTrigger(trigger, severity, metrics) {
    const now = Date.now();

    if (now - lastRollback < CONFIG.rollbackCooldownMs) {
        log('⏳ Cooldown activo, esperando...');
        return;
    }

    log(`🚨 TRIGGER: ${trigger} | Severidad: ${severity}`);

    lastRollback = now;

    await redis.publish('ALERT', JSON.stringify({
        type: 'DEADMAN_TRIGGER',
        trigger,
        severity,
        metrics,
        timestamp: now
    }));

    await sendTelegram(`🚨 *DEADMAN TRIGGER* 🚨\n\n*Razón:* ${trigger}\n*Severidad:* ${severity}\n*WinRate:* ${metrics.winRate.toFixed(1)}%\n*Sortino:* ${metrics.sortino.toFixed(2)}\n*Drawdown:* ${(metrics.drawdown*100).toFixed(1)}%`);

    await rollbackToLastGood(trigger, metrics);

    if (severity === 'critical') {
        await engageKillSwitch(trigger, metrics);
    }
}

async function rollbackToLastGood(trigger, metrics) {
    log('🔄 Ejecutando rollback a últimos params buenos...');

    const lastGood = await redis.get('cognitive:last_good_params');

    if (lastGood) {
        const params = JSON.parse(lastGood);

        await redis.set('cognitive:hot_threshold', params.hot_threshold || 45);
        await redis.set('cognitive:rsi_trigger', params.rsi_trigger || 30);
        await redis.set('cognitive:atr_multiplier_sl', params.atr_multiplier_sl || 1.5);
        await redis.set('cognitive:atr_multiplier_tp', params.atr_multiplier_tp || 3.0);

        await redis.set('cognitive:last_good_backup', lastGood);

        log('✅ Rollback completado');

        await redis.publish('COGNITIVE_PARAMS_UPDATED', JSON.stringify({
            source: 'deadman_rollback',
            trigger,
            timestamp: Date.now()
        }));

    } else {
        log('⚠️ No hay last_good_params para rollback');
    }
}

async function engageKillSwitch(trigger, metrics) {
    log('🛑 KILL SWITCH ACTIVADO');

    isEmergency = true;

    await redis.set(' Kill_Switch:engaged', 'true');
    await redis.set(' Kill_Switch:reason', trigger);
    await redis.set(' Kill_Switch:timestamp', Date.now());

    await redis.publish('KILL_SWITCH', JSON.stringify({
        engage: true,
        reason: trigger,
        metrics,
        timestamp: Date.now()
    }));

    setTimeout(async () => {
        isEmergency = false;
        await redis.set(' Kill_Switch:engaged', 'false');
        log('🔓 Kill Switch liberado automáticamente');
    }, CONFIG.emergencyCooldownMs);
}

async function pulse() {
    if (!redis) return;

    await redis.set('metrics:deadman:last_pulse', Date.now(), 'EX', 120);

    const status = isEmergency ? 'EMERGENCY' : 'HEALTHY';
    await redis.set('metrics:deadman:status', status);

    log(`💓 Pulse | Status: ${status} | Failures: ${consecutiveFailures}`);
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

async function shutdown(signal) {
    log(`🛑 ${signal}, cerrando...`);
    if (redis) await redis.quit();
    process.exit(0);
}

init().catch(err => {
    log('❌ Error fatal:', err.message);
    process.exit(1);
});

export default {
    checkDeadManSwitch,
    getStatus: () => isEmergency ? 'EMERGENCY' : 'HEALTHY'
};