import { EventEmitter } from 'events';

class HealthSentinel extends EventEmitter {
    constructor() {
        super();
        this.isMonitoring = false;
        this.healthMetrics = {
            wsConnected: false,
            lastPriceUpdate: 0,
            lastSitrepSent: 0,
            emailSystemHealthy: false,
            autoPilotHealthy: false,
            consecutiveErrors: {},
            staleDataDetected: false,
            systemStartTime: Date.now()
        };
        
        this.config = {
            staleDataThresholdMs: 120000,
            maxConsecutiveErrors: 5,
            healthCheckIntervalMs: 30000,
            emailRetryAttempts: 3,
            wsReconnectMaxDelay: 60000
        };
        
        this.errorHistory = [];
        this.recoveryActions = [];
        this.healthCheckInterval = null;
        
        this.setupEventHandlers();
    }
    
    setupEventHandlers() {
        this.on('WS_DISCONNECTED', this.handleWSDisconnected.bind(this));
        this.on('WS_CONNECTED', this.handleWSConnected.bind(this));
        this.on('STALE_DATA', this.handleStaleData.bind(this));
        this.on('EMAIL_FAILURE', this.handleEmailFailure.bind(this));
        this.on('AUTOPILOT_ERROR', this.handleAutopilotError.bind(this));
        this.on('RECOVERY_ACTION', this.recordRecoveryAction.bind(this));
        this.on('CRITICAL_ERROR', this.handleCriticalError.bind(this));
    }
    
    handleCriticalError(data) {
        console.error(`🚨 [HEALTH SENTINEL] CRÍTICO: ${data.source} - ${data.error.message}`);
        
        if (global.emergencyAlertSystem) {
            global.emergencyAlertSystem.notifySystemFailure(data.source, data.error.message);
        }
    }
    
    start() {
        if (this.isMonitoring) return;
        
        this.isMonitoring = true;
        this.healthMetrics.systemStartTime = Date.now();
        
        this.healthCheckInterval = setInterval(() => {
            this.performHealthCheck();
        }, this.config.healthCheckIntervalMs);
        
        console.log('🛡️ [HEALTH SENTINEL] V193.0 INICIADO - Sistema de autodiagnóstico activo');
        this.emit('STARTED');
    }
    
    stop() {
        if (this.healthCheckInterval) {
            clearInterval(this.healthCheckInterval);
            this.healthCheckInterval = null;
        }
        this.isMonitoring = false;
        console.log('🛡️ [HEALTH SENTINEL] Detenido');
    }
    
    updateWSStatus(connected) {
        const wasConnected = this.healthMetrics.wsConnected;
        this.healthMetrics.wsConnected = connected;
        
        if (!wasConnected && connected) {
            this.emit('WS_CONNECTED');
            this.recordRecoveryAction('WS_RECONNECTED', 'WebSocket reconectado automáticamente');
        } else if (wasConnected && !connected) {
            this.emit('WS_DISCONNECTED');
        }
    }
    
    updatePriceTimestamp(symbol) {
        this.healthMetrics.lastPriceUpdate = Date.now();
        if (this.healthMetrics.staleDataDetected) {
            this.healthMetrics.staleDataDetected = false;
            this.recordRecoveryAction('STALE_DATA_RESOLVED', 'Datos frescos recibidos');
            this.emit('STALE_DATA_RESOLVED');
        }
    }
    
    recordSitrepSent() {
        this.healthMetrics.lastSitrepSent = Date.now();
    }
    
    setEmailHealth(healthy) {
        const wasHealthy = this.healthMetrics.emailSystemHealthy;
        this.healthMetrics.emailSystemHealthy = healthy;
        
        if (!wasHealthy && healthy) {
            this.emit('EMAIL_RECOVERED');
            this.recordRecoveryAction('EMAIL_RECOVERED', 'Sistema de email recuperado');
        } else if (wasHealthy && !healthy) {
            this.emit('EMAIL_FAILURE');
        }
    }
    
    setAutopilotHealth(healthy) {
        const wasHealthy = this.healthMetrics.autoPilotHealthy;
        this.healthMetrics.autoPilotHealthy = healthy;
        
        if (!wasHealthy && healthy) {
            this.emit('AUTOPILOT_RECOVERED');
            this.recordRecoveryAction('AUTOPILOT_RECOVERED', 'Autopilot recuperado');
        } else if (wasHealthy && !healthy) {
            this.emit('AUTOPILOT_ERROR');
        }
    }
    
    recordError(source, error) {
        const timestamp = Date.now();
        
        if (!this.healthMetrics.consecutiveErrors[source]) {
            this.healthMetrics.consecutiveErrors[source] = 0;
        }
        
        this.healthMetrics.consecutiveErrors[source]++;
        
        this.errorHistory.push({
            source,
            error: error.message || String(error),
            timestamp,
            consecutiveCount: this.healthMetrics.consecutiveErrors[source]
        });
        
        if (this.errorHistory.length > 100) {
            this.errorHistory = this.errorHistory.slice(-100);
        }
        
        if (this.healthMetrics.consecutiveErrors[source] >= this.config.maxConsecutiveErrors) {
            this.emit('CRITICAL_ERROR', { source, error, count: this.healthMetrics.consecutiveErrors[source] });
        }
    }
    
    clearErrorCount(source) {
        this.healthMetrics.consecutiveErrors[source] = 0;
    }
    
    recordRecoveryAction(action, details) {
        this.recoveryActions.push({
            action,
            details,
            timestamp: Date.now()
        });
        
        if (this.recoveryActions.length > 50) {
            this.recoveryActions = this.recoveryActions.slice(-50);
        }
        
        console.log(`🛡️ [HEALTH SENTINEL] 🔧 AUTOCORRECCIÓN: ${action} - ${details}`);
    }
    
    handleWSDisconnected() {
        console.warn('🛡️ [HEALTH SENTINEL] ⚠️ WebSocket desconectado');
        this.attemptAutoRecovery('WS');
    }
    
    handleWSConnected() {
        console.log('🛡️ [HEALTH SENTINEL] ✅ WebSocket conectado');
        this.clearErrorCount('WS');
    }
    
    handleStaleData() {
        console.warn('🛡️ [HEALTH SENTINEL] ⚠️ DATOS STALE DETECTADOS');
        this.healthMetrics.staleDataDetected = true;
        this.attemptAutoRecovery('STALE_DATA');
    }
    
    handleEmailFailure() {
        console.error('🛡️ [HEALTH SENTINEL] ❌ FALLO EN SISTEMA DE EMAIL');
        this.attemptAutoRecovery('EMAIL');
    }
    
    handleAutopilotError() {
        console.error('🛡️ [HEALTH SENTINEL] ❌ ERROR EN AUTOPILOT');
    }
    
    attemptAutoRecovery(system) {
        const recoveryStrategies = {
            'WS': () => {
                if (global.robustWS && typeof global.robustWS.connect === 'function') {
                    console.log('🛡️ [HEALTH SENTINEL] 🔄 Intentando reconexión WS...');
                    global.robustWS.connect();
                }
            },
            'EMAIL': () => {
                if (global.reinitEmailSystem) {
                    console.log('🛡️ [HEALTH SENTINEL] 🔄 Reintentando inicializar sistema de email...');
                    global.reinitEmailSystem();
                }
            },
            'STALE_DATA': () => {
                if (global.robustWS && typeof global.robustWS.connect === 'function') {
                    console.log('🛡️ [HEALTH SENTINEL] 🔄 Forzando reconexión por datos stale...');
                    global.robustWS.disconnect();
                    setTimeout(() => global.robustWS.connect(), 2000);
                }
            }
        };
        
        if (recoveryStrategies[system]) {
            setTimeout(() => recoveryStrategies[system](), 5000);
        }
    }
    
    performHealthCheck() {
        const now = Date.now();
        const checks = [];
        
        if (!this.healthMetrics.wsConnected) {
            checks.push({ status: 'CRITICAL', message: 'WebSocket desconectado' });
            this.attemptAutoRecovery('WS');
        }
        
        const timeSinceLastPrice = now - this.healthMetrics.lastPriceUpdate;
        if (timeSinceLastPrice > this.config.staleDataThresholdMs && this.healthMetrics.lastPriceUpdate > 0) {
            checks.push({ status: 'CRITICAL', message: `Datos stale (${Math.round(timeSinceLastPrice/1000)}s sin actualización)` });
            if (!this.healthMetrics.staleDataDetected) {
                this.healthMetrics.staleDataDetected = true;
                this.emit('STALE_DATA', { age: timeSinceLastPrice });
            }
        }
        
        const timeSinceLastSitrep = now - this.healthMetrics.lastSitrepSent;
        if (timeSinceLastSitrep > 7200000 && this.healthMetrics.lastSitrepSent > 0) {
            checks.push({ status: 'WARNING', message: `SITREP tardío (${Math.round(timeSinceLastSitrep/60000)}min)` });
        }
        
        const totalErrors = Object.values(this.healthMetrics.consecutiveErrors).reduce((a, b) => a + b, 0);
        if (totalErrors > 10) {
            checks.push({ status: 'CRITICAL', message: `Demasiados errores (${totalErrors})` });
        }
        
        if (global.io) {
            global.io.emit('health_sentinel', {
                ...this.healthMetrics,
                checks,
                uptime: now - this.healthMetrics.systemStartTime,
                timestamp: now
            });
        }
        
        if (checks.some(c => c.status === 'CRITICAL')) {
            const criticalCheck = checks.find(c => c.status === 'CRITICAL');
            console.error(`🛡️ [HEALTH SENTINEL] 🚨 SALUD CRÍTICA: ${criticalCheck.message}`);
        }
        
        return {
            healthy: checks.filter(c => c.status === 'CRITICAL').length === 0,
            checks,
            metrics: this.healthMetrics
        };
    }
    
    getStatus() {
        return {
            ...this.healthMetrics,
            errorHistory: this.errorHistory.slice(-10),
            recoveryActions: this.recoveryActions.slice(-10),
            isMonitoring: this.isMonitoring
        };
    }
    
    getDetailedReport() {
        return {
            health: this.healthMetrics,
            recentErrors: this.errorHistory.slice(-20),
            recoveryActions: this.recoveryActions,
            config: this.config
        };
    }
}

const healthSentinel = new HealthSentinel();

export default healthSentinel;
