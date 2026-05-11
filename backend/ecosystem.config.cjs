require('dotenv').config({ path: require('path').resolve(__dirname, '.env') });
module.exports = {
  apps: [
    // ═══════════════════════════════════════════════════════════════════
    // CORE INFRASTRUCTURE
    // ═══════════════════════════════════════════════════════════════════
    {
      name: 'EtherAI-Backend',
      script: './server.js',
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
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
        // ═══ DOCTRINA MAESTRA — v15.4 DUAL-STRIKE (150 USD / 10x max / 4 trades / 45% conf) ═══
        POSITION_SIZE_USD: 150,
        MAX_CONCURRENT_TRADES: 10,
        LIVE_MAX_CONCURRENT_TRADES: 10,
        MAX_LEVERAGE: 10,
        LIVE_MAX_LEVERAGE: 10,

        KELLY_FRACTION: 0.5,
        STOP_LOSS_PCT: 0.015,
        TAKE_PROFIT_PCT: 0.035,
        CONFIDENCE_THRESHOLD: 45,
        ATR_MIN_VOLATILITY_PCT: 0.3,
        CORRELATION_PEER_LIMIT: 2,
        CORRELATION_TSUNAMI_THRESHOLD: 0.65,
        SECTOR_MAX_CONCURRENT: 2,
        TRADE_FEE_TAKER: 0.00055,
        TRADE_FEE_MAKER: 0.0002,
        MAKER_LIMIT_TIMEOUT_MS: 5000,
        FEE_EVOLUTION_INTERVAL_MS: 86400000,
        TRADE_SLIPPAGE: 0.0005,
        RISK_PER_TRADE: 0.02,
        VAULT_CAPITAL: 400.00,
        LIVE_MIN_POSITION_SIZE: 50.00,
        LIVE_TRADING: 'true',
        LIVE_TRADING_ENABLED: 'true'
      }
    },

    // ═══════════════════════════════════════════════════════════════════
    // 13 AGENTES ORIGINALES (La Falange)
    // ═══════════════════════════════════════════════════════════════════
    {
      name: 'EtherAI-Scout',
      script: './src/agents/scoutAgent.js',
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '400M',
      max_restarts: 15,
      min_uptime: '10s',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 1000,
      env: {
        NODE_ENV: 'production',
        REST_POLL_INTERVAL: '60000',
        WS_POLL_INTERVAL: '30000',
        SYMBOLS_CRYPTO: 'BTCUSDT,ETHUSDT,SOLUSDT,BNBUSDT,XRPUSDT,ADAUSDT,DOGEUSDT,AVAXUSDT,LINKUSDT,DOTUSDT,POLUSDT,ARBUSDT,OPUSDT,INJUSDT,RENDERUSDT,NEARUSDT,ATOMUSDT,SUIUSDT,APTUSDT,PEPEUSDT,WIFUSDT,SHIBUSDT,BONKUSDT,FLOKIUSDT,FETUSDT,AKTUSDT,TAOUSDT,WLDUSDT,ARUSDT,SEIUSDT,TIAUSDT,GALAUSDT,DYDXUSDT,JUPUSDT',
        MAX_LEVERAGE: 10,
        RISK_PER_TRADE: 0.02,
        VAULT_CAPITAL: 400.00,
        KELLY_FRACTION: 0.5,
        STRICT_SHORT_ONLY: process.env.STRICT_SHORT_ONLY || 'false'
      }
    },
    {
      name: 'EtherAI-Analyst',
      script: './src/agents/analystAgent.js',
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '512M',
      max_restarts: 15,
      min_uptime: '10s',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 1000,
       env: { NODE_ENV: 'production', MAX_CONCURRENT_TRADES: 10, RISK_PER_TRADE: 0.02, VAULT_CAPITAL: 400.00, STRICT_SHORT_ONLY: process.env.STRICT_SHORT_ONLY || 'false' }
    },
    // ═══════════════════════════════════════════════════════════════════
    // LIVE EXECUTOR — Bybit Muscle (usa --env-file=.env.local para API keys)
    // ═══════════════════════════════════════════════════════════════════
    {
       name: 'EtherAI-Executor-LIVE',
       script: './src/engine/executorAgent.js',
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
      node_args: '--env-file=.env.local',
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
         VAULT_CAPITAL: 400,
          RISK_PER_TRADE: 0.02,
          MAX_CONCURRENT_TRADES: 10,
            POSITION_SIZE_USD: 150,

            LIVE_MAX_CONCURRENT_TRADES: 10,
          MAX_LEVERAGE: 10,
          LIVE_MAX_LEVERAGE: 10,

          KELLY_FRACTION: 0.5,
          STOP_LOSS_PCT: 0.015,
          TAKE_PROFIT_PCT: 0.035,
CONFIDENCE_THRESHOLD: 45,
           ATR_MIN_VOLATILITY_PCT: 0.3,
           CORRELATION_PEER_LIMIT: 2,
           CORRELATION_TSUNAMI_THRESHOLD: 0.65,
           SECTOR_MAX_CONCURRENT: 2,
           TRADE_FEE_TAKER: 0.00055,
           TRADE_FEE_MAKER: 0.0002,
           MAKER_LIMIT_TIMEOUT_MS: 5000,
           FEE_EVOLUTION_INTERVAL_MS: 86400000,
          SHORT_BIAS: 0.70,
          LIVE_TRADING: 'true',
          LIVE_TRADING_ENABLED: 'true',
          LIVE_SHADOW_MODE: 'false',
          USE_SMC: 'true',
          STRICT_SHORT_ONLY: process.env.STRICT_SHORT_ONLY || 'false'
          // API keys loaded from .env.local via --env-file flag
         // BYBIT_API_KEY, BYBIT_API_SECRET, OKX_API_KEY, OKX_API_SECRET, OKX_PASSWORD
       }
    },
    {
      name: 'EtherAI-Hedging',
      script: './src/agents/hedgingAgent.js',
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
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
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '512M',
      max_restarts: 15,
      min_uptime: '10s',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 1000,
      env: { NODE_ENV: 'production', POSITION_SIZE_USD: 150, CONFIDENCE_THRESHOLD: 45, MAX_LEVERAGE: 10 }
    },
    {
      name: 'EtherAI-Operator',
      script: './src/agents/operatorAgent.js',
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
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
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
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
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '300M',
      max_restarts: 15,
      min_uptime: '10s',
      cron_restart: '0 */3 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 1000,
      env: {
        NODE_ENV: 'production',
        PREDICTION_INTERVAL_MS: process.env.ML_PREDICTION_INTERVAL || '300000',
        TF_CPP_MIN_LOG_LEVEL: '3',
        POSITION_SIZE_USD: 150,
        CONFIDENCE_THRESHOLD: 45,
        MAX_LEVERAGE: 10
      }
    },
    {
      name: 'EtherAI-RiskManager',
      script: './src/engine/riskManager.js',
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '256M',
      max_restarts: 15,
      min_uptime: '10s',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_back_off_restart_delay: 1000,
       env: { NODE_ENV: 'production', EXECUTOR_MODE: 'LIVE', RISK_CHECK_INTERVAL: '30000', RISK_MANAGER_MAIN: 'true', MAX_CONCURRENT_TRADES: 10, POSITION_SIZE_USD: 150, MAX_LEVERAGE: 10, LIVE_MAX_LEVERAGE: 10, KELLY_FRACTION: 0.5, STOP_LOSS_PCT: 0.015, TAKE_PROFIT_PCT: 0.035, CONFIDENCE_THRESHOLD: 45, ATR_MIN_VOLATILITY_PCT: 0.3, CORRELATION_PEER_LIMIT: 2, CORRELATION_TSUNAMI_THRESHOLD: 0.65, SECTOR_MAX_CONCURRENT: 2, TRADE_FEE_TAKER: 0.00055, TRADE_FEE_MAKER: 0.0002, MAKER_LIMIT_TIMEOUT_MS: 5000, FEE_EVOLUTION_INTERVAL_MS: 86400000, TRADE_SLIPPAGE: 0.0005, SHORT_BIAS: 0.70, VAULT_CAPITAL: 400.00, RISK_PER_TRADE: 0.02 }
    },
    {
      name: 'EtherAI-SelfLearning',
      script: './src/agents/selfLearningEngine.js',
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '512M',
      max_restarts: 15,
      min_uptime: '10s',
      // cron_restart: '0 */4 * * *',  // DISABLED: Lean Combat — no auto-restart heavy modules
      autorestart: true,
      exp_backoff_restart_delay: 1000,
      env: { NODE_ENV: 'production', POSITION_SIZE_USD: 150, RISK_PER_TRADE: 0.02, VAULT_CAPITAL: 400.00 }
    },
    {
      name: 'EtherAI-Sentinel',
      script: './src/agents/sentinelAgent.js',
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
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
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '512M',
      max_restarts: 15,
      min_uptime: '10s',
      cron_restart: '0 */4 * * *',
      autorestart: true,
      exp_backoff_restart_delay: 1000,
       env: { NODE_ENV: 'production', POSITION_SIZE_USD: 150, LIVE_MAX_CONCURRENT_TRADES: 10, RISK_PER_TRADE: 0.02, VAULT_CAPITAL: 400.00 }
    },

    // ═══════════════════════════════════════════════════════════════════
    // 12 NUEVOS AGENTES DE ÉLITE (La Expansión — Operación Legión)
    // ═══════════════════════════════════════════════════════════════════
    {
      name: 'EtherAI-LiquiditySniper',
      script: './src/agents/liquiditySniper.js',
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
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
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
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
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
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
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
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
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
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
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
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
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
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
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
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
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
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
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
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
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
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
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '512M',
      max_restarts: 15,
      min_uptime: '10s',
      // cron_restart: '0 */4 * * *',  // DISABLED: Lean Combat — no auto-restart heavy modules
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
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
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
      script: './scripts/omni-v10.15-atr-avg14-history.js',
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '300M',
      max_restarts: 10,
      min_uptime: '10s',
      autorestart: false,
      cron_restart: '0 */4 * * *',
      exp_backoff_restart_delay: 5000,
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: '127.0.0.1',
        REDIS_PORT: 6379
      }
    },

    // ═══════════════════════════════════════════════════════════════════
    // ⛽ v10.15 ATR AVG14 BASELINE — Línea base para Kelly + Leverage
    // Calcula ATR(14) en velas de 1h y la persiste como atr:avg14:{symbol}
    // Sin esto, atrFactor=1.0 siempre y el Kelly no ajusta por volatilidad
    // ═══════════════════════════════════════════════════════════════════
    {
      name: 'EtherAI-ATR-Avg14',
      script: './scripts/omni-v10.15-atr-avg14-backfill.js',
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '300M',
      max_restarts: 10,
      min_uptime: '10s',
      autorestart: false,
      cron_restart: '0 */1 * * *',
      exp_backoff_restart_delay: 5000,
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: '127.0.0.1',
        REDIS_PORT: 6379
      }
    },
    // ══════════════════════════════════════════════════════════════════
    // v10.16 MACRO EMA200 DAEMON — Cerebro Macro BTC
    // Calcula EMA(200) de 250 velas 1h de Binance Futures cada 1h
    // Inyecta macro:btc_ema200 en Redis para Scout + Analyst
    // ══════════════════════════════════════════════════════════════════
    {
      name: 'EtherAI-Macro-EMA200',
      script: './scripts/omni-v10.16-macro-ema200.js',
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '200M',
      max_restarts: 10,
      min_uptime: '10s',
      autorestart: false,
      cron_restart: '0 * * * *',
      exp_backoff_restart_delay: 5000,
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: '127.0.0.1',
        REDIS_PORT: 6379
      }
    },

    // ══════════════════════════════════════════════════════════════════
    // v10.16 MACRO DOMINANCE DAEMON — Cerebro Macro BTC Dominance
    // Calcula la dominancia de BTC desde CoinGecko cada 4h
    // Inyecta macro:btc_dominance en Redis para Analyst
    // ══════════════════════════════════════════════════════════════════
    {
      name: 'EtherAI-Macro-Dominance',
      script: './scripts/omni-v10.16-macro-dominance.js',
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '150M',
      max_restarts: 10,
      min_uptime: '10s',
      autorestart: false,
      cron_restart: '0 */4 * * *',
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
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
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
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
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
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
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
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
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
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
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
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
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
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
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
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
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
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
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
        SYMBOLS_CRYPTO: 'BTCUSDT,ETHUSDT,SOLUSDT,AVAXUSDT,LINKUSDT,INJUSDT,RENDERUSDT,ARBUSDT,SUIUSDT,APTUSDT'
      }
    },

    // ═══════════════════════════════════════════════════════════════════
    // PANOPTICON — Telemetry API for Web Dashboard
    // Exposes /api/health, /api/redis-state, /api/anomalies, /api/v7/status
    // ═══════════════════════════════════════════════════════════════════
    {
      name: 'EtherAI-Panopticon',
      script: './telemetry-api.js',
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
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
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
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
    },

    // ═══════════════════════════════════════════════════════════════════
    // v13.0 OMEGA — Watchdog & Oracle Infrastructure
    // ═══════════════════════════════════════════════════════════════════
    {
      name: 'EtherAI-Watchdog',
      script: './src/watchdog/doctrine-enforcer.cjs',
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '100M',
      max_restarts: 10,
      min_uptime: '10s',
      autorestart: true,
      exp_backoff_restart_delay: 5000,
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: '127.0.0.1',
        REDIS_PORT: 6379,
        MAX_CONCURRENT_TRADES: 10,
        FORCE_LEVERAGE_MINIMUM: 3,
      }
    },

    // ═══════════════════════════════════════════════════════════════════
    // SMART LIVEFIRE DAEMON — Oráculo Táctico Autónomo (v1.0)
    // ═══════════════════════════════════════════════════════════════════
    {
      name: 'EtherAI-SmartLiveFire',
      script: './scripts/smart-live-fire-daemon.cjs',
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '100M',
      max_restarts: 10,
      min_uptime: '10s',
      autorestart: true,
      exp_backoff_restart_delay: 5000,
      env: {
        NODE_ENV: 'production',
        LIVEFIRE_INTERVAL_MS: 300000,
        LIVEFIRE_COOLDOWN_MS: 300000,
        LIVEFIRE_MIN_HOTSCORE: 40,
        LIVEFIRE_MAX_TRADES: 4,
        LIVEFIRE_NOTIONAL_USD: 25,
      }
    },

    // ═══════════════════════════════════════════════════════════════════
    // OMEGA SYNC GUARD — Drift Auto-Heal (LIVE only)
    // [LEY 5][LEY 6] Sync Hyperliquid ↔ livefire:pending_trades ↔ executor:live:*
    // ═══════════════════════════════════════════════════════════════════
    {
      name: 'EtherAI-OmegaSyncGuard',
      script: './scripts/omega-sync-guard.cjs',
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
      max_memory_restart: '120M',
      max_restarts: 10,
      min_uptime: '10s',
      autorestart: true,
      exp_backoff_restart_delay: 5000,
      env: {
        NODE_ENV: 'production',
        OMEGA_SYNC_GUARD_INTERVAL_MS: 60000,
      }
    },

    // ═══════════════════════════════════════════════════════════════════
    // NEURAL-MATRIX AUDIT — Radiografía programada (cada 6h)
    // [LEY 1] Verifica balance, Q-Table, escudos y PM2
    // ═══════════════════════════════════════════════════════════════════
    {
      name: 'EtherAI-NeuralMatrixAudit',
      script: './scripts/audit-omni-matrix.cjs',
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
      autorestart: false,
      cron_restart: '0 */6 * * *',
      max_memory_restart: '200M',
      env: {
        NODE_ENV: 'production',
      }
    },
    // ═══ FASE Q: Q-Table Backup (diario 4AM) ═══
    {
      name: 'EtherAI-QTable-Backup',
      script: './scripts/fase-q-backup.cjs',
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '100M',
      cron_restart: '0 4 * * *',
      autorestart: false,
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: '127.0.0.1',
        REDIS_PORT: 6379
      }
    },
    // ═══ FASE Q: Q-Table Decay (diario 5AM) ═══
    {
      name: 'EtherAI-QTable-Decay',
      script: './scripts/fase-q-decay.cjs',
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '100M',
      cron_restart: '0 5 * * *',
      autorestart: false,
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: '127.0.0.1',
        REDIS_PORT: 6379,
        QTABLE_DECAY_FACTOR: '0.99'
      }
    },
    // ═══ FASE Q: Cross-Symbol Generalization (cada 6h) ═══
    {
      name: 'EtherAI-QTable-CrossGeneralize',
      script: './scripts/fase-q-cross-generalize.cjs',
      cwd: '/home/ubuntu/EtherAI_AgentTrade_OS/backend',
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '100M',
      cron_restart: '0 */6 * * *',
      autorestart: false,
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: '127.0.0.1',
        REDIS_PORT: 6379
      }
    }
   ]
};
