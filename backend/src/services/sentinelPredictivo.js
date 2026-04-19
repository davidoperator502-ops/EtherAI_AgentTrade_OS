import os from 'os';
import fs from 'fs';

const SENTINEL_CONFIG = {
    CPU_THRESHOLD: 80,
    RAM_THRESHOLD: 85,
    DISK_THRESHOLD: 90,
    ERROR_RATE_THRESHOLD: 5,
    HEARTBEAT_INTERVAL_MS: 30000,
    PREDICTION_WINDOW: 5,
    ANOMALY_SCORE_THRESHOLD: 0.7
};

const metricsHistory = {
    cpu: [],
    ram: [],
    responseTime: [],
    errorRate: []
};

let telegramBot = null;
let lastAlertTime = {};

async function sendTelegramAlert(message, severity = 'INFO') {
    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    const chatId = process.env.TELEGRAM_CHAT_ID;
    
    if (!botToken || !chatId) {
        console.log(`[SENTINEL] ⚠️ Telegram no configurado. Alerta: ${message}`);
        return;
    }

    const emoji = {
        'INFO': 'ℹ️',
        'WARNING': '⚠️',
        'CRITICAL': '🚨',
        'SUCCESS': '✅'
    };

    const now = Date.now();
    const alertKey = message.substring(0, 50);
    
    if (lastAlertTime[alertKey] && (now - lastAlertTime[alertKey]) < 300000) {
        return;
    }
    lastAlertTime[alertKey] = now;

    try {
        const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                chat_id: chatId,
                text: `${emoji[severity] || 'ℹ️'} *ETHERAI SENTINEL*\n\n${message}`,
                parse_mode: 'Markdown'
            })
        });
        
        if (response.ok) {
            console.log(`[SENTINEL] ✅ Alerta enviada a Telegram`);
        }
    } catch (err) {
        console.error(`[SENTINEL] ❌ Error enviando a Telegram:`, err.message);
    }
}

function collectSystemMetrics() {
    const cpuLoad = os.loadavg()[0] * 100 / os.cpus().length;
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedMem = ((totalMem - freeMem) / totalMem) * 100;
    
    metricsHistory.cpu.push({ timestamp: Date.now(), value: cpuLoad });
    metricsHistory.ram.push({ timestamp: Date.now(), value: usedMem });
    
    if (metricsHistory.cpu.length > SENTINEL_CONFIG.PREDICTION_WINDOW * 4) {
        metricsHistory.cpu.shift();
        metricsHistory.ram.shift();
    }

    return {
        timestamp: Date.now(),
        cpu: {
            load: cpuLoad,
            cores: os.cpus().length,
            loadAvg: os.loadavg()
        },
        memory: {
            used: usedMem,
            total: totalMem,
            free: freeMem,
            usedBytes: totalMem - freeMem
        },
        process: {
            uptime: process.uptime(),
            pid: process.pid,
            memoryUsage: process.memoryUsage()
        }
    };
}

function calculateTrend(values) {
    if (values.length < 3) return { trend: 'STABLE', confidence: 0, prediction: null };
    
    const recent = values.slice(-5);
    const avg = recent.reduce((a, b) => a + (typeof b === 'object' ? b.value : b), 0) / recent.length;
    
    let increasing = 0;
    let decreasing = 0;
    
    for (let i = 1; i < recent.length; i++) {
        const prev = typeof recent[i-1] === 'object' ? recent[i-1].value : recent[i-1];
        const curr = typeof recent[i] === 'object' ? recent[i].value : recent[i];
        if (curr > prev) increasing++;
        else if (curr < prev) decreasing++;
    }
    
    let trend = 'STABLE';
    let confidence = 0.5;
    
    if (increasing >= 3) {
        trend = 'INCREASING';
        confidence = Math.min(0.95, 0.5 + (increasing * 0.15));
    } else if (decreasing >= 3) {
        trend = 'DECREASING';
        confidence = Math.min(0.95, 0.5 + (decreasing * 0.15));
    }
    
    const prediction = avg * (1 + (trend === 'INCREASING' ? 0.1 : trend === 'DECREASING' ? -0.1 : 0));
    
    return { trend, confidence, prediction, current: avg };
}

function detectAnomalies(currentMetrics, trends) {
    const anomalies = [];
    const scores = {};
    
    if (currentMetrics.cpu.load > SENTINEL_CONFIG.CPU_THRESHOLD) {
        anomalies.push({
            type: 'HIGH_CPU',
            message: `CPU alto: ${currentMetrics.cpu.load.toFixed(1)}%`,
            severity: currentMetrics.cpu.load > 90 ? 'CRITICAL' : 'WARNING',
            metric: 'cpu',
            value: currentMetrics.cpu.load
        });
        scores.cpu = Math.min(1, currentMetrics.cpu.load / 100);
    }
    
    if (currentMetrics.memory.used > SENTINEL_CONFIG.RAM_THRESHOLD) {
        anomalies.push({
            type: 'HIGH_RAM',
            message: `RAM alta: ${currentMetrics.memory.used.toFixed(1)}%`,
            severity: currentMetrics.memory.used > 95 ? 'CRITICAL' : 'WARNING',
            metric: 'ram',
            value: currentMetrics.memory.used
        });
        scores.ram = Math.min(1, currentMetrics.memory.used / 100);
    }
    
    if (trends.cpu.trend === 'INCREASING' && trends.cpu.confidence > 0.7) {
        anomalies.push({
            type: 'CPU_TREND_ALERT',
            message: `CPU en tendencia creciente (confianza: ${(trends.cpu.confidence * 100).toFixed(0)}%)`,
            severity: 'WARNING',
            metric: 'cpu',
            predictedValue: trends.cpu.prediction
        });
    }
    
    if (trends.ram.trend === 'INCREASING' && trends.ram.confidence > 0.7) {
        anomalies.push({
            type: 'RAM_LEAK_SUSPECTED',
            message: `RAM en tendencia creciente sostenida (confianza: ${(trends.ram.confidence * 100).toFixed(0)}%)`,
            severity: 'WARNING',
            metric: 'ram',
            predictedValue: trends.ram.prediction
        });
    }
    
    const anomalyScore = Object.values(scores).reduce((a, b) => a + b, 0) / Object.keys(scores).length;
    
    return { anomalies, anomalyScore, scores };
}

async function runSentinelCheck() {
    const metrics = collectSystemMetrics();
    const trends = {
        cpu: calculateTrend(metricsHistory.cpu),
        ram: calculateTrend(metricsHistory.ram)
    };
    const { anomalies, anomalyScore } = detectAnomalies(metrics, trends);
    
    if (anomalies.length > 0) {
        const criticalAnomalies = anomalies.filter(a => a.severity === 'CRITICAL');
        const warningAnomalies = anomalies.filter(a => a.severity === 'WARNING');
        
        if (criticalAnomalies.length > 0) {
            await sendTelegramAlert(
                `🚨 *ANOMALÍA CRÍTICA DETECTADA*\n\n${criticalAnomalies.map(a => `• ${a.message}`).join('\n')}`,
                'CRITICAL'
            );
        }
        
        if (warningAnomalies.length > 0) {
            await sendTelegramAlert(
                `⚠️ *ADVERTENCIA DE SISTEMA*\n\n${warningAnomalies.map(a => `• ${a.message}`).join('\n')}`,
                'WARNING'
            );
        }
        
        console.log(`[SENTINEL] 🚨 ${anomalies.length} anomalía(s) detectada(s) | Score: ${(anomalyScore * 100).toFixed(0)}%`);
    }
    
    return { metrics, trends, anomalies, anomalyScore };
}

function getPrometheusMetrics() {
    const metrics = collectSystemMetrics();
    
    return `# HELP etherai_cpu_usage CPU usage percentage
# TYPE etherai_cpu_usage gauge
etherai_cpu_usage ${metrics.cpu.load}

# HELP etherai_memory_usage Memory usage percentage  
# TYPE etherai_memory_usage gauge
etherai_memory_usage ${metrics.memory.used}

# HELP etherai_process_memory_bytes Process memory in bytes
# TYPE etherai_process_memory_bytes gauge
etherai_process_memory_bytes ${metrics.process.memoryUsage.heapUsed}

# HELP etherai_uptime_seconds Process uptime in seconds
# TYPE etherai_uptime_seconds counter
etherai_uptime_seconds ${metrics.process.uptime}

# HELP etherai_anomaly_score Current anomaly detection score
# TYPE etherai_anomaly_score gauge
etherai_anomaly_score ${anomalies?.anomalyScore || 0}
`;
}

let sentinelInterval = null;
let anomalies = [];

function startSentinel() {
    console.log('[SENTINEL] 🚀 Iniciando Sistema de Monitoreo Predictivo...');
    
    runSentinelCheck().then(result => {
        anomalies = result.anomalies;
    });
    
    sentinelInterval = setInterval(async () => {
        const result = await runSentinelCheck();
        anomalies = result.anomalies;
    }, SENTINEL_CONFIG.HEARTBEAT_INTERVAL_MS);
    
    console.log(`[SENTINEL] ✅ Centinela activo (intervalo: ${SENTINEL_CONFIG.HEARTBEAT_INTERVAL_MS / 1000}s)`);
}

function stopSentinel() {
    if (sentinelInterval) {
        clearInterval(sentinelInterval);
        sentinelInterval = null;
        console.log('[SENTINEL] 🛑 Centinela detenido');
    }
}

function getSentinelStatus() {
    const metrics = collectSystemMetrics();
    const trends = {
        cpu: calculateTrend(metricsHistory.cpu),
        ram: calculateTrend(metricsHistory.ram)
    };
    
    return {
        status: 'ACTIVE',
        uptime: process.uptime(),
        metrics,
        trends,
        anomalies,
        config: SENTINEL_CONFIG,
        telegramConfigured: !!(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID)
    };
}

export {
    startSentinel,
    stopSentinel,
    runSentinelCheck,
    getSentinelStatus,
    getPrometheusMetrics,
    sendTelegramAlert,
    SENTINEL_CONFIG
};
