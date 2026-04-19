import cron from 'node-cron';
import { EventEmitter } from 'events';
import { sendSmartSitRep, sendToSubscribers } from './tacticalMailer.js';
import EmailAlerts from '../core/emailAlerts.js';
import { isInQuantumSleepHours } from '../models/subscribers.js';

let consecutiveSitrepFailures = 0;
const MAX_SITREP_FAILURES = 3;

function notifySitrepFailure(error) {
    consecutiveSitrepFailures++;
    
    console.error(`❌ [ALERT ORCHESTRATOR] FALLO #${consecutiveSitrepFailures}: ${error.message}`);
    
    if (consecutiveSitrepFailures >= MAX_SITREP_FAILURES) {
        console.error('🚨 [ALERT ORCHESTRATOR] ALERTA CRÍTICA: Múltiples fallos en SITREP');
        
        if (global.io) {
            global.io.emit('system_alert', {
                type: 'SITREP_SYSTEM_FAILURE',
                message: `SITREP fallando: ${error.message}`,
                failures: consecutiveSitrepFailures,
                timestamp: Date.now()
            });
        }
    }
    
    if (global.healthSentinel) {
        global.healthSentinel.recordError('ALERT_ORCHESTRATOR', error);
    }
}

function resetSitrepHealth() {
    if (consecutiveSitrepFailures > 0) {
        console.log('✅ [ALERT ORCHESTRATOR] Sistema recuperado');
    }
    consecutiveSitrepFailures = 0;
}

class AlertOrchestrator extends EventEmitter {
    constructor() {
        super();
        this.lastSitrepTime = 0;
        this.lastDailyTime = 0;
        this.holdStreak = 0;
        this.lastRegime = null;
        this.isProcessing = false;
        
        this.config = {
            sitrepInterval: 60 * 60 * 1000,
            maxHoldsBeforeDaily: 3,
            timezone: 'America/Bogota',
            enableDynamicFrequency: true,
            highVolatilityThreshold: 2.0
        };
        
        this.setupEventListeners();
    }
    
    setupEventListeners() {
        this.on('tradeOpened', this.handleTradeOpened.bind(this));
        this.on('tradeClosed', this.handleTradeClosed.bind(this));
        this.on('emergencyCrash', this.handleEmergencyCrash.bind(this));
        this.on('regimeChanged', this.handleRegimeChanged.bind(this));
        this.on('riskBreach', this.handleRiskBreach.bind(this));
    }
    
    async handleTradeOpened(tradeData) {
        console.log(`📡 [ALERT ORCHESTRATOR] Trade abierto detectado: ${tradeData.symbol} ${tradeData.side}`);
        
        const alertData = {
            symbol: tradeData.symbol,
            side: tradeData.side,
            entryPrice: tradeData.entryPrice,
            margin: tradeData.margin,
            reason: tradeData.reason || 'Señal táctica confirmada',
            mlConfidence: tradeData.mlConfidence || 0,
            timestamp: new Date().toISOString()
        };
        
        await EmailAlerts.sendTradeEntry(alertData);
        
        this.emit('alertSent', { type: 'TRADE_OPEN', data: alertData });
    }
    
    async handleTradeClosed(tradeData) {
        console.log(`📡 [ALERT ORCHESTRATOR] Trade cerrado detectado: ${tradeData.symbol}`);
        
        const alertData = {
            symbol: tradeData.symbol,
            side: tradeData.side,
            entryPrice: tradeData.entryPrice,
            exitPrice: tradeData.exitPrice,
            netPnl: tradeData.netPnl || 0,
            exitReason: tradeData.exitReason || 'STOP_LOSS',
            newBalance: tradeData.newBalance || 0,
            timestamp: new Date().toISOString()
        };
        
        await EmailAlerts.sendTradeExit(alertData);
        
        this.emit('alertSent', { type: 'TRADE_CLOSE', data: alertData });
    }
    
    async handleEmergencyCrash(crashData) {
        console.log(`🚨 [ALERT ORCHESTRATOR] EMERGENCIA: Crash detectado en el mercado`);
        
        const alertData = {
            message: crashData.message || 'Caída significativa detectada en el mercado',
            btcPrice: crashData.btcPrice || 0,
            dropPercent: crashData.dropPercent || 0,
            timestamp: new Date().toISOString(),
            timeframe: '5 min'
        };
        
        await EmailAlerts.sendRiskBreach(
            `EMERGENCIA: ${alertData.message}. Caída del ${alertData.dropPercent.toFixed(2)}%`,
            crashData.currentMargin || 0
        );
        
        await sendToSubscribers('precog_crash', alertData);
        
        this.emit('alertSent', { type: 'EMERGENCY', data: alertData });
    }
    
    async handleRegimeChanged(regimeData) {
        console.log(`🔄 [ALERT ORCHESTRATOR] Cambio de régimen: ${regimeData.oldRegime} → ${regimeData.newRegime}`);
        
        await EmailAlerts.sendRegimeShift(
            regimeData.oldRegime,
            regimeData.newRegime,
            regimeData.reason
        );
        
        this.emit('alertSent', { type: 'REGIME_SHIFT', data: regimeData });
    }
    
    async handleRiskBreach(riskData) {
        console.log(`⚠️ [ALERT ORCHESTRATOR] Brecha de riesgo: ${riskData.message}`);
        
        await EmailAlerts.sendRiskBreach(riskData.message, riskData.currentMargin);
        
        this.emit('alertSent', { type: 'RISK_BREACH', data: riskData });
    }
    
    async runSilentAnalysis() {
        if (this.isProcessing) {
            console.log('⏭️ [ALERT ORCHESTRATOR] Análisis anterior aún en progreso, saltando...');
            return;
        }
        
        this.isProcessing = true;
        
        try {
            const regime = this.detectCurrentRegime();
            
            if (regime.verdict === 'HOLD') {
                this.holdStreak++;
                console.log(`📊 [ALERT ORCHESTRATOR] Análisis silencioso: HOLD #${this.holdStreak}`);
            } else {
                this.holdStreak = 0;
                console.log(`📊 [ALERT ORCHESTRATOR] Análisis silencioso: ${regime.verdict}`);
            }
            
            if (this.lastRegime !== regime.regime) {
                this.lastRegime = regime.regime;
            }
            
            if (global.shadowState) {
                global.shadowState.lastSilentAnalysis = {
                    timestamp: Date.now(),
                    regime: regime,
                    holdStreak: this.holdStreak
                };
            }
            
        } catch (error) {
            console.error('❌ [ALERT ORCHESTRATOR] Error en análisis silencioso:', error.message);
        } finally {
            this.isProcessing = false;
        }
    }
    
detectCurrentRegime() {
        const indicators = global.shadowState?.indicators || {};
        const adx = indicators.adx || 25;
        const rsi = indicators.BTC || 50;
        
        if (adx < 20) {
            return { regime: 'CHOP ZONE', verdict: 'HOLD', reason: 'Mercado lateral sin tendencia', color: '#FFD60A' };
        }
        
        if (adx >= 20 && adx < 30) {
            return { regime: 'SEMI_TENDENCIAL', verdict: 'CAUTELA', reason: 'Tendencia débil', color: '#0A84FF' };
        }
        
        if (adx >= 30) {
            if (rsi < 30) return { regime: 'TREND_START', verdict: 'POSIBLE ENTRADA', reason: 'RSI sobrevendido', color: '#32D74B' };
            if (rsi > 70) return { regime: 'EXTREME_MOMENTUM', verdict: 'HOLD', reason: 'RSI sobrecomprado', color: '#FF453A' };
            return { regime: 'TRENDING', verdict: 'SEGUIMIENTO', reason: 'Mercado en tendencia', color: '#32D74B' };
        }
        
        return { regime: 'NEUTRAL', verdict: 'HOLD', reason: 'Sin señal clara', color: '#888888' };
    }
    
    shouldSendSitrep() {
        const now = Date.now();
        
        if (this.lastSitrepTime === 0) {
            return { shouldSend: true, reason: 'Primer SITREP después de reinicio' };
        }
        
        if (now - this.lastSitrepTime < this.config.sitrepInterval) {
            return { shouldSend: false, reason: 'Intervalo no alcanzado' };
        }
        
        if (this.holdStreak >= this.config.maxHoldsBeforeDaily) {
            return { shouldSend: true, reason: 'HOLD streak acumulado, forzando reporte' };
        }
        
        return { shouldSend: true, reason: 'Intervalo completado' };
    }
    
    async sendScheduledSitrep() {
        const { shouldSend, reason } = this.shouldSendSitrep();
        
        if (!shouldSend) {
            console.log(`⏭️ [ALERT ORCHESTRATOR] SITREP omitido: ${reason}`);
            return;
        }
        
        console.log(`⏰ [CRON] 📨 [ALERT ORCHESTRATOR] >>> ENVIANDO SITREP: ${reason} <<<`);
        
        try {
            const regime = this.detectCurrentRegime();
            
            if (regime.regime === 'CHOP ZONE') {
                console.log(`🛡️ [ALERT ORCHESTRATOR] CHOP ZONE detectada - Enviando Chop Shield a suscriptores`);
                await sendToSubscribers('chop_shield', { regime });
            }
            
            const sitrepResult = await sendSmartSitRep();
            
            if (sitrepResult && sitrepResult.success === false) {
                notifySitrepFailure(new Error(sitrepResult.error || 'SITREP falló'));
                return;
            }
            
            await sendToSubscribers('sitrep');
            
            this.lastSitrepTime = Date.now();
            this.holdStreak = 0;
            resetSitrepHealth();
            
            console.log('✅ [ALERT ORCHESTRATOR] SITREP enviado exitosamente');
            
            if (global.healthSentinel) {
                global.healthSentinel.clearErrorCount('ALERT_ORCHESTRATOR');
            }
        } catch (error) {
            notifySitrepFailure(error);
        }
    }
    
    async sendDailySummary() {
        const now = new Date();
        const hour = now.getHours();
        
        if (hour !== 0 && hour !== 23) {
            console.log('⏭️ [ALERT ORCHESTRATOR] No es hora para daily summary');
            return;
        }
        
        console.log('📊 [ALERT ORCHESTRATOR] Generando Daily Executive Summary...');
        
        try {
            const portfolios = global.shadowState?.portfolios || [];
            const marketData = {
                btcPrice: global.shadowState?.currentPrices?.BTCUSDT || 0,
                rsi: global.shadowState?.indicators?.BTC || 50,
                sentiment: global.shadowState?.sentiment || 'NEUTRAL',
                volatility: 'BAJA'
            };
            
            await EmailAlerts.sendBootReport(
                global.shadowState?.totalBalance || 0,
                this.lastRegime || 'NEUTRAL',
                global.shadowState?.mlConfidence || 0
            );
            
            console.log('📊 [ALERT ORCHESTRATOR] Daily Summary enviado');
            this.lastDailyTime = Date.now();
        } catch (error) {
            console.error('❌ [ALERT ORCHESTRATOR] Error en Daily Summary:', error.message);
        }
    }
    
    start() {
        console.log('🚀 [ALERT ORCHESTRATOR] Iniciando sistema de alertas V185.0 (ETHERAI SENTINEL)...');
        
        cron.schedule('*/5 * * * *', () => {
            this.runSilentAnalysis();
        }, { timezone: 'America/Bogota' });
        
        cron.schedule('0 * * * *', () => {
            console.log('⏰ [CRON] Ejecutando SITREP Horario...');
            this.sendScheduledSitrep();
        }, { timezone: 'America/Bogota' });
        
        cron.schedule('0 0 * * *', () => {
            this.sendDailySummary();
        }, { timezone: 'America/Bogota' });
        
        cron.schedule('0 23 * * *', async () => {
            if (isInQuantumSleepHours()) {
                console.log('🔮 [ALERT ORCHESTRATOR] Enviando Quantum Sleep Summary (23:00)...');
                await sendToSubscribers('quantum_sleep_summary');
            }
        }, { timezone: 'America/Bogota' });
        
        cron.schedule('0 6 * * *', async () => {
            console.log('🔮 [ALERT ORCHESTRATOR] Enviando Quantum Sleep Summary (06:00)...');
            await sendToSubscribers('quantum_sleep_summary');
        }, { timezone: 'America/Bogota' });
        
        setTimeout(() => {
            console.log('📨 [ALERT ORCHESTRATOR] Generando primer SITREP...');
            this.sendScheduledSitrep();
        }, 5000);
        
        console.log('⏱️ [ALERT ORCHESTRATOR] V185.0 ETHERAI SENTINEL ACTIVADO');
        console.log('   • Análisis silencioso: cada 5 minutos');
        console.log('   • SITREP horario: cada hora en punto');
        console.log('   • Chop Shield: automático en CHOP ZONE');
        console.log('   • PreCog Crash Alert: en tiempo real');
        console.log('   • Quantum Sleep Summary: 23:00 y 06:00');
        console.log('   • Trade Alerts: tiempo real (via eventos)');
    }
}

const alertOrchestrator = new AlertOrchestrator();

export default alertOrchestrator;
