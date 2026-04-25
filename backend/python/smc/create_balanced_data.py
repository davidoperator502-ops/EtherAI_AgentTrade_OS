"""
ETHERAI SMC - Improved Training Data Generator
========================================
Combina datos reales con features SMC

Uso:
    python create_balanced_data.py
"""

import sys
import os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import redis
import json
import numpy as np


REDIS_HOST = 'localhost'
REDIS_PORT = 6379


def getRedis():
    return redis.Redis(host=REDIS_HOST, port=REDIS_PORT, decode_responses=True)


def loadSMCFeatures(symbol):
    """Carga features SMC desde Redis"""
    r = getRedis()
    features = np.zeros(25, dtype=np.float32)
    
    # Load order blocks
    obs_data = r.get(f'smc:orderblocks:{symbol}')
    if obs_data:
        obs = json.loads(obs_data)
        bull_obs = obs.get('bullish', [])
        bear_obs = obs.get('bearish', [])
        
        features[5] = min(len(bull_obs) / 10, 1)
        features[6] = min(len(bear_obs) / 10, 1)
    
    # Load FVGs
    fvgs_data = r.get(f'smc:fvgs:{symbol}')
    if fvgs_data:
        fvgs = json.loads(fvgs_data)
        active = [f for f in fvgs if not f.get('filled', False)]
        features[8] = min(len([f for f in active if f.get('type') == 'bullish']) / 5, 1)
        features[9] = min(len([f for f in active if f.get('type') == 'bearish']) / 5, 1)
    
    # Load liquidity
    liq_data = r.get(f'smc:liquidity:{symbol}')
    if liq_data:
        liq = json.loads(liq_data)
        if liq.get('rangeHigh', 0) > 0:
            range_high = liq['rangeHigh']
            range_low = liq['rangeLow']
            
            # Get current price
            history = r.hgetall(f'smc:history:{symbol}')
            if history:
                latest = list(history.values())[-1]
                candles = json.loads(latest)
                current_price = candles[-1]['close'] if candles else 0
                
                if current_price > 0:
                    features[13] = min((range_high - range_low) / current_price * 100 / 20, 1)
                    features[14] = max(0, min((current_price - range_low) / (range_high - range_low), 1))
    
    # Load volume
    vol_data = r.get(f'smc:volume:{symbol}')
    if vol_data:
        vol = json.loads(vol_data)
        
        history = r.hgetall(f'smc:history:{symbol}')
        if history:
            latest = list(history.values())[-1]
            candles = json.loads(latest)
            
            if candles and len(candles) > 1:
                recent_vol = candles[-1]['volume']
                avg_vol = np.mean([c['volume'] for c in candles[-20:]]) if len(candles) >= 20 else recent_vol
                features[1] = min(recent_vol / avg_vol / 3, 0, 2) if avg_vol > 0 else 1
    
    # Load ATR
    if history and len(candles) >= 14:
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
        if candles and candles[-1]['close'] > 0:
            features[2] = min(atr / candles[-1]['close'] * 100 / 10, 1)
    
    return features


def createBalancedDataset(symbols=None, samples_per_class=50):
    """Crea dataset balanceado"""
    symbols = symbols or [
        'BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'XRPUSDT', 'DOGEUSDT',
        'ADAUSDT', 'AVAXUSDT', 'LINKUSDT', 'BNBUSDT', 'DOTUSDT'
    ]
    
    all_samples = []
    
    for symbol in symbols:
        print(f"Processing {symbol}...")
        
        features = loadSMCFeatures(symbol)
        
        if features.sum() == 0:
            print(f"  No SMC data for {symbol}, skipping")
            continue
        
        current_price = 75000  # Default para BTC
        try:
            r = getRedis()
            history = r.hgetall(f'smc:history:{symbol}')
            if history:
                latest = list(history.values())[-1]
                candles = json.loads(latest)
                current_price = candles[-1]['close'] if candles else current_price
        except:
            pass
        
        # Crear samples para cada dirección
        # LONG sample
        long_features = features.copy()
        if long_features[5] > 0 or long_features[8] > 0:
            # Hay OBs o FVGs bullish - crear sample long
            all_samples.append({
                'symbol': symbol,
                'direction': 2,  # long
                'features': long_features.tolist(),
                'entry_offset': 0.02,
                'sl_distance': 0.015 if long_features[5] > 0 else 0.02,
                'tp_distance': 0.04 if long_features[8] > 0 else 0.05,
                'pnl_percent': 0
            })
        
        # SHORT sample
        short_features = features.copy()
        # Swap direction indicators
        short_features[5], short_features[6] = short_features[6], short_features[5]
        short_features[8], short_features[9] = short_features[9], short_features[8]
        
        if short_features[6] > 0 or short_features[9] > 0:
            all_samples.append({
                'symbol': symbol,
                'direction': 0,  # short
                'features': short_features.tolist(),
                'entry_offset': 0.02,
                'sl_distance': 0.015 if short_features[6] > 0 else 0.02,
                'tp_distance': 0.04 if short_features[9] > 0 else 0.05,
                'pnl_percent': 0
            })
        
        # NEUTRAL sample
        neutral_features = features.copy()
        neutral_features[5] = 0
        neutral_features[6] = 0
        neutral_features[8] = 0
        neutral_features[9] = 0
        
        all_samples.append({
            'symbol': symbol,
            'direction': 1,  # neutral
            'features': neutral_features.tolist(),
            'entry_offset': 0.01,
            'sl_distance': 0.02,
            'tp_distance': 0.03,
            'pnl_percent': 0
        })
    
    return all_samples


def main():
    print("=" * 60)
    print("CREATING BALANCED SMC DATASET")
    print("=" * 60)
    
    samples = createBalancedDataset()
    
    print(f"\nTotal samples: {len(samples)}")
    
    # Distribution
    dirs = {0: 0, 1: 0, 2: 0}
    for s in samples:
        dirs[s['direction']] += 1
    
    print(f"Direction distribution:")
    print(f"  short (0): {dirs[0]}")
    print(f"  neutral (1): {dirs[1]}")
    print(f"  long (2): {dirs[2]}")
    
    # Save
    output_file = '/home/davicho/EtherAI_AgentTrade_OS/backend/python/smc/balanced_data.json'
    with open(output_file, 'w') as f:
        json.dump(samples, f)
    
    print(f"\nSaved to: {output_file}")


if __name__ == '__main__':
    main()