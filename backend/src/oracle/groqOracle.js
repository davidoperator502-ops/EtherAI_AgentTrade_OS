// ═══════════════════════════════════════════════════════════════════════════
// 🧠 GROQ ORACLE — Sentido Araña JIT v13.0 (PROTOCOLO OMEGA)
// ═══════════════════════════════════════════════════════════════════════════
// [LEY 5] References immutable laws. [LEY 6] Mitigates data bleed & ghost trades.
// Queries Groq (llama-3.3-70b-versatile) to VETO suicidal trades in real-time.
// FAIL-SAFE: If Groq is unreachable, returns PASS (never blocks a good trade).
// ═══════════════════════════════════════════════════════════════════════════

import Groq from 'groq-sdk';
import Redis from 'ioredis';

const r = new Redis({ host: '127.0.0.1', port: 6379, lazyConnect: true, maxRetriesPerRequest: 3 });
r.on('error', (err) => { if (!err.message.includes('ECONNREFUSED')) console.error('[GROQ-ORACLE] Redis error:', err.message); });

let _groq = null;
function getGroq() {
  if (!_groq) {
    const key = process.env.GROQ_API_KEY || '';
    _groq = key ? new Groq({ apiKey: key }) : null;
    if (_groq) console.log('[GROQ-ORACLE] Cliente initialized with API key');
  }
  return _groq;
}

let oracleStats = { queries: 0, passes: 0, vetoes: 0, errors: 0 };

export async function ask(symbol, direction, price, regime) {
  const enabled = await r.get('oracle:groq:enabled');
  if (enabled === 'false') return { decision: 'PASS', reason: 'oracle disabled' };

  const groq = getGroq();
  if (!groq) {
    console.warn('[GROQ-ORACLE] API KEY faltante → fallback PASS');
    return { decision: 'PASS', reason: 'no api key' };
  }

  oracleStats.queries++;

  const directionLabel = (direction || 'buy').toUpperCase();

  const prompt = `Actúa como Risk Manager Cuantitativo. BTC ~$97k (regimen: ${regime || 'unknown'}). Señal: ${directionLabel} ${symbol} @ ${price || 'market'}. Revisa tu conocimiento macro actual: ¿hay airdrop, hack, SEC, evento o situación macro que haga esta operación un suicidio? Responde ÚNICAMENTE con: PASS o VETO: [5 palabras máximo]`;

  try {
    const completion = await groq.chat.completions.create({
      model: 'llama-3.3-70b-versatile',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.0,
      max_tokens: 60
    });

    const answer = completion.choices[0].message.content.trim();
    const decision = answer.startsWith('VETO') ? 'VETO' : 'PASS';
    const reason = answer.includes(':') ? answer.split(':').slice(1).join(':').trim() : '';

    oracleStats[decision === 'VETO' ? 'vetoes' : 'passes']++;

    if (decision === 'VETO') {
      await r.hset('selflearning:q_table', `oracle_veto:${symbol}`, '-2.5');
      await r.incr('metrics:oracle_veto_count');
      console.log(`\u{1F6AB} [GROQ-ORACLE] Sentido Araña Veto: ${answer} | ${symbol} ${directionLabel}`);
    } else {
      console.log(`\u2705 [GROQ-ORACLE] PASS: ${symbol} ${directionLabel} | regime: ${regime}`);
    }

    return { decision, reason };
  } catch (e) {
    oracleStats.errors++;
    console.error('[GROQ-ORACLE] Error → fallback PASS', e.message);
    return { decision: 'PASS', reason: 'groq fallback' };
  }
}

export function getOracleStats() {
  return { ...oracleStats, vetoRate: oracleStats.queries > 0 ? (oracleStats.vetoes / oracleStats.queries * 100).toFixed(1) + '%' : '0%' };
}