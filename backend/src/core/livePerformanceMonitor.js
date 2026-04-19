import os from 'os';

class LivePerformanceMonitorPro {
    constructor() {
        this.metrics = {
            cpuLoad: 0,
            memoryFreeGb: 0,
            mlInferenceMs: 0,
            binanceLatency: 0,
            realPnl: 0,
            maxDrawdown: 0,
            systemHealth: 100
        };
        this.lastPing = Date.now();
    }

    startHeartbeat() {
        setInterval(() => {
            const cpus = os.cpus();
            const cpuUsage = cpus.reduce((acc, cpu) => {
                const total = Object.values(cpu.times).reduce((a, b) => a + b);
                const idle = cpu.times.idle;
                return acc + ((total - idle) / total);
            }, 0) / cpus.length;

            this.metrics.cpuLoad = Math.round(cpuUsage * 100);
            this.metrics.memoryFreeGb = Number((os.freemem() / 1024 / 1024 / 1024).toFixed(2));

            const state = typeof global.shadowState !== 'undefined' ? global.shadowState : { bank: { balance: 100 }, totalRealizedPnL: 0 };
            this.metrics.realPnl = state.totalRealizedPnL || 0;

            this.metrics.systemHealth = 100 - (this.metrics.cpuLoad > 80 ? 20 : 0) - (this.metrics.binanceLatency > 200 ? 15 : 0);

            if (global.io) {
                global.io.emit('quantum_pulse', this.metrics);
            }

            if (this.metrics.systemHealth < 80) {
                global.dispatchQuantLog('WARN', `⚠️ [PULSO CUÁNTICO] Degradación detectada. CPU: ${this.metrics.cpuLoad}%. Salud: ${this.metrics.systemHealth}%`);
            }

            this.lastPing = Date.now();
        }, 1000);
    }

    updateLatency(ms) {
        this.metrics.binanceLatency = ms;
    }

    updateInferenceTime(ms) {
        this.metrics.mlInferenceMs = ms;
    }

    getMetrics() {
        return { ...this.metrics };
    }
}

export default new LivePerformanceMonitorPro();
