import redis
import numpy as np
from typing import Dict, List

r = redis.Redis(host="127.0.0.1", port=6379, decode_responses=True)


def extract_rsi(symbol: str, period: int = 14) -> float:
    try:
        return float(r.get(f"indicators:rsi:{symbol}") or 50.0)
    except Exception:
        return 50.0


def extract_atr(symbol: str, period: int = 14) -> float:
    try:
        return float(r.get(f"indicators:atr:{symbol}") or 0.02)
    except Exception:
        return 0.02


def extract_volume_delta(symbol: str) -> float:
    try:
        return float(r.get(f"indicators:volume_delta:{symbol}") or 0.0)
    except Exception:
        return 0.0


def extract_bid_ask_spread(symbol: str) -> float:
    try:
        return float(r.get(f"indicators:bid_ask_spread:{symbol}") or 0.001)
    except Exception:
        return 0.001


def extract_all_features(symbol: str) -> List[float]:
    return [
        extract_rsi(symbol),
        extract_atr(symbol),
        extract_volume_delta(symbol),
        extract_bid_ask_spread(symbol)
    ]


def normalize_features(features: np.ndarray, scaler) -> np.ndarray:
    return scaler.transform([features])[0]