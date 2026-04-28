#!/usr/bin/env bun
import Redis from 'ioredis';
import { EventEmitter } from 'events';

const STATES = {
  IDLE: 'IDLE',
  SCOUTING: 'SCOUTING',
  ANALYZING: 'ANALYZING',
  RISK_CHECK: 'RISK_CHECK',
  EXECUTING: 'EXECUTING',
  REVIEWING: 'REVIEWING',
  COMPLETE: 'COMPLETE',
  ERROR: 'ERROR'
};

const CHANNELS = {
  INPUT: ['HOT_TARGETS', 'SIGNAL_DETECTED'],
  OUTPUT: ['ANALYSIS_COMPLETE', 'RISK_DECISION', 'ORDER_EXECUTED'],
  CONTROL: ['KILL_SWITCH', 'HEALTH_ALERT']
};

class AgentOrchestrator extends EventEmitter {
  constructor() {
    super();
    this.subscriber = null;
    this.publisher = null;
    this.state = STATES.IDLE;
    this.currentSignal = null;
    this.tradeHistory = [];
    this.metrics = { processed: 0, approved: 0, rejected: 0 };
  }

  async start() {
    console.log('🚀 AgentOrchestrator FULL iniciando...');
    
    this.publisher = new Redis({
      host: process.env.REDIS_HOST || '127.0.0.1',
      port: parseInt(process.env.REDIS_PORT) || 6379,
      lazyConnect: true,
      maxRetriesPerRequest: 3
    });

    this.publisher.on('error', (err) => {
      if (err.message.includes('EPIPE') || err.code === 'EPIPE') {
        console.log('⚠️ [SAFE] Redis EPIPE error atrapado (publisher):', err.message);
      } else {
        console.error('[AgentOrchestrator] Publisher error:', err.message);
      }
    });
    this.publisher.on('end', () => {
      console.log('⚠️ [SAFE] Redis publisher cerrado. ioredis reintentará automáticamente');
    });

    this.subscriber = new Redis({
      host: process.env.REDIS_HOST || '127.0.0.1',
      port: parseInt(process.env.REDIS_PORT) || 6379,
      lazyConnect: true,
      maxRetriesPerRequest: 3
    });

    this.subscriber.on('error', (err) => {
      if (err.message.includes('EPIPE') || err.code === 'EPIPE') {
        console.log('⚠️ [SAFE] Redis EPIPE error atrapado (subscriber):', err.message);
      } else {
        console.error('[AgentOrchestrator] Subscriber error:', err.message);
      }
    });
    this.subscriber.on('end', () => {
      console.log('⚠️ [SAFE] Redis subscriber cerrado. ioredis reintentará automáticamente');
    });

    try {
      await this.publisher.connect();
      await this.subscriber.connect();
      console.log('✅ Redis conectado (publisher + subscriber)');
    } catch (e) {
      console.log('⚠️ Redis conexión:', e.message);
    }

    await this.subscribeToChannels();
    this.startHeartbeat();
    
    console.log('✅ AgentOrchestrator FULL INICIADO');
    console.log('📡 Escuchando:', [...CHANNELS.INPUT, ...CHANNELS.OUTPUT].join(', '));
  }

  async subscribeToChannels() {
    const allChannels = [...CHANNELS.INPUT, ...CHANNELS.OUTPUT, ...CHANNELS.CONTROL];
    
    for (const channel of allChannels) {
      await this.subscriber.subscribe(channel);
      console.log('📩 Suscrito a:', channel);
    }

    this.subscriber.on('message', (channel, message) => {
      this.handleMessage(channel, message);
    });
  }

  async handleMessage(channel, message) {
    try {
      const data = JSON.parse(message);
      
      console.log(`📨 [${channel}] → ${data.symbol || data.tradeId || 'N/A'}`);

      if (CHANNELS.INPUT.includes(channel)) {
        await this.processInputSignal(channel, data);
      } else if (channel === 'ANALYSIS_COMPLETE') {
        await this.handleAnalysisComplete(data);
      } else if (channel === 'RISK_DECISION') {
        await this.handleRiskDecision(data);
      } else if (channel === 'ORDER_EXECUTED') {
        await this.handleOrderExecuted(data);
      } else if (channel === 'KILL_SWITCH') {
        await this.handleKillSwitch(data);
      }
    } catch (e) {
      console.error('❌ Error procesando mensaje:', e.message);
    }
  }

  async processInputSignal(channel, signal) {
    if (this.state !== STATES.IDLE) {
      console.log('⚠️ Sistema ocupado, señal en cola');
      return;
    }

    this.currentSignal = signal;
    this.state = STATES.SCOUTING;
    this.metrics.processed++;
    
    console.log(`🔄 ${STATES.SCOUTING} - Signal: ${signal.symbol} (score: ${signal.hotScore || 'N/A'})`);

    await this.publishToChannel('ANALYSIS_COMPLETE', {
      ...signal,
      _from: channel,
      state: STATES.ANALYZING
    });
  }

  async handleAnalysisComplete(data) {
    if (this.state !== STATES.SCOUTING) return;

    this.state = STATES.ANALYZING;
    console.log(`🔄 ${STATES.ANALYZING} - Análisis completado`);

    const approved = data.confirmed !== false && (data.hotScore || 0) > 50;
    
    if (!approved) {
      this.metrics.rejected++;
      console.log(`❌ Análisis rechazado: confidence ${data.confidence || 'bajo'}`);
      this.state = STATES.IDLE;
      return;
    }

    await this.publishToChannel('RISK_DECISION', {
      ...this.currentSignal,
      ...data,
      state: STATES.RISK_CHECK,
      approved: true
    });
  }

  async handleRiskDecision(data) {
    if (this.state !== STATES.ANALYZING) return;

    this.state = STATES.RISK_CHECK;
    
    const approved = data.approved !== false;
    
    if (!approved) {
      this.metrics.rejected++;
      console.log('❌ Risk rechazado');
      this.state = STATES.IDLE;
      return;
    }

    this.metrics.approved++;
    console.log(`✅ Risk aprobado para ${data.symbol}`);

    await this.publishToChannel('ORDER_EXECUTED', {
      ...this.currentSignal,
      ...data,
      state: STATES.EXECUTING
    });
  }

  async handleOrderExecuted(data) {
    if (this.state !== STATES.RISK_CHECK) return;

    this.state = STATES.REVIEWING;
    console.log(`🔄 ${STATES.REVIEWING} - Orden ejecutada`);

    this.tradeHistory.push({
      ...data,
      completedAt: Date.now()
    });

    if (this.tradeHistory.length > 100) {
      this.tradeHistory = this.tradeHistory.slice(-50);
    }

    this.state = STATES.COMPLETE;
    console.log(`✅ TRADE COMPLETADO: ${data.symbol} @ ${data.price || 'N/A'}`);

    this.state = STATES.IDLE;
    console.log(`📊 Métricas: ${this.metrics.processed} procesadas, ${this.metrics.approved} aprobadas`);
  }

  async handleKillSwitch(data) {
    console.log('⛔ KILL SWITCH ACTIVADO');
    this.state = STATES.ERROR;
    process.exit(1);
  }

  async publishToChannel(channel, data) {
    if (this.publisher?.status === 'ready') {
      await this.publisher.publish(channel, JSON.stringify(data));
      console.log(`📤 → [${channel}]`);
    } else {
      console.error(`❌ Publisher no listo, no se pudo enviar a [${channel}]`);
    }
  }

  startHeartbeat() {
    setInterval(async () => {
      if (this.publisher?.status === 'ready') {
        await this.publisher.publish('SYSTEM_HEARTBEAT', JSON.stringify({
          agent: 'orchestrator',
          timestamp: Date.now(),
          state: this.state,
          status: `Estado: ${this.state} | Trades: ${this.metrics.processed}/${this.metrics.approved}`
        }));
      }
      console.log(`💓 heartbeat | Estado: ${this.state} | Trades: ${this.metrics.processed}/${this.metrics.approved}`);
    }, 15000);
  }

  getState() {
    return {
      state: this.state,
      currentSignal: this.currentSignal?.symbol,
      metrics: this.metrics
    };
  }
}

const orchestrator = new AgentOrchestrator();

process.on('SIGINT', async () => {
  console.log('🛑 Cerrando orchestrator...');
  await orchestrator.publisher?.quit();
  await orchestrator.subscriber?.quit();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log('🛑 Cerrando orchestrator...');
  await orchestrator.publisher?.quit();
  await orchestrator.subscriber?.quit();
  process.exit(0);
});

orchestrator.start().catch(e => {
  console.error('Error fatal:', e.message);
  process.exit(1);
});

export default orchestrator;