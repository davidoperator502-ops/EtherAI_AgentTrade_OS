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
        SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFnYWdqeWVlZGthY3lkZ3ljdHdmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQ3OTc0OTEsImV4cCI6MjA5MDM3MzQ5MX0.rYWau0S7UmGf3KOyuo1wiA684yyBc4PAVKE4oaJW73Y'
      }
    },

    // ═══════════════════════════════════════════════════════════════════
    // 13 AGENTES ORIGINALES (La Falange)
    // ═══════════════════════════════════════════════════════════════════
    {
      name: 'EtherAI-Scout',
      script: './src/agents/scoutAgent.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '400M',
      max_restarts: 15,
      min_uptime: '10s',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 1000,
      env: {
        NODE_ENV: 'production',
        REST_POLL_INTERVAL: '60000',
        WS_POLL_INTERVAL: '30000'
      }
    },
    {
      name: 'EtherAI-Analyst',
      script: './src/agents/analystAgent.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '512M',
      max_restarts: 15,
      min_uptime: '10s',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 1000,
      env: { NODE_ENV: 'production' }
    },
    // ═══════════════════════════════════════════════════════════════════
    // MIRROR INTELLIGENCE v7.0 - OMNI-VOLATILITY ASIMÉTRICA
    // Brazo Izquierdo: ASPIRADORA MASIVA — 50 trades PAPER (recolección de datos)
    // Brazo Derecho: FRANCOTIRADOR DE ÉLITE — 15 trades LIVE (ejecución quirúrgica)
    // Posición fija: $100 USD por trade (Munición Perforante)
    // ═══════════════════════════════════════════════════════════════════
    {
      name: 'EtherAI-Executor-PAPER',
      script: './src/agents/executorAgent.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '500M',
      max_restarts: 10,
      min_uptime: '10s',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 1000,
      env: {
        NODE_ENV: 'production',
        EXECUTOR_MODE: 'PAPER',
        REDIS_PREFIX: 'executor:paper',
        VAULT_CAPITAL: 10000,
        MAX_CONCURRENT_TRADES: 50,
        POSITION_SIZE_USD: 100,
        MAX_LEVERAGE: 2,
        LIVE_TRADING_ENABLED: 'false',
        USE_SMC: 'true'
      }
    },
    // NOTE: Phantom LIVE executor removed (was PAPER clone with EXECUTOR_MODE='PAPER')
    // Only the real LIVE executor below is kept
    {
      name: 'EtherAI-Executor-LIVE',
      script: './src/agents/executorAgent.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '200M',
      max_restarts: 10,
      min_uptime: '10s',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 1000,

      env: {
        NODE_ENV: 'production',
        EXECUTOR_MODE: 'LIVE',
        REDIS_PREFIX: 'executor:live',
        VAULT_CAPITAL: 100,
        MAX_CONCURRENT_TRADES: 5,
        POSITION_SIZE_USD: 20,
        MAX_LEVERAGE: 10,
        LIVE_TRADING_ENABLED: 'true',
        LIVE_SHADOW_MODE: 'false',
        USE_SMC: 'true',
        BINANCE_TESTNET_KEY: 'X824jxS0liczC0TUsrrzRart0J9F9wTtZcU3MmJEGuOpcNpl5mDDiVzxnqu0B4bo',
        BINANCE_TESTNET_SECRET: 'jE8ucm7fuJmhFOCvCelki6ybWBJ5EZ3fN2kmUMwrUvc5efe6MZxBHDkXcOA0mikZ'
        // SHADOW MODE: alive via testnet.binance.vision (dinero virtual, libro real)
        // Para fuego REAL: cambiar LIVE_SHADOW_MODE a 'false' y configurar API keys reales
      }
    },
    {
      name: 'EtherAI-Hedging',
      script: './src/agents/hedgingAgent.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '512M',
      max_restarts: 15,
      min_uptime: '10s',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 1000,
      env: { NODE_ENV: 'production' }
    },
    {
      name: 'EtherAI-Institutional',
      script: './src/agents/institutionalCapitalAgent.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '512M',
      max_restarts: 15,
      min_uptime: '10s',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 1000,
      env: { NODE_ENV: 'production' }
    },
    {
      name: 'EtherAI-Operator',
      script: './src/agents/operatorAgent.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '512M',
      max_restarts: 15,
      min_uptime: '10s',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 1000,
      env: { NODE_ENV: 'production' }
    },
    {
      name: 'EtherAI-Optimizer',
      script: './src/agents/optimizerAgent.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '512M',
      max_restarts: 15,
      min_uptime: '10s',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 1000,
      env: { NODE_ENV: 'production' }
    },
    {
      name: 'EtherAI-Predictive',
      script: './src/agents/predictiveIAAgent.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '300M',
      max_restarts: 15,
      min_uptime: '10s',
      cron_restart: '0 */3 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 1000,
      env: {
        NODE_ENV: 'production',
        PREDICTION_INTERVAL_MS: process.env.ML_PREDICTION_INTERVAL || '300000',
        TF_CPP_MIN_LOG_LEVEL: '3'
      }
    },
    {
      name: 'EtherAI-RiskManager',
      script: './src/agents/riskManager.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '256M',
      max_restarts: 15,
      min_uptime: '10s',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 1000,
      env: { NODE_ENV: 'production', RISK_CHECK_INTERVAL: '30000' }
    },
    {
      name: 'EtherAI-SelfLearning',
      script: './src/agents/selfLearningEngine.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '512M',
      max_restarts: 15,
      min_uptime: '10s',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 1000,
      env: { NODE_ENV: 'production' }
    },
    {
      name: 'EtherAI-Sentinel',
      script: './src/agents/sentinelAgent.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '512M',
      max_restarts: 15,
      min_uptime: '10s',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 1000,
      env: { NODE_ENV: 'production' }
    },
    {
      name: 'EtherAI-Capital',
      script: './src/agents/capitalAllocationAgent.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '512M',
      max_restarts: 15,
      min_uptime: '10s',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 1000,
      env: { NODE_ENV: 'production' }
    },

    // ═══════════════════════════════════════════════════════════════════
    // 12 NUEVOS AGENTES DE ÉLITE (La Expansión — Operación Legión)
    // ═══════════════════════════════════════════════════════════════════
    {
      name: 'EtherAI-LiquiditySniper',
      script: './src/agents/liquiditySniper.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '512M',
      max_restarts: 15,
      min_uptime: '10s',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 1000,
      env: { NODE_ENV: 'production' }
    },
    {
      name: 'EtherAI-WhaleTracker',
      script: './src/agents/whaleTracker.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '512M',
      max_restarts: 15,
      min_uptime: '10s',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 1000,
      env: { NODE_ENV: 'production' }
    },
    {
      name: 'EtherAI-SentimentNews',
      script: './src/agents/sentimentNews.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '256M',
      max_restarts: 15,
      min_uptime: '10s',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 1000,
      env: { NODE_ENV: 'production' }
    },
    {
      name: 'EtherAI-SocialPulse',
      script: './src/agents/socialPulse.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '256M',
      max_restarts: 15,
      min_uptime: '10s',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 1000,
      env: { NODE_ENV: 'production' }
    },
    {
      name: 'EtherAI-ArbitrageScanner',
      script: './src/agents/arbitrageScanner.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '256M',
      max_restarts: 15,
      min_uptime: '10s',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 1000,
      env: {
        NODE_ENV: 'production',
        SCAN_INTERVAL: process.env.SCAN_DELAY_MS || '30000'
      }
    },
    {
      name: 'EtherAI-OptionsFlow',
      script: './src/agents/optionsFlow.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '256M',
      max_restarts: 15,
      min_uptime: '10s',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 1000,
      env: { NODE_ENV: 'production', POLL_INTERVAL: '60000' }
    },
    {
      name: 'EtherAI-CorrelationEngine',
      script: './src/agents/correlationEngine.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '512M',
      max_restarts: 15,
      min_uptime: '10s',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 1000,
      env: { NODE_ENV: 'production' }
    },
    {
      name: 'EtherAI-VolatilityHunter',
      script: './src/agents/volatilityHunter.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '256M',
      max_restarts: 15,
      min_uptime: '10s',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 1000,
      env: { NODE_ENV: 'production', SCAN_INTERVAL: '30000' }
    },
    {
      name: 'EtherAI-FlashCrashGuardian',
      script: './src/agents/flashCrashGuardian.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '512M',
      max_restarts: 15,
      min_uptime: '10s',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 1000,
      env: { NODE_ENV: 'production' }
    },
    {
      name: 'EtherAI-PortfolioRebalancer',
      script: './src/agents/portfolioRebalancer.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '512M',
      max_restarts: 15,
      min_uptime: '10s',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 1000,
      env: { NODE_ENV: 'production' }
    },
    {
      name: 'EtherAI-OrderFlowTox',
      script: './src/agents/orderFlowTox.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '512M',
      max_restarts: 15,
      min_uptime: '10s',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 1000,
      env: { NODE_ENV: 'production' }
    },
    {
      name: 'EtherAI-QuantumBacktester',
      script: './src/agents/quantumBacktester.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '512M',
      max_restarts: 15,
      min_uptime: '10s',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 1000,
      env: { NODE_ENV: 'production' }
    },

    // ═══════════════════════════════════════════════════════════════════
    // QUANTUM ORACLE — Panel Predictivo (El Parabrisas)
    // Monitoreo en vivo de operaciones, proyecciones de tiempo, slippage
    // y volatilidad. Se actualiza cada 3 segundos.
    // ═══════════════════════════════════════════════════════════════════
    {
      name: 'EtherAI-Oracle-Dashboard',
      script: './scripts/quantum-oracle-dashboard.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '200M',
      max_restarts: 10,
      min_uptime: '10s',
      autorestart: true,
      exp_backoff_restart_delay: 1000,
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: '127.0.0.1',
        REDIS_PORT: 6379
      }
    },

    // ═══════════════════════════════════════════════════════════════════
    // ⛽ ATR BACKFILLER — Gasolina para el Oráculo (Cada 30 minutos)
    // Descarga ATR(14) de 60 activos desde Binance y escribe en Redis
    // Garantiza que Analyst y RiskManager tengan datos frescos siempre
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
      autorestart: true,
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
      script: 'npm',
      args: 'run dev',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS',
      env: { PORT: 8080 }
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
    }
  ]
};
