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
      autorestart: true,
      exp_backoff_restart_delay: 100,
      env: { NODE_ENV: 'production', PORT: 3001 }
    },

    // ═══════════════════════════════════════════════════════════════════
    // 13 AGENTES ORIGINALES (La Falange)
    // ═══════════════════════════════════════════════════════════════════
    {
      name: 'EtherAI-Scout',
      script: './src/agents/scoutAgent.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '400M',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 100,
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
      max_memory_restart: '1G',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 100,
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
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 100,
      env: {
        NODE_ENV: 'production',
        EXECUTOR_MODE: 'PAPER',
        REDIS_PREFIX: 'executor:paper',
        VAULT_CAPITAL: 5000,
        MAX_CONCURRENT_TRADES: 50,
        POSITION_SIZE_USD: 100,
        MAX_LEVERAGE: 2,
        LIVE_TRADING_ENABLED: 'false'
      }
    },
    {
      name: 'EtherAI-Executor-LIVE',
      script: './src/agents/executorAgent.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '200M',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 100,
      env: {
        NODE_ENV: 'production',
        EXECUTOR_MODE: 'LIVE',
        REDIS_PREFIX: 'executor:live',
        VAULT_CAPITAL: 1500,
        MAX_CONCURRENT_TRADES: 15,
        POSITION_SIZE_USD: 100,
        MAX_LEVERAGE: 2,
        LIVE_TRADING_ENABLED: 'false'
        // Para activar fuego REAL: cambiar LIVE_TRADING_ENABLED a 'true'
        // Las API Keys se leen desde .env.production en el servidor
        // EXCHANGE_API_KEY o BINANCE_API_KEY (fallback)
      }
    },
    {
      name: 'EtherAI-Hedging',
      script: './src/agents/hedgingAgent.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '1G',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 100,
      env: { NODE_ENV: 'production' }
    },
    {
      name: 'EtherAI-Institutional',
      script: './src/agents/institutionalCapitalAgent.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '1G',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 100,
      env: { NODE_ENV: 'production' }
    },
    {
      name: 'EtherAI-Operator',
      script: './src/agents/operatorAgent.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '1G',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 100,
      env: { NODE_ENV: 'production' }
    },
    {
      name: 'EtherAI-Optimizer',
      script: './src/agents/optimizerAgent.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '1G',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 100,
      env: { NODE_ENV: 'production' }
    },
    {
      name: 'EtherAI-Predictive',
      script: './src/agents/predictiveIAAgent.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '300M',
      cron_restart: '0 */3 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 100,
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
      max_memory_restart: '200M',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 100,
      env: { NODE_ENV: 'production', RISK_CHECK_INTERVAL: '30000' }
    },
    {
      name: 'EtherAI-SelfLearning',
      script: './src/agents/selfLearningEngine.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '1G',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 100,
      env: { NODE_ENV: 'production' }
    },
    {
      name: 'EtherAI-Sentinel',
      script: './src/agents/sentinelAgent.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '1G',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 100,
      env: { NODE_ENV: 'production' }
    },
    {
      name: 'EtherAI-Capital',
      script: './src/agents/capitalAllocationAgent.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '1G',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 100,
      env: { NODE_ENV: 'production' }
    },

    // ═══════════════════════════════════════════════════════════════════
    // 12 NUEVOS AGENTES DE ÉLITE (La Expansión — Operación Legión)
    // ═══════════════════════════════════════════════════════════════════
    {
      name: 'EtherAI-LiquiditySniper',
      script: './src/agents/liquiditySniper.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '1G',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 100,
      env: { NODE_ENV: 'production' }
    },
    {
      name: 'EtherAI-WhaleTracker',
      script: './src/agents/whaleTracker.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '1G',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 100,
      env: { NODE_ENV: 'production' }
    },
    {
      name: 'EtherAI-SentimentNews',
      script: './src/agents/sentimentNews.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '1G',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 100,
      env: { NODE_ENV: 'production' }
    },
    {
      name: 'EtherAI-SocialPulse',
      script: './src/agents/socialPulse.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '1G',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 100,
      env: { NODE_ENV: 'production' }
    },
    {
      name: 'EtherAI-ArbitrageScanner',
      script: './src/agents/arbitrageScanner.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '200M',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 100,
      env: {
        NODE_ENV: 'production',
        SCAN_INTERVAL: process.env.SCAN_DELAY_MS || '30000'
      }
    },
    {
      name: 'EtherAI-OptionsFlow',
      script: './src/agents/optionsFlow.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '250M',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 100,
      env: { NODE_ENV: 'production', POLL_INTERVAL: '60000' }
    },
    {
      name: 'EtherAI-CorrelationEngine',
      script: './src/agents/correlationEngine.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '1G',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 100,
      env: { NODE_ENV: 'production' }
    },
    {
      name: 'EtherAI-VolatilityHunter',
      script: './src/agents/volatilityHunter.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '200M',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 100,
      env: { NODE_ENV: 'production', SCAN_INTERVAL: '30000' }
    },
    {
      name: 'EtherAI-FlashCrashGuardian',
      script: './src/agents/flashCrashGuardian.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '1G',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 100,
      env: { NODE_ENV: 'production' }
    },
    {
      name: 'EtherAI-PortfolioRebalancer',
      script: './src/agents/portfolioRebalancer.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '1G',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 100,
      env: { NODE_ENV: 'production' }
    },
    {
      name: 'EtherAI-OrderFlowTox',
      script: './src/agents/orderFlowTox.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '1G',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 100,
      env: { NODE_ENV: 'production' }
    },
    {
      name: 'EtherAI-QuantumBacktester',
      script: './src/agents/quantumBacktester.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '1G',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 100,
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
      autorestart: true,
      exp_backoff_restart_delay: 100,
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
    // SERVICIOS AUXILIARES
    // ═══════════════════════════════════════════════════════════════════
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
    }
  ]
};
