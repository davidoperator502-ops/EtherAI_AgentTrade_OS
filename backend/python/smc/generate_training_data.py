"""
ETHERAI SMC - Training Data Generator (Real Data)
======================================
Lee datos reales desde Redis para entrenar el modelo SMC

Uso:
    python generate_training_data.py [symbols] [n_samples]
"""

import sys
import os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import redis
import json
import numpy as np
from datetime import datetime, timedelta


# ========================
# CONFIG
# ========================
REDIS_HOST = 'localhost'
REDIS_PORT = 6379

SYMBOLS = [
    'BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'XRPUSDT', 'DOGEUSDT',
    'ADAUSDT', 'AVAXUSDT', 'LINKUSDT', 'BNBUSDT', 'DOTUSDT'
]


def getRedis():
    return redis.Redis(host=REDIS_HOST, port=REDIS_PORT, decode_responses=True)


def loadResolvedPredictions(symbol, limit=100):
    """Carga predicciones resueltas desde Redis"""
    r = getRedis()
    
    # Intentar diferentes claves
    keys_to_try = [
        f'foresight:predictions:resolved',
        f'predictions:resolved:{symbol}',
        f'wf:resolved:{symbol}'
    ]
    
    data = None
    for key in keys_to_try:
        try:
            data = r.hgetall(key)
            if data and len(data) > 0:
                print(f"Found at: {key} ({len(data)} entries)")
                break
        except:
            continue
    
    if not data:
        print(f"No resolved predictions found for {symbol}")
        return []
    
    results = []
    for key, value in data.items():
        try:
            pred = json.loads(value)
            results.append(pred)
        except:
            continue
    
    # Ordenar por fecha
    results.sort(key=lambda x: x.get('judgedAt', 0), reverse=True)
    
    return results[:limit]


def extractFeaturesFromPrediction(pred, current_price):
    """Extrae features SMC de una predicción"""
    features = np.zeros(25, dtype=np.float32)
    
    # Features básicos del prediction
    direction = pred.get('direction', 'neutral')
    direction_val = 1 if direction == 'long' else (0 if direction == 'short' else 1)
    
    # Obtener datos SMC
    symbol = pred.get('symbol', '')
    r = getRedis()
    
    try:
        # Intentar cargar datos SMC
        for data_type in ['orderblocks', 'fvgs', 'liquidity']:
            key = f'smc:{data_type}:{symbol}'
            data = r.get(key)
            if data:
                parsed = json.loads(data)
                # Extraer features relevantes
                if data_type == 'orderblocks' and isinstance(parsed, dict):
                    bull_obs = parsed.get('bullish', [])
                    bear_obs = parsed.get('bearish', [])
                    
                    features[5] = min(len(bull_obs) / 10, 1)
                    features[6] = min(len(bear_obs) / 10, 1)
                    
                    # Distancia al OB más cercano
                    if direction == 'long':
                        valid = [ob for ob in bull_obs if ob.get('top', 0) < current_price]
                        if valid:
                            nearest = max(valid, key=lambda x: x.get('top', 0))
                            dist = (current_price - nearest.get('top', 0)) / current_price * 100
                            features[3] = min(dist / 10, 100)
                            features[7] = nearest.get('strength', 0)
                    else:
                        valid = [ob for ob in bear_obs if ob.get('bottom', 0) > current_price]
                        if valid:
                            nearest = min(valid, key=lambda x: x.get('bottom', 0))
                            dist = (nearest.get('bottom', 0) - current_price) / current_price * 100
                            features[4] = min(dist / 10, 100)
                            
                elif data_type == 'fvgs' and isinstance(parsed, list):
                    active_fvgs = [f for f in parsed if not f.get('filled', False)]
                    bull_fvgs = [f for f in active_fvgs if f.get('type') == 'bullish']
                    bear_fvgs = [f for f in active_fvgs if f.get('type') == 'bearish']
                    
                    features[8] = min(len(bull_fvgs) / 5, 1)
                    features[9] = min(len(bear_fvgs) / 5, 1)
                    
                    # Distancia al FVG
                    if direction == 'long' and bull_fvgs:
                        valid = [f for f in bull_fvgs if f.get('bottom', 0) < current_price]
                        if valid:
                            nearest = max(valid, key=lambda x: x.get('top', 0))
                            dist = (current_price - nearest.get('bottom', 0)) / current_price * 100
                            features[10] = min(dist / 10, 100)
                            features[12] = nearest.get('sizePercent', 0) / 5
                    elif direction == 'short' and bear_fvgs:
                        valid = [f for f in bear_fvgs if f.get('top', 0) > current_price]
                        if valid:
                            nearest = min(valid, key=lambda x: x.get('bottom', 0))
                            dist = (nearest.get('top', 0) - current_price) / current_price * 100
                            features[11] = min(dist / 10, 100)
                            
                elif data_type == 'liquidity' and isinstance(parsed, dict):
                    range_high = parsed.get('rangeHigh', current_price)
                    range_low = parsed.get('rangeLow', current_price)
                    
                    if range_high > range_low:
                        features[13] = min((range_high - range_low) / current_price * 100 / 20, 1)
                        features[14] = max(0, min((current_price - range_low) / (range_high - range_low), 1))
    except Exception as e:
        pass  # Usar features por defecto
    
    # Features de resultado
    if 'pnlPercent' in pred:
        features[15] = float(pred.get('pnlPercent', 0)) / 10
    
    features[16] = 1.0 if features[3] < 2 and features[7] > 0.5 else 0.0
    
    return features


def createTrainingLabels(pred):
    """Crea labels de entrenamiento"""
    direction = pred.get('direction', 'neutral')
    pnl = float(pred.get('pnlPercent', 0))
    outcome = pred.get('outcome', 'HOLDING')
    
    # Direction label
    if direction == 'long':
        dir_label = 2
    elif direction == 'short':
        dir_label = 0
    else:
        dir_label = 1
    
    # Regression labels (entry_offset, sl_distance, tp_distance)
    entry = float(pred.get('entryPrice', 0))
    sl = float(pred.get('slPrice', entry * 0.98))
    tp = float(pred.get('tpPrice', entry * 1.06))
    current = float(pred.get('actualClose', entry))
    
    if entry > 0:
        entry_offset = abs(current - entry) / entry
        sl_distance = abs(entry - sl) / entry
        tp_distance = abs(tp - entry) / entry
    else:
        entry_offset = 0.01
        sl_distance = 0.02
        tp_distance = 0.05
    
    return {
        'direction': dir_label,
        'entry_offset': entry_offset,
        'sl_distance': sl_distance,
        'tp_distance': tp_distance,
        'pnl_percent': pnl
    }


def generateTrainingData(symbols=None, max_per_symbol=50):
    """Genera datos de entrenamiento desde Redis"""
    symbols = symbols or SYMBOLS
    
    all_samples = []
    
    for symbol in symbols:
        print(f"\n=== {symbol} ===")
        
        # Cargar predicciones resueltas
        predictions = loadResolvedPredictions(symbol, max_per_symbol)
        
        if not predictions:
            print(f"  No predictions found, using synthetic data")
            # Generar datos sintéticos como fallback
            for _ in range(10):
                features = np.random.randn(25).astype(np.float32)
                features = np.clip(features / 3, -1, 1)
                
                # Labels basados en reglas
                if features[3] < 1.0 and features[7] > 0.5:
                    direction = 2  # long
                elif features[4] < 1.0 and features[7] < 0.3:
                    direction = 0  # short
                else:
                    direction = 1  # neutral
                
                all_samples.append({
                    'symbol': symbol,
                    'features': features.tolist(),
                    'direction': direction,
                    'entry_offset': 0.02,
                    'sl_distance': 0.02,
                    'tp_distance': 0.05,
                    'pnl_percent': 0
                })
            continue
        
        print(f"  Found {len(predictions)} resolved predictions")
        
        for pred in predictions:
            try:
                current_price = float(pred.get('actualClose', 0))
                if current_price <= 0:
                    current_price = float(pred.get('entryPrice', 75000))
                
                features = extractFeaturesFromPrediction(pred, current_price)
                labels = createTrainingLabels(pred)
                
                all_samples.append({
                    'symbol': symbol,
                    'features': features.tolist(),
                    'direction': labels['direction'],
                    'entry_offset': labels['entry_offset'],
                    'sl_distance': labels['sl_distance'],
                    'tp_distance': labels['tp_distance'],
                    'pnl_percent': labels['pnl_percent']
                })
            except Exception as e:
                continue
    
    return all_samples


def main():
    print("=" * 60)
    print("ETHERAI SMC - TRAINING DATA GENERATOR (REAL DATA)")
    print("=" * 60)
    
    # Generar datos
    samples = generateTrainingData()
    
    print(f"\n=== SUMMARY ===")
    print(f"Total samples: {len(samples)}")
    
    # Distribución de direcciones
    dirs = {'short': 0, 'neutral': 0, 'long': 0}
    for s in samples:
        d = ['short', 'neutral', 'long'][s['direction']]
        dirs[d] += 1
    
    print(f"Direction distribution:")
    for d, count in dirs.items():
        print(f"  {d}: {count} ({count/len(samples)*100:.1f}%)" if samples else "  None")
    
    # Guardar datos
    output_file = '/home/davicho/EtherAI_AgentTrade_OS/backend/python/smc/training_data.json'
    with open(output_file, 'w') as f:
        json.dump(samples, f)
    
    print(f"\nData saved to: {output_file}")
    
    return samples


if __name__ == '__main__':
    main()