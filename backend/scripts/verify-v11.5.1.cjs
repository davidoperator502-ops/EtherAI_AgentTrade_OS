#!/usr/bin/env node
// ═══════════════════════════════════════════════════════════════
// VERIFY v11.5.1 — Post-Deploy Verification Script
// Checks that all new features are properly integrated
// ═══════════════════════════════════════════════════════════════

const fs = require('fs');
const path = require('path');

const BACKEND = path.join(__dirname, '..');
const SRC = path.join(BACKEND, 'src');

let errors = 0;
let warnings = 0;
let passed = 0;

function check(label, condition, level = 'error') {
  if (condition) {
    console.log(`  ✅ ${label}`);
    passed++;
  } else if (level === 'error') {
    console.log(`  ❌ ${label}`);
    errors++;
  } else {
    console.log(`  ⚠️  ${label}`);
    warnings++;
  }
}

function grepInFile(filePath, pattern) {
  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    return content.includes(pattern);
  } catch (e) {
    return false;
  }
}

function grepCountInFile(filePath, pattern) {
  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    const matches = content.match(new RegExp(pattern, 'g'));
    return matches ? matches.length : 0;
  } catch (e) {
    return 0;
  }
}

async function main() {
  console.log('\n' + '═'.repeat(70));
  console.log('  VERIFY v11.5.1 — Francotirador Inteligente + Fee Intelligence');
  console.log('═'.repeat(70) + '\n');

  // ═══ FEE INTELLIGENCE v11.4.0 ═══
  console.log('📦 FEE INTELLIGENCE ENGINE v11.4.0\n');

  check('feeIntelligence.js module exists',
    fs.existsSync(path.join(SRC, 'utils', 'feeIntelligence.js')));

  check('checkFeeViability exported',
    grepInFile(path.join(SRC, 'utils', 'feeIntelligence.js'), 'export async function checkFeeViability'));

  check('predictMakerPreference exported',
    grepInFile(path.join(SRC, 'utils', 'feeIntelligence.js'), 'export async function predictMakerPreference'));

  check('blacklistSymbol uses ZSET (not SET)',
    grepInFile(path.join(SRC, 'utils', 'feeIntelligence.js'), 'zadd'));

  check('[LEY 5][LEY 6] tags in feeIntelligence.js',
    grepInFile(path.join(SRC, 'utils', 'feeIntelligence.js'), '[LEY 5]') &&
    grepInFile(path.join(SRC, 'utils', 'feeIntelligence.js'), '[LEY 6]'));

  // Check riskManagers have fee-viability filter
  const rms = [
    path.join(SRC, 'agents', 'riskManager.js'),
    path.join(SRC, 'engine', 'riskManager.js'),
    path.join(SRC, 'services', 'riskManager.js'),
  ];

  for (const rm of rms) {
    const name = path.basename(path.dirname(rm));
    check(`Fee filter in ${name}/riskManager.js`,
      grepInFile(rm, 'checkFeeViability') && grepInFile(rm, 'FEE-INTEL'));

    check(`[LEY 5][LEY 6] tags in ${name}/riskManager.js`,
      grepInFile(rm, '[LEY 5][LEY 6] FEE INTELLIGENCE'));

    check(`VOL-FLOOR filter in ${name}/riskManager.js`,
      grepInFile(rm, 'VOL-FLOOR') && grepInFile(rm, 'VOLATILITY_TOO_LOW'));
  }

  // Check executors have maker preference
  const execs = [
    path.join(SRC, 'agents', 'executorAgent.js'),
    path.join(SRC, 'engine', 'executorAgent.js'),
  ];

  for (const ex of execs) {
    const name = path.basename(path.dirname(ex));
    check(`Maker preference in ${name}/executorAgent.js`,
      grepInFile(ex, 'predictMakerPreference') && grepInFile(ex, 'placeOrderWithFeeOptimization'));

    check(`[LEY 5][LEY 6] tags in ${name}/executorAgent.js maker section`,
      grepInFile(ex, '[LEY 5][LEY 6] MAKER PREFERENCE'));
  }

  // Check selfLearningEngine has fee evolution
  check('Fee evolution loop in selfLearningEngine.js',
    grepInFile(path.join(SRC, 'agents', 'selfLearningEngine.js'), 'feeEvolutionLoop'));

  check('SelfLearning imports feeIntelligence',
    grepInFile(path.join(SRC, 'agents', 'selfLearningEngine.js'), 'calculateAdaptiveFeeMultiplier'));

  // ═══ v11.5.1 MINIMUM VOLATILITY FLOOR ═══
  console.log('\n📦 v11.5.1 MINIMUM VOLATILITY FLOOR\n');

  for (const rm of rms) {
    const name = path.basename(path.dirname(rm));
    check(`ATR_MIN_VOLATILITY_PCT env var in ${name}/riskManager.js`,
      grepInFile(rm, 'ATR_MIN_VOLATILITY_PCT'));

    check(`VOLATILITY_TOO_LOW rejection in ${name}/riskManager.js`,
      grepInFile(rm, 'VOLATILITY_TOO_LOW'));

    check(`metrics:vol_floor_veto_count metric in ${name}/riskManager.js`,
      grepInFile(rm, 'vol_floor_veto_count'));
  }

  // ═══ CONFIGURABLE CORRELATION THRESHOLDS ═══
  console.log('\n📦 CONFIGURABLE CORRELATION THRESHOLDS\n');

  check('CORRELATION_PEER_LIMIT configurable in analystAgent.js',
    grepInFile(path.join(SRC, 'agents', 'analystAgent.js'), "parseInt(process.env.CORRELATION_PEER_LIMIT)"));

  check('CORRELATION_TSUNAMI_THRESHOLD configurable in analystAgent.js',
    grepInFile(path.join(SRC, 'agents', 'analystAgent.js'), "parseFloat(process.env.CORRELATION_TSUNAMI_THRESHOLD)"));

  check('SECTOR_MAX_CONCURRENT configurable in analystAgent.js',
    grepInFile(path.join(SRC, 'agents', 'analystAgent.js'), "parseInt(process.env.SECTOR_MAX_CONCURRENT)"));

  check('MAX_CORRELATION_PAIRS configurable in analystAgent.js',
    grepInFile(path.join(SRC, 'agents', 'analystAgent.js'), "parseInt(process.env.MAX_CORRELATION_PAIRS)"));

  // ═══ ECOSYSTEM CONFIG ═══
  console.log('\n📦 ECOSYSTEM CONFIG ENV VARS\n');

  const eco = fs.readFileSync(path.join(BACKEND, 'ecosystem.config.cjs'), 'utf-8');

  check('ATR_MIN_VOLATILITY_PCT in ecosystem.config.cjs',
    eco.includes('ATR_MIN_VOLATILITY_PCT'));

  check('CORRELATION_PEER_LIMIT in ecosystem.config.cjs',
    eco.includes('CORRELATION_PEER_LIMIT'));

  check('CORRELATION_TSUNAMI_THRESHOLD in ecosystem.config.cjs',
    eco.includes('CORRELATION_TSUNAMI_THRESHOLD'));

  check('SECTOR_MAX_CONCURRENT in ecosystem.config.cjs',
    eco.includes('SECTOR_MAX_CONCURRENT'));

  check('MAKER_LIMIT_TIMEOUT_MS in ecosystem.config.cjs',
    eco.includes('MAKER_LIMIT_TIMEOUT_MS'));

  check('FEE_EVOLUTION_INTERVAL_MS in ecosystem.config.cjs',
    eco.includes('FEE_EVOLUTION_INTERVAL_MS'));

  // ═══ LEY COMPLIANCE ═══
  console.log('\n📦 LEY COMPLIANCE\n');

  check('[LEY 5] tags present across riskManagers',
    grepCountInFile(path.join(SRC, 'agents', 'riskManager.js'), /\[LEY [0-9]+\]/g) >= 5);

  check('[LEY 6] mitigation documented in feeIntelligence.js',
    grepInFile(path.join(SRC, 'utils', 'feeIntelligence.js'), 'LEY 6'));

  check('[LEY 1] MODE_PREFIX usage not broken — feeIntelligence has no hardcoded mode prefix',
    !grepInFile(path.join(SRC, 'utils', 'feeIntelligence.js'), "'executor:") &&
    !grepInFile(path.join(SRC, 'utils', 'feeIntelligence.js'), '"executor:'));

  check('No phantom functions (getCurrentBybitFeeTier, predictBestOrderType, calculateOptimalNeuralWeights)',
    !grepInFile(path.join(SRC, 'utils', 'feeIntelligence.js'), 'getCurrentBybitFeeTier') &&
    !grepInFile(path.join(SRC, 'utils', 'feeIntelligence.js'), 'predictBestOrderType') &&
    !grepInFile(path.join(SRC, 'utils', 'feeIntelligence.js'), 'calculateOptimalNeuralWeights'));

  check('No SADD with TTL (uses ZADD instead)',
    !grepInFile(path.join(SRC, 'utils', 'feeIntelligence.js'), 'redis.sadd'));

  // ═══ REDIS KEY NAMESPACE ═══
  console.log('\n📦 REDIS KEY NAMESPACE\n');

  check('blacklist key uses ZSET (blacklist:dynamic:fee_trap)',
    grepInFile(path.join(SRC, 'utils', 'feeIntelligence.js'), 'blacklist:dynamic:fee_trap'));

  check('selflearning:fee_threshold key defined',
    grepInFile(path.join(SRC, 'utils', 'feeIntelligence.js'), 'selflearning:fee_threshold'));

  check('selflearning:fee_weights key defined',
    grepInFile(path.join(SRC, 'utils', 'feeIntelligence.js'), 'selflearning:fee_weights'));

  check('metrics:vol_floor_veto_count key defined',
    grepInFile(path.join(SRC, 'agents', 'riskManager.js'), 'vol_floor_veto_count'));

  check('metrics:fee_intel_veto_count key defined',
    grepInFile(path.join(SRC, 'agents', 'riskManager.js'), 'fee_intel_veto_count'));

  // ═══ SIMULATION SCRIPT ═══
  console.log('\n📦 SIMULATION & SCRIPTS\n');

  check('Fee simulation script exists',
    fs.existsSync(path.join(BACKEND, 'scripts', 'sim-fee-intelligence.cjs')));

  check('Fee simulation has --live flag',
    grepInFile(path.join(BACKEND, 'scripts', 'sim-fee-intelligence.cjs'), '--live'));

  // ═══ SUMMARY ═══
  console.log('\n' + '═'.repeat(70));
  console.log(`  RESULTS: ${passed} passed / ${errors} failed / ${warnings} warnings`);
  console.log('═'.repeat(70) + '\n');

  if (errors > 0) {
    console.log('❌ VERIFICATION FAILED — Fix errors before deploying.');
    process.exit(1);
  } else if (warnings > 0) {
    console.log('⚠️  VERIFICATION PASSED WITH WARNINGS — Review warnings.');
    process.exit(0);
  } else {
    console.log('✅ ALL CHECKS PASSED — v11.5.1 ready for deployment.');
    process.exit(0);
  }
}

main().catch(err => {
  console.error('Verification error:', err);
  process.exit(1);
});