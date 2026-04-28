#!/usr/bin/env bun
import Redis from 'ioredis';
import { EventEmitter } from 'events';

const CHANNELS = {
  SIGNAL_DETECTED: 'SIGNAL_DETECTED',
  HOT_TARGETS: 'HOT_TARGETS',
  ANALYSIS_COMPLETE: 'ANALYSIS_COMPLETE',
  RISK_DECISION: 'RISK_DECISION',
  ORDER_EXECUTED: 'ORDER_EXECUTED',
  KILL_SWITCH: 'KILL_SWITCH'
};

const STATES = {
  IDLE: 'IDLE',
  SCOUTING: 'SCOUTING',
  ANALYZING: 'ANALYZING',
  RISK_CHECK: 'RISK_CHECK',
  EXECUTING: 'EXECUTING',
  COMPLETE: 'COMPLETE'
};

class SimpleOrchestrator extends EventEmitter {
  constructor() {
    super();
    this.state = STATES.IDLE;
    this.redis = null;
    this.tradeCount = 0;
  }

  async start() {
    console.log('🚀 Inicializando SimpleOrchestrator...');
    
    this.redis = new Redis({
      host: '127.0.0.1',
      port: 6379,
      lazyConnect: true,
      maxRetriesPerRequest: 3
    });

    this.redis.on('error', (err) => {
      if (err.message.includes('EPIPE') || err.code === 'EPIPE') {
        console.log('⚠️ [SAFE] Redis EPIPE error atrapado (simpleOrchestrator):', err.message);
      } else {
        console.error('[SimpleOrchestrator] Redis error:', err.message);
      }
    });
    this.redis.on('end', () => {
      console.log('⚠️ [SAFE] Redis conexión cerrada (simpleOrchestrator). ioredis reintentará automáticamente');
    });

    try {
      await this.redis.connect();
      console.log('✅ Redis conectado');
    } catch (e) {
      console.log('⚠️ Redis ya conectado, continuando...');
    }

    await this.subscribeToChannels();
    this.startHeartbeat();
    
    console.log('✅ SimpleOrchestrator INICIADO');
    console.log('📡 Escuchando:', Object.values(CHANNELS).join(', '));
    console.log('📊 Estado:', this.state);
  }

  async subscribeToChannels() {
    for (const channel of Object.values(CHANNELS)) {
      await this.redis.subscribe(channel);
      console.log('📩 Suscrito a:', channel);
    }

    this.redis.on('message', (channel, message) => this.handleMessage(channel, message));
  }

  async handleMessage(channel, message) {
    console.log(`📨 Mensaje en ${channel}: ${message.substring(0, 60)}...`);
    
    if (channel === 'HOT_TARGETS' || channel === 'SIGNAL_DETECTED') {
      try {
        const data = JSON.parse(message);
        console.log('📊 Procesando señal para:', data.symbol || data.tradeId);
        await this.processSignal(data);
      } catch (e) {
        console.error('❌ Error parseando:', e.message);
      }
    }
  }

  async processSignal(data) {
    if (this.state !== STATES.IDLE) {
      console.log('⚠️ Sistema ocupado');
      return;
    }

    this.tradeCount++;
    const tradeId = data.tradeId || `trade-${Date.now()}`;
    
    this.state = STATES.SCOUTING;
    console.log(`🔄 Estado: ${this.state} - Signal: ${data.symbol}`);

    // Simular análisis
    this.state = STATES.ANALYZING;
    console.log(`🔄 Estado: ${this.state} - Analizando...`);
    
    await new Promise(r => setTimeout(r, 500));
    
    // Chequear signal
    const confirmed = data.hotScore > 60;
    
    if (!confirmed) {
      console.log(`❌ Señal rechazada: score ${data.hotScore} < 60`);
      this.state = STATES.IDLE;
      return;
    }

    // Risk check
    this.state = STATES.RISK_CHECK;
    console.log(`🔄 Estado: ${this.state} - Risk check...`);
    
    await new Promise(r => setTimeout(r, 500));
    
    const approved = Math.random() > 0.3; // Simular 70% aprobación
    
    if (!approved) {
      console.log(`❌ Risk rejected`);
      this.state = STATES.IDLE;
      return;
    }

    // Execute
    this.state = STATES.EXECUTING;
    console.log(`🔄 Estado: ${this.state} - Ejecutando orden...`);
    
    await new Promise(r => setTimeout(r, 500));
    
    this.state = STATES.COMPLETE;
    console.log(`✅ ORDEN EJECUTADA para ${data.symbol} @ ${data.price}`);
    console.log(`📈 Trade #${this.tradeCount} completado`);
    
    this.state = STATES.IDLE;
    console.log(`📊 Estado final: ${this.state}`);
  }

  startHeartbeat() {
    setInterval(() => {
      console.log(`💓 heartbeat - trades: ${this.tradeCount} - estado: ${this.state}`);
    }, 15000);
  }

  async stop() {
    console.log('🛑 Deteniendo...');
    await this.redis?.quit();
    process.exit(0);
  }
}

const orch = new SimpleOrchestrator();

process.on('SIGINT', () => orch.stop());
process.on('SIGTERM', () => orch.stop());

orch.start().catch(e => {
  console.error('Error:', e);
  process.exit(1);
});