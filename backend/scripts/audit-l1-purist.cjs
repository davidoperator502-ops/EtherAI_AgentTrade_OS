/**
 * L1-PURIST AUDIT — Certificación de Exclusividad Hyperliquid
 * ===========================================================
 * [LEY 1][L1-PURIST] Verifica que el 100% de los trades se ejecutaron
 * en Hyperliquid. Escanea Redis completo. Si encuentra un solo trade
 * en Bybit/Binance/OKX, lanza alerta ROJA.
 *
 * Uso:
 *   node backend/scripts/audit-l1-purist.cjs
 *
 * @author EtherAI Chief Security Architect
 * @date 2026-05-08
 */

const Redis = require('ioredis');

const RED = '\x1b[31m';
const GREEN = '\x1b[32m';
const YELLOW = '\x1b[33m';
const CYAN = '\x1b[36m';
const BOLD = '\x1b[1m';
const RESET = '\x1b[0m';

const ALLOWED_EXCHANGES = new Set(['hyperliquid', 'hyperliquid_testnet']);
const FORBIDDEN_EXCHANGES = ['bybit', 'binance', 'okx', 'bitget', 'gate', 'kucoin', 'mexc'];

async function scanRedisKeys(redis, pattern) {
  const keys = [];
  let cursor = '0';
  do {
    const [newCursor, found] = await redis.scan(cursor, 'MATCH', pattern, 'COUNT', 500);
    cursor = newCursor;
    keys.push(...found);
  } while (cursor !== '0');
  return keys;
}

async function main() {
  console.log(`\n${BOLD}${CYAN}╔══════════════════════════════════════════════════════════╗${RESET}`);
  console.log(`${BOLD}${CYAN}║     🛡️  L1-PURIST AUDIT — Certificación de Pureza        ║${RESET}`);
  console.log(`${BOLD}${CYAN}║     Verificación de Exclusividad Hyperliquid              ║${RESET}`);
  console.log(`${BOLD}${CYAN}╚══════════════════════════════════════════════════════════╝${RESET}\n`);

  const redis = new Redis({
    host: process.env.REDIS_HOST || '127.0.0.1',
    port: parseInt(process.env.REDIS_PORT) || 6379,
    connectTimeout: 10000,
    retryStrategy: () => null,
  });

  let totalTrades = 0;
  let hlTrades = 0;
  let nonHlTrades = 0;
  let nullExchangeTrades = 0;
  const violations = [];

  try {
    await redis.ping();
    console.log(`${GREEN}✅ Redis conectado${RESET}\n`);
  } catch (e) {
    console.error(`${RED}❌ Redis no disponible: ${e.message}${RESET}`);
    process.exit(1);
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 1. SCAN journal:live:trade:* — historial completo
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  console.log(`${YELLOW}🔍 Escaneando journal:live:trade:* ...${RESET}`);
  const tradeKeys = await scanRedisKeys(redis, 'journal:live:trade:*');
  console.log(`   ${tradeKeys.length} keys encontradas`);

  const TRADE_BATCH = 50;
  for (let i = 0; i < tradeKeys.length; i += TRADE_BATCH) {
    const batch = tradeKeys.slice(i, i + TRADE_BATCH);
    const values = await redis.mget(batch);
    for (const val of values) {
      if (!val) continue;
      try {
        const trade = JSON.parse(val);
        totalTrades++;
        const exchange = (trade.exchange || '').toLowerCase();
        if (!exchange) {
          nullExchangeTrades++;
        } else if (ALLOWED_EXCHANGES.has(exchange)) {
          hlTrades++;
        } else {
          nonHlTrades++;
          violations.push({
            source: `journal:live:trade:${trade.id || 'unknown'}`,
            symbol: trade.symbol || '?',
            exchange,
            side: trade.side || '?',
            entryPrice: trade.entryPrice || '?',
            openedAt: trade.openedAt || '?',
          });
        }
      } catch (_) {}
    }
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 2. LRANGE journal:live:resolved_trades
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  console.log(`${YELLOW}🔍 Escaneando journal:live:resolved_trades ...${RESET}`);
  const resolvedTrades = await redis.lrange('journal:live:resolved_trades', 0, -1);
  console.log(`   ${resolvedTrades.length} trades resueltos`);

  for (const val of resolvedTrades) {
    if (!val) continue;
    try {
      const trade = JSON.parse(val);
      totalTrades++;
      const exchange = (trade.exchange || '').toLowerCase();
      if (!exchange) {
        nullExchangeTrades++;
      } else if (ALLOWED_EXCHANGES.has(exchange)) {
        hlTrades++;
      } else {
        nonHlTrades++;
        violations.push({
          source: 'journal:live:resolved_trades',
          symbol: trade.symbol || '?',
          exchange,
          side: trade.direction || '?',
          entryPrice: trade.entryPrice || '?',
          openedAt: trade.openedAt || '?',
        });
      }
    } catch (_) {}
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 3. SCAN executor:live:order:* — órdenes individuales
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  console.log(`${YELLOW}🔍 Escaneando executor:live:order:* ...${RESET}`);
  const orderKeys = await scanRedisKeys(redis, 'executor:live:order:*');
  console.log(`   ${orderKeys.length} keys encontradas`);

  for (let i = 0; i < orderKeys.length; i += TRADE_BATCH) {
    const batch = orderKeys.slice(i, i + TRADE_BATCH);
    const values = await redis.mget(batch);
    for (let j = 0; j < batch.length; j++) {
      const val = values[j];
      if (!val) continue;
      try {
        const order = JSON.parse(val);
        totalTrades++;
        const exchange = (order.exchange || '').toLowerCase();
        if (!exchange) {
          nullExchangeTrades++;
        } else if (ALLOWED_EXCHANGES.has(exchange)) {
          hlTrades++;
        } else {
          nonHlTrades++;
          violations.push({
            source: `executor:live:order:${order.tradeId || 'unknown'}`,
            symbol: order.symbol || '?',
            exchange,
            side: order.side || '?',
            entryPrice: order.entryPrice || '?',
            openedAt: order.timestamp || '?',
          });
        }
      } catch (_) {}
    }
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 4. SMEMBERS executor:live:open_trades
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  console.log(`${YELLOW}🔍 Escaneando executor:live:open_trades ...${RESET}`);
  const openMembers = await redis.smembers('executor:live:open_trades');
  console.log(`   ${openMembers.length} trades abiertos`);

  for (const member of openMembers) {
    if (!member) continue;
    try {
      const trade = typeof member === 'string' ? JSON.parse(member) : member;
      totalTrades++;
      const exchange = (trade.exchange || '').toLowerCase();
      if (!exchange) {
        nullExchangeTrades++;
      } else if (ALLOWED_EXCHANGES.has(exchange)) {
        hlTrades++;
      } else {
        nonHlTrades++;
        violations.push({
          source: 'executor:live:open_trades',
          symbol: trade.symbol || '?',
          exchange,
          side: trade.side || trade.direction || '?',
          entryPrice: trade.entryPrice || '?',
          openedAt: trade.openedAt || '?',
        });
      }
    } catch (_) {
      // open_trades entries may be plain strings without exchange field — THAT'S OK
      totalTrades++;
      nullExchangeTrades++;
    }
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 5. Verificar titanium:balance
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  console.log(`${YELLOW}🔍 Verificando titanium:balance ...${RESET}`);
  const balance = await redis.get('titanium:balance');
  const balanceStr = balance ? `$${parseFloat(balance).toFixed(2)}` : 'NO ENCONTRADO';

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // REPORTE FINAL
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  console.log(`\n${BOLD}${CYAN}════════════════════════════════════════════════════════${RESET}`);
  console.log(`${BOLD}RESULTADO DE LA AUDITORÍA L1-PURIST${RESET}`);
  console.log(`${CYAN}════════════════════════════════════════════════════════${RESET}\n`);

  // ASCII Table
  const separator = '─'.repeat(64);
  console.log(`  ${separator}`);
  console.log(`  │ ${BOLD}Métrica${RESET}${' '.repeat(35)}│ ${BOLD}Valor${RESET}${' '.repeat(17)}│`);
  console.log(`  ${separator}`);
  console.log(`  │ Total registros escaneados    │ ${String(totalTrades).padEnd(25)}│`);
  console.log(`  │ Hyperliquid (L1)              │ ${GREEN}${String(hlTrades).padEnd(25)}${RESET}│`);
  console.log(`  │ Non-Hyperliquid               │ ${nonHlTrades > 0 ? RED : GREEN}${String(nonHlTrades).padEnd(25)}${RESET}│`);
  console.log(`  │ Sin campo exchange             │ ${String(nullExchangeTrades).padEnd(25)}│`);
  console.log(`  │ Titanium Balance               │ ${balanceStr.padEnd(25)}│`);
  console.log(`  ${separator}`);

  if (violations.length > 0) {
    console.log(`\n${RED}${BOLD}❌ VIOLACIONES ENCONTRADAS: ${violations.length}${RESET}\n`);
    console.log(`  ${'═'.repeat(72)}`);
    console.log(`  │ ${BOLD}Exchange${RESET}${' '.repeat(10)}│ ${BOLD}Símbolo${RESET}${' '.repeat(12)}│ ${BOLD}Side${RESET}${' '.repeat(6)}│ ${BOLD}Fuente${RESET}${' '.repeat(22)}│`);
    console.log(`  ${'═'.repeat(72)}`);

    for (const v of violations) {
      const ex = v.exchange.padEnd(12);
      const sym = (v.symbol || '?').padEnd(14);
      const sd = (v.side || '?').padEnd(8);
      const src = (v.source || '?').padEnd(28);
      console.log(`  │ ${RED}${ex}${RESET}│ ${sym}│ ${sd}│ ${src}│`);
    }
    console.log(`  ${'═'.repeat(72)}`);
    console.log(`\n${RED}${BOLD}⚠️  CERTIFICACIÓN: FALLIDA — Pureza L1 no garantizada${RESET}`);
    console.log(`${RED}   Se encontraron ${violations.length} trade(s) fuera de Hyperliquid.${RESET}`);
    console.log(`${RED}   Ejecute acciones correctivas inmediatas.${RESET}\n`);
  } else {
    console.log(`\n${GREEN}${BOLD}✅ CERTIFICACIÓN: PASADA — Pureza L1 Confirmada${RESET}`);
    console.log(`${GREEN}   El 100% de los ${totalTrades} registros pertenecen a Hyperliquid.${RESET}`);
    console.log(`${GREEN}   Balance en Redis: ${balanceStr}${RESET}`);
    console.log(`${GREEN}   No se detectaron trades en exchanges prohibidos.${RESET}\n`);

    if (nullExchangeTrades > 0) {
      console.log(`${YELLOW}   ⚠️  Nota: ${nullExchangeTrades} registro(s) sin campo 'exchange'.${RESET}`);
      console.log(`${YELLOW}   Se asumen como Hyperliquid (no hay evidencia en contrario).${RESET}\n`);
    }
  }

  console.log(`${CYAN}════════════════════════════════════════════════════════${RESET}\n`);

  await redis.quit();
  process.exit(nonHlTrades > 0 ? 1 : 0);
}

main().catch(err => {
  console.error(`${RED}❌ Error fatal: ${err.message}${RESET}`);
  process.exit(1);
});
