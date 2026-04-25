"""
EtherAI-Brain - FastAPI Service
Optimización Bayesiana + RL para EtherAI AgentTrade OS v8.2

Endpoints:
- POST /optimize/params    - Optimización Bayesiana
- GET /simulate/scenarios - Simular escenarios
- POST /train/gan        - Entrenar GAN Digital Twin
- GET /recommend/action   - Recomendación de acción
- GET /analyze/history   - Analizar historial
- GET /health           - Health check
"""
import os
import asyncio
import json
from datetime import datetime
from typing import Dict, List, Optional
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import JSONResponse
import uvicorn
import redis.asyncio as aioredis
from pydantic import BaseModel

# Import local modules
from bayesian_optimizer import BayesianOptimizer, ParameterOptimizer
from trading_simulator import TradingSimulator, TradeHistoryAnalyzer


# ========================
# CONFIGURATION
# ========================
REDIS_HOST = os.getenv('REDIS_HOST', '127.0.0.1')
REDIS_PORT = int(os.getenv('REDIS_PORT', 6379))

MODEL_PATH = os.getenv('MODEL_PATH', './models/gan_weights.pt')


# ========================
# LIFECYCLE
# ========================
@asynccontextmanager
async def lifespan(app: FastAPI):
    """Lifespan context manager"""
    # Startup
    print("[EtherAI-Brain] 🧠 Iniciando EtherAI-Brain...")
    
    # Initialize Redis
    app.state.redis = await aioredis.from_url(
        f"redis://{REDIS_HOST}:{REDIS_PORT}/0",
        encoding="utf-8",
        decode_responses=True
    )
    
    # Initialize modules
    app.state.optimizer = ParameterOptimizer()
    app.state.simulator = TradingSimulator()
    app.state.analyzer = TradeHistoryAnalyzer()
    
    # Load historical trades
    try:
        trades = await app.state.redis.lrange('audit:trade_history:paper', 0, 999)
        if trades:
            trade_data = []
            for t in trades:
                try:
                    trade_data.append(json.loads(t))
                except:
                    pass
            app.state.analyzer.add_trades(trade_data)
            app.state.simulator.load_historical_trades(trade_data)
    except Exception as e:
        print(f"[EtherAI-Brain] ⚠️ Error loading trades: {e}")
    
    print("[EtherAI-Brain] ✅ Componentes inicializados")
    
    yield
    
    # Shutdown
    print("[EtherAI-Brain] 🛑 Cerrando EtherAI-Brain...")
    if app.state.redis:
        await app.state.redis.close()
    print("[EtherAI-Brain] 🔴 Cerrado")


# ========================
# FASTAPI APP
# ========================
app = FastAPI(
    title="EtherAI-Brain - RL & Optimization",
    description="Optimización Bayesiana + GAN para EtherAI",
    version="8.2.0",
    lifespan=lifespan
)


# ========================
# Pydantic Models
# ========================
class OptimizeRequest(BaseModel):
    n_trials: int = 50
    symbol: Optional[str] = None


class OptimizeResponse(BaseModel):
    success: bool
    best_params: Dict
    expected_sharpe: float
    n_trials: int
    timestamp: int


class SimulateRequest(BaseModel):
    params: Dict
    n_scenarios: int = 10000


class SimulateResponse(BaseModel):
    n_scenarios: int
    params: Dict
    pnl_mean: float
    pnl_std: float
    sharpe_ratio: float
    win_rate: float
    max_drawdown: float
    timestamp: int


class CompareRequest(BaseModel):
    params_a: Dict
    params_b: Dict
    n_scenarios: int = 5000


class CompareResponse(BaseModel):
    winner: str
    confidence: str
    result_a: Dict
    result_b: Dict


class RecommendResponse(BaseModel):
    action: str
    params: Dict
    confidence: str
    reason: str
    risk_level: str


# ========================
# ENDPOINTS
# ========================
@app.get("/")
async def root():
    """Root endpoint"""
    return {
        "service": "EtherAI-Brain - RL & Optimization",
        "version": "8.2.0",
        "status": "running",
        "endpoints": [
            "/optimize/params",
            "/simulate/scenarios",
            "/compare/params",
            "/recommend/action",
            "/analyze/history",
            "/health"
        ]
    }


@app.get("/health")
async def health():
    """Health check"""
    redis_status = "disconnected"
    try:
        if app.state.redis:
            await app.state.redis.ping()
            redis_status = "connected"
    except:
        pass
    
    has_trades = len(app.state.analyzer.trades) > 0
    
    return {
        "status": "healthy" if redis_status == "connected" else "degraded",
        "redis": redis_status,
        "trades_loaded": has_trades,
        "timestamp": int(datetime.now().timestamp() * 1000)
    }


@app.post("/optimize/params", response_model=OptimizeResponse)
async def optimize_params(request: OptimizeRequest):
    """
    Ejecutar optimización Bayesiana sobre parámetros
    
    1. Lee trade history desde Redis
    2. Optimiza usando Optuna TPE
    3. Guarda mejores params en Redis
    """
    try:
        # Run optimization
        result = await app.state.optimizer.optimize_from_redis(
            app.state.redis,
            n_trials=request.n_trials
        )
        
        return OptimizeResponse(
            success=True,
            best_params=result['best_params'],
            expected_sharpe=result['expected_sharpe'],
            n_trials=result['n_trials'],
            timestamp=result['timestamp']
        )
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/simulate/scenarios", response_model=SimulateResponse)
async def simulate_scenarios(
    rsi_trigger: int = Query(default=30),
    hot_threshold: float = Query(default=45),
    atr_multiplier: float = Query(default=2.5),
    max_positions: int = Query(default=10),
    trailing_multiplier: float = Query(default=1.0),
    n_scenarios: int = Query(default=10000)
):
    """
    Simular escenarios con parámetros dados
    
    Genera 10,000 escenarios sintéticos y calcula métricas
    """
    params = {
        'rsi_trigger': rsi_trigger,
        'hot_threshold': hot_threshold,
        'atr_multiplier': atr_multiplier,
        'max_positions': max_positions,
        'trailing_multiplier': trailing_multiplier
    }
    
    try:
        result = app.state.simulator.generate_scenarios(
            params,
            n_scenarios=n_scenarios
        )
        
        return SimulateResponse(
            n_scenarios=result['n_scenarios'],
            params=params,
            pnl_mean=result['pnl_mean'],
            pnl_std=result['pnl_std'],
            sharpe_ratio=result['sharpe_ratio'],
            win_rate=result['win_rate'],
            max_drawdown=result['max_drawdown'],
            timestamp=result['timestamp']
        )
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/compare/params", response_model=CompareResponse)
async def compare_params(request: CompareRequest):
    """
    Comparar dos sets de parámetros
    """
    try:
        result = app.state.simulator.compare_params(
            request.params_a,
            request.params_b,
            request.n_scenarios
        )
        
        return CompareResponse(
            winner=result['winner'],
            confidence=result['confidence'],
            result_a=result['result_a'],
            result_b=result['result_b']
        )
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/recommend/action", response_model=RecommendResponse)
async def recommend_action():
    """
    Obtener recomendación de acción basada en optimización
    
    Returns recommendation de params óptimos + reason
    """
    try:
        # Get recommendations from optimizer
        recs = app.state.optimizer.get_recommendations()
        
        # Determine action based on params
        sharpe = recs.get('expected_sharpe', 0)
        confidence = recs.get('confidence', 'low')
        
        # Action logic
        if sharpe > 2.0:
            action = 'AGGRESSIVE'
            risk_level = 'HIGH'
            reason = 'Sharpe Ratio alto (>2.0), permitiendo mayor exposición'
        elif sharpe > 1.0:
            action = 'MODERATE'
            risk_level = 'MEDIUM'
            reason = 'Sharpe Ratio aceptable (1.0-2.0), manteniendo exposición normal'
        elif sharpe > 0.5:
            action = 'CONSERVATIVE'
            risk_level = 'LOW'
            reason = 'Sharpe Ratio bajo (0.5-1.0), reduciendo exposición'
        else:
            action = 'DEFENSIVE'
            risk_level = 'MINIMAL'
            reason = 'Sharpe Ratio muy bajo (<0.5), postura defensiva'
        
        return RecommendResponse(
            action=action,
            params=recs,
            confidence=confidence,
            reason=reason,
            risk_level=risk_level
        )
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/analyze/history")
async def analyze_history():
    """
    Analizar historial de trades
    """
    try:
        summary = app.state.analyzer.get_summary()
        by_symbol = app.state.analyzer.get_by_symbol()
        by_trigger = app.state.analyzer.get_by_trigger()
        
        return {
            'summary': summary,
            'by_symbol': by_symbol['by_symbol'],
            'by_trigger': by_trigger['by_trigger'],
            'timestamp': int(datetime.now().timestamp() * 1000)
        }
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/stress/test")
async def stress_test(
    rsi_trigger: int = Query(default=30),
    hot_threshold: float = Query(default=45),
    atr_multiplier: float = Query(default=2.5)
):
    """
    Stress test bajo condiciones extremas
    """
    params = {
        'rsi_trigger': rsi_trigger,
        'hot_threshold': hot_threshold,
        'atr_multiplier': atr_multiplier
    }
    
    result = app.state.simulator.stress_test(params)
    
    return {
        'params': params,
        'scenarios': result,
        'timestamp': int(datetime.now().timestamp() * 1000)
    }


@app.get("/params/current")
async def get_current_params():
    """Obtener parámetros actuales de Redis"""
    try:
        # Fetch desde Redis
        current = await app.state.redis.get('cognitive:hot_threshold')
        optimal = await app.state.redis.get('cognitive:optimal_params')
        last_good = await app.state.redis.get('cognitive:last_good_params')
        
        return {
            'hot_threshold': current or '45',
            'optimal_params': json.loads(optimal) if optimal else None,
            'last_good_params': json.loads(last_good) if last_good else None,
            'timestamp': int(datetime.now().timestamp() * 1000)
        }
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ========================
# MAIN
# ========================
if __name__ == "__main__":
    port = int(os.getenv("PORT", 8002))
    
    print(f"[EtherAI-Brain] 🧠 Iniciando en puerto {port}")
    
    uvicorn.run(
        app,
        host="0.0.0.0",
        port=port,
        log_level="info"
    )