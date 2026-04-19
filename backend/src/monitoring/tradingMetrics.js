import {
    recordTrade,
    recordOrderLatency,
    updatePositions,
    updatePortfolioValue,
    updatePnL,
    recordSignal,
    updateRiskMetric,
    recordWebsocketMessage,
    updateAgentHeartbeat
} from './prometheus.js';

export function initTradingMetrics(server) {
    const startTime = Date.now();
    
    setInterval(() => {
        try {
            const shadowState = server.shadowState || {};
            
            const positions = shadowState.positions || [];
            updatePositions(positions.length);
            
            const balance = shadowState.bank?.balance || 0;
            const unrealizedPnL = positions.reduce((sum, p) => {
                const currentPrice = shadowState.currentPrices?.[p.symbol] || p.entryPrice;
                const pnl = p.side === 'buy'
                    ? (currentPrice - p.entryPrice) * p.size
                    : (p.entryPrice - currentPrice) * p.size;
                return sum + pnl;
            }, 0);
            
            const totalValue = balance + unrealizedPnL;
            updatePortfolioValue(totalValue);
            
            const totalPnL = (shadowState.totalRealizedPnL || 0) + unrealizedPnL;
            updatePnL(totalPnL);
            
            const drawdown = calculateDrawdown(shadowState);
            updateRiskMetric('maxDrawdown', drawdown.max);
            updateRiskMetric('currentDrawdown', drawdown.current);
            
            if (positions.length > 0) {
                const exposure = positions.reduce((sum, p) => {
                    const notional = p.size * (shadowState.currentPrices?.[p.symbol] || p.entryPrice);
                    return sum + notional;
                }, 0) / (balance || 1);
                
                updateRiskMetric('portfolioExposure', exposure);
            }
            
        } catch (err) {
            console.warn('[METRICS] Error actualizando métricas:', err.message);
        }
    }, 10000);
    
    console.log('[METRICS] ✅ Trading metrics initialized (10s interval)');
}

function calculateDrawdown(shadowState) {
    const balance = shadowState.bank?.balance || 0;
    const peak = shadowState.peakEquity || balance;
    const current = balance;
    
    const maxDrawdown = ((peak - current) / peak) || 0;
    const currentDrawdown = peak > 0 ? Math.max(0, (peak - current) / peak) : 0;
    
    return { max: maxDrawdown, current: currentDrawdown };
}

export function recordTradeExecution(side, symbol, result) {
    recordTrade(side.toLowerCase(), symbol, result);
}

export function recordOrderExecution(type, symbol, latencyMs) {
    recordOrderLatency(type, symbol, latencyMs);
}

export function recordTradingSignal(strategy, symbol, signalType) {
    recordSignal(strategy, symbol, signalType);
}

export function recordWSMessage(stream, type) {
    recordWebsocketMessage(stream, type);
}

export function recordAgentPulse(agent) {
    updateAgentHeartbeat(agent);
}
