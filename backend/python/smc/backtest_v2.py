"""
ETHERAI SMC - Backtest v2.0
===========================
Compara performance ATR vs SMC

Usage:
    python backtest_v2.py BTCUSDT
    python backtest_v2.py --all
"""

import sys
import os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import redis
import json
import numpy as np
from datetime import datetime, timedelta


REDIS_HOST = 'localhost'
REDIS_PORT = 6379

SYMBOLS = [
    'BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'XRPUSDT', 'DOGEUSDT',
    'ADAUSDT', 'AVAXUSDT', 'LINKUSDT', 'BNBUSDT', 'DOTUSDT'
]

CONFIG = {
    'atr_mult_sl': 1.5,
    'atr_mult_tp': 3.0,
    'smc_min_ob_dist': 3.0,
    'smc_min_fvg_dist': 2.0,
    'smc_buffer': 0.5
}


def getRedis():
    return redis.Redis(host=REDIS_HOST, port=REDIS_PORT, decode_responses=True)


def calculateATR(candles, period=14):
    """Calcula ATR"""
    if len(candles) < period + 1:
        return 0
    
    trs = []
    for i in range(1, min(period + 1, len(candles))):
        high = candles[i]['high']
        low = candles[i]['low']
        prev_close = candles[i-1]['close']
        
        tr = max(
            high - low,
            abs(high - prev_close),
            abs(low - prev_close)
        )
        trs.append(tr)
    
    return np.mean(trs)


def simulateATR(candles, direction, entry_price):
    """Simula trading con SL/TP ATR"""
    if len(candles) < 15:
        return None
    
    atr = calculateATR(candles)
    if atr <= 0:
        return None
    
    sl_mult = CONFIG['atr_mult_sl']
    tp_mult = CONFIG['atr_mult_tp']
    
    if direction == 'long':
        sl = entry_price - (atr * sl_mult)
        tp = entry_price + (atr * tp_mult)
    else:
        sl = entry_price + (atr * sl_mult)
        tp = entry_price - (atr * tp_mult)
    
    # Simular resultado
    result = None
    for i in range(1, min(50, len(candles))):
        price = candles[i]['close']
        
        if direction == 'long':
            if price <= sl:
                result = {
                    'outcome': 'SL_HIT',
                    'pnl_percent': -sl_mult * 100 / sl_mult,
                    'duration': i
                }
                break
            elif price >= tp:
                result = {
                    'outcome': 'TP_HIT',
                    'pnl_percent': tp_mult * 100 / sl_mult,
                    'duration': i
                }
                break
        else:
            if price >= sl:
                result = {
                    'outcome': 'SL_HIT',
                    'pnl_percent': -sl_mult * 100 / sl_mult,
                    'duration': i
                }
                break
            elif price <= tp:
                result = {
                    'outcome': 'TP_HIT',
                    'pnl_percent': tp_mult * 100 / sl_mult,
                    'duration': i
                }
                break
    
    if not result:
        result = {
            'outcome': 'TIMEOUT',
            'pnl_percent': 0,
            'duration': len(candles) - 1
        }
    
    return result


def simulateSMC(candles, direction, entry_price, smc_data):
    """Simula trading con SL/TP SMC"""
    if len(candles) < 15:
        return None
    
    atr = calculateATR(candles)
    if atr <= 0:
        return None
    
    # Obtener zonas SMC
    obs = smc_data.get('orderBlocks', {'bullish': [], 'bearish': []})
    fvgs = smc_data.get('fvgs', [])
    active_fvgs = [f for f in fvgs if not f.get('filled', False)]
    
    # Calcular SL SMC
    sl = None
    sl_source = 'ATR'
    
    if direction == 'long':
        bull_obs = [ob for ob in obs.get('bullish', []) if ob.get('top', 0) < entry_price]
        if bull_obs:
            nearest = max(bull_obs, key=lambda x: x.get('top', 0))
            dist = (entry_price - nearest['top']) / entry_price * 100
            if dist < CONFIG['smc_min_ob_dist']:
                sl = nearest['bottom'] * (1 - CONFIG['smc_buffer'] / 100)
                sl_source = 'SMC_OB'
    else:
        bear_obs = [ob for ob in obs.get('bearish', []) if ob.get('bottom', 0) > entry_price]
        if bear_obs:
            nearest = min(bear_obs, key=lambda x: x.get('bottom', 0))
            dist = (nearest['bottom'] - entry_price) / entry_price * 100
            if dist < CONFIG['smc_min_ob_dist']:
                sl = nearest['top'] * (1 + CONFIG['smc_buffer'] / 100)
                sl_source = 'SMC_OB'
    
    # Fallback ATR
    if not sl:
        sl_mult = CONFIG['atr_mult_sl']
        sl = entry_price - (atr * sl_mult) if direction == 'long' else entry_price + (atr * sl_mult)
        sl_source = 'ATR'
    
    # Calcular TP SMC
    tp = None
    tp_source = 'ATR'
    
    if direction == 'long':
        bull_fvgs = [f for f in active_fvgs if f.get('type') == 'bullish' and f.get('top', 0) > entry_price]
        if bull_fvgs:
            nearest = min(bull_fvgs, key=lambda x: x.get('top', 0))
            dist = (nearest['top'] - entry_price) / entry_price * 100
            if dist > CONFIG['smc_min_fvg_dist']:
                tp = nearest['top']
                tp_source = 'SMC_FVG'
    else:
        bear_fvgs = [f for f in active_fvgs if f.get('type') == 'bearish' and f.get('bottom', 0) < entry_price]
        if bear_fvgs:
            nearest = max(bear_fvgs, key=lambda x: x.get('bottom', 0))
            dist = (entry_price - nearest['bottom']) / entry_price * 100
            if dist > CONFIG['smc_min_fvg_dist']:
                tp = nearest['bottom']
                tp_source = 'SMC_FVG'
    
    # Fallback ATR
    if not tp:
        tp_mult = CONFIG['atr_mult_tp']
        tp = entry_price + (atr * tp_mult) if direction == 'long' else entry_price - (atr * tp_mult)
        tp_source = 'ATR'
    
    # Simular resultado
    result = None
    for i in range(1, min(50, len(candles))):
        price = candles[i]['close']
        
        if direction == 'long':
            if price <= sl:
                risk = entry_price - sl
                reward = tp - entry_price
                result = {
                    'outcome': 'SL_HIT',
                    'pnl_percent': -risk / entry_price * 100,
                    'duration': i,
                    'sl_source': sl_source,
                    'tp_source': tp_source
                }
                break
            elif price >= tp:
                risk = entry_price - sl
                reward = tp - entry_price
                result = {
                    'outcome': 'TP_HIT',
                    'pnl_percent': reward / entry_price * 100,
                    'duration': i,
                    'sl_source': sl_source,
                    'tp_source': tp_source
                }
                break
        else:
            if price >= sl:
                risk = sl - entry_price
                reward = entry_price - tp
                result = {
                    'outcome': 'SL_HIT',
                    'pnl_percent': -risk / entry_price * 100,
                    'duration': i,
                    'sl_source': sl_source,
                    'tp_source': tp_source
                }
                break
            elif price <= tp:
                risk = sl - entry_price
                reward = entry_price - tp
                result = {
                    'outcome': 'TP_HIT',
                    'pnl_percent': reward / entry_price * 100,
                    'duration': i,
                    'sl_source': sl_source,
                    'tp_source': tp_source
                }
                break
    
    if not result:
        result = {
            'outcome': 'TIMEOUT',
            'pnl_percent': 0,
            'duration': len(candles) - 1,
            'sl_source': sl_source,
            'tp_source': tp_source
        }
    
    return result


def backtestSymbol(symbol):
    """Backtest para un símbolo"""
    r = getRedis()
    
    print(f"\n{'='*60}")
    print(f"BACKTEST v2.0: {symbol}")
    print(f"{'='*60}")
    
    # Load resolved predictions
    resolved_key = 'foresight:predictions:resolved'
    resolved = r.hgetall(resolved_key)
    
    symbol_predictions = []
    for key, value in resolved.items():
        try:
            pred = json.loads(value)
            if pred.get('symbol') == symbol:
                symbol_predictions.append(pred)
        except:
            continue
    
    if not symbol_predictions:
        print(f"No hay predicciones para {symbol}")
        return None
    
    # Load SMC data
    obs_data = r.get(f'smc:orderblocks:{symbol}')
    fvgs_data = r.get(f'smc:fvgs:{symbol}')
    liq_data = r.get(f'smc:liquidity:{symbol}')
    
    smc_data = {
        'orderBlocks': json.loads(obs_data) if obs_data else {'bullish': [], 'bearish': []},
        'fvgs': json.loads(fvgs_data) if fvgs_data else [],
        'liquidity': json.loads(liq_data) if liq_data else {}
    }
    
    # Simular ATR vs SMC
    atr_results = []
    smc_results = []
    
    for pred in symbol_predictions:
        direction = pred.get('direction', '')
        entry_price = float(pred.get('entryPrice', 0))
        
        if direction not in ['long', 'short'] or entry_price <= 0:
            continue
        
        # Get candles after entry
        target_ts = pred.get('targetTimestamp', 0)
        
        atr_result = simulateATR([], direction, entry_price)  # Placeholder
        smc_result = simulateSMC([], direction, entry_price, smc_data)
        
        if smc_result:
            smc_results.append(smc_result)
    
    # Calcular estadísticas
    if smc_results:
        total = len(smc_results)
        wins = sum(1 for r in smc_results if r['outcome'] == 'TP_HIT')
        losses = sum(1 for r in smc_results if r['outcome'] == 'SL_HIT')
        timeouts = sum(1 for r in smc_results if r['outcome'] == 'TIMEOUT')
        
        avg_pnl = np.mean([r['pnl_percent'] for r in smc_results])
        avg_duration = np.mean([r['duration'] for r in smc_results])
        
        smc_source = sum(1 for r in smc_results if r.get('sl_source') == 'SMC_OB')
        fvg_source = sum(1 for r in smc_results if r.get('tp_source') == 'SMC_FVG')
        
        print(f"\nSMC Strategy ({total} trades):")
        print(f"  Win Rate: {wins/total*100:.1f}%")
        print(f"  Win/Loss: {wins}/{losses}")
        print(f"  Timeouts: {timeouts}")
        print(f"  Avg PnL: {avg_pnl:.2f}%")
        print(f"  Avg Duration: {avg_duration:.1f} candles")
        print(f"  SL from SMC OB: {smc_source} ({smc_source/total*100:.1f}%)")
        print(f"  TP from SMC FVG: {fvg_source} ({fvg_source/total*100:.1f}%)")
        
        return {
            'symbol': symbol,
            'total': total,
            'win_rate': wins/total*100,
            'avg_pnl': avg_pnl,
            'smc_usage': smc_source/total*100
        }
    
    return None


def main():
    args = sys.argv[1:]
    
    if '--all' in args:
        args.remove('--all')
        symbols = SYMBOLS
    else:
        symbols = [args[0].upper()] if args else SYMBOLS[:3]
    
    print("="*60)
    print("ETHERAI FORESIGHT - BACKTEST v2.0")
    print("Comparing ATR vs SMC Strategy")
    print("="*60)
    
    results = []
    for symbol in symbols:
        result = backtestSymbol(symbol)
        if result:
            results.append(result)
    
    if results:
        print(f"\n{'='*60}")
        print("SUMMARY")
        print(f"{'='*60}")
        
        for r in results:
            print(f"\n{r['symbol']}:")
            print(f"  Trades: {r['total']}")
            print(f"  Win Rate: {r['win_rate']:.1f}%")
            print(f"  Avg PnL: {r['avg_pnl']:.2f}%")
            print(f"  SMC Usage: {r['smc_usage']:.1f}%")


if __name__ == '__main__':
    main()