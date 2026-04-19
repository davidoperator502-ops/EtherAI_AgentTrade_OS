class SystemMonitor {
    constructor() {
        this.metrics = {
            system: {
                uptime: 0,
                startTime: Date.now(),
                memory: { rss: 0, heapUsed: 0, heapTotal: 0 },
                cpu: 0
            },
            trading: {
                totalTrades: 0,
                winningTrades: 0,
                losingTrades: 0,
                winRate: 0,
                totalPnl: 0,
                avgWin: 0,
                avgLoss: 0
            },
            health: {
                wsConnected: false,
                lastPriceUpdate: 0,
                staleDataAge: 0,
                emailHealthy: false,
                autopilotHealthy: false,
                lastError: null
            },
            performance: {
                avgExecutionTime: 0,
                totalExecutions: 0,
                errorsLastHour: 0
            }
        };
        
        this.executionTimes = [];
        this.errorTimestamps = [];
        this.interval = null;
    }
    
    start(intervalMs = 30000) {
        this.metrics.system.startTime = Date.now();
        
        this.interval = setInterval(() => {
            this.collect();
        }, intervalMs);
        
        console.log('📊 [SYSTEM MONITOR] Monitor de métricas avanzado iniciado');
    }
    
    stop() {
        if (this.interval) {
            clearInterval(this.interval);
            this.interval = null;
        }
    }
    
    collect() {
        this.collectSystemMetrics();
        this.collectTradingMetrics();
        this.collectHealthMetrics();
        
        this.emitMetrics();
    }
    
    collectSystemMetrics() {
        const mem = process.memoryUsage();
        
        this.metrics.system.uptime = Date.now() - this.metrics.system.startTime;
        this.metrics.system.memory = {
            rss: Math.round(mem.rss / 1024 / 1024),
            heapUsed: Math.round(mem.heapUsed / 1024 / 1024),
            heapTotal: Math.round(mem.heapTotal / 1024 / 1024),
            heapPercent: Math.round((mem.heapUsed / mem.heapTotal) * 100)
        };
    }
    
    collectTradingMetrics() {
        if (!shadowState || !shadowState.tradesHistory) return;
        
        const trades = shadowState.tradesHistory;
        this.metrics.trading.totalTrades = trades.length;
        
        const winning = trades.filter(t => (t.realizedPnl || t.pnl || 0) > 0);
        const losing = trades.filter(t => (t.realizedPnl || t.pnl || 0) <= 0);
        
        this.metrics.trading.winningTrades = winning.length;
        this.metrics.trading.losingTrades = losing.length;
        this.metrics.trading.winRate = trades.length > 0 
            ? Math.round((winning.length / trades.length) * 100) 
            : 0;
        
        this.metrics.trading.totalPnl = trades.reduce((sum, t) => sum + (t.realizedPnl || t.pnl || 0), 0);
        
        if (winning.length > 0) {
            this.metrics.trading.avgWin = winning.reduce((sum, t) => sum + (t.realizedPnl || t.pnl || 0), 0) / winning.length;
        }
        
        if (losing.length > 0) {
            this.metrics.trading.avgLoss = Math.abs(losing.reduce((sum, t) => sum + (t.realizedPnl || t.pnl || 0), 0) / losing.length);
        }
    }
    
    collectHealthMetrics() {
        if (!global.healthSentinel) return;
        
        const hs = global.healthSentinel;
        const healthMetrics = hs.healthMetrics || {};
        
        this.metrics.health.wsConnected = healthMetrics.wsConnected || false;
        this.metrics.health.lastPriceUpdate = healthMetrics.lastPriceUpdate || 0;
        this.metrics.health.staleDataAge = Date.now() - (healthMetrics.lastPriceUpdate || 0);
        this.metrics.health.emailHealthy = healthMetrics.emailSystemHealthy || false;
        this.metrics.health.autoPilotHealthy = healthMetrics.autoPilotHealthy || false;
        
        const recentErrors = (hs.errorHistory || []).slice(-10);
        if (recentErrors.length > 0) {
            this.metrics.health.lastError = recentErrors[recentErrors.length - 1];
        }
    }
    
    recordExecution(executionTime) {
        this.executionTimes.push(executionTime);
        
        if (this.executionTimes.length > 100) {
            this.executionTimes.shift();
        }
        
        this.metrics.performance.avgExecutionTime = 
            this.executionTimes.reduce((a, b) => a + b, 0) / this.executionTimes.length;
        this.metrics.performance.totalExecutions++;
    }
    
    recordError() {
        this.errorTimestamps.push(Date.now());
        
        const oneHourAgo = Date.now() - 3600000;
        this.errorTimestamps = this.errorTimestamps.filter(t => t > oneHourAgo);
        
        this.metrics.performance.errorsLastHour = this.errorTimestamps.length;
    }
    
    emitMetrics() {
        if (!global.io) return;
        
        global.io.emit('system_monitor', {
            ...this.metrics,
            timestamp: Date.now()
        });
        
        if (this.metrics.health.staleDataAge > 120000) {
            global.io.emit('system_alert', {
                type: 'STALE_DATA_WARNING',
                message: `Datos sin actualizar por ${Math.round(this.metrics.health.staleDataAge/1000)}s`,
                age: this.metrics.health.staleDataAge,
                timestamp: Date.now()
            });
        }
        
        if (this.metrics.performance.errorsLastHour > 10) {
            global.io.emit('system_alert', {
                type: 'HIGH_ERROR_RATE',
                message: `${this.metrics.performance.errorsLastHour} errores en la última hora`,
                count: this.metrics.performance.errorsLastHour,
                timestamp: Date.now()
            });
        }
    }
    
    getMetrics() {
        return {
            ...this.metrics,
            timestamp: Date.now()
        };
    }
    
    getSummary() {
        return {
            system: {
                uptime: this.metrics.system.uptime,
                memoryPercent: this.metrics.system.memory.heapPercent,
                status: this.metrics.system.memory.heapPercent > 85 ? 'WARNING' : 'HEALTHY'
            },
            trading: {
                totalTrades: this.metrics.trading.totalTrades,
                winRate: this.metrics.trading.winRate,
                totalPnl: this.metrics.trading.totalPnl
            },
            health: {
                wsConnected: this.metrics.health.wsConnected,
                staleData: this.metrics.health.staleDataAge > 120000,
                emailHealthy: this.metrics.health.emailHealthy
            }
        };
    }
}

const systemMonitor = new SystemMonitor();

export default systemMonitor;
