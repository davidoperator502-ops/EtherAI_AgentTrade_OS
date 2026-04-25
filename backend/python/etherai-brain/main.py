from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from fastapi.responses import Response
import numpy as np
import redis
import os
import json
import optuna
from typing import Optional, Dict, Any
from bayesian_optimizer import BayesianOptimizer
from trading_simulator import TradingSimulator
from prometheus_client import Counter, Histogram, generate_latest, CONTENT_TYPE_LATEST
import time
import redis

app = FastAPI()

REDIS_HOST = os.getenv("REDIS_HOST", "127.0.0.1")
MODEL_PATH = os.getenv("MODEL_PATH", "/models/gan_weights.pt")

r = redis.Redis(host=REDIS_HOST, port=6379, decode_responses=True)

optimizer = BayesianOptimizer()
simulator = TradingSimulator()


class OptimizeParams(BaseModel):
    mode: str = "paper"
    n_trials: int = 50
    n_sims: int = 10000


class TrainGAN(BaseModel):
    mode: str = "paper"
    epochs: int = 100


class SimulateScenarios(BaseModel):
    config: Dict[str, Any]
    n_sims: int = 10000


async def fetch_trade_history(key: str, limit: int = 1000) -> list:
    try:
        trades = r.lrange(key, 0, limit - 1)
        return [json.loads(t) for t in trades]
    except Exception:
        return []


@app.post("/optimize/params")
async def optimize_params(params: OptimizeParams):
    key = f"audit:trade_history:{params.mode}"
    trades = await fetch_trade_history(key)

    if not trades:
        return {"error": "No trade history found", "mode": params.mode}

    def objective(config):
        pnl_sims = simulator.run(trades, config, params.n_sims)
        return {
            "pnl_mean": float(np.mean(pnl_sims)),
            "sharpe": float(np.mean(pnl_sims) / np.std(pnl_sims)) if np.std(pnl_sims) > 0 else 0
        }

    best_params, best_value = optimizer.optimize(objective, params.n_trials)

    r.set("cognitive:optimal_params", json.dumps(best_params))

    return {
        "best_params": best_params,
        "expected_sharpe": best_value,
        "n_trials": params.n_trials
    }


@app.post("/train/gan")
async def train_gan(params: TrainGAN):
    key = f"audit:trade_history:{params.mode}"
    trades = await fetch_trade_history(key)

    if not trades:
        return {"error": "No trade history for training", "mode": params.mode}

    weights = simulator.train_gan(trades, params.epochs)

    os.makedirs("/models", exist_ok=True)
    np.save("/models/gan_weights.npy", weights)

    return {"status": "trained", "epochs": params.epochs, "trade_samples": len(trades)}


@app.post("/simulate/scenarios")
async def simulate_scenarios(params: SimulateScenarios):
    key = f"audit:trade_history:{params.mode}" if hasattr(params, 'mode') else "audit:trade_history:paper"
    trades = await fetch_trade_history(key)

    pnl_sims = simulator.run(trades, params.config, params.n_sims)

    return {
        "stats": {
            "pnl_mean": float(np.mean(pnl_sims)),
            "pnl_std": float(np.std(pnl_sims)),
            "max_drawdown": float(simulator.max_drawdown(pnl_sims)),
            "win_rate": float(np.sum(pnl_sims > 0) / len(pnl_sims))
        },
        "n_sims": params.n_sims
    }


@app.get("/recommend/action")
async def recommend_action(symbol: str = "BTCUSDT"):
    regime = r.get(f"regime:{symbol}") or "UNKNOWN"
    optimal = r.get("cognitive:optimal_params")
    params = json.loads(optimal) if optimal else {}

    recommendation = "HOLD"
    if regime == "HIGH_VOL_TREND" and params.get("rsiTrigger", 50) < 35:
        recommendation = "BUY"
    elif regime == "LOW_VOL_RANGE":
        recommendation = "HOLD"

    return {
        "symbol": symbol,
        "regime": regime,
        "recommendation": recommendation,
        "params": params
    }


@app.get("/health")
async def health():
    return {"status": "ok", "service": "etherai-brain"}


# Prometheus metrics
OPTIMIZATION_REQUESTS = Counter('etherai_brain_optimization_total', 'Total optimization requests')
OPTIMIZATION_SUCCESS = Counter('etherai_brain_optimization_success_total', 'Successful optimizations')
OPTIMIZATION_ERRORS = Counter('etherai_brain_optimization_errors_total', 'Failed optimizations')
OPTIMIZATION_DURATION = Histogram('etherai_brain_optimization_duration_seconds', 'Optimization duration')
RECOMMENDATION_REQUESTS = Counter('etherai_brain_recommendation_total', 'Total recommendation requests')


@app.get("/metrics")
async def metrics():
    """Prometheus metrics endpoint"""
    RECOMMENDATION_REQUESTS.inc()
    return Response(content=generate_latest(), media_type=CONTENT_TYPE_LATEST)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)