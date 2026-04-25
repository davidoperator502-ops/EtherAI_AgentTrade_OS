"""
ETHERAI SMC Inference Pipeline
=============================
Combina feature extraction + modelo PyTorch para predicción en tiempo real

Usage:
    python smc_predictor.py BTCUSDT
"""

import sys
import os

# Add parent directory to path
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import torch
import numpy as np
import redis
import json
from train_smc import SMCModel, CONFIG


class SMCInferencePipeline:
    """Pipeline completo de inferencia SMC"""
    
    def __init__(self, model_path: str = None):
        self.model_path = model_path or '/home/davicho/EtherAI_AgentTrade_OS/backend/python/smc/smc_model.pth'
        
        # Load model
        self.model = SMCModel(
            feature_dim=CONFIG['feature_dim'],
            d_model=CONFIG['d_model'],
            nhead=CONFIG['nhead'],
            num_layers=CONFIG['num_layers']
        )
        
        try:
            self.model.load_state_dict(torch.load(self.model_path))
            self.model.eval()
            print(f"Model loaded: {self.model_path}")
        except Exception as e:
            print(f"Warning: {e}")
        
        # Redis connection
        self.redis = redis.Redis(host='localhost', port=6379, decode_responses=True)
    
    def load_features_from_redis(self, symbol: str) -> np.ndarray:
        """Carga features SMC desde Redis"""
        # Cargar Order Blocks
        obs = self.redis.get(f'smc:orderblocks:{symbol}')
        obs_data = json.loads(obs) if obs else {'bullish': [], 'bearish': []}
        
        # Cargar FVGs
        fvgs = self.redis.get(f'smc:fvgs:{symbol}')
        fvgs_data = json.loads(fvgs) if fvgs else []
        
        # Cargar liquidez
        liq = self.redis.get(f'smc:liquidity:{symbol}')
        liq_data = json.loads(liq) if liq else {'rangeHigh': 0, 'rangeLow': 0}
        
        # Cargar metadata
        meta = self.redis.get(f'smc:meta:{symbol}')
        meta_data = json.loads(meta) if meta else {}
        
        # Extraer features
        features = self._extract_features(symbol, obs_data, fvgs_data, liq_data, meta_data)
        
        return features
    
    def _extract_features(self, symbol, obs, fvgs, liq, meta) -> np.ndarray:
        """Extrae features del tensor de 25 elementos"""
        # Obtener precio actual desde última vela
        candles_data = self.redis.hget(f'smc:history:{symbol}', 
                                       self.redis.hkeys(f'smc:history:{symbol}')[-1])
        candles = json.loads(candles_data) if candles_data else []
        current_price = candles[-1]['close'] if candles else 0
        
        # Features array [25]
        features = np.zeros(25, dtype=np.float32)
        
        # 0: price_change_pct (placeholder)
        features[0] = 0
        
        # 1: volume_ratio
        if candles:
            recent_vol = candles[-1]['volume']
            avg_vol = np.mean([c['volume'] for c in candles[-20:]]) if len(candles) >= 20 else recent_vol
            features[1] = np.clip(recent_vol / avg_vol / 3, 0, 2)
        
        # 2: atr_percent
        if candles and len(candles) >= 14:
            highs = [c['high'] for c in candles[-14:]]
            lows = [c['low'] for c in candles[-14:]]
            closes = [c['close'] for c in candles[-15:-1]]
            
            trs = []
            for i in range(len(highs)):
                tr = max(highs[i] - lows[i], 
                        abs(highs[i] - closes[i]) if i < len(closes) else 0,
                        abs(lows[i] - closes[i]) if i < len(closes) else 0)
                trs.append(tr)
            
            atr = np.mean(trs)
            features[2] = np.clip((atr / current_price) * 100 / 10, 0, 1) if current_price > 0 else 0
        
        # 3: nearest_bull_ob_distance
        bull_obs = [ob for ob in obs.get('bullish', []) if ob['top'] < current_price]
        if bull_obs and current_price > 0:
            nearest = max(bull_obs, key=lambda x: x['top'])
            features[3] = np.clip((current_price - nearest['top']) / current_price * 100 / 10, 0, 100)
        
        # 4: nearest_bear_ob_distance
        bear_obs = [ob for ob in obs.get('bearish', []) if ob['bottom'] > current_price]
        if bear_obs and current_price > 0:
            nearest = min(bear_obs, key=lambda x: x['bottom'])
            features[4] = np.clip((nearest['bottom'] - current_price) / current_price * 100 / 10, 0, 100)
        
        # 5-6: ob_count
        features[5] = np.clip(len(obs.get('bullish', [])) / 10, 0, 1)
        features[6] = np.clip(len(obs.get('bearish', [])) / 10, 0, 1)
        
        # 7: nearest_bull_ob_strength
        if bull_obs:
            features[7] = max(bull_obs, key=lambda x: x['top']).get('strength', 0)
        
        # 8-9: fvg_count
        bull_fvgs = [f for f in fvgs if f['type'] == 'bullish' and not f.get('filled', False)]
        bear_fvgs = [f for f in fvgs if f['type'] == 'bearish' and not f.get('filled', False)]
        features[8] = np.clip(len(bull_fvgs) / 5, 0, 1)
        features[9] = np.clip(len(bear_fvgs) / 5, 0, 1)
        
        # 10-11: fvg_distance
        if bull_fvgs and current_price > 0:
            nearest = max(bull_fvgs, key=lambda x: x['top'])
            features[10] = np.clip((current_price - nearest['bottom']) / current_price * 100 / 10, 0, 100)
        
        if bear_fvgs and current_price > 0:
            nearest = min(bear_fvgs, key=lambda x: x['bottom'])
            features[11] = np.clip((nearest['top'] - current_price) / current_price * 100 / 10, 0, 100)
        
        # 12: fvg_size
        if bull_fvgs:
            features[12] = np.clip(max(bull_fvgs, key=lambda x: x['top']).get('sizePercent', 0) / 5, 0, 1)
        
        # 13: liquidity_range_pct
        if liq.get('rangeHigh', 0) > 0 and current_price > 0:
            range_pct = (liq['rangeHigh'] - liq['rangeLow']) / current_price * 100
            features[13] = np.clip(range_pct / 20, 0, 1)
        
        # 14: price_position
        if liq.get('rangeHigh', 0) > liq.get('rangeLow', 0) and current_price > 0:
            pos = (current_price - liq['rangeLow']) / (liq['rangeHigh'] - liq['rangeLow'])
            features[14] = np.clip(pos, 0, 1)
        
        # 15: trend_direction (placeholder - se calcularía de velas)
        features[15] = 0
        
        # 16: high_volume_candle
        features[16] = 1.0 if features[1] > 1.5 else 0.0
        
        return features
    
    def predict(self, symbol: str) -> dict:
        """Hace predicción para un símbolo"""
        # Cargar features
        features = self.load_features_from_redis(symbol)
        
        # Predicción
        x = torch.tensor(features).unsqueeze(0)
        
        with torch.no_grad():
            d_out, r_out, c_out = self.model(x)
            
            dir_idx = d_out.argmax(dim=1).item()
            dirs = ['short', 'neutral', 'long']
            
            result = {
                'symbol': symbol,
                'direction': dirs[dir_idx],
                'direction_idx': int(dir_idx),
                'confidence': float(c_out.item()),
                'entry_offset': float(r_out[0, 0].item()),
                'sl_distance': float(r_out[0, 1].item()),
                'tp_distance': float(r_out[0, 2].item()),
                'features': features.tolist()
            }
        
        return result
    
    def predict_all(self, symbols: list) -> dict:
        """Predice para múltiples símbolos"""
        results = {}
        for symbol in symbols:
            try:
                results[symbol] = self.predict(symbol)
            except Exception as e:
                results[symbol] = {'error': str(e)}
        return results


def main():
    if len(sys.argv) < 2:
        print("Usage: python smc_predictor.py [symbol]")
        print("Example: python smc_predictor.py BTCUSDT")
        sys.exit(1)
    
    symbol = sys.argv[1].upper()
    
    print("=" * 50)
    print(f"SMC PREDICTION: {symbol}")
    print("=" * 50)
    
    # Create pipeline
    pipeline = SMCInferencePipeline()
    
    # Predict
    result = pipeline.predict(symbol)
    
    # Print result
    print(f"\nSymbol: {result['symbol']}")
    print(f"Direction: {result['direction']}")
    print(f"Confidence: {result['confidence']:.2%}")
    print(f"Entry Offset: {result['entry_offset']:.2%}")
    print(f"SL Distance: {result['sl_distance']:.2%}")
    print(f"TP Distance: {result['tp_distance']:.2%}")
    
    # Show key features
    f = result['features']
    print(f"\nKey Features:")
    print(f"  OB Distance (bull): {f[3]:.2f}")
    print(f"  OB Strength: {f[7]:.2f}")
    print(f"  FVG Count (bull): {f[8]:.0f}")
    print(f"  Price Position: {f[14]:.2%}")


if __name__ == '__main__':
    main()
