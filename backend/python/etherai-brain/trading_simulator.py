import numpy as np
import json
from typing import Dict, Any, List


class TradingSimulator:
    def __init__(self):
        self.default_config = {
            "rsi_trigger": 35,
            "atr_multiplier": 2.0,
            "position_size": 0.025,
            "stop_loss": 1.5,
            "take_profit": 3.0,
        }

    def run(self, trades: List[Dict], config: Dict[str, Any], n_sims: int = 10000) -> np.ndarray:
        if not trades:
            return np.array([])

        cfg = {**self.default_config, **config}
        pnl_sims = []

        # Parse trades if they're strings (from Redis)
        parsed_trades = []
        for t in trades:
            if isinstance(t, str):
                try:
                    parsed_trades.append(json.loads(t))
                except:
                    continue
            else:
                parsed_trades.append(t)

        for _ in range(n_sims):
            pnl = 0
            for trade in parsed_trades:
                # Support both entry/exit format and pnl-only format
                if "pnl" in trade:
                    pnl += trade["pnl"]
                else:
                    entry = trade.get("entry", 100)
                    exit_price = trade.get("exit", 100)
                    direction = trade.get("direction", 1)
                    size = cfg["position_size"]
                    pnl += (exit_price - entry) * direction * size

            noise = np.random.normal(0, 0.02 * abs(pnl)) if pnl != 0 else 0
            pnl += noise
            pnl_sims.append(pnl)

        return np.array(pnl_sims)

    def train_gan(self, trades: List[Dict], epochs: int = 100) -> np.ndarray:
        if not trades:
            return np.random.randn(10)

        returns = np.array([t.get("pnl", 0) for t in trades])
        if len(returns) < 10:
            returns = np.random.randn(10)

        mean = np.mean(returns)
        std = np.std(returns)

        weights = np.random.randn(10) * std + mean

        return weights

    def max_drawdown(self, pnl_series: np.ndarray) -> float:
        if len(pnl_series) == 0:
            return 0.0

        cumulative = np.cumsum(pnl_series)
        running_max = np.maximum.accumulate(cumulative)
        drawdown = (cumulative - running_max) / (np.abs(running_max) + 1e-8)

        return float(np.min(drawdown))

    def sharpe_ratio(self, pnl_series: np.ndarray) -> float:
        if len(pnl_series) == 0 or np.std(pnl_series) == 0:
            return 0.0
        return float(np.mean(pnl_series) / np.std(pnl_series))

    def sortino_ratio(self, pnl_series: np.ndarray) -> float:
        if len(pnl_series) == 0:
            return 0.0
        downside = pnl_series[pnl_series < 0]
        if len(downside) == 0 or np.std(downside) == 0:
            return 0.0
        return float(np.mean(pnl_series) / np.std(downside))