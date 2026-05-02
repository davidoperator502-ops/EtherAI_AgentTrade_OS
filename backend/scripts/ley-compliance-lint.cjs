#!/usr/bin/env node
/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ETHERAI LEY COMPLIANCE LINT v1.0
 * ═══════════════════════════════════════════════════════════════════════════
 * Linter estático que verifica cumplimiento de las 7 Leyes Inmutables
 * en el código fuente. Ejecutar como parte de CI/CD o pre-commit hook.
 *
 * USO: node scripts/ley-compliance-lint.js [--verbose]
 *
 * [LEY 5] Todo cambio en código debe referenciar qué Ley Inmutable cumple
 * ═══════════════════════════════════════════════════════════════════════════
 */

const fs = require('fs');
const path = require('path');

const VERBOSE = process.argv.includes('--verbose');

const BACKEND_SRC = path.join(__dirname, '..', 'src');
const BACKEND_SCRIPTS = path.join(__dirname);

const FAIL = '\x1b[31m';
const PASS = '\x1b[32m';
const WARN = '\x1b[33m';
const CYAN = '\x1b[36m';
const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';

const violations = [];
const warnings = [];

function getAllJsFiles(dir, exts = ['.js', '.cjs']) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isFile() && exts.some(e => entry.name.endsWith(e))) {
        results.push(fullPath);
      } else if (entry.isDirectory() && !entry.name.startsWith('.') && entry.name !== 'node_modules') {
        results.push(...getAllJsFiles(fullPath, exts));
      }
    }
  } catch (e) { /* permission error, skip */ }
  return results;
}

function getRelativePath(filePath) {
  return path.relative(path.join(__dirname, '..'), filePath);
}

// ━━ LEY 1: Nunca mezclar PAPER/LIVE ━━
function checkLey1(files) {
  console.log(`\n${BOLD}[LEY 1] Mode Separation — Never mix PAPER/LIVE${RESET}`);

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    const lines = content.split('\n');
    const relPath = getRelativePath(file);

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (line.startsWith('//') || line.startsWith('*') || line.startsWith('/*')) continue;
      const basename = path.basename(file);

      // Skip test/lint scripts that reference executor:paper in their checks
      if (basename.startsWith('test-data-bleed') || basename.startsWith('ley-compliance') ||
          basename.startsWith('detect-ghost')) continue;

      // Check for hardcoded 'executor:paper' or 'executor:live' without mode logic
      if (line.includes("'executor:paper'") || line.includes('"executor:paper"')) {
        const hasModeLogic = line.includes('EXECUTOR_MODE') || line.includes('MODE_PREFIX') ||
          line.includes('const prefix') || line.includes('prefix +') ||
          line.includes('[LEY');
        const isWhitelisted = line.includes('audit:trade_history') ||
          line.includes('executor:paper:open_trades') && line.includes('executor:live:open_trades') ||
          line.includes('executor:paper:capital');
        if (!hasModeLogic && !isWhitelisted) {
          violations.push({
            ley: 'LEY 1', file: relPath, line: i + 1,
            msg: `Hardcoded 'executor:paper': ${line.substring(0, 80)}`
          });
        }
      }

      // Check for Array.concat of live+paper trades (data bleed pattern)
      // allOpenTrades union is OK for anti-duplicate check (LEY 1 allows cross-mode dedup)
      if ((line.includes('.concat') || line.includes('[...')) &&
        line.includes('liveTrades') && line.includes('paperTrades') &&
        !line.includes('Math.max') && !line.includes('[LEY 1]') &&
        !line.includes('allOpenTrades')) {
        violations.push({
          ley: 'LEY 1', file: relPath, line: i + 1,
          msg: `Possible PAPER+LIVE array merge without Math.max: ${line.substring(0, 80)}`
        });
      }
    }
  }

  if (violations.filter(v => v.ley === 'LEY 1').length === 0) {
    console.log(`  ${PASS}✅ No LEY 1 violations detected${RESET}`);
  }
}

// ━━ LEY 2: Nunca enviar N/A a Bybit ━━
function checkLey2(files) {
  console.log(`\n${BOLD}[LEY 2] Never send N/A prices to Bybit${RESET}`);

  const engineFile = path.join(BACKEND_SRC, 'engine', 'multiExchangeEngine.js');
  if (!fs.existsSync(engineFile)) {
    console.log(`  ${WARN}⚠️  multiExchangeEngine.js not found${RESET}`);
    return;
  }

  const content = fs.readFileSync(engineFile, 'utf8');
  let hasNullCheck = false;

  // Check for price validation before order submission
  if (content.includes('isNaN') && content.includes('entryPrice') || content.includes('!stopLoss') || content.includes('stopLoss <= 0')) {
    hasNullCheck = true;
  }

  if (hasNullCheck) {
    console.log(`  ${PASS}✅ Null/NaN price validation found in multiExchangeEngine.js${RESET}`);
  } else {
    warnings.push({ ley: 'LEY 2', msg: 'No explicit null/NaN price validation found in engine — verify manually' });
    console.log(`  ${WARN}⚠️  Verify price validation in multiExchangeEngine.js${RESET}`);
  }
}

// ━━ LEY 3: Nunca .publish() en subscriber ━━
function checkLey3(files) {
  console.log(`\n${BOLD}[LEY 3] Never .publish() on subscriber connection${RESET}`);

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    const lines = content.split('\n');
    const relPath = getRelativePath(file);

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (line.startsWith('//') || line.startsWith('*')) continue;
      const basename = path.basename(file);
      if (basename.startsWith('ley-compliance')) continue;

      // Check if subscriber connection is used for publishing
      if (line.includes('subscriber') && line.includes('.publish(')) {
        if (!line.includes('[LEY 3]')) {
          violations.push({
            ley: 'LEY 3', file: relPath, line: i + 1,
            msg: `Possible .publish() on subscriber: ${line.substring(0, 80)}`
          });
        }
      }
    }
  }

  const ley3Violations = violations.filter(v => v.ley === 'LEY 3');
  if (ley3Violations.length === 0) {
    console.log(`  ${PASS}✅ No LEY 3 violations detected${RESET}`);
  }
}

// ━━ LEY 4: SL/TP must be atomic ━━
function checkLey4(files) {
  console.log(`\n${BOLD}[LEY 4] SL/TP atomic with entry (Trading Stop)${RESET}`);

  const engineFile = path.join(BACKEND_SRC, 'engine', 'multiExchangeEngine.js');
  if (!fs.existsSync(engineFile)) return;

  const content = fs.readFileSync(engineFile, 'utf8');

  const hasTradingStop = content.includes('privatePostV5PositionTradingStop');
  const hasPlaceProtective = content.includes('[LEY 4]');
  const hasBlacklist = content.includes('[LEY 4]');

  if (hasTradingStop) {
    console.log(`  ${PASS}✅ Uses native Bybit V5 Trading Stop API${RESET}`);
  } else {
    violations.push({ ley: 'LEY 4', msg: 'Trading Stop API not found — SL/TP may not be atomic' });
  }

  if (hasPlaceProtective || hasBlacklist) {
    console.log(`  ${PASS}✅ [LEY 4] compliance tags present${RESET}`);
  }
}

// ━━ LEY 5: Code changes must reference LEY ━━
function checkLey5(files) {
  console.log(`\n${BOLD}[LEY 5] All code changes must reference which LEY they comply with${RESET}`);

  const criticalFiles = [
    'agents/analystAgent.js', 'agents/riskManager.js', 'agents/executorAgent.js',
    'engine/riskManager.js', 'engine/executorAgent.js', 'engine/multiExchangeEngine.js'
  ];

  for (const cf of criticalFiles) {
    const fullPath = path.join(BACKEND_SRC, cf);
    if (!fs.existsSync(fullPath)) continue;
    const content = fs.readFileSync(fullPath, 'utf8');
    const tagCount = (content.match(/\[LEY \d+\]/g) || []).length;
    if (tagCount >= 1) {
      console.log(`  ${PASS}✅ ${cf}: ${tagCount} [LEY X] tags${RESET}`);
    } else {
      warnings.push({ ley: 'LEY 5', msg: `${cf}: No [LEY X] tags found` });
      console.log(`  ${WARN}⚠️  ${cf}: No [LEY X] tags${RESET}`);
    }
  }

  // Check scripts for MODE_PREFIX centralization
  const hudFiles = ['wf-classic-hud.cjs', 'wf-quantum-dashboard.cjs'];
  for (const hf of hudFiles) {
    const fullPath = path.join(BACKEND_SCRIPTS, hf);
    if (!fs.existsSync(fullPath)) continue;
    const content = fs.readFileSync(fullPath, 'utf8');
    if (content.includes('get-mode-prefix')) {
      console.log(`  ${PASS}✅ ${hf}: Uses centralized get-mode-prefix.js${RESET}`);
    } else if (content.includes('EXECUTOR_MODE') && content.includes("'executor:paper'")) {
      violations.push({
        ley: 'LEY 5', file: hf,
        msg: 'Uses hardcoded MODE_PREFIX instead of get-mode-prefix.js'
      });
      console.log(`  ${FAIL}❌ ${hf}: Hardcoded MODE_PREFIX instead of centralized module${RESET}`);
    }
  }
}

// ━━ LEY 6: New features must mitigate data bleed and ghost trades ━━
function checkLey6(files) {
  console.log(`\n${BOLD}[LEY 6] New features must include bleed/ghost mitigation${RESET}`);

  // Check that test-data-bleed.js exists
  const testFile = path.join(BACKEND_SCRIPTS, 'test-data-bleed.cjs');
  if (fs.existsSync(testFile)) {
    console.log(`  ${PASS}✅ test-data-bleed.js regression test exists${RESET}`);
  } else {
    warnings.push({ ley: 'LEY 6', msg: 'test-data-bleed.js not found' });
  }

  // Check that ghost detector exists
  const ghostFile = path.join(BACKEND_SCRIPTS, 'detect-ghost-trades.cjs');
  if (fs.existsSync(ghostFile)) {
    console.log(`  ${PASS}✅ detect-ghost-trades.js exists${RESET}`);
  } else {
    warnings.push({ ley: 'LEY 6', msg: 'detect-ghost-trades.js not found' });
  }
}

// ━━ LEY 7: The Codex is sacred ━━
function checkLey7() {
  console.log(`\n${BOLD}[LEY 7] The Codex is sacred — must exist at repo root${RESET}`);

  const codexPath = path.join(__dirname, '..', '..', 'ETHERAI_CODEX.md');
  if (fs.existsSync(codexPath)) {
    const stat = fs.statSync(codexPath);
    const content = fs.readFileSync(codexPath, 'utf8');
    console.log(`  ${PASS}✅ ETHERAI_CODEX.md exists (${(stat.size / 1024).toFixed(1)} KB)${RESET}`);

    const sections = ['LEY 1', 'LEY 4', 'LEY 7', 'Math.max', 'Ghost', 'FASE 4'];
    for (const section of sections) {
      if (content.includes(section)) {
        console.log(`  ${PASS}✅ Contains: ${section}${RESET}`);
      } else {
        warnings.push({ ley: 'LEY 7', msg: `Codex missing section: ${section}` });
        console.log(`  ${WARN}⚠️  Missing section: ${section}${RESET}`);
      }
    }
  } else {
    violations.push({ ley: 'LEY 7', msg: 'ETHERAI_CODEX.md not found at repo root' });
    console.log(`  ${FAIL}❌ ETHERAI_CODEX.md not found${RESET}`);
  }
}

// ━━ MAIN ━━
async function main() {
  console.log(`\n${BOLD}${'═'.repeat(60)}`);
  console.log(`  ETHERAI LEY COMPLIANCE LINT v1.0`);
  console.log(`  Checking 7 Immutable Laws compliance`);
  console.log(`${'═'.repeat(60)}${RESET}\n`);

  const srcFiles = getAllJsFiles(BACKEND_SRC);
  const scriptFiles = getAllJsFiles(BACKEND_SCRIPTS);
  const allFiles = [...srcFiles, ...scriptFiles];

  if (VERBOSE) {
    console.log(`  Scanning ${allFiles.length} files (${srcFiles.length} src, ${scriptFiles.length} scripts)...\n`);
  }

  checkLey1(allFiles);
  checkLey2(allFiles);
  checkLey3(allFiles);
  checkLey4(allFiles);
  checkLey5(allFiles);
  checkLey6(allFiles);
  checkLey7();

  // ━━ SUMMARY ━━
  console.log(`\n${BOLD}${'═'.repeat(60)}`);
  console.log(`  SUMMARY`);
  console.log(`${'═'.repeat(60)}${RESET}\n`);

  if (violations.length > 0) {
    console.log(`${FAIL}${BOLD}❌ VIOLATIONS (${violations.length}):${RESET}`);
    for (const v of violations) {
      console.log(`  ${FAIL}• [${v.ley}] ${v.file || ''}${v.line ? `:${v.line}` : ''} ${v.msg}${RESET}`);
    }
  }

  if (warnings.length > 0) {
    console.log(`\n${WARN}${BOLD}⚠️  WARNINGS (${warnings.length}):${RESET}`);
    for (const w of warnings) {
      console.log(`  ${WARN}• [${w.ley}] ${w.msg}${RESET}`);
    }
  }

  if (violations.length === 0 && warnings.length === 0) {
    console.log(`${PASS}${BOLD}✅ ALL 7 LEY COMPLIANT — No violations, no warnings${RESET}`);
  } else if (violations.length === 0) {
    console.log(`\n${PASS}${BOLD}✅ No violations — ${warnings.length} warning(s) to review${RESET}`);
  }

  console.log('');
  process.exit(violations.length > 0 ? 1 : 0);
}

main();