/**
 * 🦅 ETHERAI AGENTTRADE OS v7.0 — OMNI-VOLATILITY ASIMÉTRICA
 * AGENTE: Flash Crash Guardian
 * OBJETIVO: Corta-circuitos para caídas extremas — Protección del capital
 * 
 * v7.0 INTEGRACIÓN: Cuando detecta multi-asset crash, emite DEFCON_TRIGGER
 * que el RiskManager escucha para activar su Cola de Liquidación Priorizada.
 * 
 * SIGNAL FLOW:
 *   IN  ← SIGNAL_DETECTED (price feed from Scout)
 *   OUT → KILL_SWITCH, FLASH_CRASH_ALERT, DEFCON_TRIGGER (→ RiskManager)
 */

import Redis from 'ioredis';
import { EventEmitter } from 'events';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;

// ═══════════════════════════════════════════════════════════════════════
// GUARDIAN THRESHOLDS
// ═══════════════════════════════════════════════════════════════════════
const CRASH_THRESHOLD_PERCENT = -9.0;     // Caída >9% = CRASH (cripto-realidad: -5% es ruido, -9% es colapso)
const SEVERE_CRASH_PERCENT = -10.0;       // Caída >10% = KILL SWITCH
const CRASH_WINDOW_MS = 60000;            // Ventana de 60s para detectar crash
const MULTI_ASSET_CRASH_COUNT = 3;        // 3+ activos cayendo = panic
const MULTI_ASSET_THRESHOLD = -3.0;       // Umbral menor para multi-asset
const RECOVERY_COOLDOWN_MS = 300000;      // 5 min cooldown post-crash
const HEALTH_CHECK_INTERVAL = 5000;       // Check every 5s

const CHANNELS = {
  INPUT: 'SIGNAL_DETECTED',
  KILL_SWITCH: 'KILL_SWITCH',
  FLASH_ALERT: 'FLASH_CRASH_ALERT',
  DEFCON_TRIGGER: 'DEFCON_TRIGGER',   // ━━ v7.0: Activa Cola de Liquidación en RiskManager
  HEARTBEAT: 'SYSTEM_HEARTBEAT'
};

const STREAMS = {
  CRASH_LOG: 'guardian:crash_log'
};

const log = (msg, data = null) => {
  const ts = new Date().toISOString();
  console.log(`[${ts}] [FLASH-CRASH-GUARDIAN] ${msg}`, data || '');
};

class FlashCrashGuardian extends EventEmitter {
  constructor() {
    super();
    this.redis = null;
    this.subscriber = null;
    this.publisher = null;
    this.isRunning = false;
    this.isInitialized = false;

    // Price tracking for crash detection
    this.priceSnapshots = new Map();   // symbol → [{price, ts}]
    this.activeAlerts = new Map();     // symbol → {type, ts}
    this.killSwitchEngaged = false;
    this.lastCrashTime = 0;
    this.crashEvents = [];
    this.alertCount = 0;
  }

  async initialize() {
    try {
      log('Inicializando escudos de protección...');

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
      this.subscriber = this.redis.duplicate();

      await Promise.all([
        this.redis.connect(),
        this.publisher.connect(),
        this.subscriber.connect()
      ]);

      // Check if kill switch is already active
      const ksState = await this.redis.get('sentinel:kill_switch');
      if (ksState) {
        this.killSwitchEngaged = true;
        log('⚠️ Kill switch ya estaba activo al iniciar');
      }

      await this.subscribeToChannels();
      this.isInitialized = true;
      log('✅ Escudos de protección activos');
    } catch (error) {
      log('❌ Error inicializando:', error.message);
      throw error;
    }
  }

  async subscribeToChannels() {
    await this.subscriber.subscribe(CHANNELS.INPUT);
    log(`Suscrito a ${CHANNELS.INPUT}`);

    this.subscriber.on('message', async (channel, message) => {
      if (channel === CHANNELS.INPUT) {
        try {
          const signal = JSON.parse(message);
          await this.monitorPrice(signal);
        } catch (err) {
          // Silent — high frequency
        }
      }
    });
  }

  // ═══════════════════════════════════════════════════════════════════════
  // CORE: Price monitoring and crash detection
  // ═══════════════════════════════════════════════════════════════════════
  async monitorPrice(signal) {
    const { symbol, price } = signal;
    if (!symbol || !price) return;

    const p = parseFloat(price);
    const now = Date.now();

    if (!this.priceSnapshots.has(symbol)) {
      this.priceSnapshots.set(symbol, []);
    }

    const snapshots = this.priceSnapshots.get(symbol);
    snapshots.push({ price: p, ts: now });

    // Keep only last 60s of data
    const cutoff = now - CRASH_WINDOW_MS;
    const filtered = snapshots.filter(s => s.ts > cutoff);
    this.priceSnapshots.set(symbol, filtered);

    if (filtered.length < 2) return;

    // Calculate price change over the window
    const oldest = filtered[0];
    const newest = filtered[filtered.length - 1];
    const changePct = ((newest.price - oldest.price) / oldest.price) * 100;

    // ─── SEVERE CRASH → KILL SWITCH ───
    if (changePct <= SEVERE_CRASH_PERCENT) {
      await this.engageKillSwitch(symbol, changePct);
      return;
    }

    // ─── SINGLE-ASSET CRASH ───
    if (changePct <= CRASH_THRESHOLD_PERCENT) {
      await this.triggerCrashAlert(symbol, changePct, 'SINGLE_ASSET_CRASH');
    }

    // ─── MULTI-ASSET CRASH DETECTION ───
    await this.checkMultiAssetCrash(now);
  }

  async checkMultiAssetCrash(now) {
    let crashingAssets = 0;
    const crashList = [];

    for (const [symbol, snapshots] of this.priceSnapshots) {
      if (snapshots.length < 2) continue;

      const oldest = snapshots[0];
      const newest = snapshots[snapshots.length - 1];
      const changePct = ((newest.price - oldest.price) / oldest.price) * 100;

      if (changePct <= MULTI_ASSET_THRESHOLD) {
        crashingAssets++;
        crashList.push({ symbol, changePct: changePct.toFixed(2) });
      }
    }

    if (crashingAssets >= MULTI_ASSET_CRASH_COUNT) {
      await this.triggerCrashAlert(
        crashList.map(c => c.symbol).join(', '),
        0,
        'MULTI_ASSET_PANIC',
        { crashingAssets, assets: crashList }
      );

      // If 5+ assets crashing simultaneously → auto kill switch
      if (crashingAssets >= 5) {
        await this.engageKillSwitch('MULTI_ASSET', -999, crashList);
      }
    }
  }

  async triggerCrashAlert(symbol, changePct, alertType, extra = {}) {
    // Cooldown check
    if (Date.now() - this.lastCrashTime < RECOVERY_COOLDOWN_MS) return;

    // Dedup check
    const existing = this.activeAlerts.get(symbol);
    if (existing && (Date.now() - existing.ts) < 30000) return;

    this.alertCount++;
    this.lastCrashTime = Date.now();
    this.activeAlerts.set(symbol, { type: alertType, ts: Date.now() });

    const alert = {
      alertType,
      symbol,
      changePct: typeof changePct === 'number' ? changePct.toFixed(2) : changePct,
      timestamp: Date.now(),
      source: 'flash-crash-guardian',
      ...extra
    };

    this.crashEvents.push(alert);
    if (this.crashEvents.length > 100) this.crashEvents = this.crashEvents.slice(-100);

    await this.publisher.publish(CHANNELS.FLASH_ALERT, JSON.stringify(alert));
    await this.redis.xadd(STREAMS.CRASH_LOG, '*', 'alert', JSON.stringify(alert));

    // ━━ v7.0: MULTI-ASSET CRASH → Emitir DEFCON_TRIGGER a RiskManager ━━
    if (alertType === 'MULTI_ASSET_PANIC') {
      const defconPayload = {
        trigger: 'FLASH_CRASH_GUARDIAN',
        alertType,
        crashingAssets: extra.crashingAssets || 0,
        assets: extra.assets || [],
        severity: extra.crashingAssets >= 5 ? 'CRITICAL' : 'HIGH',
        timestamp: Date.now(),
        source: 'flash-crash-guardian'
      };
      await this.publisher.publish(CHANNELS.DEFCON_TRIGGER, JSON.stringify(defconPayload));
      log(`🚨 [DEFCON TRIGGER] Emitido a RiskManager | ${extra.crashingAssets || 0} activos en crash`);
    }

    log(`🚨 ${alertType}: ${symbol} | Cambio: ${alert.changePct}%`);
  }

  async engageKillSwitch(symbol, changePct, details = null) {
    if (this.killSwitchEngaged) return;

    this.killSwitchEngaged = true;
    const reason = `Flash crash: ${symbol} cayó ${changePct.toFixed(2)}% en <60s`;

    const killData = {
      reason,
      symbol,
      changePct,
      details,
      agent: 'flash-crash-guardian',
      timestamp: Date.now(),
      engage: true
    };

    // Store kill switch state
    await this.redis.set('sentinel:kill_switch', JSON.stringify(killData));

    // Broadcast to swarm
    await this.publisher.publish(CHANNELS.KILL_SWITCH, JSON.stringify(killData));
    await this.redis.xadd(STREAMS.CRASH_LOG, '*', 'kill_switch', JSON.stringify(killData));

    log(`🔴🔴🔴 KILL SWITCH ACTIVADO: ${reason}`);
    log(`🔴 Toda la operación de trading ha sido pausada`);

    // Auto-disengage after 5 min
    setTimeout(async () => {
      await this.disengageKillSwitch();
    }, RECOVERY_COOLDOWN_MS);
  }

  async disengageKillSwitch() {
    if (!this.killSwitchEngaged) return;

    this.killSwitchEngaged = false;
    await this.redis.del('sentinel:kill_switch');
    await this.publisher.publish(CHANNELS.KILL_SWITCH, JSON.stringify({
      engage: false,
      agent: 'flash-crash-guardian',
      timestamp: Date.now()
    }));

    log('🟢 Kill switch desactivado — Operaciones reanudadas');
  }

  // ═══════════════════════════════════════════════════════════════════════
  // HEARTBEAT & LIFECYCLE
  // ═══════════════════════════════════════════════════════════════════════
  setupHeartbeat() {
    setInterval(async () => {
      if (this.publisher?.status === 'ready') {
        await this.publisher.publish(CHANNELS.HEARTBEAT, JSON.stringify({
          agent: 'flashCrashGuardian',
          state: this.killSwitchEngaged ? 'KILL_SWITCH_ENGAGED' : 'GUARDING',
          timestamp: Date.now(),
          status: this.killSwitchEngaged
            ? '🔴 KILL SWITCH ACTIVO — Trading pausado'
            : `🛡️ Vigilando ${this.priceSnapshots.size} activos | ${this.alertCount} alertas emitidas`,
          metrics: {
            assetsMonitored: this.priceSnapshots.size,
            killSwitchEngaged: this.killSwitchEngaged,
            totalAlerts: this.alertCount,
            crashEvents: this.crashEvents.length,
            activeAlerts: this.activeAlerts.size
          }
        }));
      }
    }, 10000);
  }

  setupHealthCheck() {
    setInterval(() => {
      // Cleanup old snapshots
      const cutoff = Date.now() - CRASH_WINDOW_MS * 2;
      for (const [sym, snaps] of this.priceSnapshots) {
        this.priceSnapshots.set(sym, snaps.filter(s => s.ts > cutoff));
        if (this.priceSnapshots.get(sym).length === 0) {
          this.priceSnapshots.delete(sym);
        }
      }
      // Cleanup old alerts
      const alertCutoff = Date.now() - 120000;
      for (const [sym, alert] of this.activeAlerts) {
        if (alert.ts < alertCutoff) this.activeAlerts.delete(sym);
      }
    }, HEALTH_CHECK_INTERVAL);
  }

  async start() {
    if (this.isRunning) return;
    await this.initialize();
    this.setupHeartbeat();
    this.setupHealthCheck();
    this.isRunning = true;
    log('🟢 Flash Crash Guardian ONLINE — Escudos de protección activos');
  }

  async stop() {
    if (!this.isRunning) return;
    this.isRunning = false;
    await Promise.all([
      this.redis?.quit(),
      this.publisher?.quit(),
      this.subscriber?.quit()
    ].filter(Boolean));
    this.isInitialized = false;
    log('🔴 Flash Crash Guardian OFFLINE');
  }
}

// ═══════════════════════════════════════════════════════════════════════
const guardian = new FlashCrashGuardian();

guardian.start().catch(err => {
  log('❌ Error fatal:', err.message);
  process.exit(1);
});

process.on('SIGINT', async () => { await guardian.stop(); process.exit(0); });
process.on('SIGTERM', async () => { await guardian.stop(); process.exit(0); });

export default guardian;
export { FlashCrashGuardian, CHANNELS };
