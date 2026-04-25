"""
Oracle Eye - Feature Extraction Module
Extrae features de mercado para régimen detection en tiempo real
"""
import json
import asyncio
import numpy as np
import pandas as pd
import httpx
from typing import Dict, List, Optional, Tuple
from datetime import datetime, timedelta


class MarketFeatureExtractor:
    """Extrae features de mercado para detección de régimen"""
    
    def __init__(self, binance_rest_url: str = "https://api.binance.com"):
        self.binance_url = binance_rest_url
        self.client = httpx.Client(timeout=10.0)
        
        # Símbolos prioritize para análisis rápido
        self.elite_symbols = [
            'BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 
            'DOGEUSDT', 'WIFUSDT', 'PEPEUSDT', 'AVAXUSDT'
        ]
    
    async def fetch_ohlcv(self, symbol: str, interval: str = '15m', limit: int = 100) -> Optional[pd.DataFrame]:
        """Fetch OHLCV data de Binance"""
        try:
            url = f"{self.binance_url}/api/v3/klines"
            params = {
                'symbol': symbol,
                'interval': interval,
                'limit': limit
            }
            response = self.client.get(url, params=params)
            data = response.json()
            
            if not data:
                return None
            
            df = pd.DataFrame(data, columns=[
                'open_time', 'open', 'high', 'low', 'close', 'volume',
                'close_time', 'quote_volume', 'trades', 'taker_buy_base',
                'taker_buy_quote', 'ignore'
            ])
            
            # Convertir a tipos numéricos
            for col in ['open', 'high', 'low', 'close', 'volume']:
                df[col] = pd.to_numeric(df[col], errors='coerce')
            
            df['open_time'] = pd.to_datetime(df['open_time'], unit='ms')
            df['close_time'] = pd.to_datetime(df['close_time'], unit='ms')
            
            return df
            
        except Exception as e:
            print(f"[FeatureExtractor] Error fetching {symbol}: {e}")
            return None
    
    async def fetch_ticker(self, symbol: str) -> Optional[Dict]:
        """Fetch ticker info de Binance"""
        try:
            url = f"{self.binance_url}/api/v3/ticker/24hr"
            params = {'symbol': symbol}
            response = self.client.get(url, params=params)
            return response.json()
        except Exception as e:
            print(f"[FeatureExtractor] Error fetching ticker {symbol}: {e}")
            return None
    
    async def fetch_orderbook(self, symbol: str, limit: int = 20) -> Optional[Dict]:
        """Fetch orderbook depth de Binance"""
        try:
            url = f"{self.binance_url}/api/v3/depth"
            params = {'symbol': symbol, 'limit': limit}
            response = self.client.get(url, params=params)
            return response.json()
        except Exception as e:
            print(f"[FeatureExtractor] Error fetching orderbook {symbol}: {e}")
            return None
    
    def calculate_rsi(self, prices: pd.Series, period: int = 14) -> float:
        """Calcular RSI"""
        if len(prices) < period:
            return 50.0
        
        deltas = prices.diff()
        gains = deltas.where(deltas > 0, 0)
        losses = -deltas.where(deltas < 0, 0)
        
        avg_gain = gains.rolling(window=period).mean()
        avg_loss = losses.rolling(window=period).mean()
        
        rs = avg_gain / avg_loss
        rsi = 100 - (100 / (1 + rs))
        
        return float(rsi.iloc[-1]) if not np.isnan(rsi.iloc[-1]) else 50.0
    
    def calculate_atr_pct(self, df: pd.DataFrame, period: int = 14) -> float:
        """Calcular ATR como porcentaje del precio"""
        if len(df) < period:
            return 0.0
        
        high = df['high']
        low = df['low']
        close = df['close']
        
        tr1 = high - low
        tr2 = abs(high - close.shift())
        tr3 = abs(low - close.shift())
        
        tr = pd.concat([tr1, tr2, tr3], axis=1).max(axis=1)
        atr = tr.rolling(window=period).mean()
        
        # ATR como % del precio actual
        current_price = close.iloc[-1]
        atr_pct = (atr.iloc[-1] / current_price * 100) if current_price > 0 else 0
        
        return float(atr_pct) if not np.isnan(atr_pct) else 0.0
    
    def calculate_volume_delta(self, df: pd.DataFrame, window: int = 20) -> float:
        """Calcular delta de volumen (reciente vs histórico)"""
        if len(df) < window * 2:
            return 0.0
        
        recent_vol = df['volume'].iloc[-window:].mean()
        older_vol = df['volume'].iloc[-(window*2):-window].mean()
        
        if older_vol == 0:
            return 0.0
        
        delta = (recent_vol - older_vol) / older_vol
        return float(delta * 100)  # Porcentaje
    
    def calculate_bid_ask_spread(self, orderbook: Dict) -> float:
        """Calcular spread bid-ask del orderbook"""
        if not orderbook or 'bids' not in orderbook:
            return 0.0
        
        bids = orderbook.get('bids', [])
        asks = orderbook.get('asks', [])
        
        if not bids or not asks:
            return 0.0
        
        best_bid = float(bids[0][0])
        best_ask = float(asks[0][0])
        
        spread = (best_ask - best_bid) / best_ask * 100  # Porcentaje
        return float(spread)
    
    def calculate_imbalance(self, orderbook: Dict) -> float:
        """Calcular orderbook imbalance (bid vs ask volume)"""
        if not orderbook:
            return 0.0
        
        bids = orderbook.get('bids', [])
        asks = orderbook.get('asks', [])
        
        bid_vol = sum(float(b[1]) for b in bids[:10])
        ask_vol = sum(float(a[1]) for a in asks[:10])
        
        total = bid_vol + ask_vol
        if total == 0:
            return 0.0
        
        return float((bid_vol - ask_vol) / total)
    
    def calculate_momentum(self, df: pd.DataFrame, short_window: int = 20, long_window: int = 60) -> float:
        """Calcular momentum (precio relativo)"""
        if len(df) < long_window:
            return 0.0
        
        short_ma = df['close'].iloc[-short_window:].mean()
        long_ma = df['close'].iloc[-long_window:].mean()
        
        momentum = (short_ma - long_ma) / long_ma * 100
        return float(momentum)
    
    def calculate_volatility_regime(self, df: pd.DataFrame) -> str:
        """Clasificar régimen de volatilidad"""
        if len(df) < 60:
            return "UNKNOWN"
        
        # Calcular desviación estándar de retornos
        returns = df['close'].pct_change().dropna()
        std = returns.std()
        
        # Clasificar
        if std > 0.05:  # >5% diario
            return "HIGH_VOL"
        elif std > 0.02:  # >2%
            return "MED_VOL"
        else:
            return "LOW_VOL"
    
    async def extract_features(self, symbol: str, redis_client=None) -> Dict:
        """Extraer TODOS los features para un símbolo"""
        features = {
            'symbol': symbol,
            'timestamp': int(datetime.now().timestamp() * 1000),
            'features': {},
            'status': 'error'
        }
        
        try:
            # ━━ PRIORIDAD 1: Caché de señales real-time (Redis) ━━
            if redis_client:
                cache_key = f"oracle:features:{symbol}"
                cached = await redis_client.get(cache_key)
                if cached:
                    data = json.loads(cached)
                    # Enriquecer con ticker para tener precio actual
                    ticker = await self.fetch_ticker(symbol)
                    price = float(ticker.get('lastPrice', 0)) if ticker else 0
                    
                    features['features'] = {
                        'rsi': data.get('rsi', 50),
                        'atr_pct': data.get('atr_pct', 0.02),
                        'volume_delta': 0, # No disponible en cache simple
                        'bid_ask_spread': 0.01,
                        'imbalance': 0,
                        'momentum': 0,
                        'price_change_24h': float(ticker.get('priceChangePercent', 0)) if ticker else 0,
                        'volatility_regime': 'MED_VOL',
                        'volume': data.get('volume', 0)
                    }
                    features['price'] = price
                    features['status'] = 'success'
                    features['source'] = 'redis_cache'
                    return features

            # ━━ PRIORIDAD 2: Extracción manual (Binance API) ━━
            # Fetch datos en paralelo
            df = await self.fetch_ohlcv(symbol)
            ticker = await self.fetch_ticker(symbol)
            orderbook = await self.fetch_orderbook(symbol)
            
            if df is None or ticker is None:
                return features
            
            # Calcular features individuales
            rsi = self.calculate_rsi(df['close'])
            atr_pct = self.calculate_atr_pct(df)
            vol_delta = self.calculate_volume_delta(df)
            spread = self.calculate_bid_ask_spread(orderbook) if orderbook else 0
            imbalance = self.calculate_imbalance(orderbook) if orderbook else 0
            momentum = self.calculate_momentum(df)
            vol_regime = self.calculate_volatility_regime(df)
            
            # Price data
            price = float(ticker.get('lastPrice', 0))
            price_change = float(ticker.get('priceChangePercent', 0))
            volume = float(ticker.get('quoteVolume', 0))
            
            # Ensamblar vector de features
            feature_vector = [
                rsi,                    # 0: RSI (0-100)
                atr_pct,                 # 1: ATR % (0-10)
                vol_delta,               # 2: Volume delta % (-100 a 100)
                spread,                 # 3: Bid-ask spread % (0-1)
                imbalance,             # 4: Imbalance (-1 a 1)
                momentum,              # 5: Momentum % (-50 a 50)
                price_change,          # 6: 24h change %
            ]
            
            features['features'] = {
                'rsi': round(rsi, 2),
                'atr_pct': round(atr_pct, 4),
                'volume_delta': round(vol_delta, 2),
                'bid_ask_spread': round(spread, 4),
                'imbalance': round(imbalance, 4),
                'momentum': round(momentum, 2),
                'price_change_24h': round(price_change, 2),
                'volatility_regime': vol_regime,
                'volume': round(volume, 2)
            }
            
            features['feature_vector'] = feature_vector
            features['price'] = price
            features['status'] = 'success'
            features['source'] = 'binance_api'
            
        except Exception as e:
            print(f"[FeatureExtractor] Error extracting {symbol}: {e}")
            features['error'] = str(e)
        
        return features
    
    async def extract_batch(self, symbols: List[str]) -> List[Dict]:
        """Extraer features para múltiples símbolos"""
        results = []
        
        for symbol in symbols:
            features = await self.extract_features(symbol)
            results.append(features)
            # Rate limiting simple
            await asyncio.sleep(0.1)
        
        return results
    
    def normalize_features(self, feature_vector: List[float]) -> np.ndarray:
        """Normalizar features para K-means"""
        # Features típicos: [RSI, ATR%, VolDelta, Spread, Imbalance, Momentum, PriceChange]
        # Ranges aproximados: [0-100, 0-10, -100-100, 0-1, -1-1, -50-50, -20-20]
        
        mins = np.array([0, 0, -100, 0, -1, -50, -20])
        maxs = np.array([100, 10, 100, 1, 1, 50, 20])
        
        # Clip y normalize
        clipped = np.clip(feature_vector, mins, maxs)
        normalized = (clipped - mins) / (maxs - mins)
        
        return normalized
    
    def close(self):
        """Cerrar cliente HTTP"""
        self.client.close()


# Alias for backwards compatibility
FeatureExtractor = MarketFeatureExtractor