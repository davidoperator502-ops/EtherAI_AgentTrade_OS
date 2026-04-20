import Redis from 'ioredis';
import { EventEmitter } from 'events';
import { updateAgentHeartbeat, agentHeartbeat as promHeartbeat } from '../monitoring/prometheus.js';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;
const DEBUG = process.env.DEBUG_SENTINEL === 'true';

const AGENTS = ['scout', 'analyst', 'risk', 'executor', 'optimizer', 'orchestrator', 'flashCrashGuardian', 'correlationEngine'];

const CHANNELS = {
  OUTPUT: 'HEALTH_ALERT',
  AGENT_COMMAND: 'AGENT_COMMAND',
  SYSTEM_STATUS: 'SYSTEM_STATUS',
  KILL_SWITCH: 'KILL_SWITCH',
  DEFCON_TRIGGER: 'DEFCON_TRIGGER'   // ━━ v7.0: Monitorear alertas DEFCON ━━
};

const STREAMS = {
  HEALTH: 'sentinel:health',
  RECOVERY: 'sentinel:recovery'
};

const STATE_KEYS = {
  AGENT_HEARTBEATS: 'sentinel:agent_heartbeats',
  HEALTH_HISTORY: 'sentinel:health_history',
  KILL_SWITCH: 'sentinel:kill_switch',
  RECOVERY_ACTIONS: 'sentinel:recovery_log'
};

const ALERT_LEVELS = {
  INFO: 'INFO',
  WARNING: 'WARNING',
  CRITICAL: 'CRITICAL',
  EMERGENCY: 'EMERGENCY'
};

const RECOVERY_ACTIONS = {
  RESTART: 'RESTART',
  RECONNECT: 'RECONNECT',
  RESET_CACHE: 'RESET_CACHE',
  FALLBACK_CONSERVATIVE: 'FALLBACK_CONSERVATIVE'
};

const log = (prefix, message, data = null) => {
  const timestamp = new Date().toISOString();
  console.log(`[${timestamp}] [${prefix}] ${message}`, data || '');
};

class SentinelAgent extends EventEmitter {
  constructor(options = {}) {
    super();
    this.options = {
      heartbeatInterval: options.heartbeatInterval || 10000,
      healthCheckInterval: options.healthCheckInterval || 30000,
      maxHeartbeatAge: options.maxHeartbeatAge || 60000,
      maxConsecutiveMisses: options.maxConsecutiveMisses || 3,
      autoRecoveryEnabled: options.autoRecoveryEnabled !== false,
      ...options
    };

    this.redis = null;
    this.publisher = null;

    this.agentHeartbeats = new Map();
    this.healthHistory = [];
    this.recoveryActions = [];
    this.consecutiveMisses = new Map();

    this.killSwitchEngaged = false;
    this.killSwitchReason = null;
    
    this.lastHealthCheck = 0;
    this.healthCheckRunning = false;

    this.isRunning = false;
    this.isInitialized = false;
  }

  async initialize() {
    try {
      log('SENTINEL', 'Inicializando Sentinel Agent...');

      this.redis = new Redis({
        host: REDIS_HOST,
        port: REDIS_PORT,
        maxRetriesPerRequest: 3,
        retryStrategy: (times) => Math.min(times * 200, 2000),
        enableReadyCheck: true,
        lazyConnect: true,
        connectTimeout: 10000
      });

      this.publisher = this.redis.duplicate();

      await Promise.all([
        this.redis.connect(),
        this.publisher.connect()
      ]);

      await this.loadSavedState();
      this.isInitialized = true;

      log('SENTINEL', '✅ Sentinel Agent inicializado');
    } catch (error) {
      log('SENTINEL', '❌ Error:', error.message);
      throw error;
    }
  }

  async loadSavedState() {
    try {
      const killSwitch = await this.redis.get(STATE_KEYS.KILL_SWITCH);
      if (killSwitch) {
        const data = JSON.parse(killSwitch);
        this.killSwitchEngaged = true;
        this.killSwitchReason = data.reason;
        log('SENTINEL', 'Kill switch activo:', data.reason);
      }
    } catch (error) {
      log('SENTINEL', 'Error cargando estado:', error.message);
    }
  }

  async handleHeartbeat(agent, status) {
    const now = Date.now();
    
    this.agentHeartbeats.set(agent, {
      status,
      timestamp: now,
      lastUpdate: now
    });
    
    this.consecutiveMisses.set(agent, 0);
    
    try {
      await this.redis.hset(
        STATE_KEYS.AGENT_HEARTBEATS,
        agent,
        JSON.stringify({ status, timestamp: now })
      );
    } catch (error) {
      log('SENTINEL', 'Error guardando heartbeat:', error.message);
    }

    promHeartbeat.set({ agent }, now / 1000);
    
    this.emit('AGENT_HEARTBEAT', { agent, status, timestamp: now });
  }

  setupHeartbeatMonitor() {
    setInterval(async () => {
      const now = Date.now();
      
      for (const agent of AGENTS) {
        const lastHeartbeat = this.agentHeartbeats.get(agent);
        
        if (!lastHeartbeat) {
          const misses = (this.consecutiveMisses.get(agent) || 0) + 1;
          this.consecutiveMisses.set(agent, misses);
          
          if (misses >= this.options.maxConsecutiveMisses) {
            await this.triggerAlert(
              ALERT_LEVELS.CRITICAL,
              `Agente ${agent} sin heartbeat (${misses * this.options.heartbeatInterval / 1000}s)`,
              { agent, consecutiveMisses: misses }
            );
            
            if (this.options.autoRecoveryEnabled) {
              await this.attemptRecovery(agent);
            }
          }
        } else {
          const age = now - lastHeartbeat.timestamp;
          
          if (age > this.options.maxHeartbeatAge) {
            await this.triggerAlert(
              ALERT_LEVELS.WARNING,
              `Heartbeat stale de ${agent} (${Math.round(age / 1000)}s)`,
              { agent, age }
            );
          }
        }
      }
    }, this.options.heartbeatInterval);
  }

  setupHealthCheck() {
    setInterval(async () => {
      await this.performHealthCheck();
    }, this.options.healthCheckInterval);
  }

  async performHealthCheck() {
    if (this.healthCheckRunning) return;
    this.healthCheckRunning = true;

    try {
      const checks = [];
      
      if (this.redis.status !== 'ready') {
        checks.push({ level: ALERT_LEVELS.CRITICAL, message: 'Redis desconectado' });
      }

      if (this.killSwitchEngaged) {
        checks.push({ level: ALERT_LEVELS.INFO, message: `Kill switch activo: ${this.killSwitchReason}` });
      }

      const critical = checks.filter(c => c.level === ALERT_LEVELS.CRITICAL);
      const warning = checks.filter(c => c.level === ALERT_LEVELS.WARNING);
      
      if (critical.length > 0) {
        await this.triggerAlert(
          ALERT_LEVELS.CRITICAL,
          `${critical.length} checks fallidos: ${critical.map(c => c.message).join(', ')}`,
          { checks: critical }
        );
      } else if (warning.length > 0) {
        await this.triggerAlert(
          ALERT_LEVELS.WARNING,
          `${warning.length} warnings`,
          { checks: warning }
        );
      }

      const healthStatus = {
        timestamp: Date.now(),
        agents: Object.fromEntries(this.agentHeartbeats),
        checks,
        killSwitch: this.killSwitchEngaged
      };

      await this.redis.set(
        STATE_KEYS.HEALTH_HISTORY,
        JSON.stringify(healthStatus)
      );

      this.lastHealthCheck = Date.now();
      this.healthCheckRunning = false;
    } catch (error) {
      log('SENTINEL', 'Error en health check:', error.message);
      this.healthCheckRunning = false;
    }
  }

  async triggerAlert(level, message, data = {}) {
    const alert = {
      level,
      message,
      data,
      timestamp: Date.now()
    };

    this.healthHistory.push(alert);
    
    if (this.healthHistory.length > 100) {
      this.healthHistory = this.healthHistory.slice(-100);
    }

    try {
      await this.redis.xadd(
        STREAMS.HEALTH,
        '*',
        'alert',
        JSON.stringify(alert)
      );
    } catch (error) {
      log('SENTINEL', 'Error guardando alerta:', error.message);
    }

    await this.publish(CHANNELS.OUTPUT, alert);

    log('SENTINEL', `🚨 ${level}: ${message}`);

    this.emit('HEALTH_ALERT', alert);
  }

  async attemptRecovery(agent) {
    if (!this.options.autoRecoveryEnabled) return;

    log('SENTINEL', `🔄 Intentando recuperar agente: ${agent}`);

    const action = {
      agent,
      action: RECOVERY_ACTIONS.RESTART,
      timestamp: Date.now(),
      success: null
    };

    this.recoveryActions.push(action);

    try {
      await this.publish(CHANNELS.AGENT_COMMAND, {
        command: RECOVERY_ACTIONS.RESTART,
        agent,
        timestamp: Date.now()
      });

      action.success = true;

      await this.triggerAlert(
        ALERT_LEVELS.INFO,
        `Recuperación iniciada para ${agent}`,
        { agent, action: RECOVERY_ACTIONS.RESTART }
      );
    } catch (error) {
      action.success = false;
      log('SENTINEL', `Error en recuperación: ${error.message}`);
    }

    await this.logRecovery(action);
  }

  async engageKillSwitch(reason, sourceAgent = null) {
    if (this.killSwitchEngaged) return;

    this.killSwitchEngaged = true;
    this.killSwitchReason = reason;

    const data = {
      reason,
      agent: sourceAgent,
      timestamp: Date.now()
    };

    try {
      await this.redis.set(STATE_KEYS.KILL_SWITCH, JSON.stringify(data));
    } catch (error) {
      log('SENTINEL', 'Error guardando kill switch:', error.message);
    }

    await this.publish(CHANNELS.KILL_SWITCH, {
      ...data,
      engage: true
    });

    log('SENTINEL', `🔴 Kill switch activado: ${reason}`);

    this.emit('KILL_SWITCH', data);
  }

  async disengageKillSwitch() {
    if (!this.killSwitchEngaged) return;

    this.killSwitchEngaged = false;
    this.killSwitchReason = null;

    try {
      await this.redis.del(STATE_KEYS.KILL_SWITCH);
    } catch (error) {
      log('SENTINEL', 'Error removiendo kill switch:', error.message);
    }

    await this.publish(CHANNELS.KILL_SWITCH, {
      engage: false,
      timestamp: Date.now()
    });

    log('SENTINEL', '🟢 Kill switch desactivado');

    this.emit('KILL_SWITCH_DISENGAGED');
  }

  async logRecovery(action) {
    try {
      await this.redis.xadd(
        STREAMS.RECOVERY,
        '*',
        'action',
        JSON.stringify(action)
      );
    } catch (error) {
      log('SENTINEL', 'Error en log recovery:', error.message);
    }
  }

  async publish(channel, data) {
    if (this.publisher?.status === 'ready') {
      await this.publisher.publish(channel, JSON.stringify(data));
    }
  }

  setupSystemHeartbeat() {
    // ━━ v7.0: Suscribirse a DEFCON_TRIGGER y KILL_SWITCH del Guardian ━━
    const defconSub = this.redis.duplicate();
    defconSub.connect().then(() => {
      defconSub.subscribe('DEFCON_TRIGGER', 'KILL_SWITCH');
      defconSub.on('message', async (channel, message) => {
        try {
          const data = JSON.parse(message);
          if (channel === 'DEFCON_TRIGGER') {
            log('SENTINEL', `🚨 [DEFCON MONITOR] Trigger: ${data.source} | Severidad: ${data.severity} | Activos: ${data.crashingAssets}`);
            await this.triggerAlert(ALERT_LEVELS.CRITICAL, `DEFCON 1 activado por ${data.source}: ${data.crashingAssets} activos en crash`, data);
          } else if (channel === 'KILL_SWITCH') {
            if (data.engage) {
              this.killSwitchEngaged = true;
              this.killSwitchReason = data.reason;
              log('SENTINEL', `🔴 [KILL SWITCH MONITOR] Trading pausado: ${data.reason}`);
            } else {
              this.killSwitchEngaged = false;
              this.killSwitchReason = null;
              log('SENTINEL', '🟢 [KILL SWITCH MONITOR] Trading reanudado');
            }
          }
        } catch (e) {
          log('SENTINEL', `Error procesando ${channel}: ${e.message}`);
        }
      });
    }).catch(e => log('SENTINEL', `Error conectando DEFCON subscriber: ${e.message}`));

    setInterval(async () => {
      if (this.publisher?.status === 'ready') {
        // ━━ v7.0: Incluir estado DEFCON y capacidad del sistema ━━
        let systemMetrics = {};
        try {
          const [paperOpen, liveOpen, killSwitch] = await Promise.all([
            this.redis.scard('executor:paper:open_trades'),
            this.redis.scard('executor:live:open_trades'),
            this.redis.get('sentinel:kill_switch')
          ]);
          systemMetrics = {
            paperOpen: paperOpen || 0,
            liveOpen: liveOpen || 0,
            paperMax: 50,
            liveMax: 15,
            killSwitchActive: !!killSwitch,
            defconActive: false // Will be updated by DEFCON_TRIGGER listener
          };
        } catch (_) {}

        await this.publish(CHANNELS.SYSTEM_STATUS, {
          agent: 'sentinel',
          state: this.killSwitchEngaged ? 'KILL_SWITCH' : 'HEALTHY',
          timestamp: Date.now(),
          status: this.killSwitchEngaged 
            ? '🔴 KILL SWITCH ACTIVO — Trading pausado' 
            : `🛡️ Monitoreando ${AGENTS.length} agentes | PAPER:${systemMetrics.paperOpen}/50 | LIVE:${systemMetrics.liveOpen}/15`,
          metrics: systemMetrics
        });
      }
    }, 10000);
  }

  async start() {
    if (this.isRunning) return;

    await this.initialize();
    this.setupHeartbeatMonitor();
    this.setupHealthCheck();
    this.setupSystemHeartbeat();

    this.isRunning = true;
    log('SENTINEL', '🟢 Sentinel Agent iniciado');
  }

  async stop() {
    if (!this.isRunning) return;

    this.isRunning = false;

    await Promise.all([
      this.redis?.quit(),
      this.publisher?.quit()
    ].filter(Boolean));

    this.isInitialized = false;
    log('SENTINEL', '🔴 Sentinel Agent detenido');
  }

  getStatus() {
    return {
      isRunning: this.isRunning,
      isInitialized: this.isInitialized,
      killSwitchEngaged: this.killSwitchEngaged,
      killSwitchReason: this.killSwitchReason,
      agentsMonitored: AGENTS.length,
      agentHeartbeats: Object.fromEntries(this.agentHeartbeats),
      healthHistoryLength: this.healthHistory.length,
      lastHealthCheck: this.lastHealthCheck
    };
  }

  getHealthHistory(limit = 20) {
    return this.healthHistory.slice(-limit);
  }

  getRecoveryActions(limit = 20) {
    return this.recoveryActions.slice(-limit);
  }

  isAgentHealthy(agent) {
    const misses = this.consecutiveMisses.get(agent) || 0;
    return misses < this.options.maxConsecutiveMisses;
  }
}

const sentinel = new SentinelAgent({
  heartbeatInterval: 10000,
  healthCheckInterval: 30000,
  maxHeartbeatAge: 60000,
  maxConsecutiveMisses: 3,
  autoRecoveryEnabled: true
});

// Auto-start when executed directly by PM2
sentinel.start().catch(err => {
  log('SENTINEL', 'Error fatal:', err.message);
  process.exit(1);
});

process.on('SIGINT', async () => {
  await sentinel.stop();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  await sentinel.stop();
  process.exit(0);
});

export default sentinel;
export { SentinelAgent, CHANNELS, ALERT_LEVELS, RECOVERY_ACTIONS, STREAMS, AGENTS };