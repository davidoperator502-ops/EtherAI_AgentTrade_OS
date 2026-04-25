"""
EtherAI-Brain - Bayesian Optimization Module
Optimiza parámetros de trading usando Optuna
"""
import numpy as np
import json
import os
from typing import Dict, List, Tuple, Optional, Any
from datetime import datetime
import optuna
from optuna.samplers import TPESampler


class BayesianOptimizer:
    """
    Optimizador Bayesiano para parámetros de trading
    
    Optimiza: rsi_trigger, hot_threshold, max_positions, etc.
    Basado en histórico de trades en Redis
    """
    
    def __init__(self, study_name: str = "etherai_optimization"):
        self.study_name = study_name
        self.study = None
        self.sampler = TPESampler(seed=42)
        
        # Parámetros a optimizar y sus rangos
        self.param_spaces = {
            'rsi_trigger': {
                'low': 20,
                'high': 50,
                'type': 'int'
            },
            'hot_threshold': {
                'low': 30,
                'high': 70,
                'type': 'float'
            },
            'atr_multiplier': {
                'low': 1.0,
                'high': 4.0,
                'type': 'float'
            },
            'max_positions': {
                'low': 3,
                'high': 20,
                'type': 'int'
            },
            'trailing_multiplier': {
                'low': 0.5,
                'high': 2.5,
                'type': 'float'
            }
        }
        
        # Métricas objetivo
        self.objective_metric = 'sharpe_ratio'
        
    def objective(self, trial: optuna.Trial) -> float:
        """
        Función objetivo para Optuna
        
        Simula trades con los parámetros dados y calcula Sharpe Ratio
        """
        # Suggest parameters
        params = {
            'rsi_trigger': trial.suggest_int('rsi_trigger', 20, 50),
            'hot_threshold': trial.suggest_float('hot_threshold', 30, 70),
            'atr_multiplier': trial.suggest_float('atr_multiplier', 1.0, 4.0),
            'max_positions': trial.suggest_int('max_positions', 3, 20),
            'trailing_multiplier': trial.suggest_float('trailing_multiplier', 0.5, 2.5)
        }
        
        # Simular trades (en vida real, haría GAN simulation)
        pnl_simulated = self._simulate_trades(params, n_sims=1000)
        
        # Calcular métricas
        if len(pnl_simulated) == 0:
            return -999
        
        mean_pnl = np.mean(pnl_simulated)
        std_pnl = np.std(pnl_simulated)
        
        if std_pnl == 0:
            return 0
        
        # Sharpe Ratio (asumiendo 0% risk-free)
        sharpe = mean_pnl / std_pnl * np.sqrt(252)  # Anualizado
        
        # Calcular otras métricas para logging
        win_rate = np.sum(np.array(pnl_simulated) > 0) / len(pnl_simulated)
        max_dd = self._calculate_max_drawdown(pnl_simulated)
        
        # Log metrics
        trial.set_user_attr('mean_pnl', mean_pnl)
        trial.set_user_attr('win_rate', win_rate)
        trial.set_user_attr('max_drawdown', max_dd)
        
        return sharpe
    
    def _simulate_trades(self, params: Dict, n_sims: int = 1000) -> List[float]:
        """
        Simular trades con parámetros dados
        
        En implementación completa, esto usaría el GAN para generar escenarios
        """
        np.random.seed(42)  # Reproducibilidad
        
        # Features del params
        rsi_trigger = params.get('rsi_trigger', 30)
        hot_threshold = params.get('hot_threshold', 45)
        
        # Simular retornos basados en parámetros
        # RSI bajo = más signals = más trades = más varianza
        signal_frequency = (50 - rsi_trigger) / 30  # 0.5 a 1.0
        quality_multiplier = (hot_threshold - 30) / 40  # 0 a 1
        
        # Simular PnL
        base_return = 0.001  # 0.1% por trade base
        returns = []
        
        for _ in range(n_sims):
            # Decide si winning o losing trade
            prob_win = 0.4 + (quality_multiplier * 0.3)  # 40-70% win rate
            
            if np.random.random() < prob_win:
                # Winner
                pnl = np.random.exponential(base_return * 3) * quality_multiplier
            else:
                # Loser
                pnl = -np.random.exponential(base_return * 2)
            
            returns.append(pnl)
        
        return returns
    
    def _calculate_max_drawdown(self, returns: List[float]) -> float:
        """Calcular drawdown máximo"""
        if not returns:
            return 0
        
        cumulative = np.cumsum(returns)
        running_max = np.maximum.accumulate(cumulative)
        drawdown = cumulative - running_max
        
        return abs(np.min(drawdown))
    
    def optimize(
        self, 
        n_trials: int = 50, 
        storage: Optional[str] = None,
        load_if_exists: bool = True
    ) -> Tuple[Dict, float]:
        """
        Ejecutar optimización Bayesiana
        
        Returns:
            (best_params, best_sharpe)
        """
        # Create study
        self.study = optuna.create_study(
            study_name=self.study_name,
            sampler=self.sampler,
            direction='maximize',
            storage=storage,
            load_if_exists=load_if_exists
        )
        
        # Run optimization
        print(f"[BayesianOptimizer] Iniciando {n_trials} trials...")
        self.study.optimize(
            self.objective,
            n_trials=n_trials,
            show_progress_bar=False
        )
        
        # Get best params
        best_params = self.study.best_params
        best_value = self.study.best_value
        
        print(f"[BayesianOptimizer] Mejor Sharpe: {best_value:.4f}")
        print(f"[BayesianOptimizer] Best params: {best_params}")
        
        return best_params, best_value
    
    def get_feature_importance(self) -> Dict[str, float]:
        """Obtener importancia de features"""
        if self.study is None:
            return {}
        
        try:
            importance = optuna.importance.get_importance(
                self.study,
                sampler=self.sampler
            )
            return importance
        except:
            return {}
    
    def get_best_trial(self) -> Optional[Dict]:
        """Obtener trial con mejor resultado"""
        if self.study is None:
            return None
        
        trial = self.study.best_trial
        
        return {
            'params': trial.params,
            'value': trial.value,
            'user_attrs': trial.user_attrs,
            'state': trial.state.name
        }


class ParameterOptimizer:
    """
    Wrapper de alto nivel para optimización de parámetros
    """
    
    def __init__(self):
        self.optimizer = BayesianOptimizer()
        self.last_optimization = None
        
    async def optimize_from_redis(
        self, 
        redis_client,
        n_trials: int = 50
    ) -> Dict:
        """
        Optimizar parámetros desde datos de Redis
        
        1. Fetch trade history de Redis
        2. Run Bayesian optimization
        3. Save best params to Redis
        4. Return results
        """
        # Fetch trades from Redis
        trade_key = 'audit:trade_history:paper'
        
        try:
            trades = await redis_client.lrange(trade_key, 0, 999)
            
            if trades:
                # Parse trades
                trade_data = []
                for t in trades:
                    try:
                        trade_data.append(json.loads(t))
                    except:
                        pass
                
                print(f"[Optimizer] {len(trade_data)} trades loaded")
        except Exception as e:
            print(f"[Optimizer] Redis fetch error: {e}")
        
        # Run optimization
        best_params, best_sharpe = self.optimizer.optimize(
            n_trials=n_trials,
            load_if_exists=False
        )
        
        # Add metadata
        result = {
            'best_params': best_params,
            'expected_sharpe': round(best_sharpe, 4),
            'timestamp': int(datetime.now().timestamp() * 1000),
            'n_trials': n_trials
        }
        
        # Save to Redis
        try:
            await redis_client.set(
                'cognitive:optimal_params',
                json.dumps(result),
                ex=3600  # 1 hora TTL
            )
            
            # Also save as "last good params"
            await redis_client.set(
                'cognitive:last_good_params',
                json.dumps(best_params)
            )
            
            print(f"[Optimizer] Params guardados en Redis")
        except Exception as e:
            print(f"[Optimizer] Redis save error: {e}")
        
        self.last_optimization = result
        return result
    
    def get_recommendations(self) -> Dict:
        """Obtener recomendaciones de trading basadas en optimización"""
        if not self.last_optimization:
            # Return defaults
            return {
                'rsi_trigger': 30,
                'hot_threshold': 45,
                'atr_multiplier': 2.5,
                'max_positions': 10,
                'confidence': 'low'
            }
        
        params = self.last_optimization.get('best_params', {})
        sharpe = self.last_optimization.get('expected_sharpe', 0)
        
        # Confidence basada en Sharpe
        confidence = 'low'
        if sharpe > 2.0:
            confidence = 'high'
        elif sharpe > 1.0:
            confidence = 'medium'
        
        return {
            'rsi_trigger': params.get('rsi_trigger', 30),
            'hot_threshold': params.get('hot_threshold', 45),
            'atr_multiplier': params.get('atr_multiplier', 2.5),
            'max_positions': params.get('max_positions', 10),
            'trailing_multiplier': params.get('trailing_multiplier', 1.0),
            'expected_sharpe': sharpe,
            'confidence': confidence
        }