import os from 'os';
import fetch from 'node-fetch';

const SENTINEL_CONFIG = {
    CPU_THRESHOLD: 80,
    RAM_THRESHOLD: 85,
    HEARTBEAT_INTERVAL_MS: 30000,
    PREDICTION_WINDOW: 5
};

const metricsHistory = { cpu: [], ram: [] };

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
        cpu: { load: parseFloat(cpuLoad.toFixed(2)), cores: os.cpus().length, loadAvg: os.loadavg() },
        memory: { used: parseFloat(usedMem.toFixed(2)), total: Math.round(totalMem / 1024 / 1024 / 1024 * 100) / 100 + 'GB' }
    };
}

function calculateTrend(values) {
    if (values.length < 3) return { trend: 'STABLE', confidence: 0 };
    const recent = values.slice(-5);
    let increasing = 0, decreasing = 0;
    for (let i = 1; i < recent.length; i++) {
        if (recent[i].value > recent[i-1].value) increasing++;
        else if (recent[i].value < recent[i-1].value) decreasing++;
    }
    return {
        trend: increasing >= 3 ? 'INCREASING' : decreasing >= 3 ? 'DECREASING' : 'STABLE',
        confidence: Math.min(0.95, 0.5 + Math.max(increasing, decreasing) * 0.15)
    };
}

async function sendTelegramAlert(message, severity = 'INFO') {
    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    const chatId = process.env.TELEGRAM_CHAT_ID;
    if (!botToken || !chatId) return;
    const emoji = { 'INFO': 'ℹ️', 'WARNING': '⚠️', 'CRITICAL': '🚨', 'SUCCESS': '✅' };
    try {
        await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                chat_id: chatId,
                text: `${emoji[severity] || 'ℹ️'} *ETHERAI SENTINEL*\n\n${message}`,
                parse_mode: 'Markdown'
            })
        });
    } catch (e) {
        console.log('[SENTINEL] Telegram no disponible');
    }
}

function getPrometheusMetrics() {
    const m = collectSystemMetrics();
    return `# HELP etherai_cpu_usage CPU usage percentage\n# TYPE etherai_cpu_usage gauge\netherai_cpu_usage ${m.cpu.load}\n# HELP etherai_memory_usage Memory usage percentage\n# TYPE etherai_memory_usage gauge\netherai_memory_usage ${m.memory.used}\n# HELP etherai_uptime_seconds Process uptime\n# TYPE etherai_uptime_seconds counter\netherai_uptime_seconds ${process.uptime()}\n`;
}

function runSentinelCheck() {
    const metrics = collectSystemMetrics();
    const cpuTrend = calculateTrend(metricsHistory.cpu);
    const ramTrend = calculateTrend(metricsHistory.ram);
    const anomalies = [];

    if (metrics.cpu.load > SENTINEL_CONFIG.CPU_THRESHOLD) {
        anomalies.push({ type: 'HIGH_CPU', message: `CPU: ${metrics.cpu.load}%`, severity: 'WARNING' });
    }
    if (metrics.memory.used > SENTINEL_CONFIG.RAM_THRESHOLD) {
        anomalies.push({ type: 'HIGH_RAM', message: `RAM: ${metrics.memory.used}%`, severity: 'WARNING' });
    }
    if (cpuTrend.trend === 'INCREASING' && cpuTrend.confidence > 0.7) {
        anomalies.push({ type: 'CPU_TREND', message: `CPU tendencia creciente (${(cpuTrend.confidence * 100).toFixed(0)}%)`, severity: 'WARNING' });
    }

    return { metrics, cpuTrend, ramTrend, anomalies, status: 'ACTIVE' };
}

let sentinelInterval = null;

function startSentinel() {
    console.log('[SENTINEL] 🚀 Iniciando monitoreo predictivo...');
    runSentinelCheck();
    sentinelInterval = setInterval(runSentinelCheck, SENTINEL_CONFIG.HEARTBEAT_INTERVAL_MS);
}

function stopSentinel() {
    if (sentinelInterval) {
        clearInterval(sentinelInterval);
        sentinelInterval = null;
    }
}

export { startSentinel, stopSentinel, runSentinelCheck, getPrometheusMetrics, sendTelegramAlert, collectSystemMetrics };
