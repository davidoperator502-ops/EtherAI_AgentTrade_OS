const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://158.180.47.254:3001';

export const API_ENDPOINTS = {
  BASE: API_BASE_URL,
  HEALTH: `${API_BASE_URL}/health`,
  METRICS: `${API_BASE_URL}/metrics`,
  STATUS: `${API_BASE_URL}/api/status`,
  TRADES: `${API_BASE_URL}/api/reports/trades`,
  HOT_SCORES: `${API_BASE_URL}/api/nexus/hot-scores`,
  EXECUTE: `${API_BASE_URL}/api/execute`,
  BACKTEST: `${API_BASE_URL}/api/backtest`,
  OHLCV: (symbol: string, timeframe: string) => `${API_BASE_URL}/api/ohlcv/${symbol}?timeframe=${timeframe}`,
  OMNI_RADAR: `${API_BASE_URL}/api/omni-radar`,
  XAI_FORECAST: `${API_BASE_URL}/api/xai/generate-forecast`,
  ARM_TRAP: `${API_BASE_URL}/api/execute/arm-trap`,
  FLEET_CONFIG: `${API_BASE_URL}/api/admin/fleet/config`,
  FLEET_METRICS: `${API_BASE_URL}/api/admin/fleet/metrics`,
  SYSTEM_STATUS: `${API_BASE_URL}/api/system/status`,
  SYSTEM_HEALTH: `${API_BASE_URL}/api/system/health`,
  // ━━ v7.0 OMNI-VOLATILITY — Endpoints de barreras y sectores ━━
  V7_STATUS: `${API_BASE_URL}/api/v7/status`,
  V7_SECTORS: `${API_BASE_URL}/api/v7/sectors`,
  V7_SECTORS_UPDATE: `${API_BASE_URL}/api/v7/sectors`,
  V7_BARRIER_METRICS: `${API_BASE_URL}/api/v7/barrier-metrics`,
  V7_CORRELATION_MATRIX: `${API_BASE_URL}/api/v7/correlation-matrix`,
};

export default API_BASE_URL;
