"""
EtherAI-Brain - Trading Simulator (GAN-like Digital Twin)
Genera escenarios sintéticos para backtesting de parámetros
"""
import numpy as np
import json
from typing import Dict, List, Tuple, Optional
from datetime import datetime, timedelta


class TradingSimulator:
    """
    Simulador de trading para generar escenarios sintéticos
    
    Genera 10,000+ escenarios basados en datos históricos reales
    para probar parámetros antes de aplicarlos
    """
    
    def __init__(self):
        self.rng = np.random.default_rng(42)
        
        # Parámetros de simulación
        self.base_volatility = 0.02  # 2% diaria base
        self.default_volume = 100_000_000  # $100M daily
        
    def load_historical_trades(self, trades: List[Dict]) -> bool:
        """Cargar trades históricos para conditioning"""
        if not trades:
            return False
        
        # Extract features de cada trade
        self.returns = []
        self.durations = []
        self.win_rates = []
        
        for trade in trades:
            try:
                pnl = float(trade.get('pnl', 0))
                self.returns.append(pnl)
                
                duration = float(trade.get('durationMinutes', 0))
                self.durations.append(duration)
                
                # Win rate por trade
                self.win_rates.append(1 if pnl > 0 else 0)
            except:
                continue
        
        if self.returns:
            # Calcular statistics
            self.mean_return = np.mean(self.returns)
            self.std_return = np.std(self.returns)
            self.mean_duration = np.mean(self.durations)
            self.max_duration = max(self.durations) if self.durations else 60
            
            print(f"[Simulator] Loaded {len(self.returns)} trades")
            print(f"  Mean PnL: {self.mean_return:.4f}")
            print(f"  Std PnL: {self.std_return:.4f}")
            print(f"  Win Rate: {np.mean(self.win_rates)*100:.1f}%")
            
            return True
        
        return False
    
    def _sample_from_distribution(self, n: int) -> np.ndarray:
        """Sample returns de distribución aprendida"""
        if hasattr(self, 'returns') and len(self.returns) > 10:
            # Sample from historical distribution
            return self.rng.choice(
                self.returns, 
                size=n, 
                replace=True
            )
        else:
            # Default: normal distribution
            return self.rng.normal(
                self.mean_return if hasattr(self, 'mean_return') else 0.001,
                self.std_return if hasattr(self, 'std_return') else 0.01,
                n
            )
    
    def generate_scenarios(
        self, 
        params: Dict,
        n_scenarios: int = 10000
    ) -> Dict:
        """
        Generar escenarios sintéticos para params dados
        
        Simula trades con los parámetros y retorna distribución de resultados
        """
        # Apply parameter modifiers
        rsi_trigger = params.get('rsi_trigger', 30)
        hot_threshold = params.get('hot_threshold', 45)
        atr_mult = params.get('atr_multiplier', 2.5)
        
        # Adjust behavior based on params
        # RSI bajo = más signals = más trades
        signal_rate = (60 - rsi_trigger) / 40  # 0.5 a 1.0
        
        # Hot threshold alto = mejor calidad
        quality = (hot_threshold - 30) / 40  # 0 a 1
        
        # ATR mult bajo = más tightness = mejor R/R
        risk_reward = atr_mult  # Mayor = mejor
        
        # Generate returns
        base_returns = self._sample_from_distribution(n_scenarios)
        
        # Apply modifiers
        adjusted_returns = base_returns * signal_rate * quality * risk_reward
        
        # Calcular stats
        pnl_mean = np.mean(adjusted_returns)
        pnl_std = np.std(adjusted_returns)
        
        # Sharpe ratio
        if pnl_std > 0:
            sharpe = (pnl_mean / pnl_std) * np.sqrt(252)
        else:
            sharpe = 0
        
        # Win rate
        wins = np.sum(adjusted_returns > 0)
        win_rate = wins / n_scenarios
        
        # Max drawdown
        cumulative = np.cumsum(adjusted_returns)
        running_max = np.maximum.accumulate(cumulative)
        drawdowns = cumulative - running_max
        max_dd = abs(np.min(drawdowns))
        
        # Percentiles
        p10 = np.percentile(adjusted_returns, 10)
        p50 = np.percentile(adjusted_returns, 50)
        p90 = np.percentile(adjusted_returns, 90)
        
        return {
            'n_scenarios': n_scenarios,
            'params': params,
            'pnl_mean': round(pnl_mean, 6),
            'pnl_std': round(pnl_std, 6),
            'sharpe_ratio': round(sharpe, 4),
            'win_rate': round(win_rate * 100, 2),
            'max_drawdown': round(max_dd, 4),
            'pnl_p10': round(p10, 6),
            'pnl_p50': round(p50, 6),
            'pnl_p90': round(p90, 6),
            'expected_return_annual': round(sharpe * pnl_std * np.sqrt(252), 4),
            'timestamp': int(datetime.now().timestamp() * 1000)
        }
    
    def stress_test(
        self, 
        params: Dict,
        scenarios: List[str] = ['flash_crash', 'high_vol', 'low_vol']
    ) -> Dict:
        """
        Stress test params bajo condiciones extremas
        """
        results = {}
        
        for scenario in scenarios:
            if scenario == 'flash_crash':
                # Simular -20% move
                modifier = -5.0
            elif scenario == 'high_vol':
                # 2x volatilidad
                modifier = 2.0
            elif scenario == 'low_vol':
                # 0.5x volatilidad
                modifier = 0.5
            else:
                modifier = 1.0
            
            # Generate con modifier
            base_returns = self._sample_from_distribution(1000)
            stressed_returns = base_returns * modifier
            
            pnl_mean = np.mean(stressed_returns)
            pnl_std = np.std(stressed_returns)
            win_rate = np.sum(stressed_returns > 0) / 1000
            
            results[scenario] = {
                'pnl_mean': round(pnl_mean, 6),
                'pnl_std': round(pnl_std, 6),
                'win_rate': round(win_rate * 100, 2),
                'survival_rate': round(np.sum(stressed_returns > -0.1) / 10, 1)  # % no perde >10%
            }
        
        return results
    
    def compare_params(
        self, 
        params_a: Dict, 
        params_b: Dict, 
        n_scenarios: int = 5000
    ) -> Dict:
        """
        Comparar dos sets de parámetros
        """
        result_a = self.generate_scenarios(params_a, n_scenarios)
        result_b = self.generate_scenarios(params_b, n_scenarios)
        
        # Calcular diferencia
        sharpe_diff = result_a['sharpe_ratio'] - result_b['sharpe_ratio']
        winrate_diff = result_a['win_rate'] - result_b['win_rate']
        
        # Determinar winner
        winner = 'A' if sharpe_diff > 0 else 'B'
        
        return {
            'params_a': params_a,
            'params_b': params_b,
            'result_a': {
                'sharpe': result_a['sharpe_ratio'],
                'win_rate': result_a['win_rate']
            },
            'result_b': {
                'sharpe': result_b['sharpe_ratio'],
                'win_rate': result_b['win_rate']
            },
            'sharpe_diff': round(sharpe_diff, 4),
            'winrate_diff': round(winrate_diff, 2),
            'winner': winner,
            'confidence': 'high' if abs(sharpe_diff) > 0.5 else 'medium' if abs(sharpe_diff) > 0.2 else 'low'
        }


class TradeHistoryAnalyzer:
    """
    Analizador de historial de trades para extracción de features
    """
    
    def __init__(self):
        self.trades = []
        
    def add_trades(self, trades: List[Dict]):
        """Add trades al historial"""
        for trade in trades:
            try:
                # Validate trade
                if trade.get('pnl') is not None:
                    self.trades.append({
                        'pnl': float(trade['pnl']),
                        'symbol': trade.get('symbol', 'UNKNOWN'),
                        'direction': trade.get('direction', 'unknown'),
                        'duration': float(trade.get('durationMinutes', 0)),
                        'trigger': trade.get('trigger', 'unknown'),
                        'timestamp': trade.get('timestamp', 0)
                    })
            except Exception as e:
                print(f"[Analyzer] Error adding trade: {e}")
                continue
        
        print(f"[Analyzer] Total trades: {len(self.trades)}")
    
    def get_summary(self) -> Dict:
        """Obtener summary del historial"""
        if not self.trades:
            return {'error': 'No trades loaded'}
        
        pnls = [t['pnl'] for t in self.trades]
        winners = [t for t in self.trades if t['pnl'] > 0]
        
        return {
            'total_trades': len(self.trades),
            'winning_trades': len(winners),
            'losing_trades': len(self.trades) - len(winners),
            'win_rate': round(len(winners) / len(self.trades) * 100, 2),
            'total_pnl': round(sum(pnls), 4),
            'avg_pnl': round(np.mean(pnls), 6),
            'median_pnl': round(np.median(pnls), 6),
            'best_trade': round(max(pnls), 4),
            'worst_trade': round(min(pnls), 4),
            'best_symbol': max(self.trades, key=lambda t: t['pnl'])['symbol'],
            'worst_symbol': min(self.trades, key=lambda t: t['pnl'])['symbol']
        }
    
    def get_by_symbol(self) -> Dict:
        """Get summary por símbolo"""
        by_symbol = {}
        
        for trade in self.trades:
            sym = trade['symbol']
            if sym not in by_symbol:
                by_symbol[sym] = {'trades': 0, 'wins': 0, 'pnl': 0}
            
            by_symbol[sym]['trades'] += 1
            by_symbol[sym]['pnl'] += trade['pnl']
            if trade['pnl'] > 0:
                by_symbol[sym]['wins'] += 1
        
        # Sort by PnL
        sorted_symbols = sorted(
            by_symbol.items(), 
            key=lambda x: x[1]['pnl'], 
            reverse=True
        )
        
        return {
            'by_symbol': {
                sym: {
                    'trades': data['trades'],
                    'wins': data['wins'],
                    'win_rate': round(data['wins'] / data['trades'] * 100, 2),
                    'pnl': round(data['pnl'], 4)
                }
                for sym, data in sorted_symbols[:10]
            }
        }
    
    def get_by_trigger(self) -> Dict:
        """Get trades por trigger"""
        by_trigger = {}
        
        for trade in self.trades:
            trigger = trade.get('trigger', 'unknown')
            if trigger not in by_trigger:
                by_trigger[trigger] = {'trades': 0, 'wins': 0, 'pnl': 0}
            
            by_trigger[trigger]['trades'] += 1
            by_trigger[trigger]['pnl'] += trade['pnl']
            if trade['pnl'] > 0:
                by_trigger[trigger]['wins'] += 1
        
        return {
            'by_trigger': {
                trigger: {
                    'trades': data['trades'],
                    'win_rate': round(data['wins'] / data['trades'] * 100, 2),
                    'pnl': round(data['pnl'], 4)
                }
                for trigger, data in by_trigger.items()
            }
        }


# Alias
GANSimulator = TradingSimulator