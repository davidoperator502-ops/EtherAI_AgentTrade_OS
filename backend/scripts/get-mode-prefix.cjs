/**
 * EtherAI AgentTrade OS v10.0 - Mode Prefix Utility
 * Centralized EXECUTOR_MODE detection for all scripts
 * Usage: const { EXECUTOR_MODE, MODE_PREFIX } = require('./get-mode-prefix.cjs');
 */

const EXECUTOR_MODE = (process.env.EXECUTOR_MODE || 'PAPER').trim().toUpperCase();
const MODE_PREFIX = EXECUTOR_MODE === 'LIVE' ? 'executor:live' : 'executor:paper';

module.exports = { EXECUTOR_MODE, MODE_PREFIX };
