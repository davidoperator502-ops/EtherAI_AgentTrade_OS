"""
Oracle Eye - Regime Detection Module
K-Means clustering para detección de régimen de mercado en tiempo real
"""
import numpy as np
import joblib
import os
from typing import Dict, List, Tuple, Optional
from sklearn.cluster import KMeans
from sklearn.preprocessing import StandardScaler
import json


# Definición de regímenes del mercado
REGIMES = {
    0: {
        'name': 'HIGH_VOL_TREND',
        'description': 'Tendencia de alta volatilidad',
        'color': 'red',
        'action': 'AGGRESSIVE'
    },
    1: {
        'name': 'LOW_VOL_RANGE',
        'description': 'Rango de baja volatilidad',
        'color': 'blue',
        'action': 'CONSERVATIVE'
    },
    2: {
        'name': 'CHOPPY',
        'description': 'Mercado lateral/choppy',
        'color': 'yellow',
        'action': 'NEUTRAL'
    },
    3: {
        'name': 'FLASH_CRASH',
        'description': 'Caída rápida / Flash crash',
        'color': 'purple',
        'action': 'DEFENSIVE'
    },
    4: {
        'name': 'BREAKOUT',
        'description': 'Breakout de resistencia',
        'color': 'green',
        'action': 'AGGRESSIVE'
    }
}


class RegimeDetector:
    """
    Detector de régimen de mercado usando K-Means clustering
    """
    
    def __init__(self, model_path: str = './models/regime_kmeans.pkl'):
        self.model_path = model_path
        self.n_clusters = 5
        self.kmeans = None
        self.scaler = StandardScaler()
        self.is_trained = False
        
        # Feature names para debug
        self.feature_names = [
            'rsi', 'atr_pct', 'volume_delta', 
            'bid_ask_spread', 'imbalance', 'momentum', 'price_change_24h'
        ]
        
        # Feature ranges para normalización
        self.feature_mins = np.array([0, 0, -100, 0, -1, -50, -20])
        self.feature_maxs = np.array([100, 10, 100, 1, 1, 50, 20])
        
        # Load existing model if available
        if os.path.exists(model_path):
            self.load_model()
        else:
            # Train initial model with default centroids
            self._init_default_model()
    
    def _init_default_model(self):
        """Inicializar modelo con centroides predefinidas"""
        # Centroides representativos de cada régimen
        # [RSI, ATR%, VolDelta, Spread, Imbalance, Momentum, PriceChange]
        initial_centroids = np.array([
            [70, 3.5, 50, 0.2, 0.3, 5, 5],      # 0: High Vol Trend
            [45, 1.0, 0, 0.05, 0, 0, 0],              # 1: Low Vol Range
            [50, 2.0, 10, 0.1, 0.1, 1, 1],               # 2: Choppy
            [30, 5.0, -30, 0.5, -0.5, -10, -10],         # 3: Flash Crash
            [65, 2.5, 80, 0.15, 0.4, 8, 8]              # 4: Breakout
        ])
        
        # Normalize centroids
        normalized = self._normalize_vectors(initial_centroids)
        
        self.kmeans = KMeans(
            n_clusters=self.n_clusters,
            init=normalized,
            n_init=1,
            max_iter=10
        )
        
        # Fit con los centroids normalizados
        self.kmeans.fit(normalized)
        
        # Fit scaler con datos sintéticos
        training_data = np.random.randn(500, 7) * 0.5 + 0.5
        self.scaler.fit(training_data)
        
        self.is_trained = True
        print("[RegimeDetector] Modelo inicializado con centroides por defecto")
    
    def _normalize_vectors(self, vectors: np.ndarray) -> np.ndarray:
        """Normalizar vectors usando feature ranges"""
        # Clip a rangos conocidos
        clipped = np.clip(vectors, self.feature_mins, self.feature_maxs)
        # Normalize a 0-1
        normalized = (clipped - self.feature_mins) / (self.feature_maxs - self.feature_mins)
        return normalized
    
    def _denormalize_cluster(self, cluster_id: int) -> Dict:
        """Obtener características típicas de un cluster"""
        if self.kmeans is None:
            return REGIMES.get(cluster_id, REGIMES[2])
        
        centroid = self.kmeans.cluster_centers_[cluster_id]
        # Denormalize approx
        real_values = centroid * (self.feature_maxs - self.feature_mins) + self.feature_mins
        
        # Map cluster a régimen basado en características dominantes
        rsi = real_values[0]
        atr = real_values[1]
        momentum = real_values[5]
        change = real_values[6]
        
        # Clasificación heuristic
        if atr > 3.0 and change < -3:
            return REGIMES[3]  # Flash Crash
        elif atr > 2.5 and abs(momentum) > 3:
            return REGIMES[0]  # High Vol Trend
        elif atr < 1.5:
            return REGIMES[1]  # Low Vol Range
        elif abs(momentum) < 2 and abs(change) < 2:
            return REGIMES[2]  # Choppy
        else:
            return REGIMES[4]  # Breakout
    
    def detect_regime(self, features: Dict) -> Tuple[Dict, float]:
        """
        Detectar régimen dado un feature vector
        
        Returns:
            (regime_info, confidence)
        """
        if not self.is_trained:
            return REGIMES[2], 0.5
        
        try:
            # Extraer vector de features
            feature_list = [
                features.get('rsi', 50),
                features.get('atr_pct', 2),
                features.get('volume_delta', 0),
                features.get('bid_ask_spread', 0.1),
                features.get('imbalance', 0),
                features.get('momentum', 0),
                features.get('price_change_24h', 0)
            ]
            
            # Normalize
            vector = np.array(feature_list).reshape(1, -1)
            normalized = self._normalize_vectors(vector)
            
            # Predict cluster
            cluster = self.kmeans.predict(normalized)[0]
            
            # Calcular distancia al centroide (confidence)
            distances = self.kmeans.transform(normalized)[0]
            min_distance = distances[cluster]
            max_distance = distances.max()
            
            # Confidence: más cercano al centroide = más confident
            if max_distance > 0:
                confidence = 1.0 - (min_distance / max_distance)
            else:
                confidence = 0.8
            
            confidence = max(0.5, min(0.95, confidence))
            
            # Get regime info
            regime = self._denormalize_cluster(cluster)
            
            return regime, confidence
            
        except Exception as e:
            print(f"[RegimeDetector] Error: {e}")
            return REGIMES[2], 0.5
    
    def detect_batch(self, features_list: List[Dict]) -> List[Dict]:
        """Detectar régimen para múltiples símbolos"""
        results = []
        
        for features in features_list:
            regime, confidence = self.detect_regime(features)
            results.append({
                'symbol': features.get('symbol', 'UNKNOWN'),
                'regime': regime,
                'confidence': confidence,
                'timestamp': features.get('timestamp', int(datetime.now().timestamp() * 1000))
            })
        
        return results
    
    def train_online(self, features: Dict, correct_regime: str = None) -> bool:
        """
        Entrenamiento online simple - ajustar centroides basado en nuevo dato
        """
        if not self.is_trained or correct_regime is None:
            return False
        
        try:
            # Simple: ajustar cluster assignment si hay feedback
            feature_list = [
                features.get('rsi', 50),
                features.get('atr_pct', 2),
                features.get('volume_delta', 0),
                features.get('bid_ask_spread', 0.1),
                features.get('imbalance', 0),
                features.get('momentum', 0),
                features.get('price_change_24h', 0)
            ]
            
            vector = np.array(feature_list).reshape(1, -1)
            normalized = self._normalize_vectors(vector)
            
            # Re-entrenar con nuevo punto (incremental simple)
            # Tomar el centroide más cercano y moverlo ligeramente hacia el nuevo punto
            cluster = self.kmeans.predict(normalized)[0]
            current_centroid = self.kmeans.cluster_centers_[cluster].copy()
            
            # Learning rate pequeño
            lr = 0.01
            new_centroid = current_centroid * (1 - lr) + normalized[0] * lr
            
            self.kmeans.cluster_centers_[cluster] = new_centroid
            
            print(f"[RegimeDetector] Centroide ajustado para régimen {correct_regime}")
            return True
            
        except Exception as e:
            print(f"[RegimeDetector] Training error: {e}")
            return False
    
    def save_model(self, path: str = None) -> bool:
        """Guardar modelo a disco"""
        path = path or self.model_path
        
        try:
            os.makedirs(os.path.dirname(path), exist_ok=True)
            
            model_data = {
                'kmeans': self.kmeans,
                'scaler': self.scaler,
                'n_clusters': self.n_clusters,
                'feature_mins': self.feature_mins,
                'feature_maxs': self.feature_maxs
            }
            
            joblib.dump(model_data, path)
            print(f"[RegimeDetector] Modelo guardado en {path}")
            return True
            
        except Exception as e:
            print(f"[RegimeDetector] Save error: {e}")
            return False
    
    def load_model(self, path: str = None) -> bool:
        """Cargar modelo desde disco"""
        path = path or self.model_path
        
        try:
            if os.path.exists(path):
                model_data = joblib.load(path)
                self.kmeans = model_data.get('kmeans')
                self.scaler = model_data.get('scaler')
                self.n_clusters = model_data.get('n_clusters', 5)
                self.feature_mins = model_data.get('feature_mins', self.feature_mins)
                self.feature_maxs = model_data.get('feature_maxs', self.feature_maxs)
                
                if self.kmeans is not None:
                    self.is_trained = True
                    print("[RegimeDetector] Modelo cargado desde disco")
                    return True
            
            return False
            
        except Exception as e:
            print(f"[RegimeDetector] Load error: {e}")
            return False
    
    def get_regime_name(self, cluster_id: int) -> str:
        """Obtener nombre de régimen por ID"""
        regime = REGIMES.get(cluster_id, REGIMES[2])
        return regime['name']
    
    def get_all_regimes(self) -> Dict:
        """Obtener todos los regímenes definidos"""
        return REGIMES.copy()


# Alias
KMeansRegimeDetector = RegimeDetector


#from datetime import datetime  # Already imported in other modules
import asyncio