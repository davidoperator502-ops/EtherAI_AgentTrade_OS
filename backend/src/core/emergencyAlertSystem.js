// V260.0: Emergency Alert System - EMAIL FORTRESS (Telegram Purged)
import { sendPhalanxAlert } from '../notifier.js';

class EmergencyAlertSystem {
    constructor() {
        this.isEnabled = false;
        this.alertQueue = [];
        this.processingQueue = false;
        this.lastAlertTime = 0;
        this.minAlertInterval = 300000;
    }
    
    initialize() {
        this.isEnabled = true;
        console.log('📧 [EMERGENCY ALERT] V260.0 - Sistema de alertas de emergencia vía Email Fortress');
    }
    
    async sendAlert(type, message, priority = 'HIGH') {
        if (!this.isEnabled) return;
        
        const now = Date.now();
        if (now - this.lastAlertTime < this.minAlertInterval) {
            console.log(`📧 [EMERGENCY ALERT] Alerta en cooldown: ${type}`);
            return;
        }
        
        const emoji = {
            CRITICAL: '🚨',
            HIGH: '⚠️',
            MEDIUM: 'ℹ️',
            LOW: '✅'
        };
        
        const formattedMessage = `${emoji[priority] || 'ℹ️'} ETHERAI EMERGENCY\n\nTipo: ${type}\nMensaje: ${message}\nHora: ${new Date().toLocaleString('es-CO', { timeZone: 'America/Bogota' })}`;
        
        try {
            await sendPhalanxAlert(`🚨 EMERGENCY: ${type}`, formattedMessage);
            this.lastAlertTime = now;
            console.log(`📧 [EMERGENCY ALERT] Enviado: ${type}`);
        } catch (error) {
            console.error('📧 [EMERGENCY ALERT] Error enviando:', error.message);
        }
    }
    
    queueAlert(type, message, priority = 'HIGH') {
        this.alertQueue.push({ type, message, priority, timestamp: Date.now() });
        
        if (!this.processingQueue) {
            this.processQueue();
        }
    }
    
    async processQueue() {
        if (this.processingQueue || this.alertQueue.length === 0) return;
        
        this.processingQueue = true;
        
        while (this.alertQueue.length > 0) {
            const alert = this.alertQueue.shift();
            await this.sendAlert(alert.type, alert.message, alert.priority);
            await new Promise(resolve => setTimeout(resolve, 1000));
        }
        
        this.processingQueue = false;
    }
    
    async notifySystemFailure(failureType, details) {
        const message = `Sistema: ${failureType}\nDetalles: ${details}`;
        await this.sendAlert('SYSTEM_FAILURE', message, 'CRITICAL');
    }
    
    async notifyEmailFailure(error) {
        const message = `El sistema de email ha fallado.\nError: ${error}`;
        await this.sendAlert('EMAIL_FAILURE', message, 'HIGH');
    }
    
    async notifyStaleData(age) {
        const message = `Datos sin actualizar por ${Math.round(age/1000)} segundos`;
        await this.sendAlert('STALE_DATA', message, 'HIGH');
    }
    
    async notifyCircuitBreakerOpen(service) {
        const message = `Circuit breaker abierto para ${service}`;
        await this.sendAlert('CIRCUIT_BREAKER', message, 'HIGH');
    }
    
    async notifyRecovery(component) {
        const message = `Componente recuperado: ${component}`;
        await this.sendAlert('RECOVERY', message, 'MEDIUM');
    }
    
    getStatus() {
        return {
            isEnabled: this.isEnabled,
            queueLength: this.alertQueue.length,
            lastAlertTime: this.lastAlertTime
        };
    }
}

const emergencyAlertSystem = new EmergencyAlertSystem();

export default emergencyAlertSystem;
