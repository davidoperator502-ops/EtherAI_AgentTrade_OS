module.exports = {
  apps: [
    {
      name: 'etherai-core',
      script: 'server.js',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '2G',
      min_uptime: '10s',
      max_restarts: 10,
      exp_backoff_restart_delay: 100,
      env: {
        NODE_ENV: 'development',
        PORT: 3001
      },
      env_production: {
        NODE_ENV: 'production',
        PORT: 3001,
        USE_TESTNET: 'false',
        LIVE_TRADING: 'false'
      },
      error_file: './logs/etherai-error.log',
      out_file: './logs/etherai-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      merge_logs: true,
      kill_timeout: 5000,
      restart_delay: 4000
    },
    {
      name: 'etherai-riskManager',
      script: 'src/agents/riskManager.js',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      min_uptime: '10s',
      max_restarts: 10,
      env: {
        NODE_ENV: 'development'
      },
      error_file: './logs/riskManager-error.log',
      out_file: './logs/riskManager-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      merge_logs: true,
      kill_timeout: 5000,
      restart_delay: 4000
    },
    {
      name: 'etherai-executor',
      script: 'src/agents/executorAgent.js',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      min_uptime: '10s',
      max_restarts: 10,
      env: {
        NODE_ENV: 'development'
      },
      error_file: './logs/executor-error.log',
      out_file: './logs/executor-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      merge_logs: true,
      kill_timeout: 5000,
      restart_delay: 4000
    },
    {
      name: 'etherai-priceFeed',
      script: 'src/agents/priceFeedAgent.js',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '256M',
      min_uptime: '10s',
      max_restarts: 10,
      env: {
        NODE_ENV: 'development',
        BINANCE_WS_ENABLED: 'true'
      },
      error_file: './logs/priceFeed-error.log',
      out_file: './logs/priceFeed-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      merge_logs: true,
      kill_timeout: 5000,
      restart_delay: 4000
    },
    {
      name: 'etherai-alerts',
      script: 'src/agents/alertAgent.js',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '128M',
      min_uptime: '10s',
      max_restarts: 10,
      env: {
        NODE_ENV: 'development',
        TELEGRAM_BOT_TOKEN: '',
        TELEGRAM_CHAT_ID: '',
        DISCORD_WEBHOOK_URL: ''
      },
      error_file: './logs/alerts-error.log',
      out_file: './logs/alerts-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      merge_logs: true,
      kill_timeout: 5000,
      restart_delay: 4000
    }
  ]
};
