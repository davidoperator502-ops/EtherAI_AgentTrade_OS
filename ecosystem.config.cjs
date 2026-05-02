module.exports = {
  apps: [
    // ═══════════════════════════════════════════════════════════════════
    // CORE INFRASTRUCTURE
    // ═══════════════════════════════════════════════════════════════════
    {
      name: 'EtherAI-Backend',
      script: './backend/server.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS',
      instances: 1,
      exec_mode: 'fork',
      node_args: '--expose-gc --max-old-space-size=2048',
      max_memory_restart: '1G',
      wait_ready: true,
      listen_timeout: 10000,
      env: {
        NODE_ENV: 'production',
        PORT: 3001,
        REDIS_HOST: '127.0.0.1',
        REDIS_PORT: 6379,
        STREAM_MODE: 'true',
        USE_TESTNET: 'false',
        SUPABASE_URL: process.env.SUPABASE_URL,
        SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
        SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
        EMAIL_SERVICE: 'gmail',
        EMAIL_USER: 'davicho4522@gmail.com',
        EMAIL_APP_PASSWORD: process.env.EMAIL_APP_PASSWORD,
        EMAIL_PASS: process.env.EMAIL_PASS || process.env.EMAIL_APP_PASSWORD,
        COMMANDER_EMAIL: 'davicho4522@gmail.com'
      },
      error_file: '/tmp/etherai-backend-error.log',
      out_file: '/tmp/etherai-backend-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      merge_logs: true,
      autorestart: true,
      watch: false,
      max_restarts: 10,
      min_uptime: '15s',
      restart_delay: 2000,
      exp_backoff_restart_delay: 100
    },

    // ═══════════════════════════════════════════════════════════════════
    // SCOUT — Data Ingestión (WebSocket + REST + ATR→Redis)
    // ═══════════════════════════════════════════════════════════════════
    {
      name: 'EtherAI-Scout',
      script: 'src/agents/scoutAgent.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '500M',
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: '127.0.0.1',
        REDIS_PORT: 6379,
        BINANCE_WS: 'wss://stream.binance.com:9443/ws/!miniTicker@arr',
        BINANCE_FUTURES_WS: 'wss://fstream.binance.com/stream',
        USE_DEPTH_STREAM: 'true',
        NUM_DEPTH_CONNECTIONS: '4'
      },
      error_file: '/tmp/etherai-scout-error.log',
      out_file: '/tmp/etherai-scout-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      merge_logs: true,
      autorestart: true,
      watch: false,
      max_restarts: 15,
      min_uptime: '5s',
      restart_delay: 1000,
      exp_backoff_restart_delay: 100
    },

    // ═══════════════════════════════════════════════════════════════════
    // SIMETRÍA TOTAL v10.15 OMEGA-ALPHA — GEMELOS IDÉNTICOS (PAPER = LIVE Clone)
    // Ambos ejecutores usan exactamente la misma doctrina de riesgo.
    // Kelly dinámico | 8 trades max | 10x dynamic leverage | $438 capital
    // Si LIVE rechaza una señal, PAPER también la rechaza.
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
        VAULT_CAPITAL: 438,
        MAX_CONCURRENT_TRADES: 5,
        POSITION_SIZE_USD: 20,
        MAX_LEVERAGE: 2,
        LIVE_TRADING_ENABLED: 'false',
        USE_SMC: 'true'
      },
      error_file: '/tmp/etherai-executor-paper-error.log',
      out_file: '/tmp/etherai-executor-paper-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      merge_logs: true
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
        VAULT_CAPITAL: 438,
        MAX_CONCURRENT_TRADES: 5,
        POSITION_SIZE_USD: 20,
        MAX_LEVERAGE: 2,
        LIVE_TRADING_ENABLED: 'true',
        LIVE_SHADOW_MODE: 'false',
        USE_SMC: 'true'
      },
      error_file: '/tmp/etherai-executor-live-error.log',
      out_file: '/tmp/etherai-executor-live-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      merge_logs: true
    },

    // ═══════════════════════════════════════════════════════════════════
    // RISK MANAGER — Escudos Dinámicos ATR + DEFCON 1
    // ═══════════════════════════════════════════════════════════════════
    {
      name: 'EtherAI-RiskManager',
      script: 'src/agents/riskManager.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '400M',
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: '127.0.0.1',
        REDIS_PORT: 6379,
        RISK_CHECK_INTERVAL: '3000'
      },
      error_file: '/tmp/etherai-riskmanager-error.log',
      out_file: '/tmp/etherai-riskmanager-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      merge_logs: true,
      autorestart: true,
      watch: false,
      max_restarts: 15,
      min_uptime: '5s',
      restart_delay: 1000,
      exp_backoff_restart_delay: 100
    },

    // ═══════════════════════════════════════════════════════════════════
    // OPERATOR — Klines WebSocket
    // ═══════════════════════════════════════════════════════════════════
    {
      name: 'EtherAI-Operator',
      script: 'src/agents/operatorAgent.js',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/backend',
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '500M',
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: '127.0.0.1',
        REDIS_PORT: 6379,
        MAX_CONCURRENT_WS: 12,
        BINANCE_KLINES_WS: 'wss://stream.binance.com:9443/ws'
      },
      error_file: '/tmp/etherai-operator-error.log',
      out_file: '/tmp/etherai-operator-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      merge_logs: true,
      autorestart: true,
      watch: false,
      max_restarts: 15,
      min_uptime: '5s',
      restart_delay: 1000,
      exp_backoff_restart_delay: 100
    },

    // ═══════════════════════════════════════════════════════════════════
    // FRONTEND SERVICES
    // ═══════════════════════════════════════════════════════════════════
    {
      name: 'EtherAI-Dashboard',
      script: 'npm',
      args: 'run dev',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/frontend',
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '800M',
      env: {
        NODE_ENV: 'production',
        PORT: 8080
      },
      error_file: '/tmp/etherai-dashboard-error.log',
      out_file: '/tmp/etherai-dashboard-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      merge_logs: true,
      autorestart: true,
      watch: false,
      max_restarts: 10,
      min_uptime: '10s',
      restart_delay: 3000,
      exp_backoff_restart_delay: 100
    },
    {
      name: 'EtherAI-Foresight',
      script: 'npx',
      args: 'next dev -p 3005',
      cwd: '/home/davicho/EtherAI_AgentTrade_OS/foresight-app',
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '500M',
      env: {
        NODE_ENV: 'production',
        PORT: 3005,
        NEXT_PORT: 3005
      },
      error_file: '/tmp/etherai-foresight-error.log',
      out_file: '/tmp/etherai-foresight-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      merge_logs: true,
      autorestart: true,
      watch: false,
      max_restarts: 10,
      min_uptime: '10s',
      restart_delay: 3000,
      exp_backoff_restart_delay: 100
    }
  ]
};
