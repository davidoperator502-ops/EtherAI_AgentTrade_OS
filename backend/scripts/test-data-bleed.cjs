#!/usr/bin/env node
/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ETHERAI DATA BLEED REGRESSION TEST v1.0
 * ═══════════════════════════════════════════════════════════════════════════
 * Verifica que no existan violaciones de LEY 1 (Data Bleed) en el codebase.
 *
 * USO: node scripts/test-data-bleed.js
 *
 * [LEY 6] Mitigación: Test automatizado contra Data Bleed y hardcoded prefixes
 * ═══════════════════════════════════════════════════════════════════════════
 */

const fs = require('fs');
const path = require('path');

const BACKEND_DIR = path.join(__dirname, '..', 'src');
const SCRIPTS_DIR = path.join(__dirname);

const FAIL = '\x1b[31m';
const PASS = '\x1b[32m';
const WARN = '\x1b[33m';
const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';

let totalChecks = 0;
let passed = 0;
let failed = 0;

function check(name, condition, detail) {
  totalChecks++;
  if (condition) {
    passed++;
    console.log(`  ${PASS}✅${RESET} ${name}`);
  } else {
    failed++;
    console.log(`  ${FAIL}❌${RESET} ${name} — ${detail}`);
  }
}

function getAllJsFiles(dir, exts = ['.js', '.cjs']) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isFile() && exts.some(e => entry.name.endsWith(e))) {
      results.push(fullPath);
    } else if (entry.isDirectory() && !entry.name.startsWith('.') && entry.name !== 'node_modules') {
      results.push(...getAllJsFiles(fullPath, exts));
    }
  }
  return results;
}

function getFileContent(filePath) {
  try { return fs.readFileSync(filePath, 'utf8'); }
  catch { return ''; }
}

console.log(`\n${BOLD}═══════════════════════════════════════════════════════════${RESET}`);
console.log(`${BOLD}  ETHERAI DATA BLEED REGRESSION TEST v1.0${RESET}`);
console.log(`${BOLD}  [LEY 6] Mitigación automatizada — LEY 1 Compliance${RESET}`);
console.log(`${BOLD}═══════════════════════════════════════════════════════════${RESET}\n`);

// ━━ CHECK 1: Hardcoded 'executor:paper' in source files ━━
console.log(`${BOLD}[CHECK 1] Hardcoded 'executor:paper' violations (LEY 1)${RESET}`);
const srcFiles = getAllJsFiles(BACKEND_DIR);
let hardCodedViolations = [];

for (const file of srcFiles) {
  const content = getFileContent(file);
  const lines = content.split('\n');
  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) return;
    if (trimmed.includes("'executor:paper'") || trimmed.includes('"executor:paper"')) {
      if (!trimmed.includes('EXECUTOR_MODE') && !trimmed.includes('MODE_PREFIX') &&
          !trimmed.includes('const prefix') && !trimmed.includes('prefix +') &&
          !trimmed.includes('live.*paper') && !trimmed.includes('paper.*live') &&
          !trimmed.includes('audit:trade_history') &&
          !trimmed.includes('[LEY')) {
        hardCodedViolations.push(`${path.relative(process.cwd(), file)}:${idx + 1}: ${trimmed.substring(0, 100)}`);
      }
    }
  });
}
check('No hardcoded executor:paper in src/', hardCodedViolations.length === 0,
  `${hardCodedViolations.length} violations found:\n    ${hardCodedViolations.join('\n    ')}`);

// ━━ CHECK 2: Hardcoded 'executor:paper' in script files ━━
console.log(`\n${BOLD}[CHECK 2] Hardcoded 'executor:paper' in scripts (LEY 1)${RESET}`);
const scriptFiles = getAllJsFiles(SCRIPTS_DIR);
let scriptViolations = [];

for (const file of scriptFiles) {
  const content = getFileContent(file);
  const lines = content.split('\n');
  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) return;
    if (trimmed.includes("'executor:paper'") || trimmed.includes('"executor:paper"')) {
      const basename = path.basename(file);
      if (basename === 'get-mode-prefix.js' || basename === 'get-mode-prefix.cjs') return;
      if (basename === 'omni-v7-redis-init.js') return;
      if (basename === 'global-omni-recovery.cjs') return;
      if (basename === 'omni-v7-healthcheck.js' || basename === 'omni-v7-healthcheck-blitzkrieg.js') return;
      if (basename.startsWith('test-data-bleed')) return;
      if (basename.startsWith('detect-ghost')) return;
      if (basename.startsWith('ley-compliance')) return;
      if (basename === 'wf-propfirm-hud.cjs') return;
      if (!trimmed.includes('EXECUTOR_MODE') && !trimmed.includes('MODE_PREFIX') &&
          !trimmed.includes('const prefix') && !trimmed.includes('prefix +') &&
          !trimmed.includes('live.*paper') && !trimmed.includes('paper.*live') &&
          !trimmed.includes('audit:trade_history') &&
          !trimmed.includes('[LEY')) {
        scriptViolations.push(`${path.relative(process.cwd(), file)}:${idx + 1}: ${trimmed.substring(0, 100)}`);
      }
    }
  });
}
check('No hardcoded executor:paper in scripts/', scriptViolations.length === 0,
  `${scriptViolations.length} violations found:\n    ${scriptViolations.join('\n    ')}`);

// ━━ CHECK 3: get-mode-prefix.js/.cjs exports correct pattern ━━
console.log(`\n${BOLD}[CHECK 3] get-mode-prefix canonical pattern (LEY 1)${RESET}`);
const modePrefixContent = getFileContent(path.join(SCRIPTS_DIR, 'get-mode-prefix.cjs')) || getFileContent(path.join(SCRIPTS_DIR, 'get-mode-prefix.js'));
check('get-mode-prefix exports EXECUTOR_MODE', modePrefixContent.includes('EXECUTOR_MODE'));
check('get-mode-prefix exports MODE_PREFIX', modePrefixContent.includes('MODE_PREFIX'));
check('get-mode-prefix uses .trim().toUpperCase()', modePrefixContent.includes('.trim()') && modePrefixContent.includes('.toUpperCase()'));

// ━━ CHECK 4: Math.max used in analyst sector count (LEY 1) ━━
console.log(`\n${BOLD}[CHECK 4] Math.max in analyst sector barrier (LEY 1)${RESET}`);
const analystContent = getFileContent(path.join(BACKEND_DIR, 'agents', 'analystAgent.js'));
check('analystAgent.js has [LEY 1] comment', analystContent.includes('[LEY 1]'));
check('analystAgent uses Math.max for sector count', analystContent.includes('Math.max'));

// ━━ CHECK 5: LEY X compliance tags in critical files ━━
console.log(`\n${BOLD}[CHECK 5] [LEY X] compliance tags in critical files (LEY 5)${RESET}`);
const criticalFiles = [
  { path: path.join(BACKEND_DIR, 'agents', 'analystAgent.js'), minTags: 2, name: 'analystAgent.js' },
  { path: path.join(BACKEND_DIR, 'agents', 'riskManager.js'), minTags: 1, name: 'agents/riskManager.js' },
  { path: path.join(BACKEND_DIR, 'engine', 'riskManager.js'), minTags: 1, name: 'engine/riskManager.js' },
  { path: path.join(BACKEND_DIR, 'agents', 'executorAgent.js'), minTags: 2, name: 'agents/executorAgent.js' },
  { path: path.join(BACKEND_DIR, 'engine', 'executorAgent.js'), minTags: 2, name: 'engine/executorAgent.js' },
  { path: path.join(BACKEND_DIR, 'engine', 'multiExchangeEngine.js'), minTags: 1, name: 'multiExchangeEngine.js' },
];

for (const cf of criticalFiles) {
  const content = getFileContent(cf.path);
  const tagCount = (content.match(/\[LEY \d+\]/g) || []).length;
  check(`${cf.name} has >= ${cf.minTags} [LEY X] tags`, tagCount >= cf.minTags,
    `found ${tagCount}, expected >= ${cf.minTags}`);
}

// ━━ CHECK 6: Blacklist coverage across 3 layers (LEY 4) ━━
console.log(`\n${BOLD}[CHECK 6] Blacklist coverage across 3 layers (LEY 4)${RESET}`);
const analystBl = getFileContent(path.join(BACKEND_DIR, 'agents', 'analystAgent.js'));
const riskMgrBl = getFileContent(path.join(BACKEND_DIR, 'agents', 'riskManager.js'));
const engineBl = getFileContent(path.join(BACKEND_DIR, 'engine', 'multiExchangeEngine.js'));

check('Analyst has [LEY 4] Blacklist tag', analystBl.includes('[LEY 4]'));
check('RiskManager has [LEY 4] Blacklist tag', riskMgrBl.includes('[LEY 4]'));
check('multiExchangeEngine has [LEY 4] Blacklist tag', engineBl.includes('[LEY 4]'));
check('Analyst blacklist includes PEPE', analystBl.includes('PEPE'));
check('multiExchangeEngine blacklist includes 1000PEPE', engineBl.includes('1000PEPE'));

// ━━ CHECK 7: SREM pattern — no partial JSON removal (LEY 7 Ghost Fix) ━━
console.log(`\n${BOLD}[CHECK 7] No SREM with partial JSON in executor files (Ghost Fix)${RESET}`);
const executorFiles = [
  path.join(BACKEND_DIR, 'agents', 'executorAgent.js'),
  path.join(BACKEND_DIR, 'engine', 'executorAgent.js'),
];

for (const ef of executorFiles) {
  const content = getFileContent(ef);
  const basename = path.basename(path.dirname(ef)) + '/' + path.basename(ef);
  const partialJsonSrem = /srem\([^,]+,\s*JSON\.stringify\(\{[^}]*tradeId[^}]*symbol[^}]*\}\)/;
  check(`${basename}: no SREM with partial JSON`, !partialJsonSrem.test(content),
    'Found SREM with partial JSON objects — ghost trade risk!');
}

// ━━ CHECK 8: ETHERAI_CODEX.md exists ━━
console.log(`\n${BOLD}[CHECK 8] ETHERAI_CODEX.md exists (LEY 7)${RESET}`);
const codexPath = path.join(__dirname, '..', '..', 'ETHERAI_CODEX.md');
check('ETHERAI_CODEX.md exists at repo root', fs.existsSync(codexPath),
  'Run Codex creation first');

if (fs.existsSync(codexPath)) {
  const codexContent = fs.readFileSync(codexPath, 'utf8');
  check('Codex contains LEY 1', codexContent.includes('LEY 1'));
  check('Codex contains LEY 4', codexContent.includes('LEY 4'));
  check('Codex contains LEY 7', codexContent.includes('LEY 7'));
  check('Codex contains Math.max sector fix', codexContent.includes('Math.max'));
  check('Codex contains Ghost Trade post-mortem', codexContent.includes('Ghost Trade') || codexContent.includes('Ghost Trades'));
}

// ━━ SUMMARY ━━
console.log(`\n${BOLD}═══════════════════════════════════════════════════════════${RESET}`);
console.log(`${BOLD}  RESULTS: ${passed} passed / ${failed} failed / ${totalChecks} total${RESET}`);
console.log(`${BOLD}═══════════════════════════════════════════════════════════${RESET}\n`);

if (failed > 0) {
  console.log(`${FAIL}${BOLD}❌ DATA BLEED REGRESSION TEST FAILED${RESET} — ${failed} check(s) need attention.\n`);
  process.exit(1);
} else {
  console.log(`${PASS}${BOLD}✅ ALL CHECKS PASSED${RESET} — LEY 1, 4, 5, 6, 7 compliance verified.\n`);
  process.exit(0);
}