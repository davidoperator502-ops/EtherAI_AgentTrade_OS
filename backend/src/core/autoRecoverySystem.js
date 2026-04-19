class AutoRecoverySystem {
    constructor() {
        this.components = new Map();
        this.isRunning = false;
        this.checkInterval = null;
        this.recoveryHistory = [];
        this.maxHistory = 50;
        
        this.config = {
            checkIntervalMs: 30000,
            maxFailuresBeforeRestart: 5,
            restartDelayMs: 5000,
            cooldownPeriodMs: 60000
        };
    }
    
    registerComponent(name, healthCheckFn, restartFn) {
        this.components.set(name, {
            name,
            healthCheck: healthCheckFn,
            restart: restartFn,
            consecutiveFailures: 0,
            lastRestart: 0,
            isHealthy: true,
            lastHealthCheck: null
        });
        
        console.log(`🔄 [AUTO-RECOVERY] Componente registrado: ${name}`);
    }
    
    start() {
        if (this.isRunning) return;
        
        this.isRunning = true;
        
        this.checkInterval = setInterval(() => {
            this.checkAllComponents();
        }, this.config.checkIntervalMs);
        
        console.log('🔄 [AUTO-RECOVERY] Sistema de auto-recuperación iniciado');
    }
    
    stop() {
        if (this.checkInterval) {
            clearInterval(this.checkInterval);
            this.checkInterval = null;
        }
        this.isRunning = false;
        console.log('🔄 [AUTO-RECOVERY] Sistema detenido');
    }
    
    async checkAllComponents() {
        for (const [name, component] of this.components) {
            await this.checkComponent(name, component);
        }
    }
    
    async checkComponent(name, component) {
        try {
            const isHealthy = await component.healthCheck();
            component.lastHealthCheck = Date.now();
            
            if (isHealthy) {
                if (!component.isHealthy) {
                    console.log(`✅ [AUTO-RECOVERY] ${name} se recuperó`);
                    this.recordRecovery(name, 'HEALTHY');
                }
                component.consecutiveFailures = 0;
                component.isHealthy = true;
            } else {
                component.consecutiveFailures++;
                component.isHealthy = false;
                
                console.warn(`⚠️ [AUTO-RECOVERY] ${name} no saludable (fallo #${component.consecutiveFailures})`);
                
                if (component.consecutiveFailures >= this.config.maxFailuresBeforeRestart) {
                    await this.attemptRestart(name, component);
                }
            }
        } catch (error) {
            component.consecutiveFailures++;
            console.error(`❌ [AUTO-RECOVERY] Error verificando ${name}:`, error.message);
            
            if (component.consecutiveFailures >= this.config.maxFailuresBeforeRestart) {
                await this.attemptRestart(name, component);
            }
        }
    }
    
    async attemptRestart(name, component) {
        const now = Date.now();
        
        if (now - component.lastRestart < this.config.cooldownPeriodMs) {
            console.log(`⏳ [AUTO-RECOVERY] ${name} en cooldown, esperando...`);
            return;
        }
        
        console.log(`🔄 [AUTO-RECOVERY] Intentando reiniciar ${name}...`);
        
        try {
            if (typeof component.restart === 'function') {
                await component.restart();
            }
            
            component.consecutiveFailures = 0;
            component.lastRestart = now;
            component.isHealthy = true;
            
            this.recordRecovery(name, 'RESTARTED');
            
            console.log(`✅ [AUTO-RECOVERY] ${name} reiniciado exitosamente`);
            
            if (global.io) {
                global.io.emit('system_alert', {
                    type: 'COMPONENT_RESTARTED',
                    message: `Componente ${name} reiniciado automáticamente`,
                    component: name,
                    timestamp: now
                });
            }
            
        } catch (error) {
            console.error(`❌ [AUTO-RECOVERY] Error reiniciando ${name}:`, error.message);
            
            this.recordRecovery(name, 'RESTART_FAILED', error.message);
        }
    }
    
    recordRecovery(component, status, details = '') {
        const entry = {
            component,
            status,
            details,
            timestamp: Date.now()
        };
        
        this.recoveryHistory.push(entry);
        
        if (this.recoveryHistory.length > this.maxHistory) {
            this.recoveryHistory = this.recoveryHistory.slice(-this.maxHistory);
        }
        
        if (global.healthSentinel) {
            global.healthSentinel.recordRecoveryAction(`${component}_${status}`, details || status);
        }
    }
    
    getStatus() {
        const components = [];
        for (const [name, component] of this.components) {
            components.push({
                name,
                isHealthy: component.isHealthy,
                consecutiveFailures: component.consecutiveFailures,
                lastRestart: component.lastRestart,
                lastHealthCheck: component.lastHealthCheck
            });
        }
        
        return {
            isRunning: this.isRunning,
            components,
            recentRecoveries: this.recoveryHistory.slice(-10)
        };
    }
    
    forceRestart(componentName) {
        const component = this.components.get(componentName);
        if (component) {
            this.attemptRestart(componentName, component);
        }
    }
}

const autoRecoverySystem = new AutoRecoverySystem();

export default autoRecoverySystem;
