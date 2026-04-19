import os from 'os';

class MemorySentinel {
    constructor() {
        this.history = [];
        this.baselineMB = 0;
        this.isCalibrating = true;
    }

    start() {
        global.dispatchQuantLog('INFO', '🛡️ [MEMORY FORGE] Iniciando calibración V8 y Centinela...');
        setTimeout(() => {
            this.baselineMB = process.memoryUsage().rss / 1024 / 1024;
            this.isCalibrating = false;
            global.dispatchQuantLog('INFO', `🛡️ [MEMORY FORGE] Calibración completada. Baseline: ${this.baselineMB.toFixed(1)} MB`);
        }, 120000);

        setInterval(() => this.analyze(), 60000);
    }

    async analyze() {
        if (global.gc && process.memoryUsage().heapUsed > 500 * 1024 * 1024) {
            global.gc();
        }

        const mem = process.memoryUsage();
        const currentRssMB = mem.rss / 1024 / 1024;
        const currentHeapMB = mem.heapUsed / 1024 / 1024;

        this.history.push({ rss: currentRssMB });
        if (this.history.length > 180) this.history.shift();

        if (this.isCalibrating || this.history.length < 10) return;

        const n = this.history.length;
        let sumX = 0, sumY = 0, sumXY = 0, sumXX = 0;
        for (let i = 0; i < n; i++) {
            sumX += i;
            sumY += this.history[i].rss;
            sumXY += i * this.history[i].rss;
            sumXX += i * i;
        }
        const slope = (n * sumXX - sumX * sumX);
        let trendMBPerHour = 0;
        if (slope !== 0) {
            trendMBPerHour = ((n * sumXY - sumX * sumY) / slope) * 60;
        }

        let health = 'HEALTHY';
        if (currentRssMB > 1000 || trendMBPerHour > 40) health = 'CRITICAL';
        else if (currentRssMB > this.baselineMB * 2.5 || trendMBPerHour > 15) health = 'WARN';

        const metrics = {
            rssMB: currentRssMB.toFixed(1),
            heapMB: currentHeapMB.toFixed(1),
            trendPerHour: trendMBPerHour.toFixed(2),
            health: health
        };

        if (global.io) global.io.emit('system_metrics', metrics);

        if (health === 'CRITICAL') {
            global.dispatchQuantLog('CRITICAL', `🚨 LEAK HUNTER: Fuga de ${trendMBPerHour.toFixed(2)} MB/h. RAM: ${currentRssMB.toFixed(1)} MB.`);
            if (currentRssMB > 1500) {
                console.error("FATAL: Auto-Heal activado. Matando proceso para reinicio limpio de PM2.");
                process.exit(1);
            }
        }
    }
}

export const memorySentinel = new MemorySentinel();