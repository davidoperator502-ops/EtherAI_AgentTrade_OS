#!/usr/bin/env node
import Redis from 'ioredis';
import axios from 'axios';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT || '6379', 10);
const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID;
const DEADMAN_KEY = 'metrics:deadman:status';
const STREAM_KEY = 'panopticon:stream';
const ALERTS_KEY = 'panopticon:alerts';

const THROTTLE_MS = 60000;

const redis = new Redis({ host: REDIS_HOST, port: REDIS_PORT, lazyConnect: true });
const subscriber = new Redis({ host: REDIS_HOST, port: REDIS_PORT, lazyConnect: true });

let lastAlertTime = {};

async function sendTelegram(message) {
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID || TELEGRAM_BOT_TOKEN === 'your_bot_token_here') return false;
  try {
    await axios.post(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
      chat_id: TELEGRAM_CHAT_ID,
      text: message,
      parse_mode: 'HTML',
      disable_notification: false,
    });
    return true;
  } catch (e) {
    console.error(`[PANOPTICON-ALERTS] Telegram error: ${e.message}`);
    return false;
  }
}

function throttleKey(type, identifier) {
  return `${type}:${identifier}`;
}

function canSend(key) {
  const now = Date.now();
  const last = lastAlertTime[key] || 0;
  return now - last > THROTTLE_MS;
}

function markSent(key) {
  lastAlertTime[key] = Date.now();
}

async function handleCriticalAlert(alert) {
  for (const item of alert.items) {
    const key = throttleKey('CRITICAL', item.type);
    if (!canSend(key)) continue;

    const emoji = item.type === 'CLONE_ARMY' ? '🚨' : item.type === 'KILL_SWITCH' ? '🛑' : item.type === 'OVER_CAPACITY' ? '⚠️' : item.type === 'CORRELATION_TSUNAMI' ? '🌊' : item.type === 'FEE_EVOLUTION' ? '💸' : item.type === 'VOL_FLOOR' ? '📉' : '🔴';
    const msg = `${emoji} <b>PANOPTICON CRITICAL</b>\n\n<b>${item.type}</b>\n${item.message}\n\n<i>${new Date(alert.timestamp).toISOString()}</i>`;
    await sendTelegram(msg);
    markSent(key);
  }
}

async function checkDeadman() {
  try {
    const status = await redis.get(DEADMAN_KEY);
    if (!status || (status !== 'healthy' && status !== 'HEALTHY' && status !== 'OK')) {
      const key = throttleKey('DEADMAN', 'switch');
      if (canSend(key)) {
        await sendTelegram(`💀 <b>DEADMAN SWITCH</b>\n\nStatus: ${status || 'UNKNOWN'}\n<i>${new Date().toISOString()}</i>`);
        markSent(key);
      }
    }
  } catch {}
}

async function checkPanopticonAlive() {
  try {
    const lastStream = await redis.get('panopticon:last_stream_ts');
    if (!lastStream) return;
    const elapsed = Date.now() - parseInt(lastStream);
    if (elapsed > 15000) {
      const key = throttleKey('PANOPTICON', 'stale');
      if (canSend(key)) {
        await sendTelegram(`⏳ <b>PANOPTICON STALE</b>\n\nNo stream data for ${Math.round(elapsed / 1000)}s\n<i>${new Date().toISOString()}</i>`);
        markSent(key);
      }
    }
  } catch {}
}

// [FASE Q] PASO 14: Monitor Q-Table anomalies
async function checkQTable() {
  try {
    const qTableRaw = await redis.hgetall('selflearning:q_table');
    if (!qTableRaw) return;
    const ghostEntries = Object.entries(qTableRaw)
      .filter(([k]) => k.startsWith('ghost:'))
      .map(([k, v]) => ({ symbol: k.replace('ghost:', ''), qValue: parseFloat(v) || 0 }));
    if (ghostEntries.length < 3) return;

    const skipSymbols = ghostEntries.filter(e => e.qValue < -1.0);
    if (skipSymbols.length > 0) {
      const key = throttleKey('QTABLE', 'skip');
      if (canSend(key)) {
        const list = skipSymbols.map(e => `${e.symbol} (${e.qValue.toFixed(2)})`).join(', ');
        await sendTelegram(`🔴 <b>Q-TABLE SKIP MAKER</b>\n\n${skipSymbols.length} símbolos con Q < -1.0 (saltando Maker):\n${list}\n\n<i>${new Date().toISOString()}</i>`);
        markSent(key);
      }
    }

    if (skipSymbols.length > ghostEntries.length * 0.3) {
      const key = throttleKey('QTABLE', 'critical_mass');
      if (canSend(key)) {
        await sendTelegram(`🚨 <b>Q-TABLE CRITICAL MASS</b>\n\n${skipSymbols.length}/${ghostEntries.length} (${(skipSymbols.length / ghostEntries.length * 100).toFixed(0)}%) símbolos en skip. Sistema puede estar perdiendo oportunidades.\n<i>${new Date().toISOString()}</i>`);
        markSent(key);
      }
    }

    const ghostSkipMaker = parseInt(await redis.get('metrics:ghost_q_skip_maker').catch(() => '0')) || 0;
    if (ghostSkipMaker > 100) {
      const key = throttleKey('QTABLE', 'high_skip');
      if (canSend(key)) {
        await sendTelegram(`⚠️ <b>Q-TABLE HIGH SKIP RATE</b>\n\n${ghostSkipMaker} skip-maker events registrados. Revisar condiciones de mercado.\n<i>${new Date().toISOString()}</i>`);
        markSent(key);
      }
    }
  } catch {}
}

async function start() {
  await redis.connect();
  await subscriber.connect();
  console.log('[PANOPTICON-ALERTS] Connected to Redis');

  await subscriber.subscribe(ALERTS_KEY);
  console.log(`[PANOPTICON-ALERTS] Subscribed to ${ALERTS_KEY}`);

  subscriber.on('message', async (channel, message) => {
    if (channel === ALERTS_KEY) {
      try {
        const alert = JSON.parse(message);
        if (alert.severity === 'CRITICAL') {
          await handleCriticalAlert(alert);
        }
      } catch (e) {
        console.error(`[PANOPTICON-ALERTS] Parse error: ${e.message}`);
      }
    }
  });

  await subscriber.subscribe(STREAM_KEY);
  subscriber.on('message', async (channel, message) => {
    if (channel === STREAM_KEY) {
      try {
        const data = JSON.parse(message);
        await redis.set('panopticon:last_stream_ts', String(data.timestamp));
      } catch {}
    }
  });

  setInterval(async () => {
    await checkDeadman();
    await checkPanopticonAlive();
    await checkQTable();
  }, 30000);

  await checkDeadman();
  await checkQTable();
  console.log('[PANOPTICON-ALERTS] Monitoring started (30s deadman check, 60s alert throttle, Q-Table anomaly detection)');
}

start().catch(e => {
  console.error(`[PANOPTICON-ALERTS] Fatal: ${e.message}`);
  process.exit(1);
});

process.on('SIGINT', async () => {
  await redis.quit();
  await subscriber.quit();
  process.exit(0);
});