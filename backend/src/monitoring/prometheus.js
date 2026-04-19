import client from 'prom-client';

const register = new client.Registry();

register.setDefaultLabels({ app: 'etherai-backend' });

client.collectDefaultMetrics({ register });

const httpRequestDuration = new client.Histogram({
    name: 'http_request_duration_seconds',
    help: 'Duration of HTTP requests in seconds',
    labelNames: ['method', 'route', 'status_code'],
    buckets: [0.01, 0.05, 0.1, 0.5, 1, 2, 5]
});

const httpRequestTotal = new client.Counter({
    name: 'http_request_total',
    help: 'Total number of HTTP requests',
    labelNames: ['method', 'route', 'status_code']
});

const tradesTotal = new client.Counter({
    name: 'etherai_trades_total',
    help: 'Total number of trades executed',
    labelNames: ['side', 'symbol', 'result']
});

const orderLatency = new client.Histogram({
    name: 'etherai_order_latency_ms',
    help: 'Latency of order execution in milliseconds',
    labelNames: ['type', 'symbol'],
    buckets: [10, 50, 100, 200, 500, 1000, 2000]
});

const positionsActive = new client.Gauge({
    name: 'etherai_positions_active',
    help: 'Number of currently active positions'
});

const portfolioValue = new client.Gauge({
    name: 'etherai_portfolio_value_usd',
    help: 'Current portfolio value in USD'
});

const pnlTotal = new client.Gauge({
    name: 'etherai_pnl_total_usd',
    help: 'Total PnL in USD'
});

const signalsGenerated = new client.Counter({
    name: 'etherai_signals_total',
    help: 'Total number of trading signals generated',
    labelNames: ['strategy', 'symbol', 'signal_type']
});

const riskMetrics = new client.Gauge({
    name: 'etherai_risk_metrics',
    help: 'Current risk metrics',
    labelNames: ['metric'],
    values: {
        maxDrawdown: 0,
        currentDrawdown: 0,
        riskPerTrade: 0,
        portfolioExposure: 0
    }
});

const websocketMessages = new client.Counter({
    name: 'etherai_websocket_messages_total',
    help: 'Total WebSocket messages received',
    labelNames: ['stream', 'type']
});

const agentHeartbeat = new client.Gauge({
    name: 'etherai_agent_heartbeat_seconds',
    help: 'Time since last agent heartbeat',
    labelNames: ['agent']
});

const cacheHitRate = new client.Gauge({
    name: 'etherai_cache_hit_rate',
    help: 'Cache hit rate percentage',
    labelNames: ['cache_type']
});

export {
    register,
    httpRequestDuration,
    httpRequestTotal,
    tradesTotal,
    orderLatency,
    positionsActive,
    portfolioValue,
    pnlTotal,
    signalsGenerated,
    riskMetrics,
    websocketMessages,
    agentHeartbeat,
    cacheHitRate
};

export function metricsMiddleware(req, res, next) {
    const end = httpRequestDuration.startTimer({
        method: req.method,
        route: req.route?.path || req.path,
        status_code: res.statusCode
    });
    
    res.on('finish', () => {
        end();
        httpRequestTotal.inc({
            method: req.method,
            route: req.route?.path || req.path,
            status_code: res.statusCode
        });
    });
    
    next();
}

export function recordTrade(side, symbol, result) {
    tradesTotal.inc({ side, symbol, result });
}

export function recordOrderLatency(type, symbol, latencyMs) {
    orderLatency.observe({ type, symbol }, latencyMs);
}

export function updatePositions(count) {
    positionsActive.set(count);
}

export function updatePortfolioValue(valueUsd) {
    portfolioValue.set(valueUsd);
}

export function updatePnL(valueUsd) {
    pnlTotal.set(valueUsd);
}

export function recordSignal(strategy, symbol, signalType) {
    signalsGenerated.inc({ strategy, symbol, signal_type: signalType });
}

export function updateRiskMetric(metric, value) {
    riskMetrics.set({ metric }, value);
}

export function recordWebsocketMessage(stream, type) {
    websocketMessages.inc({ stream, type });
}

export function updateAgentHeartbeat(agent) {
    agentHeartbeat.set({ agent }, Date.now() / 1000);
}

export function updateCacheHitRate(type, rate) {
    cacheHitRate.set({ cache_type }, rate);
}
