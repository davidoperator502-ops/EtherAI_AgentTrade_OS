const STORAGE_KEY = 'chronos_portfolio';

export function getPortfolio() {
  if (typeof window === 'undefined') return getDefaultPortfolio();
  
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      return JSON.parse(stored);
    }
  } catch (e) {
    console.error('Error loading portfolio:', e);
  }
  
  return getDefaultPortfolio();
}

function getDefaultPortfolio() {
  return {
    name: 'Mi Portfolio',
    createdAt: new Date().toISOString(),
    positions: [],
    closedPositions: [],
    totalDeposited: 1000,
    cash: 1000,
    settings: {
      defaultStopLoss: 5,
      defaultTakeProfit: 10,
      maxPositions: 3,
      riskPerTrade: 2
    }
  };
}

export function savePortfolio(portfolio) {
  if (typeof window === 'undefined') return;
  
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(portfolio));
  } catch (e) {
    console.error('Error saving portfolio:', e);
  }
}

export function addPosition(portfolio, asset, type, quantity, entryPrice, strategy) {
  const position = {
    id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    asset,
    type,
    quantity,
    entryPrice,
    entryTime: new Date().toISOString(),
    strategy,
    currentPrice: entryPrice,
    pnl: 0,
    pnlPercent: 0,
    status: 'open'
  };
  
  portfolio.positions.push(position);
  portfolio.cash -= quantity * entryPrice;
  
  savePortfolio(portfolio);
  return portfolio;
}

export function closePosition(portfolio, positionId, exitPrice, reason) {
  const position = portfolio.positions.find(p => p.id === positionId);
  if (!position) return portfolio;
  
  position.exitPrice = exitPrice;
  position.exitTime = new Date().toISOString();
  position.status = 'closed';
  position.closeReason = reason;
  
  const pnl = position.type === 'long'
    ? (exitPrice - position.entryPrice) * position.quantity
    : (position.entryPrice - exitPrice) * position.quantity;
  
  position.pnl = pnl;
  position.pnlPercent = ((exitPrice - position.entryPrice) / position.entryPrice) * 100;
  
  portfolio.cash += exitPrice * position.quantity;
  portfolio.closedPositions.push(position);
  portfolio.positions = portfolio.positions.filter(p => p.id !== positionId);
  
  savePortfolio(portfolio);
  return portfolio;
}

export function updatePositionPrice(portfolio, asset, currentPrice) {
  portfolio.positions
    .filter(p => p.asset === asset && p.status === 'open')
    .forEach(position => {
      position.currentPrice = currentPrice;
      const priceDiff = position.type === 'long'
        ? currentPrice - position.entryPrice
        : position.entryPrice - currentPrice;
      
      position.pnl = priceDiff * position.quantity;
      position.pnlPercent = ((currentPrice - position.entryPrice) / position.entryPrice) * 100;
    });
  
  return portfolio;
}

export function getPortfolioStats(portfolio) {
  const openPositions = portfolio.positions.filter(p => p.status === 'open');
  const closedPositions = portfolio.closedPositions;
  
  const totalInvested = portfolio.totalDeposited - portfolio.cash;
  const totalPnL = closedPositions.reduce((sum, p) => sum + (p.pnl || 0), 0);
  const openPnL = openPositions.reduce((sum, p) => sum + (p.pnl || 0), 0);
  
  const winningTrades = closedPositions.filter(p => (p.pnl || 0) > 0);
  const losingTrades = closedPositions.filter(p => (p.pnl || 0) <= 0);
  
  const winRate = closedPositions.length > 0
    ? (winningTrades.length / closedPositions.length) * 100
    : 0;
  
  const avgWin = winningTrades.length > 0
    ? winningTrades.reduce((sum, p) => sum + p.pnl, 0) / winningTrades.length
    : 0;
  
  const avgLoss = losingTrades.length > 0
    ? Math.abs(losingTrades.reduce((sum, p) => sum + p.pnl, 0) / losingTrades.length)
    : 0;
  
  return {
    totalValue: portfolio.cash + openPositions.reduce((sum, p) => sum + p.currentPrice * p.quantity, 0),
    cash: portfolio.cash,
    totalInvested,
    openPositions: openPositions.length,
    closedPositions: closedPositions.length,
    totalPnL,
    openPnL,
    winRate,
    avgWin,
    avgLoss,
    profitFactor: avgLoss > 0 ? avgWin / avgLoss : 0
  };
}

export function createAlert(symbol, type, price, message) {
  return {
    id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    symbol,
    type,
    price,
    message,
    timestamp: new Date().toISOString(),
    read: false,
    dismissed: false
  };
}

export function checkAlerts(portfolio, data, alerts) {
  const newAlerts = [];
  
  portfolio.positions.forEach(position => {
    const assetData = data.find(d => d.asset === position.asset);
    if (!assetData) return;
    
    const currentPrice = assetData.price;
    const entryPrice = position.entryPrice;
    const pnlPercent = ((currentPrice - entryPrice) / entryPrice) * 100;
    
    if (pnlPercent >= position.strategy?.takeProfit || pnlPercent <= -position.strategy?.stopLoss) {
      newAlerts.push(createAlert(
        position.asset,
        'signal',
        currentPrice,
        `${position.type.toUpperCase()} signal: TP/SL triggered at ${pnlPercent.toFixed(2)}%`
      ));
    }
    
    if (pnlPercent > 5 && !position.takeProfitAlert) {
      newAlerts.push(createAlert(
        position.asset,
        'milestone',
        currentPrice,
        `+5% profit reached on ${position.asset}`
      ));
      position.takeProfitAlert = true;
    }
  });
  
  return [...alerts, ...newAlerts];
}

export function exportPortfolio(portfolio) {
  const data = {
    ...portfolio,
    exportedAt: new Date().toISOString(),
    version: '1.0'
  };
  
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `portfolio_${new Date().toISOString().split('T')[0]}.json`;
  a.click();
  window.URL.revokeObjectURL(url);
}

export function importPortfolio(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const portfolio = JSON.parse(e.target.result);
        savePortfolio(portfolio);
        resolve(portfolio);
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = reject;
    reader.readAsText(file);
  });
}

export default {
  getPortfolio,
  savePortfolio,
  addPosition,
  closePosition,
  updatePositionPrice,
  getPortfolioStats,
  createAlert,
  checkAlerts,
  exportPortfolio,
  importPortfolio
};
