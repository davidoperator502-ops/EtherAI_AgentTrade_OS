from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
import numpy as np
import redis
import os
import pickle
from sklearn.cluster import KMeans
from sklearn.preprocessing import StandardScaler

app = FastAPI()

REDIS_HOST = os.getenv("REDIS_HOST", "127.0.0.1")
MODEL_PATH = os.getenv("MODEL_PATH", "/models/regime_detector.pkl")

r = redis.Redis(host=REDIS_HOST, port=6379, decode_responses=True)

REGIMES = {
    0: "HIGH_VOL_TREND",
    1: "LOW_VOL_RANGE",
    2: "CHOPPY",
    3: "FLASH_CRASH",
    4: "SIDELINES"
}

kmeans = None
scaler = StandardScaler()


def load_model():
    global kmeans, scaler
    try:
        with open(MODEL_PATH, "rb") as f:
            data = pickle.load(f)
            kmeans = data["model"]
            scaler = data["scaler"]
    except FileNotFoundError:
        kmeans = KMeans(n_clusters=5, random_state=42, n_init=10)
        X = np.random.randn(1000, 4)
        scaler.fit(X)
        kmeans.fit(scaler.transform(X))


@app.on_event("startup")
async def startup():
    load_model()


async def fetch_features(symbol: str) -> np.ndarray:
    try:
        rsi = float(r.get(f"indicators:rsi:{symbol}") or 50)
        atr = float(r.get(f"indicators:atr:{symbol}") or 0.02)
        volume = float(r.get(f"indicators:volume_delta:{symbol}") or 0)
        spread = float(r.get(f"indicators:bid_ask_spread:{symbol}") or 0.001)
        return np.array([rsi, atr, volume, spread])
    except Exception:
        return np.array([50, 0.02, 0, 0.001])


@app.get("/regime/{symbol}")
async def get_regime(symbol: str):
    features = await fetch_features(symbol)
    scaled = scaler.transform([features])
    cluster = kmeans.predict(scaled)[0]
    
    # Get distances to all centroids and convert to pseudo-probabilities
    distances = kmeans.transform(scaled)[0]
    probs = 1 / (distances + 1e-10)  # Inverse distance as pseudo-probability
    probs = probs / probs.sum()  # Normalize to sum to 1
    
    regime = REGIMES[cluster]
    confidence = float(probs.max())

    payload = {"regime": regime, "confidence": confidence, "symbol": symbol}
    r.set(f"regime:{symbol}", str(regime))
    r.publish(f"regime:{symbol}", str(regime))

    return {"regime": regime, "confidence": confidence, "features": features.tolist()}


@app.get("/regime/batch")
async def get_all_regimes():
    symbols = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "AVAXUSDT"]
    results = {}
    for symbol in symbols:
        try:
            results[symbol] = await get_regime(symbol)
        except Exception as e:
            results[symbol] = {"error": str(e)}
    return results


@app.post("/regime/train")
async def train_model():
    global kmeans, scaler
    symbols = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "AVAXUSDT"]
    X = []
    for _ in range(200):
        for symbol in symbols:
            features = await fetch_features(symbol)
            X.append(features)
    X = np.array(X)
    scaler = StandardScaler()
    X_scaled = scaler.fit_transform(X)
    kmeans = KMeans(n_clusters=5, random_state=42, n_init=10)
    kmeans.fit(X_scaled)

    os.makedirs("/models", exist_ok=True)
    with open(MODEL_PATH, "wb") as f:
        pickle.dump({"model": kmeans, "scaler": scaler}, f)

    return {"status": "trained", "clusters": 5}


@app.get("/health")
async def health():
    return {"status": "ok", "service": "oracle-eye"}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)