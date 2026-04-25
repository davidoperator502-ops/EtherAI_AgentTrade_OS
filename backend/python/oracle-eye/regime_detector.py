import numpy as np
from sklearn.cluster import KMeans
from sklearn.preprocessing import StandardScaler
from typing import Tuple, Dict
import pickle

REGIMES = {
    0: "HIGH_VOL_TREND",
    1: "LOW_VOL_RANGE",
    2: "CHOPPY",
    3: "FLASH_CRASH",
    4: "SIDELINES"
}

REGIME_COLORS = {
    "HIGH_VOL_TREND": "#00FF00",
    "LOW_VOL_RANGE": "#0000FF",
    "CHOPPY": "#FFA500",
    "FLASH_CRASH": "#FF0000",
    "SIDELINES": "#808080"
}


class RegimeDetector:
    def __init__(self, n_clusters: int = 5):
        self.n_clusters = n_clusters
        self.kmeans = KMeans(n_clusters=n_clusters, random_state=42, n_init=10)
        self.scaler = StandardScaler()
        self.is_fitted = False

    def fit(self, X: np.ndarray):
        X_scaled = self.scaler.fit_transform(X)
        self.kmeans.fit(X_scaled)
        self.is_fitted = True

    def predict(self, features: np.ndarray) -> Tuple[int, float]:
        if not self.is_fitted:
            raise RuntimeError("Model not fitted")
        scaled = self.scaler.transform([features])
        cluster = self.kmeans.predict(scaled)[0]
        probs = self.kmeans.predict_proba(scaled)[0]
        confidence = probs.max()
        return cluster, confidence

    def predict_regime(self, features: np.ndarray) -> str:
        cluster, _ = self.predict(features)
        return REGIMES[cluster]

    def save(self, path: str):
        with open(path, "wb") as f:
            pickle.dump({
                "model": self.kmeans,
                "scaler": self.scaler,
                "is_fitted": self.is_fitted
            }, f)

    def load(self, path: str):
        with open(path, "rb") as f:
            data = pickle.load(f)
            self.kmeans = data["model"]
            self.scaler = data["scaler"]
            self.is_fitted = data["is_fitted"]


def get_regime_description(regime: str) -> Dict[str, str]:
    descriptions = {
        "HIGH_VOL_TREND": "Alta volatilidad con tendencia definida",
        "LOW_vol_RANGE": "Baja volatilidad en rango lateral",
        "CHOPPY": "Movimientos erráticos sin dirección clara",
        "FLASH_CRASH": "Caída rápida y violenta",
        "SIDELINES": "Mercado en espera"
    }
    return {
        "name": regime,
        "description": descriptions.get(regime, "Unknown"),
        "color": REGIME_COLORS.get(regime, "#FFFFFF")
    }