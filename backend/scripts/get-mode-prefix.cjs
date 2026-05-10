// [LEY 1] v14.0 LIVE-ONLY — PAPER mode eliminado permanentemente
// Este archivo es la fuente única de verdad para el modo de ejecución.
// NO importa process.env — siempre retorna LIVE. Cero riesgo de Data Bleed.
const EXECUTOR_MODE = 'LIVE'.trim().toUpperCase();
const MODE_PREFIX = 'executor:live';
module.exports = { EXECUTOR_MODE, MODE_PREFIX };
