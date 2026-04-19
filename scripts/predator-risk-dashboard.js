const Redis = require('ioredis');
const redis = new Redis({ host: '127.0.0.1', port: 6379 });

const CONFIG = {
  maxDrawdownLimit: 0.15,
  maxPositionSize: 0.20,
  maxDailyLoss: 0.10,
  minWinRate: 0.45,
  maxConsecutiveLosses: 5,
  varConfidence: 0.95,
  riskAversion: 'MEDIUM'
};

class RiskManager {
  constructor() {
    this.dailyPnL = 0;
    this.peakCapital = 10000;
    this.dailyTrades = 0;
    this.consecutiveLosses = 0;
    this.emergencyMode = false;
    this.riskMetrics = {
      var: 0,
      cvar: 0,
      maxDrawdown: 0,
      sharpeRatio: 0,
      sortinoRatio: 0
    };
  }

  async calculateVaR(returns, confidence = 0.95) {
    if (returns.length < 2) return 0;
    
    const sorted = [...returns].sort((a, b) => a - b);
    const index = Math.floor((1 - confidence) * sorted.length);
    return Math.abs(sorted[index] || 0);
  }

  async calculateCVaR(returns, confidence = 0.95) {
    const varValue = await this.calculateVaR(returns, confidence);
    const tailReturns = returns.filter(r => r <= -varValue);
    if (tailReturns.length === 0) return varValue;
    return -tailReturns.reduce((a, b) => a + b, 0) / tailReturns.length;
  }

  async calculateMaxDrawdown(equityCurve) {
    let peak = equityCurve[0];
    let maxDD = 0;
    
    for (const value of equityCurve) {
      if (value > peak) peak = value;
      const dd = (peak - value) / peak;
      if (dd > maxDD) maxDD = dd;
    }
    
    return maxDD;
  }

  async calculateSharpe(returns, riskFreeRate = 0.02) {
    if (returns.length < 2) return 0;
    
    const avg = returns.reduce((a, b) => a + b, 0) / returns.length;
    const std = Math.sqrt(
      returns.reduce((sum, r) => sum + Math.pow(r - avg, 2), 0) / returns.length
    );
    
    if (std === 0) return 0;
    return (avg - riskFreeRate) / std * Math.sqrt(252);
  }

  async calculateSortino(returns, riskFreeRate = 0.02) {
    if (returns.length < 2) return 0;
    
    const avg = returns.reduce((a, b) => a + b, 0) / returns.length;
    const downsideStd = Math.sqrt(
      returns.filter(r => r < 0).reduce((sum, r) => sum + Math.pow(r, 2), 0) / returns.length
    );
    
    if (downsideStd === 0) return 0;
    return (avg - riskFreeRate) / downsideStd * Math.sqrt(252);
  }

  async evaluateRisk(equityCurve, returns) {
    this.riskMetrics = {
      var: await this.calculateVaR(returns, CONFIG.varConfidence),
      cvar: await this.calculateCVaR(returns, CONFIG.varConfidence),
      maxDrawdown: await this.calculateMaxDrawdown(equityCurve),
      sharpeRatio: await this.calculateSharpe(returns),
      sortinoRatio: await this.calculateSortino(returns)
    };

    let warnings = [];
    let actions = [];

    if (this.riskMetrics.maxDrawdown > CONFIG.maxDrawdownLimit) {
      warnings.push('⚠️ Max Drawdown excesivo: ' + (this.riskMetrics.maxDrawdown * 100).toFixed(1) + '%');
      actions.push('REDUCE_SIZE');
    }

    if (this.riskMetrics.sharpeRatio < 1) {
      warnings.push('⚠️ Sharpe Ratio bajo: ' + this.riskMetrics.sharpeRatio.toFixed(2));
    }

    if (this.consecutiveLosses >= CONFIG.maxConsecutiveLosses) {
      warnings.push('🛑 Racha perdedora: ' + this.consecutiveLosses + ' trades');
      actions.push('STOP_TRADING');
    }

    if (Math.abs(this.dailyPnL) / this.peakCapital > CONFIG.maxDailyLoss) {
      warnings.push('🛑 Límite diario alcanzado');
      actions.push('STOP_DAY');
      this.emergencyMode = true;
    }

    return { metrics: this.riskMetrics, warnings, actions };
  }

  async getRiskScore() {
    let score = 100;
    
    if (this.riskMetrics.maxDrawdown > 0.10) score -= 30;
    if (this.riskMetrics.maxDrawdown > 0.05) score -= 20;
    if (this.riskMetrics.sharpeRatio < 1) score -= 20;
    if (this.riskMetrics.sharpeRatio < 0.5) score -= 15;
    if (score < 0) score = 0;
    
    return {
      score,
      rating: score >= 70 ? 'LOW' : score >= 40 ? 'MEDIUM' : 'HIGH',
      color: score >= 70 ? '🟢' : score >= 40 ? '🟡' : '🔴'
    };
  }

  async recordTrade(pnl) {
    this.dailyTrades++;
    this.dailyPnL += pnl;
    
    if (pnl < 0) {
      this.consecutiveLosses++;
    } else {
      this.consecutiveLosses = 0;
    }
    
    const key = 'risk:daily:' + new Date().toISOString().split('T')[0];
    const data = { trades: this.dailyTrades, pnl: this.dailyPnL };
    await redis.set(key, JSON.stringify(data));
  }

  resetDaily() {
    this.dailyPnL = 0;
    this.dailyTrades = 0;
  }
}

async function runRiskDashboard() {
  console.log('⚠️ PREDATOR V10.0 - RISK MANAGEMENT DASHBOARD');
  console.log('============================================================\n');

  const risk = new RiskManager();

  const equityCurve = [10000, 10200, 10500, 10400, 10800, 11200, 11000, 11500, 11300, 12000];
  const returns = [0.02, 0.0294, -0.0095, 0.0385, 0.037, -0.0179, 0.0455, -0.0174, 0.062];

  const evaluation = await risk.evaluateRisk(equityCurve, returns);
  
  console.log('📊 MÉTRICAS DE RIESGO:');
  console.log('────────────────────────────────────────────────────────────');
  console.log('  VaR (95%):       ' + (evaluation.metrics.var * 100).toFixed(2) + '%');
  console.log('  CVaR:           ' + (evaluation.metrics.cvar * 100).toFixed(2) + '%');
  console.log('  Max Drawdown:  ' + (evaluation.metrics.maxDrawdown * 100).toFixed(2) + '%');
  console.log('  Sharpe Ratio: ' + evaluation.metrics.sharpeRatio.toFixed(2));
  console.log('  Sortino Ratio:' + evaluation.metrics.sortinoRatio.toFixed(2));
  
  console.log('\n⚠️ ADVERTENCIAS:');
  for (const w of evaluation.warnings) {
    console.log('   ' + w);
  }
  
  console.log('\n🛡️ ESCENARIOS:');
  for (const a of evaluation.actions) {
    console.log('   ❌ ' + a);
  }

  const riskScore = await risk.getRiskScore();
  console.log('\n📊 SCORE DE RIESGO: ' + riskScore.color + ' ' + riskScore.score + '/100 (' + riskScore.rating + ')');

  const capitalRisk = Math.abs(risk.dailyPnL) / risk.peakCapital;
  console.log('\n📊 HOY:');
  console.log('   Trades:     ' + risk.dailyTrades);
  console.log('   P&L:        $' + risk.dailyPnL.toFixed(2));
  console.log('   Riesgo:      ' + (capitalRisk * 100).toFixed(1) + '%');

  console.log('\n✅ DASHBOARD COMPLETADO');

  await redis.set('risk:metrics', JSON.stringify(evaluation.metrics));
  await redis.set('risk:score', JSON.stringify(riskScore));
}

runRiskDashboard().then(() => redis.quit()).catch(console.error);