"""
Oracle Eye - Regime Detection FastAPI Service
Detecta regímenes de mercado en tiempo real para EtherAI AgentTrade OS v8.2

Endpoints:
- GET /regime/{symbol}     - Régimen individual
- GET /regime/batch       - Todos los regímenes
- GET /regime/all       - Features + régimen
- POST /regime/train    - Reentrenar modelo
- GET /health          - Health check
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
from feature_extractor import MarketFeatureExtractor
from regime_detector import RegimeDetector


# ========================
# CONFIGURATION
# ========================
REDIS_HOST = os.getenv('REDIS_HOST', '127.0.0.1')
REDIS_PORT = int(os.getenv('REDIS_PORT', 6379))
BINANCE_REST_URL = os.getenv('BINANCE_REST_URL', 'https://api.binance.com')

# Símbolos prioritize
ELITE_SYMBOLS = [
    'BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 
    'DOGEUSDT', 'WIFUSDT', 'PEPEUSDT', 'AVAXUSDT',
    'LINKUSDT', 'NEARUSDT', 'ARB', 'SUI', 'APT', 'RNDR', 'INJ'
]

# Model path
MODEL_PATH = os.getenv('MODEL_PATH', './models/regime_kmeans.pkl')


# ========================
# LIFECYCLE
# ========================
@asynccontextmanager
async def lifespan(app: FastAPI):
    """Lifespan context manager for startup/shutdown"""
    # Startup
    print("[OracleEye] 🚀 Iniciando Oracle Eye service...")
    
    # Initialize redis
    app.state.redis = await aioredis.from_url(
        f"redis://{REDIS_HOST}:{REDIS_PORT}/0",
        encoding="utf-8",
        decode_responses=True
    )
    
    # Initialize feature extractor
    app.state.extractor = MarketFeatureExtractor(BINANCE_REST_URL)
    
    # Initialize regime detector
    app.state.detector = RegimeDetector(MODEL_PATH)
    
    # Start Redis Listener background task
    app.state.listener_task = asyncio.create_task(redis_listener(app))
    
    print("[OracleEye] ✅ Componentes inicializados y Listener activo")
    
    yield
    
    # Shutdown
    print("[OracleEye] 🛑 Cerrando Oracle Eye...")
    if hasattr(app.state, 'listener_task'):
        app.state.listener_task.cancel()
        try:
            await app.state.listener_task
        except asyncio.CancelledError:
            pass
            
    if app.state.redis:
        await app.state.redis.close()
    if app.state.extractor:
        app.state.extractor.close()
    print("[OracleEye] 🔴 Cerrado")


async def redis_listener(app: FastAPI):
    """Listen for real-time signals and cache indicators"""
    print("[OracleEye] 🎧 Iniciando listener de señales Redis...")
    pubsub = app.state.redis.pubsub()
    await pubsub.subscribe("SIGNAL_DETECTED")
    
    try:
        async for message in pubsub.listen():
            if message["type"] == "message":
                try:
                    data = json.loads(message["data"])
                    symbol = data.get("symbol")
                    if symbol:
                        # Cache features for 5 minutes
                        cache_key = f"oracle:features:{symbol}"
                        # Extraer indicadores de la señal
                        features = {
                            "rsi": data.get("rsi", 50),
                            "atr_pct": (float(data.get("atr", 0)) / float(data.get("price", 1)) * 100) if data.get("atr") else 0.02,
                            "volume": data.get("volume", 0),
                            "hot_score": data.get("hotScore", 50),
                            "timestamp": data.get("timestamp", int(datetime.now().timestamp() * 1000))
                        }
                        await app.state.redis.set(cache_key, json.dumps(features), ex=300)
                except Exception as e:
                    print(f"[OracleEye] ❌ Error en listener: {e}")
    except asyncio.CancelledError:
        print("[OracleEye] 🛑 Listener cancelado")
    finally:
        await pubsub.unsubscribe("SIGNAL_DETECTED")


# ========================
# FASTAPI APP
# ========================
app = FastAPI(
    title="Oracle Eye - Regime Detection",
    description="Detecta regímenes de mercado en tiempo real para EtherAI",
    version="8.2.0",
    lifespan=lifespan
)


# ========================
# Pydantic Models
# ========================
class RegimeResponse(BaseModel):
    symbol: str
    regime: str
    description: str
    confidence: float
    action: str
    timestamp: int


class BatchRegimeResponse(BaseModel):
    results: List[RegimeResponse]
    count: int
    processing_time_ms: float


class FeatureResponse(BaseModel):
    symbol: str
    features: Dict
    regime: str
    confidence: float
    timestamp: int


class TrainRequest(BaseModel):
    correct_regime: Optional[str] = None


class TrainResponse(BaseModel):
    success: bool
    message: str


# ========================
# ENDPOINTS
# ========================
@app.get("/")
async def root():
    """Root endpoint"""
    return {
        "service": "Oracle Eye - Regime Detection",
        "version": "8.2.0",
        "status": "running",
        "endpoints": [
            "/regime/{symbol}",
            "/regime/batch",
            "/regime/all",
            "/regime/train",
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
    
    return {
        "status": "healthy" if redis_status == "connected" else "degraded",
        "redis": redis_status,
        "model_loaded": app.state.detector.is_trained if hasattr(app.state, 'detector') else False,
        "timestamp": int(datetime.now().timestamp() * 1000)
    }


@app.get("/regime/{symbol}", response_model=RegimeResponse)
async def get_regime(symbol: str):
    """
    Detectar régimen de mercado para un símbolo específico
    
    Returns:
        - regime: HIGH_VOL_TREND, LOW_VOL_RANGE, CHOPPY, FLASH_CRASH, BREAKOUT
        - confidence: 0-1
        - action: AGGRESSIVE, CONSERVATIVE, NEUTRAL, DEFENSIVE
    """
    symbol = symbol.upper()
    
    # Validate symbol
    if not symbol.endswith('USDT') and not symbol.endswith('BTC'):
        # Auto-add USDT
        symbol = symbol + 'USDT'
    
    try:
        # Extract features
        features = await app.state.extractor.extract_features(symbol, app.state.redis)
        
        if features['status'] != 'success':
            raise HTTPException(
                status_code=404,
                detail=f"No se pudieron obtener datos para {symbol}"
            )
        
        # Detect regime
        regime_info, confidence = app.state.detector.detect_regime(features['features'])
        
        # Publish to Redis
        regime_key = f"cognitive:regime:{symbol}"
        regime_data = {
            'regime': regime_info['name'],
            'confidence': confidence,
            'description': regime_info['description'],
            'action': regime_info['action'],
            'timestamp': features['timestamp']
        }
        
        await app.state.redis.set(regime_key, json.dumps(regime_data), ex=300)  # 5 min TTL
        
        # Also publish to channel for real-time subscribers
        await app.state.redis.publish(f"regime:{symbol}", json.dumps(regime_data))
        
        return RegimeResponse(
            symbol=symbol,
            regime=regime_info['name'],
            description=regime_info['description'],
            confidence=confidence,
            action=regime_info['action'],
            timestamp=features['timestamp']
        )
        
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/regime/batch", response_model=BatchRegimeResponse)
async def get_batch_regimes(
    symbols: str = Query(default=None, description="Comma-separated symbols")
):
    """
    Detectar régimen para múltiples símbolos
    
    Si no se especifica símbolos, usa ELITE_SYMBOLS por defecto
    """
    start_time = datetime.now()
    
    # Parse symbols
    if symbols:
        symbol_list = [s.strip().upper() for s in symbols.split(',')]
    else:
        symbol_list = ELITE_SYMBOLS[:10]  # Limit to 10 for performance
    
    results = []
    
    for symbol in symbol_list:
        try:
            # Ensure USDT suffix
            if not symbol.endswith('USDT'):
                symbol = symbol + 'USDT'
            
            # Extract features
            features = await app.state.extractor.extract_features(symbol, app.state.redis)
            
            if features['status'] != 'success':
                continue
            
            # Detect regime
            regime_info, confidence = app.state.detector.detect_regime(features['features'])
            
            results.append(RegimeResponse(
                symbol=symbol,
                regime=regime_info['name'],
                description=regime_info['description'],
                confidence=confidence,
                action=regime_info['action'],
                timestamp=features['timestamp']
            ))
            
        except Exception as e:
            print(f"[Batch] Error with {symbol}: {e}")
            continue
    
    # Calculate processing time
    processing_time = (datetime.now() - start_time).total_seconds() * 1000
    
    return BatchRegimeResponse(
        results=results,
        count=len(results),
        processing_time_ms=round(processing_time, 2)
    )


@app.get("/regime/all", response_model=List[FeatureResponse])
async def get_all_features():
    """Obtener TODOS los features + regímenes para símbolos elite"""
    results = []
    
    for symbol in ELITE_SYMBOLS:
        try:
            # Extract full features
            features = await app.state.extractor.extract_features(symbol, app.state.redis)
            
            if features['status'] != 'success':
                continue
            
            # Detect regime
            regime_info, confidence = app.state.detector.detect_regime(features['features'])
            
            results.append(FeatureResponse(
                symbol=symbol,
                features=features['features'],
                regime=regime_info['name'],
                confidence=confidence,
                timestamp=features['timestamp']
            ))
            
        except Exception as e:
            print(f"[All] Error with {symbol}: {e}")
            continue
    
    return results


@app.post("/regime/train", response_model=TrainResponse)
async def train_model(request: TrainRequest = None):
    """
    Reentrenar el modelo de régimen
    
    En uso real, esto ajustaría los centroides basada en datos históricos
    """
    try:
        if request and request.correct_regime:
            # Online learning con feedback
            # Fetch latest features para todos los símbolos
            for symbol in ELITE_SYMBOLS[:5]:
                features = await app.state.extractor.extract_features(symbol, app.state.redis)
                if features['status'] == 'success':
                    app.state.detector.train_online(
                        features['features'], 
                        request.correct_regime
                    )
        
        # Save model
        app.state.detector.save_model()
        
        return TrainResponse(
            success=True,
            message="Modelo reentrenado y guardado"
        )
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/regime/distribution")
async def get_regime_distribution():
    """Obtener distribución de regímenes actuales"""
    distribution = {regime: 0 for regime in [
        'HIGH_VOL_TREND', 'LOW_VOL_RANGE', 'CHOPPY', 
        'FLASH_CRASH', 'BREAKOUT', 'UNKNOWN'
    ]}
    
    # Fetch current regimes from Redis
    for symbol in ELITE_SYMBOLS:
        key = f"cognitive:regime:{symbol}"
        data = await app.state.redis.get(key)
        
        if data:
            regime = json.loads(data).get('regime', 'UNKNOWN')
            distribution[regime] = distribution.get(regime, 0) + 1
    
    return {
        "distribution": distribution,
        "timestamp": int(datetime.now().timestamp() * 1000)
    }


@app.get("/symbols")
async def get_symbols():
    """Obtener lista de símbolos soportados"""
    return {
        "symbols": ELITE_SYMBOLS,
        "count": len(ELITE_SYMBOLS)
    }


# ========================
# MAIN
# ========================
if __name__ == "__main__":
    port = int(os.getenv("PORT", 8001))
    
    print(f"[OracleEye] 🎯 Iniciando en puerto {port}")
    
    uvicorn.run(
        app,
        host="0.0.0.0",
        port=port,
        log_level="info"
    )