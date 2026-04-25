"""
ETHERAI SMC Feature Extractor
=============================
Lee datos de Redis y extrae features para el modelo PyTorch

Usage:
    python -m smc.feature_extractor
"""

import redis
import json
import numpy as np
from typing import List, Dict, Optional, Tuple
from dataclasses import dataclass


# Configuración
REDIS_HOST = 'localhost'
REDIS_PORT = 6379
SYMBOLS = [
    'BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'XRPUSDT', 'DOGEUSDT',
    'ADAUSDT', 'AVAXUSDT', 'LINKUSDT', 'BNBUSDT', 'DOTUSDT'
]

FEATURE_COUNT = 25
SEQUENCE_LENGTH = 20


@dataclass
class SMCFeatures:
    """Features SMC extraídos"""
    symbol: str
    timestamp: int
    current_price: float
    
    # Order Blocks
    nearest_bull_ob_distance: float
    nearest_bear_ob_distance: float
    bull_ob_count: int
    bear_ob_count: int
    nearest_bull_ob_strength: float
    
    # FVGs
    bull_fvg_count: int
    bear_fvg_count: int
    nearest_bull_fvg_distance: float
    nearest_bear_fvg_distance: float
    nearest_bull_fvg_size: float
    
    # Liquidez
    liquidity_range_pct: float
    price_position: float
    
    # Contexto
    volume_ratio: float
    trend_direction: int
    atr_percent: float
    
    # Raw data para debugging
    order_blocks: Dict
    fvgs: List
    liquidity: Dict


class SMCFeatureExtractor:
    """Extractor de features SMC desde Redis"""
    
    def __init__(self, redis_host=REDIS_HOST, redis_port=REDIS_PORT):
        self.redis = redis.Redis(
            host=redis_host,
            port=redis_port,
            decode_responses=True
        )
    
    def get_features(self, symbol: str) -> Optional[SMCFeatures]:
        """Extrae features SMC para un símbolo"""
        
        # Cargar datos de Redis
        order_blocks = self._load_order_blocks(symbol)
        fvgs = self._load_fvgs(symbol)
        liquidity = self._load_liquidity(symbol)
        volume_profile = self._load_volume_profile(symbol)
        candles = self._load_candles(symbol)
        
        if not order_blocks or not candles:
            return None
        
        current_price = candles[-1]['close'] if candles else 0
        
        # Calcular features
        features = SMCFeatures(
            symbol=symbol,
            timestamp=int(json.loads(self.redis.get(f'smc:meta:{symbol}') or '{}').get('updatedAt', 0)),
            current_price=current_price,
            
            # Order Blocks
            nearest_bull_ob_distance=self._calc_ob_distance(
                current_price, order_blocks.get('bullish', []), 'bullish'
            ),
            nearest_bear_ob_distance=self._calc_ob_distance(
                current_price, order_blocks.get('bearish', []), 'bearish'
            ),
            bull_ob_count=len(order_blocks.get('bullish', [])),
            bear_ob_count=len(order_blocks.get('bearish', [])),
            nearest_bull_ob_strength=self._get_ob_strength(
                current_price, order_blocks.get('bullish', []), 'bullish'
            ),
            
            # FVGs
            bull_fvg_count=len([f for f in fvgs if f['type'] == 'bullish' and not f.get('filled', False)]),
            bear_fvg_count=len([f for f in fvgs if f['type'] == 'bearish' and not f.get('filled', False)]),
            nearest_bull_fvg_distance=self._calc_fvg_distance(
                current_price, fvgs, 'bullish'
            ),
            nearest_bear_fvg_distance=self._calc_fvg_distance(
                current_price, fvgs, 'bearish'
            ),
            nearest_bull_fvg_size=self._get_fvg_size(
                current_price, fvgs, 'bullish'
            ),
            
            # Liquidez
            liquidity_range_pct=(
                (liquidity.get('rangeHigh', current_price) - liquidity.get('rangeLow', 0)) 
                / current_price * 100 if current_price > 0 else 0
            ),
            price_position=self._calc_price_position(current_price, liquidity),
            
            # Contexto
            volume_ratio=self._calc_volume_ratio(candles),
            trend_direction=self._detect_trend(candles),
            atr_percent=self._calc_atr_percent(candles),
            
            # Raw data
            order_blocks=order_blocks,
            fvgs=fvgs,
            liquidity=liquidity
        )
        
        return features
    
    def _load_order_blocks(self, symbol: str) -> Dict:
        """Carga Order Blocks desde Redis"""
        data = self.redis.get(f'smc:orderblocks:{symbol}')
        return json.loads(data) if data else {'bullish': [], 'bearish': []}
    
    def _load_fvgs(self, symbol: str) -> List:
        """Carga FVGs desde Redis"""
        data = self.redis.get(f'smc:fvgs:{symbol}')
        return json.loads(data) if data else []
    
    def _load_liquidity(self, symbol: str) -> Dict:
        """Carga zonas de liquidez desde Redis"""
        data = self.redis.get(f'smc:liquidity:{symbol}')
        return json.loads(data) if data else {'highs': [], 'lows': [], 'rangeHigh': 0, 'rangeLow': 0}
    
    def _load_volume_profile(self, symbol: str) -> Dict:
        """Carga Volume Profile desde Redis"""
        data = self.redis.get(f'smc:volume:{symbol}')
        return json.loads(data) if data else {}
    
    def _load_candles(self, symbol: str) -> List:
        """Carga velas desde Redis"""
        key = f'smc:history:{symbol}'
        keys = self.redis.hkeys(key)
        if not keys:
            return []
        # Obtener el más reciente
        latest_key = max(keys)
        data = self.redis.hget(key, latest_key)
        return json.loads(data) if data else []
    
    def _calc_ob_distance(self, price: float, obs: List, direction: str) -> float:
        """Calcula distancia al OB más cercano (%)"""
        if not obs:
            return 999.0
        
        if direction == 'bullish':
            # OB por debajo del precio
            valid = [ob for ob in obs if ob['top'] < price]
            if valid:
                nearest = max(valid, key=lambda x: x['top'])
                distance = (price - nearest['top']) / price * 100
                return max(0, distance)
        else:
            # OB por encima del precio
            valid = [ob for ob in obs if ob['bottom'] > price]
            if valid:
                nearest = min(valid, key=lambda x: x['bottom'])
                distance = (nearest['bottom'] - price) / price * 100
                return max(0, distance)
        
        return 999.0
    
    def _get_ob_strength(self, price: float, obs: List, direction: str) -> float:
        """Obtiene fuerza del OB más cercano"""
        if not obs:
            return 0.0
        
        if direction == 'bullish':
            valid = [ob for ob in obs if ob['top'] < price]
            if valid:
                nearest = max(valid, key=lambda x: x['top'])
                return nearest.get('strength', 0)
        else:
            valid = [ob for ob in obs if ob['bottom'] > price]
            if valid:
                nearest = min(valid, key=lambda x: x['bottom'])
                return nearest.get('strength', 0)
        
        return 0.0
    
    def _calc_fvg_distance(self, price: float, fvgs: List, direction: str) -> float:
        """Calcula distancia al FVG no-llenado más cercano (%)"""
        valid = [f for f in fvgs if f['type'] == direction and not f.get('filled', False)]
        
        if not valid:
            return 999.0
        
        if direction == 'bullish':
            below = [f for f in valid if f['bottom'] < price]
            if below:
                nearest = max(below, key=lambda x: x['top'])
                distance = (price - nearest['bottom']) / price * 100
                return max(0, distance)
        else:
            above = [f for f in valid if f['top'] > price]
            if above:
                nearest = min(above, key=lambda x: x['bottom'])
                distance = (nearest['top'] - price) / price * 100
                return max(0, distance)
        
        return 999.0
    
    def _get_fvg_size(self, price: float, fvgs: List, direction: str) -> float:
        """Obtiene tamaño del FVG más cercano"""
        valid = [f for f in fvgs if f['type'] == direction and not f.get('filled', False)]
        
        if not valid:
            return 0.0
        
        if direction == 'bullish':
            below = [f for f in valid if f['bottom'] < price]
            if below:
                nearest = max(below, key=lambda x: x['top'])
                return nearest.get('sizePercent', 0)
        else:
            above = [f for f in valid if f['top'] > price]
            if above:
                nearest = min(above, key=lambda x: x['bottom'])
                return nearest.get('sizePercent', 0)
        
        return 0.0
    
    def _calc_price_position(self, price: float, liquidity: Dict) -> float:
        """Calcula posición del precio en el rango (0-1)"""
        range_high = liquidity.get('rangeHigh', price)
        range_low = liquidity.get('rangeLow', price)
        
        if range_high == range_low:
            return 0.5
        
        position = (price - range_low) / (range_high - range_low)
        return np.clip(position, 0, 1)
    
    def _calc_volume_ratio(self, candles: List) -> float:
        """Calcula ratio de volumen actual vs promedio"""
        if not candles or len(candles) < 2:
            return 1.0
        
        recent_vol = candles[-1]['volume']
        avg_vol = np.mean([c['volume'] for c in candles[-20:]]) if len(candles) >= 20 else np.mean([c['volume'] for c in candles])
        
        return recent_vol / avg_vol if avg_vol > 0 else 1.0
    
    def _detect_trend(self, candles: List) -> int:
        """Detecta dirección de tendencia (-1, 0, 1)"""
        if not candles or len(candles) < 10:
            return 0
        
        closes = [c['close'] for c in candles[-10:]]
        
        # Simple slope
        x = np.arange(len(closes))
        slope = np.polyfit(x, closes, 1)[0]
        
        avg_price = np.mean(closes)
        slope_pct = (slope / avg_price) * 100
        
        if slope_pct > 0.5:
            return 1
        elif slope_pct < -0.5:
            return -1
        return 0
    
    def _calc_atr_percent(self, candles: List) -> float:
        """Calcula ATR como porcentaje del precio"""
        if not candles or len(candles) < 15:
            return 0.0
        
        highs = [c['high'] for c in candles[-14:]]
        lows = [c['low'] for c in candles[-14:]]
        closes = [c['close'] for c in candles[-15:-1]]
        
        trs = []
        for i in range(len(highs)):
            tr = max(
                highs[i] - lows[i],
                abs(highs[i] - closes[i]) if i < len(closes) else 0,
                abs(lows[i] - closes[i]) if i < len(closes) else 0
            )
            trs.append(tr)
        
        atr = np.mean(trs)
        current_price = candles[-1]['close']
        
        return (atr / current_price) * 100 if current_price > 0 else 0.0
    
    def get_all_features(self) -> Dict[str, SMCFeatures]:
        """Extrae features para todos los símbolos"""
        result = {}
        for symbol in SYMBOLS:
            features = self.get_features(symbol)
            if features:
                result[symbol] = features
        return result
    
    def to_tensor_input(self, features: SMCFeatures) -> np.ndarray:
        """
        Convierte features a array numpy para PyTorch
        Shape: (25,) normalizado
        """
        arr = np.zeros(FEATURE_COUNT, dtype=np.float32)
        
        arr[0] = 0  # price_change_pct (se calcula externamente)
        arr[1] = np.clip(features.volume_ratio / 3.0, 0, 2)
        arr[2] = np.clip(features.atr_percent / 10.0, 0, 1)
        arr[3] = np.clip(features.nearest_bull_ob_distance / 10.0, 0, 100)
        arr[4] = np.clip(features.nearest_bear_ob_distance / 10.0, 0, 100)
        arr[5] = np.clip(features.bull_ob_count / 10.0, 0, 1)
        arr[6] = np.clip(features.bear_ob_count / 10.0, 0, 1)
        arr[7] = features.nearest_bull_ob_strength
        arr[8] = np.clip(features.bull_fvg_count / 5.0, 0, 1)
        arr[9] = np.clip(features.bear_fvg_count / 5.0, 0, 1)
        arr[10] = np.clip(features.nearest_bull_fvg_distance / 10.0, 0, 100)
        arr[11] = np.clip(features.nearest_bear_fvg_distance / 10.0, 0, 100)
        arr[12] = np.clip(features.nearest_bull_fvg_size / 5.0, 0, 1)
        arr[13] = np.clip(features.liquidity_range_pct / 20.0, 0, 1)
        arr[14] = features.price_position
        arr[15] = features.trend_direction
        arr[16] = 1.0 if features.volume_ratio > 1.5 else 0.0
        
        return arr


def main():
    """Test del extractor"""
    import sys
    
    extractor = SMCFeatureExtractor()
    
    if len(sys.argv) > 1:
        # Extraer para símbolo específico
        symbol = sys.argv[1]
        features = extractor.get_features(symbol)
        
        if features:
            print(f"\n=== {symbol} SMC Features ===")
            print(f"Price: ${features.current_price}")
            print(f"Order Blocks: {features.bull_ob_count} bullish, {features.bear_ob_count} bearish")
            print(f"  Nearest Bull OB Distance: {features.nearest_bull_ob_distance:.2f}%")
            print(f"  Nearest Bear OB Distance: {features.nearest_bear_ob_distance:.2f}%")
            print(f"FVGs: {features.bull_fvg_count} bullish, {features.bear_fvg_count} bearish")
            print(f"  Nearest Bull FVG: {features.nearest_bull_fvg_distance:.2f}% ({features.nearest_bull_fvg_size:.2f}%)")
            print(f"Liquidity Range: {features.liquidity_range_pct:.2f}%")
            print(f"Price Position: {features.price_position:.2%}")
            print(f"Trend: {features.trend_direction}")
            print(f"Volume Ratio: {features.volume_ratio:.2f}")
            print(f"ATR: {features.atr_percent:.2f}%")
            
            # Tensor input
            tensor = extractor.to_tensor_input(features)
            print(f"\nTensor Input (normalized):")
            print(tensor)
        else:
            print(f"No data for {symbol}")
    else:
        # Extraer para todos
        all_features = extractor.get_all_features()
        
        print(f"\n=== SMC Features for {len(all_features)} symbols ===")
        
        for symbol, features in all_features.items():
            print(f"\n{symbol}: ${features.current_price:.2f}")
            print(f"  OBs: {features.bull_ob_count}B/{features.bear_ob_count}B | " +
                  f"FVGs: {features.bull_fvg_count}B/{features.bear_fvg_count}B | " +
                  f"Trend: {features.trend_direction}")


if __name__ == '__main__':
    main()
