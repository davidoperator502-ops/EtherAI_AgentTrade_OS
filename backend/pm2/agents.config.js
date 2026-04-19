module.exports = {
  apps: [
    {
      name: 'orchestrator',
      script: './src/orchestrator/agentOrchestrator.js',
      instances: 1,
      exec_mode: 'fork',
      watch: false,
      ignore_watch: ['node_modules', 'data', 'logs'],
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: process.env.REDIS_HOST || '127.0.0.1',
        REDIS_PORT: process.env.REDIS_PORT || '6379',
        DEBUG_ORCHESTRATOR: process.env.DEBUG_ORCHESTRATOR || 'false'
      },
      error_file: './logs/orchestrator-error.log',
      out_file: './logs/orchestrator-out.log',
      time: true,
      max_memory_restart: '300M',
      autorestart: true,
      max_restarts: 10,
      min_uptime: '10s'
    },
    {
      name: 'scout',
      script: './src/agents/scoutAgent.js',
      instances: 1,
      exec_mode: 'fork',
      watch: false,
      ignore_watch: ['node_modules', 'data', 'logs'],
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: process.env.REDIS_HOST || '127.0.0.1',
        REDIS_PORT: process.env.REDIS_PORT || '6379',
        USE_DEPTH_STREAM: process.env.USE_DEPTH_STREAM || 'true',
        TARGET_SYMBOLS: process.env.TARGET_SYMBOLS || 'BTCUSDT,ETHUSDT,SOLUSDT,AVAXUSDT,LINKUSDT'
      },
      error_file: './logs/scout-error.log',
      out_file: './logs/scout-out.log',
      time: true,
      max_memory_restart: '250M',
      autorestart: true
    },
    {
      name: 'analyst',
      script: './src/agents/analystAgent.js',
      instances: 1,
      exec_mode: 'fork',
      watch: false,
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: process.env.REDIS_HOST || '127.0.0.1',
        REDIS_PORT: process.env.REDIS_PORT || '6379'
      },
      error_file: './logs/analyst-error.log',
      out_file: './logs/analyst-out.log',
      time: true,
      max_memory_restart: '200M',
      autorestart: true
    },
    {
      name: 'risk',
      script: './src/agents/riskAgent.js',
      instances: 1,
      exec_mode: 'fork',
      watch: false,
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: process.env.REDIS_HOST || '127.0.0.1',
        REDIS_PORT: process.env.REDIS_PORT || '6379',
        ATR_PERIOD: process.env.ATR_PERIOD || '14',
        TRAILING_MULTIPLIER: process.env.TRAILING_MULTIPLIER || '1.5',
        MAX_DRAWDOWN: process.env.MAX_DRAWDOWN || '10'
      },
      error_file: './logs/risk-error.log',
      out_file: './logs/risk-out.log',
      time: true,
      max_memory_restart: '200M',
      autorestart: true
    },
    {
      name: 'executor',
      script: './src/agents/executorAgent.js',
      instances: 1,
      exec_mode: 'fork',
      watch: false,
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: process.env.REDIS_HOST || '127.0.0.1',
        REDIS_PORT: process.env.REDIS_PORT || '6379',
        LIVE_TRADING_ENABLED: process.env.LIVE_TRADING_ENABLED || 'false'
      },
      error_file: './logs/executor-error.log',
      out_file: './logs/executor-out.log',
      time: true,
      max_memory_restart: '250M',
      autorestart: true
    },
    {
      name: 'optimizer',
      script: './src/agents/optimizerAgent.js',
      instances: 1,
      exec_mode: 'fork',
      watch: false,
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: process.env.REDIS_HOST || '127.0.0.1',
        REDIS_PORT: process.env.REDIS_PORT || '6379',
        GROK_API_KEY: process.env.GROK_API_KEY || process.env.GROQ_API_KEY || '',
        OPTIMIZATION_INTERVAL: process.env.OPTIMIZATION_INTERVAL || '28800000'
      },
      error_file: './logs/optimizer-error.log',
      out_file: './logs/optimizer-out.log',
      time: true,
      max_memory_restart: '300M',
      autorestart: true
    },
    {
      name: 'sentinel',
      script: './src/agents/sentinelAgent.js',
      instances: 1,
      exec_mode: 'fork',
      watch: false,
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: process.env.REDIS_HOST || '127.0.0.1',
        REDIS_PORT: process.env.REDIS_PORT || '6379',
        DEBUG_SENTINEL: process.env.DEBUG_SENTINEL || 'false'
      },
      error_file: './logs/sentinel-error.log',
      out_file: './logs/sentinel-out.log',
      time: true,
      max_memory_restart: '200M',
      autorestart: true
    },
    {
      name: 'capital',
      script: './src/agents/capitalAllocationAgent.js',
      instances: 1,
      exec_mode: 'fork',
      watch: false,
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: process.env.REDIS_HOST || '127.0.0.1',
        REDIS_PORT: process.env.REDIS_PORT || '6379'
      },
      error_file: './logs/capital-error.log',
      out_file: './logs/capital-out.log',
      time: true,
      max_memory_restart: '200M',
      autorestart: true
    },
    {
      name: 'learning',
      script: './src/agents/selfLearningEngine.js',
      instances: 1,
      exec_mode: 'fork',
      watch: false,
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: process.env.REDIS_HOST || '127.0.0.1',
        REDIS_PORT: process.env.REDIS_PORT || '6379'
      },
      error_file: './logs/learning-error.log',
      out_file: './logs/learning-out.log',
      time: true,
      max_memory_restart: '200M',
      autorestart: true
    },
    {
      name: 'multi-exchange',
      script: './src/engine/multiExchangeEngine.js',
      instances: 1,
      exec_mode: 'fork',
      watch: false,
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: process.env.REDIS_HOST || '127.0.0.1',
        REDIS_PORT: process.env.REDIS_PORT || '6379',
        BINANCE_API_KEY: process.env.BINANCE_API_KEY || '',
        BINANCE_API_SECRET: process.env.BINANCE_API_SECRET || '',
        BYBIT_API_KEY: process.env.BYBIT_API_KEY || '',
        BYBIT_API_SECRET: process.env.BYBIT_API_SECRET || ''
      },
      error_file: './logs/multi-exchange-error.log',
      out_file: './logs/multi-exchange-out.log',
      time: true,
      max_memory_restart: '300M',
      autorestart: true
    },
    {
      name: 'hedge',
      script: './src/agents/hedgingAgent.js',
      instances: 1,
      exec_mode: 'fork',
      watch: false,
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: process.env.REDIS_HOST || '127.0.0.1',
        REDIS_PORT: process.env.REDIS_PORT || '6379'
      },
      error_file: './logs/hedge-error.log',
      out_file: './logs/hedge-out.log',
      time: true,
      max_memory_restart: '200M',
      autorestart: true
    },
    {
      name: 'backtest',
      script: './src/backtesting/liveBacktester.js',
      instances: 1,
      exec_mode: 'fork',
      watch: false,
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: process.env.REDIS_HOST || '127.0.0.1',
        REDIS_PORT: process.env.REDIS_PORT || '6379'
      },
      error_file: './logs/backtest-error.log',
      out_file: './logs/backtest-out.log',
      time: true,
      max_memory_restart: '300M',
      autorestart: true
    }
  ]
};