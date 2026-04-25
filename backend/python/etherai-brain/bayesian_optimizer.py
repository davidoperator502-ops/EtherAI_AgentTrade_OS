import numpy as np
import optuna
from typing import Tuple, Dict, Any, Callable

optuna.logging.set_verbosity(optuna.logging.WARNING)


class BayesianOptimizer:
    def __init__(self, n_startup_trials: int = 10):
        self.n_startup_trials = n_startup_trials
        self.study = None

    def optimize(self, objective: Callable, n_trials: int = 50) -> Tuple[Dict[str, Any], float]:
        self.study = optuna.create_study(
            direction="maximize",
            sampler=optuna.samplers.TPESampler(n_startup_trials=self.n_startup_trials)
        )

        def optuna_objective(trial):
            config = {
                "rsi_trigger": trial.suggest_float("rsi_trigger", 20, 80),
                "atr_multiplier": trial.suggest_float("atr_multiplier", 1.0, 5.0),
                "position_size": trial.suggest_float("position_size", 0.01, 0.1),
                "stop_loss": trial.suggest_float("stop_loss", 0.5, 3.0),
                "take_profit": trial.suggest_float("take_profit", 1.5, 10.0),
            }
            result = objective(config)
            return result.get("sharpe", 0)

        self.study.optimize(optuna_objective, n_trials=n_trials)

        return self.study.best_params, self.study.best_value

    def get_best_params(self) -> Dict[str, Any]:
        if self.study is None:
            return {}
        return self.study.best_params

    def get_importances(self) -> Dict[str, float]:
        if self.study is None:
            return {}
        return optuna.importance.get_importances(self.study)