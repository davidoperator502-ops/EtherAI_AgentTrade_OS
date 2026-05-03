module.exports = {
  apps: [
    // ═══════════════════════════════════════════════════════════════════
    // CORE INFRASTRUCTURE
    // ═══════════════════════════════════════════════════════════════════
    {
      name: 'EtherAI-Backend',
      script: './server.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '2G',
      max_restarts: 10,
      min_uptime: '30s',
      listen_timeout: 10000,
      autorestart: true,
      exp_backoff_restart_delay: 1000,
      env: { 
        NODE_ENV: 'production', 
        PORT: 3001,
        SUPABASE_URL: 'https://agagjyeedkacydgyctwf.supabase.co',
        SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFnYWdqeWVlZGthY3lkZ3ljdHdmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQ3OTc0OTEsImV4cCI6MjA5MDM3MzQ5MX0.rYWau0S7UmGf3KOyuo1wiA684yyBc4PAVKE4oaJW73Y',
        // ═══ DOCTRINA MAESTRA — SINGLE SOURCE OF TRUTH ($50/10x/8 trades/68% confidence) ═══
        POSITION_SIZE_USD: 50,
        MAX_CONCURRENT_TRADES: 8,
        PAPER_MAX_CONCURRENT_TRADES: 8,
        LIVE_MAX_CONCURRENT_TRADES: 8,
        MAX_LEVERAGE: 10,
        LIVE_MAX_LEVERAGE: 10,
        PAPER_MAX_LEVERAGE: 10,
        KELLY_FRACTION: 0.5,
        STOP_LOSS_PCT: 0.015,
        TAKE_PROFIT_PCT: 0.035,
        CONFIDENCE_THRESHOLD: 73,
        TRADE_FEE_TAKER: 0.00055,
        TRADE_FEE_MAKER: 0.0002,
        TRADE_SLIPPAGE: 0.0005,
        SHORT_BIAS: 0.70,
        RISK_PER_TRADE: 0.02,
        VAULT_CAPITAL: 438.00,
        PAPER_MIN_POSITION_SIZE: 50.00,
        LIVE_MIN_POSITION_SIZE: 50.00,
        LIVE_TRADING: 'true',
        LIVE_TRADING_ENABLED: 'true'
      }
    },

    // ═══════════════════════════════════════════════════════════════════
    // ⛽ v10.15 ATR AVG14 BASELINE — Línea base para Kelly + Leverage
    // ═══════════════════════════════════════════════════════════════════
    {
      name: 'EtherAI-ATR-Avg14',
      script: './scripts/omni-v10.15-atr-avg14-backfill.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '300M',
      max_restarts: 10,
      min_uptime: '10s',
      cron_restart: '*/30 * * * *',
      autorestart: false,
      exp_backoff_restart_delay: 5000,
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: '127.0.0.1',
        REDIS_PORT: 6379
      }
    },
    // ═══════════════════════════════════════════════════════════════════
    // ATR BACKFILLER — original v7
    // ═══════════════════════════════════════════════════════════════════
    {
      name: 'EtherAI-ATR-Backfill',
      script: './scripts/omni-v7-atr-backfill.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '300M',
      max_restarts: 10,
      min_uptime: '10s',
      cron_restart: '0 */30 * * * *',
      autorestart: false,
      exp_backoff_restart_delay: 5000,
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: '127.0.0.1',
        REDIS_PORT: 6379
      }
    },

    // ═══════════════════════════════════════════════════════════════════
    // FORESIGHT WF — Smart Money Concepts Pipeline (Phase 2)
    // Order Flow → Snapshot → Judge → Evolution (auto-healing loop)
    // ═══════════════════════════════════════════════════════════════════
    {
      name: 'WF-OrderFlow',
      script: './scripts/wf-orderflow.cjs',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '300M',
      max_restarts: 10,
      min_uptime: '10s',
      autorestart: true,
      exp_backoff_restart_delay: 5000,
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: '127.0.0.1',
        REDIS_PORT: 6379
      }
    },
    {
      name: 'WF-Snapshot',
      script: './scripts/wf-snapshot.cjs',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '200M',
      cron_restart: '0 * * * *',
      autorestart: false,
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: '127.0.0.1',
        REDIS_PORT: 6379
      }
    },
    {
      name: 'WF-Judge',
      script: './scripts/wf-judge.cjs',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '200M',
      max_restarts: 10,
      min_uptime: '10s',
      autorestart: true,
      exp_backoff_restart_delay: 5000,
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: '127.0.0.1',
        REDIS_PORT: 6379
      }
    },
    {
      name: 'WF-Evolution',
      script: './scripts/wf-evolution.cjs',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '150M',
      cron_restart: '0 */4 * * *',
      autorestart: false,
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: '127.0.0.1',
        REDIS_PORT: 6379
      }
    },

    // ═══════════════════════════════════════════════════════════════════
    // DEAD MAN'S SWITCH — Safety Critical
    // ═══════════════════════════════════════════════════════════════════
    {
      name: 'EtherAI-DeadMansSwitch',
      script: './src/monitoring/deadMansSwitch.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '100M',
      max_restarts: 5,
      min_uptime: '30s',
      cron_restart: '0 */1 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 5000,
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: '127.0.0.1',
        REDIS_PORT: 6379,
        CHECK_INTERVAL_MS: 30000,
        ALERT_THRESHOLD_MS: 120000
      }
    },

    // ═══════════════════════════════════════════════════════════════════
    // 🛡️ OMNI-SHIELD — Guardián Maestro de Auto-Curación
    // Monitorea Redis, Binance API, Oracle freshness cada 5 minutos.
    // Auto-reinicia WF-OrderFlow si detecta datos stale (>15 min).
    // Envía Heartbeat a Telegram cada 4 horas.
    // ═══════════════════════════════════════════════════════════════════
    {
      name: 'WF-HealthShield',
      script: './scripts/wf-health-shield.cjs',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '150M',
      max_restarts: 5,
      min_uptime: '30s',
      autorestart: true,
      exp_backoff_restart_delay: 5000,
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: '127.0.0.1',
        REDIS_PORT: 6379
      }
    },

    // ═══════════════════════════════════════════════════════════════════
    // SERVICIOS AUXILIARES
    // ═══════════════════════════════════════════════════════════════════
    {
      name: 'WF-Health',
      script: './scripts/wf-health.cjs',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '100M',
      cron_restart: '*/15 * * * *',
      autorestart: false,
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: '127.0.0.1',
        REDIS_PORT: 6379
      }
    },
    {
      name: 'WF-Backup',
      script: './scripts/wf-backup.cjs',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '200M',
      cron_restart: '0 3 * * *',
      autorestart: false,
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: '127.0.0.1',
        REDIS_PORT: 6379
      }
    },
    {
      name: 'EtherAI-Dashboard',
      script: '/home/davicho/EtherAI_AgentTrade_OS/frontend/node_modules/.bin/next',
      args: 'start',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/frontend',
      env: { PORT: 3000, NODE_ENV: 'production' }
    },
    {
      name: 'EtherAI-Foresight',
      script: 'npm',
      args: 'run dev',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/foresight-app/etherai-foresight-api',
      env: { PORT: 4000, NODE_ENV: 'development' }
    },
    // ═══════════════════════════════════════════════════════════════
    // 🧠 NEURAL BRIDGE v10.0: Oracle Daemon
    // Polls Oracle Eye Python (Docker :8001) every 5min
    // Writes oracle:features:{symbol} for RiskManager Neural Filter
    // ═══════════════════════════════════════════════════════════════
    {
      name: 'EtherAI-OracleDaemon',
      script: './scripts/oracle-daemon.cjs',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '150M',
      max_restarts: 10,
      min_uptime: '10s',
      autorestart: true,
      exp_backoff_restart_delay: 1000,
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: '127.0.0.1',
        REDIS_PORT: 6379,
        ORACLE_EYE_URL: 'http://127.0.0.1:8001',
        ORACLE_POLL_INTERVAL: 300000,
        SYMBOLS_CRYPTO: 'BTCUSDT,ETHUSDT,SOLUSDT,AVAXUSDT,LINKUSDT,INJUSDT,RNDRUSDT,ARBUSDT,SUIUSDT,APTUSDT'
      }
    },

    // ═══════════════════════════════════════════════════════════════════
    // PANOPTICON — Telemetry API for Web Dashboard
    // Exposes /api/health, /api/redis-state, /api/anomalies, /api/v7/status
    // ═══════════════════════════════════════════════════════════════════
    {
      name: 'EtherAI-Panopticon',
      script: './telemetry-api.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '150M',
      max_restarts: 10,
      min_uptime: '10s',
      autorestart: true,
      exp_backoff_restart_delay: 1000,
      env: {
        NODE_ENV: 'production',
        TELEMETRY_PORT: 3099,
        REDIS_HOST: '127.0.0.1',
        REDIS_PORT: 6379
      }
    },
    {
      name: 'EtherAI-Panopticon-Alerts',
      script: './scripts/panopticon-alerts.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '100M',
      max_restarts: 10,
      min_uptime: '10s',
      autorestart: true,
      exp_back_off_restart_delay: 1000,
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: '127.0.0.1',
        REDIS_PORT: 6379
      }
    }
  ]
};
