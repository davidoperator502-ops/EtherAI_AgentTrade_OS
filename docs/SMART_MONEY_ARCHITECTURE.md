# ETHERAI SMART MONEY ARCHITECTURE
## Documento de Arquitectura Técnica v1.0

**Versión:** 1.0  
**Fecha:** 2026-04-21  
**Autor:** Lead Quant Architect  
**Estado:** Listo para Implementación  
**Fase:** EtherAI Foresight v2.0 - SMC Integration

---

## TABLA DE CONTENIDOS

1. [Visión General](#1-visión-general)
2. [Arquitectura del Sistema](#2-arquitectura-del-sistema)
3. [Data Ingestion (Node.js → Redis)](#3-data-ingestion-nodejs--redis)
4. [Feature Engineering (Python/SMC)](#4-feature-engineering-pythonsmc)
5. [Input Tensors (PyTorch)](#5-input-tensors-pytorch)
6. [Estrategia de Ejecución](#6-estrategia-de-ejecución)
7. [Esquemas de Datos Redis](#7-esquemas-de-datos-redis)
8. [Fórmulas Matemáticas SMC](#8-fórmulas-matemáticas-smc)
9. [Pipeline Completo](#9-pipeline-completo)
10. [Roadmap de Implementación](#10-roadmap-de-implementación)

---

## 1. VISIÓN GENERAL

### 1.1 Objetivo
Integrar **Smart Money Concepts (SMC)** al motor de predicción de EtherAI Foresight, transformando el sistema de un algoritmo reactivo basado en ATR a un **cazador institucional de liquidez**.

### 1.2 Componentes Actuales (v1.0)
```
Binance API → wf-snapshot.cjs → Redis (OHLCV)
Redis → wf-radar.cjs (Feature Extraction) → Predicciones
wf-judge.cjs (Evaluación post-60min)
```

### 1.3 Componentes Nuevos (v2.0)
```
Binance API → wf-orderflow.cjs (Order Flow Data) → Redis
Redis → smc-feature-extractor.py (SMC Features) → PyTorch Model
PyTorch Model → Predicciones con Zonas SMC → wf-executor.cjs
```

### 1.4 Beneficios Esperados
| Métrica | Antes (v1.0) | Después (v2.0) |
|---------|--------------|----------------|
| Stop Loss | Multiplicador ATR fijo | Estructural (detrás de OB) |
| Dirección | Basada en momentum | Basada en institucional |
| Precisión | ~41% | Target 55-65% |
| Risk/Reward | 1:3 fijo | Variable por FVG |

---

## 2. ARQUITECTURA DEL SISTEMA

### 2.1 Diagrama de Flujo v2.0

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                           ETHERAI FORESIGHT v2.0                           │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  ┌──────────────┐     ┌──────────────┐     ┌──────────────┐              │
│  │   BINANCE    │     │ wf-orderflow │     │    REDIS     │              │
│  │     API      │────▶│     .cjs      │────▶│  (OrderFlow) │              │
│  │  (Klines)    │     │ (Data Hunter) │     │              │              │
│  └──────────────┘     └──────────────┘     └──────┬───────┘              │
│                                                     │                      │
│                                                     ▼                      │
│  ┌──────────────┐     ┌──────────────┐     ┌──────────────┐              │
│  │   PyTorch    │◀────│   smc_feat    │◀────│  smc:live:   │              │
│  │   Model      │     │  _extractor   │     │  {symbol}    │              │
│  │  (Transformer│     │    .py         │     │              │              │
│  │   or LSTM)   │     └──────────────┘     └──────────────┘              │
│  └──────┬───────┘            │                                           │
│         │                    ▼                                           │
│         │           ┌──────────────┐                                     │
│         │           │  PREDICTION  │                                     │
│         │           │  (with SMC)  │                                     │
│         │           └──────┬───────┘                                     │
│         │                  │                                             │
│         ▼                  ▼                                             │
│  ┌─────────────────────────────────────────────┐                          │
│  │           wf-executor.cjs (Enhanced)        │                          │
│  │  ┌─────────────┐  ┌─────────────────────┐  │                          │
│  │  │ SL: Struct  │  │ TP: FVG Measurement │  │                          │
│  │  │ (Behind OB) │  │ (Distance + Size)   │  │                          │
│  │  └─────────────┘  └─────────────────────┘  │                          │
│  └─────────────────────────────────────────────┘                          │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

### 2.2 Flujo de Datos

```python
# Pseudocódigo del flujo
1. wf-orderflow.cjs: Descarga 20+ velas de Binance
2. Almacena en Redis: smc:history:{symbol} (últimas 100 velas)
3. Python script: Lee Redis, extrae features SMC
4. PyTorch: Recibe tensor [batch, sequence, features], predice
5. Output: {direction, entry, sl_zone, tp_zone, confidence}
6. wf-executor.cjs: Ajusta SL/TP según zonas SMC
```

---

## 3. DATA INGESTION (NODE.JS → REDIS)

### 3.1 Nuevo Script: wf-orderflow.cjs

**Ubicación:** `/backend/scripts/wf-orderflow.cjs`

**Frecuencia:** Cada 5 minutos (para mantener datos actualizados)

**Datos a descargar:**
```javascript
const CONFIG = {
    LOOKBACK_CANDLES: 50,      // 50 velas hacia atrás
    MIN_CANDLES_FOR_OB: 20,    // Mínimo para detectar OB
    INTERVAL: '15m',           // Timeframe de análisis
    REFRESH_MS: 5 * 60 * 1000 // 5 minutos
};
```

### 3.2 Estructura de Datos por Symbol

```json
{
  "symbol": "BTCUSDT",
  "interval": "15m",
  "updatedAt": 1776812400000,
  "candles": [
    {
      "time": 1776806400000,
      "open": 75400.00,
      "high": 75600.00,
      "low": 75200.00,
      "close": 75500.00,
      "volume": 1234.56,
      "closed": true
    },
    // ... 50 velas
  ],
  "orderBlocks": {
    "bullish": [
      {
        "id": "ob_bull_1776806400000",
        "timestamp": 1776806400000,
        "candleIndex": 45,
        "open": 75200.00,
        "high": 75600.00,
        "low": 75200.00,
        "close": 75500.00,
        "volume": 2500.00,
        "valid": true,
        "touchCount": 1,
        "broken": false
      }
    ],
    "bearish": []
  },
  "fvgs": [
    {
      "id": "fvg_1776802800000",
      "timestamp": 1776802800000,
      "type": "bullish",
      "top": 75450.00,
      "bottom": 75300.00,
      "size": 150.00,
      "sizePercent": 0.199,
      "filled": false
    }
  ],
  "liquidityZones": {
    "highs": [76000, 75800, 75500],
    "lows": [75000, 74800, 74500],
    "blockTrades": 5
  },
  "volumeProfile": {
    "totalVolume": 50000,
    "poc": 75400.00,
    "valueAreaHigh": 75600.00,
    "valueAreaLow": 75200.00
  }
}
```

### 3.3 Claves Redis

| Clave | Tipo | Descripción |
|-------|------|-------------|
| `smc:history:{symbol}` | Hash | Últimas 50 velas OHLCV |
| `smc:orderblocks:{symbol}` | Hash | Order Blocks detectados |
| `smc:fvgs:{symbol}` | Hash | Fair Value Gaps activos |
| `smc:liquidity:{symbol}` | Hash | Zonas de liquidez |
| `smc:snapshot:latest` | String | Snapshot más reciente (todos símbolos) |

### 3.4 Función de Descarga de Datos

```javascript
// wf-orderflow.cjs - Fetch candles with volume
async function fetchOHLCVWithVolume(symbol, interval, limit = 50) {
    const url = `https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`;
    
    const response = await fetch(url);
    const raw = await response.json();
    
    return raw.map(candle => ({
        time: candle[0],
        open: parseFloat(candle[1]),
        high: parseFloat(candle[2]),
        low: parseFloat(candle[3]),
        close: parseFloat(candle[4]),
        volume: parseFloat(candle[5]),
        closed: true
    }));
}
```

### 3.5 Proceso de Saving a Redis

```javascript
async function saveToRedis(symbol, data) {
    const pipeline = redis.pipeline();
    
    // Save complete history
    pipeline.hset(
        `smc:history:${symbol}`,
        Date.now().toString(),
        JSON.stringify(data.candles)
    );
    
    // Keep only last 100 snapshots
    pipeline.hkeys(`smc:history:${symbol}`, (err, keys) => {
        if (keys.length > 100) {
            keys.sort();
            const toDelete = keys.slice(0, keys.length - 100);
            toDelete.forEach(k => pipeline.hdel(`smc:history:${symbol}`, k));
        }
    });
    
    // Save current order blocks
    pipeline.set(
        `smc:orderblocks:${symbol}`,
        JSON.stringify(data.orderBlocks)
    );
    
    // Save FVGs
    pipeline.set(
        `smc:fvgs:${symbol}`,
        JSON.stringify(data.fvgs)
    );
    
    await pipeline.exec();
}
```

---

## 4. FEATURE ENGINEERING (PYTHON/SMC)

### 4.1 Módulos Python

```
/backend/python/
├── smc/
│   ├── __init__.py
│   ├── order_block_detector.py   # Detección de Order Blocks
│   ├── fvg_detector.py           # Fair Value Gap
│   ├── liquidity_analyzer.py     # Zonas de liquidez
│   ├── volume_profile.py         # Volume Profile
│   └── feature_extractor.py      # Pipeline completo
├── models/
│   ├── smc_transformer.py         # Transformer para SMC
│   └── smc_lstm.py               # LSTM alternativa
└── main.py                       # Entry point
```

### 4.2 Detección de Order Blocks

#### 4.2.1 Definición Matemática

Un **Order Block (OB)** es una zona donde occurred una acumulación significativa de órdenes institucionales antes de un movimiento direccional.

**Bullish Order Block:**
```
Sea C[i] = vela en índice i
C[i] es Bullish OB SI:
1. C[i].direction = "bullish" (close > open)
2. C[i+1].direction = "bearish" (close < open)  
3. C[i].close < C[i+1].open  (gap down después)
4. C[i].volume > AVG_VOLUME * 1.5  (volumen anomalously alto)
5. Existe resistencia rota en C[i+5...i+20]
```

**Bearish Order Block:**
```
C[i] es Bearish OB SI:
1. C[i].direction = "bearish" (close < open)
2. C[i+1].direction = "bullish" (close > open)
3. C[i].close > C[i+1].open  (gap up después)
4. C[i].volume > AVG_VOLUME * 1.5
5. Existe soporte roto en C[i+5...i+20]
```

#### 4.2.2 Código del Detector

```python
# smc/order_block_detector.py
import numpy as np
from dataclasses import dataclass
from typing import List, Dict, Optional

@dataclass
class OrderBlock:
    """Orden Block detectado"""
    timestamp: int
    index: int
    direction: str  # 'bullish' or 'bearish'
    top: float
    bottom: float
    volume: float
    strength: float  # 0-1 basado en volumen y confirmación
    broken: bool = False
    
    @property
    def midpoint(self) -> float:
        return (self.top + self.bottom) / 2
    
    @property
    def height(self) -> float:
        return self.top - self.bottom


class OrderBlockDetector:
    """Detector de Order Blocks SMC"""
    
    def __init__(self, 
                 volume_threshold: float = 1.5,
                 min_confirmation_bars: int = 4):
        """
        Args:
            volume_threshold: Múltiplo del volumen promedio para validar OB
            min_confirmation_bars: Barras necesarias para confirmar rotura
        """
        self.volume_threshold = volume_threshold
        self.min_confirmation_bars = min_confirmation_bars
    
    def detect(self, candles: List[Dict]) -> Dict[str, List[OrderBlock]]:
        """
        Detecta todos los Order Blocks en el histórico de velas
        
        Args:
            candles: Lista de {time, open, high, low, close, volume}
            
        Returns:
            {'bullish': [OrderBlock], 'bearish': [OrderBlock]}
        """
        bullish_obs = []
        bearish_obs = []
        
        # Calcular volumen promedio móvil
        volumes = np.array([c['volume'] for c in candles])
        avg_volume = np.mean(volumes[-20:])  # EMA o SMA de 20 períodos
        
        for i in range(len(candles) - self.min_confirmation_bars):
            current = candles[i]
            next_candle = candles[i + 1]
            
            # Bullish Order Block
            if (current['close'] > current['open'] and  # Vela bullish
                next_candle['close'] < next_candle['open'] and  # Vela siguiente bearish
                current['close'] < next_candle['open'] and  # Gap down
                current['volume'] > avg_volume * self.volume_threshold and  # Volumen alto
                self._is_structure_broken(candles, i, 'bullish')):  # Estructura rota
                
                ob = OrderBlock(
                    timestamp=current['time'],
                    index=i,
                    direction='bullish',
                    top=current['high'],
                    bottom=current['low'],
                    volume=current['volume'],
                    strength=self._calculate_strength(current, avg_volume)
                )
                bullish_obs.append(ob)
            
            # Bearish Order Block
            elif (current['close'] < current['open'] and  # Vela bearish
                  next_candle['close'] > next_candle['open'] and  # Vela siguiente bullish
                  current['close'] > next_candle['open'] and  # Gap up
                  current['volume'] > avg_volume * self.volume_threshold and
                  self._is_structure_broken(candles, i, 'bearish')):
                  
                ob = OrderBlock(
                    timestamp=current['time'],
                    index=i,
                    direction='bearish',
                    top=current['high'],
                    bottom=current['low'],
                    volume=current['volume'],
                    strength=self._calculate_strength(current, avg_volume)
                )
                bearish_obs.append(ob)
        
        return {'bullish': bullish_obs, 'bearish': bearish_obs}
    
    def _is_structure_broken(self, candles: List[Dict], 
                             ob_index: int, 
                             direction: str) -> bool:
        """
        Verifica si la estructura fue rota (soporte/resistencia)
        después del Order Block
        """
        start = ob_index + 1
        end = min(ob_index + self.min_confirmation_bars + 1, len(candles))
        
        if direction == 'bullish':
            # Para OB bullish, verificamos que el precio rompa resistencia
            ob_high = candles[ob_index]['high']
            for i in range(start, end):
                if candles[i]['close'] > ob_high:
                    return True
        else:
            # Para OB bearish, verificamos que rompa soporte
            ob_low = candles[ob_index]['low']
            for i in range(start, end):
                if candles[i]['close'] < ob_low:
                    return True
        
        return False
    
    def _calculate_strength(self, candle: Dict, avg_volume: float) -> float:
        """Calcula fuerza del OB (0-1) basado en volumen"""
        vol_ratio = candle['volume'] / avg_volume
        return min(vol_ratio / 3.0, 1.0)  # Cap at 1.0
    
    def get_nearest_ob(self, current_price: float, 
                       direction: str,
                       order_blocks: List[OrderBlock]) -> Optional[OrderBlock]:
        """
        Obtiene el OB más cercano en la dirección de trading
        
        Args:
            current_price: Precio actual
            direction: 'bullish' para long, 'bearish' para short
            order_blocks: Lista de OB detectados
            
        Returns:
            OrderBlock más cercano o None
        """
        valid_obs = [ob for ob in order_blocks if ob.direction == direction]
        
        if not valid_obs:
            return None
        
        if direction == 'bullish':
            # Para longs, queremos OB por debajo del precio actual
            below = [ob for ob in valid_obs if ob.top < current_price]
            if below:
                return max(below, key=lambda x: x.top)
        else:
            # Para shorts, queremos OB por encima del precio
            above = [ob for ob in valid_obs if ob.bottom > current_price]
            if above:
                return min(above, key=lambda x: x.bottom)
        
        return None
```

### 4.3 Detección de Fair Value Gap (FVG)

#### 4.3.1 Definición Matemática

```
FVG (Fair Value Gap) = Ineficiencia temporal del precio

Bullish FVG:
  C[i-2].low > C[i].high  (gap up)
  
Bearish FVG:
  C[i-2].high < C[i].low  (gap down)

Tamaño del FVG:
  FVG_Size = |C[i-2].low - C[i].high|  (para bullish)
  FVG_Size_Percent = (FVG_Size / C[i].close) * 100
```

#### 4.3.2 Código del Detector

```python
# smc/fvg_detector.py
import numpy as np
from dataclasses import dataclass
from typing import List, Optional

@dataclass
class FairValueGap:
    """Fair Value Gap detectado"""
    timestamp: int
    index: int
    type: str  # 'bullish' or 'bearish'
    top: float
    bottom: float
    size: float
    size_percent: float
    filled: bool = False
    fill_price: Optional[float] = None
    
    @property
    def midpoint(self) -> float:
        return (self.top + self.bottom) / 2


class FVGDetector:
    """Detector de Fair Value Gaps"""
    
    def __init__(self, min_size_percent: float = 0.1):
        """
        Args:
            min_size_percent: Tamaño mínimo del FVG como % del precio
        """
        self.min_size_percent = min_size_percent
    
    def detect(self, candles: List[Dict]) -> List[FairValueGap]:
        """
        Detecta todos los FVGs en el histórico
        
        Returns:
            Lista de FairValueGap ordenados por tiempo (más recientes primero)
        """
        fvgs = []
        
        for i in range(2, len(candles)):
            c_prev = candles[i-2]   # Vela hace 2 posiciones
            c_curr = candles[i]      # Vela actual
            
            # Bullish FVG: Gap up entre vela hace 2 y actual
            # (La vela i-1 está entre medio)
            if c_prev['low'] > c_curr['high']:
                size = c_prev['low'] - c_curr['high']
                size_percent = (size / c_curr['close']) * 100
                
                if size_percent >= self.min_size_percent:
                    fvg = FairValueGap(
                        timestamp=c_curr['time'],
                        index=i,
                        type='bullish',
                        top=c_prev['low'],
                        bottom=c_curr['high'],
                        size=size,
                        size_percent=size_percent
                    )
                    fvgs.append(fvg)
            
            # Bearish FVG: Gap down
            elif c_prev['high'] < c_curr['low']:
                size = c_curr['low'] - c_prev['high']
                size_percent = (size / c_curr['close']) * 100
                
                if size_percent >= self.min_size_percent:
                    fvg = FairValueGap(
                        timestamp=c_curr['time'],
                        index=i,
                        type='bearish',
                        top=c_curr['low'],
                        bottom=c_prev['high'],
                        size=size,
                        size_percent=size_percent
                    )
                    fvgs.append(fvg)
        
        # Ordenar por más recientes
        return sorted(fvgs, key=lambda x: x.timestamp, reverse=True)
    
    def check_filled(self, fvg: FairValueGap, current_price: float) -> bool:
        """
        Verifica si un FVG ha sido llenado (filled)
        
        Un FVG se considera filled cuando el precio vuelve a su interior
        """
        if fvg.type == 'bullish':
            # Para FVG bullish, el precio cayó por debajo del bottom
            return current_price <= fvg.bottom
        else:
            # Para FVG bearish, el precio subió por encima del top
            return current_price >= fvg.top
    
    def get_nearest_unfilled(self, fvgs: List[FairValueGap],
                             current_price: float,
                             direction: str) -> Optional[FairValueGap]:
        """
        Obtiene el FVG no-llenado más cercano en la dirección
        """
        valid_fvgs = [f for f in fvgs if f.type == direction and not f.filled]
        
        if not valid_fvgs:
            return None
        
        if direction == 'bullish':
            # Para long, queremos FVG por debajo del precio
            below = [f for f in valid_fvgs if f.bottom < current_price]
            if below:
                return max(below, key=lambda x: x.top)
        else:
            # Para short, queremos FVG por encima del precio
            above = [f for f in valid_fvgs if f.top > current_price]
            if above:
                return min(above, key=lambda x: x.bottom)
        
        return None
    
    def calculate_target_from_fvg(self, fvg: FairValueGap, 
                                   multiplier: float = 1.5) -> float:
        """
        Calcula precio objetivo basado en el FVG
        
        Fórmula: Target = Midpoint + (Size * multiplier)
        """
        return fvg.midpoint + (fvg.size * multiplier)
```

### 4.4 Análisis de Liquidez

```python
# smc/liquidity_analyzer.py

@dataclass
class LiquidityZone:
    """Zona de liquidez (sweep area)"""
    price: float
    type: str  # 'high' or 'low'
    sweeps: int
    strength: float

class LiquidityAnalyzer:
    """Analizador de zonas de liquidez"""
    
    def __init__(self, lookback: int = 20):
        self.lookback = lookback
    
    def find_liquidity_zones(self, candles: List[Dict]) -> Dict:
        """Encuentra zonas de liquidez (swing highs/lows)"""
        
        highs = []
        lows = []
        
        for i in range(1, len(candles) - 1):
            prev_high = candles[i-1]['high']
            curr_high = candles[i]['high']
            next_high = candles[i+1]['high']
            
            # Swing High
            if curr_high > prev_high and curr_high > next_high:
                highs.append({
                    'price': curr_high,
                    'time': candles[i]['time'],
                    'index': i
                })
            
            # Swing Low
            prev_low = candles[i-1]['low']
            curr_low = candles[i]['low']
            next_low = candles[i+1]['low']
            
            if curr_low < prev_low and curr_low < next_low:
                lows.append({
                    'price': curr_low,
                    'time': candles[i]['time'],
                    'index': i
                })
        
        # Consolidar zonas cercanas (price clustering)
        clustered_highs = self._cluster_zones(highs)
        clustered_lows = self._cluster_zones(lows)
        
        return {
            'highs': clustered_highs,
            'lows': clustered_lows,
            'range_high': max(c['high'] for c in candles),
            'range_low': min(c['low'] for c in candles)
        }
    
    def _cluster_zones(self, levels: List[Dict], 
                       cluster_threshold: float = 0.002) -> List[Dict]:
        """
        Agrupa niveles de precio cercanos (dentro del 0.2%)
        """
        if not levels:
            return []
        
        levels = sorted(levels, key=lambda x: x['price'])
        clusters = []
        current_cluster = [levels[0]]
        
        for i in range(1, len(levels)):
            prev = current_cluster[-1]['price']
            curr = levels[i]['price']
            
            if (curr - prev) / prev < cluster_threshold:
                current_cluster.append(levels[i])
            else:
                # Cerrar cluster actual
                avg_price = sum(z['price'] for z in current_cluster) / len(current_cluster)
                clusters.append({
                    'price': avg_price,
                    'sweeps': len(current_cluster),
                    'strength': min(len(current_cluster) / 5.0, 1.0)
                })
                current_cluster = [levels[i]]
        
        # Último cluster
        if current_cluster:
            avg_price = sum(z['price'] for z in current_cluster) / len(current_cluster)
            clusters.append({
                'price': avg_price,
                'sweeps': len(current_cluster),
                'strength': min(len(current_cluster) / 5.0, 1.0)
            })
        
        return clusters
```

### 4.5 Feature Extractor Completo

```python
# smc/feature_extractor.py

import redis
import json
from typing import List, Dict, Tuple
import numpy as np

from .order_block_detector import OrderBlockDetector, OrderBlock
from .fvg_detector import FVGDetector, FairValueGap
from .liquidity_analyzer import LiquidityAnalyzer, LiquidityZone


class SMCFeatureExtractor:
    """
    Pipeline completo de extracción de features SMC
    """
    
    def __init__(self, redis_host='localhost', redis_port=6379):
        self.redis = redis.Redis(host=redis_host, port=redis_port, decode_responses=True)
        
        self.ob_detector = OrderBlockDetector(volume_threshold=1.5)
        self.fvg_detector = FVGDetector(min_size_percent=0.1)
        self.liq_analyzer = LiquidityAnalyzer(lookback=20)
        
        # Símbolos a monitorear
        self.symbols = [
            'BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT',
            'ADAUSDT', 'DOGEUSDT', 'AVAXUSDT', 'LINKUSDT', 'DOTUSDT'
        ]
    
    def get_features(self, symbol: str) -> Dict:
        """
        Extrae features SMC para un símbolo
        
        Returns:
            Dict con todos los features listos para PyTorch
        """
        # 1. Obtener datos de Redis
        candles = self._load_candles(symbol)
        
        if not candles or len(candles) < 50:
            return None
        
        # 2. Detectar Order Blocks
        obs = self.ob_detector.detect(candles)
        
        # 3. Detectar FVGs
        fvgs = self.fvg_detector.detect(candles)
        
        # 4. Analizar liquidez
        liquidity = self.liq_analyzer.find_liquidity_zones(candles)
        
        # 5. Calcular features
        current_price = candles[-1]['close']
        
        features = {
            'symbol': symbol,
            'timestamp': candles[-1]['time'],
            'current_price': current_price,
            
            # Features de Order Blocks
            'nearest_bull_ob_distance': self._calc_ob_distance(
                current_price, obs['bullish'], 'bullish'
            ),
            'nearest_bear_ob_distance': self._calc_ob_distance(
                current_price, obs['bearish'], 'bearish'
            ),
            'bull_ob_count': len(obs['bullish']),
            'bear_ob_count': len(obs['bearish']),
            'nearest_bull_ob_strength': self._get_ob_strength(
                current_price, obs['bullish'], 'bullish'
            ),
            
            # Features de FVG
            'bull_fvg_count': len([f for f in fvgs if f.type == 'bullish']),
            'bear_fvg_count': len([f for f in fvgs if f.type == 'bearish']),
            'nearest_bull_fvg_distance': self._calc_fvg_distance(
                current_price, fvgs, 'bullish'
            ),
            'nearest_bear_fvg_distance': self._calc_fvg_distance(
                current_price, fvgs, 'bearish'
            ),
            'nearest_bull_fvg_size': self._get_fvg_size(
                current_price, fvgs, 'bullish'
            ),
            
            # Features de Liquidez
            'liquidity_range_pct': (
                liquidity['range_high'] - liquidity['range_low']
            ) / current_price * 100,
            'price_position': (
                current_price - liquidity['range_low']
            ) / (liquidity['range_high'] - liquidity['range_low']),
            
            # Features de Volumen
            'volume_ratio': self._calc_volume_ratio(candles),
            
            # Features de Contexto
            'trend_direction': self._detect_trend(candles),
            'atr_percent': self._calc_atr_percent(candles),
            
            # Arrays serializables (para contexto adicional)
            'order_blocks': self._serialize_obs(obs),
            'fvgs': self._serialize_fvgs(fvgs),
            'liquidity': liquidity
        }
        
        return features
    
    def _load_candles(self, symbol: str) -> List[Dict]:
        """Carga velas desde Redis"""
        key = f'smc:history:{symbol}'
        data = self.redis.hget(key, self.redis.hkeys(key)[-1])
        
        if data:
            return json.loads(data)
        return []
    
    def _calc_ob_distance(self, price: float, obs: List[OrderBlock], 
                          direction: str) -> float:
        """Calcula distancia al OB más cercano (% del precio)"""
        nearest = self.ob_detector.get_nearest_ob(price, direction, obs)
        
        if not nearest:
            return 999.0  # No hay OB cercano
        
        if direction == 'bullish':
            # Para longs, OB está por debajo
            distance = (price - nearest.top) / price * 100
        else:
            # Para shorts, OB está por encima
            distance = (nearest.bottom - price) / price * 100
        
        return max(0, distance)
    
    def _calc_fvg_distance(self, price: float, fvgs: List[FairValueGap],
                          direction: str) -> float:
        """Calcula distancia al FVG más cercano"""
        nearest = self.fvg_detector.get_nearest_unfilled(fvgs, price, direction)
        
        if not nearest:
            return 999.0
        
        if direction == 'bullish':
            distance = (price - nearest.bottom) / price * 100
        else:
            distance = (nearest.top - price) / price * 100
        
        return max(0, distance)
    
    def _get_ob_strength(self, price: float, obs: List[OrderBlock],
                       direction: str) -> float:
        """Obtiene fuerza del OB más cercano"""
        nearest = self.ob_detector.get_nearest_ob(price, direction, obs)
        return nearest.strength if nearest else 0.0
    
    def _get_fvg_size(self, price: float, fvgs: List[FairValueGap],
                     direction: str) -> float:
        """Obtiene tamaño del FVG más cercano"""
        nearest = self.fvg_detector.get_nearest_unfilled(fvgs, price, direction)
        return nearest.size_percent if nearest else 0.0
    
    def _calc_volume_ratio(self, candles: List[Dict]) -> float:
        """Calcula ratio de volumen actual vs promedio"""
        recent_vol = candles[-1]['volume']
        avg_vol = np.mean([c['volume'] for c in candles[-20:]])
        return recent_vol / avg_vol if avg_vol > 0 else 1.0
    
    def _detect_trend(self, candles: List[Dict]) -> int:
        """Detecta dirección de tendencia (1=up, -1=down, 0=sideways)"""
        closes = [c['close'] for c in candles[-10:]]
        
        # Simple linear regression slope
        x = np.arange(len(closes))
        slope = np.polyfit(x, closes, 1)[0]
        
        avg_price = np.mean(closes)
        slope_pct = (slope / avg_price) * 100
        
        if slope_pct > 0.5:
            return 1
        elif slope_pct < -0.5:
            return -1
        return 0
    
    def _calc_atr_percent(self, candles: List[Dict]) -> float:
        """Calcula ATR como porcentaje del precio"""
        highs = [c['high'] for c in candles[-14:]]
        lows = [c['low'] for c in candles[-14:]]
        closes = [c['close'] for c in candles[-15:]]
        
        trs = []
        for i in range(1, 14):
            tr = max(
                highs[i] - lows[i],
                abs(highs[i] - closes[i-1]),
                abs(lows[i] - closes[i-1])
            )
            trs.append(tr)
        
        atr = np.mean(trs)
        current_price = closes[-1]
        
        return (atr / current_price) * 100
    
    def _serialize_obs(self, obs: Dict) -> List[Dict]:
        """Serializa Order Blocks para JSON"""
        result = {'bullish': [], 'bearish': []}
        for direction in ['bullish', 'bearish']:
            for ob in obs[direction]:
                result[direction].append({
                    'top': ob.top,
                    'bottom': ob.bottom,
                    'strength': ob.strength,
                    'timestamp': ob.timestamp
                })
        return result
    
    def _serialize_fvgs(self, fvgs: List[FairValueGap]) -> List[Dict]:
        """Serializa FVGs para JSON"""
        return [{
            'type': f.type,
            'top': f.top,
            'bottom': f.bottom,
            'size_percent': f.size_percent,
            'timestamp': f.timestamp
        } for f in fvgs[:10]]  # Solo top 10
    
    def get_all_symbols_features(self) -> Dict[str, Dict]:
        """Extrae features para todos los símbolos"""
        result = {}
        for symbol in self.symbols:
            features = self.get_features(symbol)
            if features:
                result[symbol] = features
        return result
```

---

## 5. INPUT TENSORS (PYTORCH)

### 5.1 Estructura del Tensor de Entrada

El modelo recibe un tensor 3D con la siguiente estructura:

```
Input Tensor Shape: [batch_size, sequence_length, features]

sequence_length: 20 (20 time steps históricos)
features: 25 (25 features por timestep)
```

### 5.2 Definición de Features

| Índice | Feature | Tipo | Descripción |
|--------|---------|------|-------------|
| 0 | `price_change_pct` | float | Cambio de precio % vs timestep anterior |
| 1 | `volume_ratio` | float | Volumen actual / Volumen promedio (20) |
| 2 | `atr_percent` | float | ATR como % del precio |
| 3 | `nearest_bull_ob_distance` | float | Distancia al OB bullish más cercano (%) |
| 4 | `nearest_bear_ob_distance` | float | Distancia al OB bearish más cercano (%) |
| 5 | `bull_ob_count` | int | Cantidad de OB bullish en contexto |
| 6 | `bear_ob_count` | int | Cantidad de OB bearish en contexto |
| 7 | `nearest_bull_ob_strength` | float | Fuerza del OB bullish (0-1) |
| 8 | `bull_fvg_count` | int | Cantidad de FVG bullish activos |
| 9 | `bear_fvg_count` | int | Cantidad de FVG bearish activos |
| 10 | `nearest_bull_fvg_distance` | float | Distancia al FVG bullish (%) |
| 11 | `nearest_bear_fvg_distance` | float | Distancia al FVG bearish (%) |
| 12 | `nearest_bull_fvg_size` | float | Tamaño del FVG bullish (%) |
| 13 | `liquidity_range_pct` | float | Rango de liquidez como % |
| 14 | `price_position` | float | Posición del precio en el rango (0-1) |
| 15 | `trend_direction` | float | Tendencia (-1 a 1) |
| 16 | `high_volume_candle` | float | Vela de volumen alto (0-1) |
| 17-24 | reserved | float | Features adicionales (futuro) |

### 5.3 Construcción del Tensor

```python
# models/smc_dataset.py
import torch
from torch.utils.data import Dataset, DataLoader
import numpy as np

class SMCDataset(Dataset):
    """Dataset para entrenamiento SMC"""
    
    FEATURE_COUNT = 25
    SEQUENCE_LENGTH = 20
    
    def __init__(self, features_list: list, labels: list):
        """
        Args:
            features_list: Lista de diccionarios de features
            labels: Lista de labels [direction, entry, sl, tp]
        """
        self.features = features_list
        self.labels = labels
    
    def __len__(self):
        return len(self.features)
    
    def __getitem__(self, idx):
        """Retorna un tensor de entrada y su label"""
        
        # Convertir features a array numpy
        feature_dict = self.features[idx]
        
        # Build feature vector (25 features)
        features = np.zeros(self.FEATURE_COUNT, dtype=np.float32)
        
        # Mapping de features
        features[0] = feature_dict.get('price_change_pct', 0) / 10.0  # Normalize
        features[1] = feature_dict.get('volume_ratio', 1.0)
        features[2] = feature_dict.get('atr_percent', 0) / 10.0
        features[3] = np.clip(feature_dict.get('nearest_bull_ob_distance', 999) / 10.0, 0, 100)
        features[4] = np.clip(feature_dict.get('nearest_bear_ob_distance', 999) / 10.0, 0, 100)
        features[5] = feature_dict.get('bull_ob_count', 0) / 10.0
        features[6] = feature_dict.get('bear_ob_count', 0) / 10.0
        features[7] = feature_dict.get('nearest_bull_ob_strength', 0)
        features[8] = feature_dict.get('bull_fvg_count', 0) / 5.0
        features[9] = feature_dict.get('bear_fvg_count', 0) / 5.0
        features[10] = np.clip(feature_dict.get('nearest_bull_fvg_distance', 999) / 10.0, 0, 100)
        features[11] = np.clip(feature_dict.get('nearest_bear_fvg_distance', 999) / 10.0, 0, 100)
        features[12] = feature_dict.get('nearest_bull_fvg_size', 0) / 5.0
        features[13] = feature_dict.get('liquidity_range_pct', 0) / 20.0
        features[14] = feature_dict.get('price_position', 0.5)
        features[15] = feature_dict.get('trend_direction', 0)
        features[16] = 1.0 if feature_dict.get('volume_ratio', 1) > 1.5 else 0.0
        
        # Convertir a tensor [25]
        x = torch.tensor(features, dtype=torch.float32)
        
        # Label: [direction, entry_offset, sl_distance, tp_distance]
        # direction: 0=short, 1=neutral, 2=long
        # entry_offset, sl_distance, tp_distance: normalizados
        y = torch.tensor(self.labels[idx], dtype=torch.float32)
        
        return x, y
```

### 5.4 Arquitectura del Modelo

```python
# models/smc_transformer.py
import torch
import torch.nn as nn

class SMCTransformer(nn.Module):
    """
    Transformer para predicción con features SMC
    """
    
    def __init__(self, 
                 feature_dim: int = 25,
                 d_model: int = 128,
                 nhead: int = 8,
                 num_layers: int = 3,
                 dropout: float = 0.1):
        super().__init__()
        
        # Embedding de features
        self.input_embedding = nn.Linear(feature_dim, d_model)
        
        # Positional encoding
        self.pos_encoder = PositionalEncoding(d_model, dropout)
        
        # Transformer encoder
        encoder_layer = nn.TransformerEncoderLayer(
            d_model=d_model,
            nhead=nhead,
            dim_feedforward=d_model * 4,
            dropout=dropout,
            batch_first=True
        )
        self.transformer = nn.TransformerEncoder(encoder_layer, num_layers)
        
        # Output heads
        # Direction: 3 classes (short, neutral, long)
        self.direction_head = nn.Sequential(
            nn.Linear(d_model, 64),
            nn.ReLU(),
            nn.Dropout(dropout),
            nn.Linear(64, 3)  # 3 classes
        )
        
        # Entry, SL, TP offsets (regression)
        self.regression_head = nn.Sequential(
            nn.Linear(d_model, 64),
            nn.ReLU(),
            nn.Dropout(dropout),
            nn.Linear(64, 3),  # entry, sl, tp
            nn.Sigmoid()  # Normalized 0-1
        )
        
        # Confidence score
        self.confidence_head = nn.Sequential(
            nn.Linear(d_model, 32),
            nn.ReLU(),
            nn.Linear(32, 1),
            nn.Sigmoid()
        )
    
    def forward(self, x):
        """
        Args:
            x: [batch, features] or [batch, seq, features]
            
        Returns:
            direction: [batch, 3] - logits for 3 classes
            regression: [batch, 3] - entry/sl/tp offsets
            confidence: [batch, 1] - confidence score
        """
        # Add sequence dimension if needed
        if x.dim() == 2:
            x = x.unsqueeze(1)  # [batch, 1, features]
        
        # Embed
        x = self.input_embedding(x)  # [batch, seq, d_model]
        x = self.pos_encoder(x)
        
        # Transform
        x = self.transformer(x)  # [batch, seq, d_model]
        
        # Global average pooling
        x = x.mean(dim=1)  # [batch, d_model]
        
        # Outputs
        direction = self.direction_head(x)
        regression = self.regression_head(x)
        confidence = self.confidence_head(x)
        
        return direction, regression, confidence


class PositionalEncoding(nn.Module):
    """Positional encoding para el Transformer"""
    
    def __init__(self, d_model: int, dropout: float = 0.1, max_len: int = 100):
        super().__init__()
        self.dropout = nn.Dropout(p=dropout)
        
        pe = torch.zeros(max_len, d_model)
        position = torch.arange(0, max_len, dtype=torch.float).unsqueeze(1)
        div_term = torch.exp(torch.arange(0, d_model, 2).float() * (-np.log(10000.0) / d_model))
        
        pe[:, 0::2] = torch.sin(position * div_term)
        pe[:, 1::2] = torch.cos(position * div_term)
        
        pe = pe.unsqueeze(0)  # [1, max_len, d_model]
        self.register_buffer('pe', pe)
    
    def forward(self, x):
        x = x + self.pe[:, :x.size(1), :]
        return self.dropout(x)
```

### 5.5 Shape del Output

```python
# Output del modelo
{
    'direction': tensor([batch, 3]),      # logits: [short, neutral, long]
    'entry_offset': tensor([batch, 1]),   # 0-1: % above/below current price
    'sl_distance': tensor([batch, 1]),    # 0-1: distance to SL as % of ATR
    'tp_distance': tensor([batch, 1]),   # 0-1: distance to TP as % of ATR  
    'confidence': tensor([batch, 1])      # 0-1: confidence score
}
```

---

## 6. ESTRATEGIA DE EJECUCIÓN

### 6.1 Stop Loss Estructural

**Concepto:** En lugar de un SL basado en múltiplo de ATR, colocamos el Stop Loss **detrás del Order Block** más reciente en la dirección opuesta.

**Fórmula:**

```python
def calculate_structural_sl(direction: str, 
                            current_price: float,
                            order_blocks: List[OrderBlock],
                            buffer_percent: float = 0.5) -> float:
    """
    Calcula Stop Loss estructural
    
    Args:
        direction: 'long' o 'short'
        current_price: Precio actual
        order_blocks: Lista de OB detectados
        buffer_percent: % adicional de buffer (default 0.5%)
    
    Returns:
        Precio del Stop Loss
    """
    valid_obs = [ob for ob in order_blocks if ob.direction == 
                 ('bullish' if direction == 'long' else 'bearish')]
    
    if not valid_obs:
        # Fallback: SL basado en ATR
        return calculate_atr_sl(direction, current_price, atr)
    
    if direction == 'long':
        # Para longs, SL va por debajo del OB bullish
        nearest_ob = min(valid_obs, key=lambda x: x.top if x.top < current_price else float('inf'))
        sl = nearest_ob.bottom
    else:
        # Para shorts, SL va por encima del OB bearish
        nearest_ob = min(valid_obs, key=lambda x: x.bottom if x.bottom > current_price else float('inf'))
        sl = nearest_ob.top
    
    # Agregar buffer
    buffer = current_price * (buffer_percent / 100)
    
    if direction == 'long':
        return sl - buffer
    else:
        return sl + buffer
```

### 6.2 Take Profit Basado en FVG

**Concepto:** El TP se coloca en el siguiente Fair Value Gap o zona de liquidez.

```python
def calculate_fvg_tp(direction: str,
                    current_price: float,
                    fvgs: List[FairValueGap],
                    liquidity_zones: Dict,
                    risk_reward_min: float = 1.5) -> float:
    """
    Calcula Take Profit basado en FVG
    
    Args:
        direction: 'long' o 'short'
        current_price: Precio actual
        fvgs: Lista de FVGs
        liquidity_zones: Zonas de liquidez
        risk_reward_min: Mínimo ratio riesgo/beneficio
    
    Returns:
        Precio del Take Profit
    """
    # Obtener FVG más cercano en dirección
    if direction == 'long':
        valid_fvgs = [f for f in fvgs if f.type == 'bullish' and f.top > current_price]
        if valid_fvgs:
            target = min(valid_fvgs, key=lambda x: x.top)['top']
        else:
            # Fallback a zona de liquidez
            highs = liquidity_zones.get('highs', [])
            if highs:
                target = min(h, key=lambda x: x['price'])['price']
            else:
                # Fallback: 3R
                return None
    else:
        valid_fvgs = [f for f in fvgs if f.type == 'bearish' and f.bottom < current_price]
        if valid_fvgs:
            target = max(valid_fvgs, key=lambda x: x.bottom)['bottom']
        else:
            lows = liquidity_zones.get('lows', [])
            if lows:
                target = max(lows, key=lambda x: x['price'])['price']
            else:
                return None
    
    return target
```

### 6.3 Flujo de Ejecución Completo

```python
# wf-executor-enhanced.cjs (pseudocódigo)

async function execute_with_smc(prediction, current_price, smc_features) {
    const { direction, entry, sl, tp, confidence } = prediction;
    
    // Obtener Order Blocks de Redis
    const obs = JSON.parse(await redis.get(`smc:orderblocks:${symbol}`));
    const fvgs = JSON.parse(await redis.get(`smc:fvgs:${symbol}`));
    const liquidity = JSON.parse(await redis.get(`smc:liquidity:${symbol}`));
    
    // Calcular SL estructural
    let stopLoss;
    if (direction === 'long') {
        const bullObs = obs.bullish.filter(ob => ob.top < current_price);
        if (bullObs.length > 0) {
            const nearestOB = bullObs.reduce((a, b) => a.top > b.top ? a : b);
            stopLoss = nearestOB.bottom * 0.995; // 0.5% buffer
        } else {
            stopLoss = current_price * (1 - atr_multiplier * atr_percent);
        }
    } else {
        const bearObs = obs.bearish.filter(ob => ob.bottom > current_price);
        if (bearObs.length > 0) {
            const nearestOB = bearObs.reduce((a, b) => a.bottom < b.bottom ? a : b);
            stopLoss = nearestOB.top * 1.005;
        } else {
            stopLoss = current_price * (1 + atr_multiplier * atr_percent);
        }
    }
    
    // Calcular TP basado en FVG
    let takeProfit;
    const targetFVG = direction === 'long' 
        ? fvgs.find(f => f.type === 'bullish' && f.top > current_price)
        : fvgs.find(f => f.type === 'bearish' && f.bottom < current_price);
    
    if (targetFVG) {
        takeProfit = targetFVG.type === 'bullish' ? targetFVG.top : targetFVG.bottom;
    } else {
        // Fallback: calcular usando ratio R/R mínimo
        const risk = Math.abs(current_price - stopLoss);
        takeProfit = direction === 'long' 
            ? current_price + (risk * risk_reward_min)
            : current_price - (risk * risk_reward_min);
    }
    
    // Ejecutar orden
    return await binance.order({
        symbol: symbol,
        side: direction,
        quantity: calculate_quantity(capital, current_price),
        stopPrice: entry,
        stopLimitPrice: entry,
        stopLoss: stopLoss,
        takeProfit: takeProfit
    });
}
```

### 6.4 Comparación SL/TP

| Aspecto | v1.0 (ATR) | v2.0 (SMC) |
|---------|------------|------------|
| Stop Loss | `entry ± (ATR × 2)` | Detrás del Order Block |
| Take Profit | `entry ± (ATR × 6)` | En el siguiente FVG |
| Risk/Reward | Fijo 1:3 | Variable (determinado por estructura) |
| Adaptación | Ninguna | Se adapta a la estructura del mercado |

---

## 7. ESQUEMAS DE DATOS REDIS

### 7.1 Clave: smc:history:{symbol}

```
Tipo: Hash
Campo: {timestamp}
Valor: JSON string de array de velas

Ejemplo:
HSET smc:history:BTCUSDT "1776812400000" "[{\"time\":1776812400000,\"open\":75400,...},...]"
```

### 7.2 Clave: smc:orderblocks:{symbol}

```
Tipo: String (JSON)

Ejemplo:
SET smc:orderblocks:BTCUSDT '{
  "bullish": [
    {
      "id": "ob_bull_1776806400000",
      "timestamp": 1776806400000,
      "top": 75600.00,
      "bottom": 75200.00,
      "volume": 2500.00,
      "strength": 0.83,
      "broken": false
    }
  ],
  "bearish": []
}'
```

### 7.3 Clave: smc:fvgs:{symbol}

```
Tipo: String (JSON)

Ejemplo:
SET smc:fvgs:BTCUSDT '[
  {
    "id": "fvg_1776802800000",
    "type": "bullish",
    "top": 75450.00,
    "bottom": 75300.00,
    "size": 150.00,
    "size_percent": 0.199,
    "filled": false
  }
]'
```

### 7.4 Clave: smc:liquidity:{symbol}

```
Tipo: String (JSON)

Ejemplo:
SET smc:liquidity:BTCUSDT '{
  "highs": [
    {"price": 76000.00, "sweeps": 3, "strength": 0.6},
    {"price": 75800.00, "sweeps": 2, "strength": 0.4}
  ],
  "lows": [
    {"price": 75000.00, "sweeps": 4, "strength": 0.8},
    {"price": 74800.00, "sweeps": 1, "strength": 0.2}
  ],
  "range_high": 76500.00,
  "range_low": 74500.00
}'
```

### 7.5 Clave: smc:snapshot:latest

```
Tipo: String (JSON)

Ejemplo:
SET smc:snapshot:latest '{
  "timestamp": 1776812400000,
  "symbols": {
    "BTCUSDT": { "price": 75400, "signal": "long", "confidence": 0.82 },
    "ETHUSDT": { "price": 2310, "signal": "neutral", "confidence": 0.45 }
  }
}'
```

---

## 8. FÓRMULAS MATEMÁTICAS SMC

### 8.1 Order Block Detection

```
OB_Bullish[i] = {
    CONDITION_1: C[i].close > C[i].open                              // Vela bullish
    CONDITION_2: C[i+1].close < C[i+1].open                          // Vela siguiente bearish
    CONDITION_3: C[i].close < C[i+1].open                            // Gap down
    CONDITION_4: C[i].volume > μ_volume × 1.5                        // Volumen anomalously alto
    CONDITION_5: ∃j ∈ [i+5, i+20]: C[j].close > C[i].high           // Estructura rota
    
    RESULT: OB if all conditions TRUE
}

OB_Strength[i] = min( (C[i].volume / μ_volume) / 3.0 , 1.0 )
```

### 8.2 Fair Value Gap

```
FVG_Bullish[i] = {
    top: C[i-2].low
    bottom: C[i].high
    size: C[i-2].low - C[i].high
    size_percent: (size / C[i].close) × 100
    
    VALID: size_percent ≥ 0.1%
}

FVG_Filled = {
    Bullish: current_price ≤ fvg.bottom
    Bearish: current_price ≥ fvg.top
}
```

### 8.3 Distance Calculations

```
Distance_to_OB_Bullish = (current_price - nearest_OB.top) / current_price × 100
Distance_to_OB_Bearish = (nearest_OB.bottom - current_price) / current_price × 100

Distance_to_FVG_Bullish = (current_price - fvg.bottom) / current_price × 100
Distance_to_FVG_Bearish = (fvg.top - current_price) / current_price × 100
```

### 8.4 Volume Profile

```
POC (Point of Control) = price_level with highest volume
VAH (Value Area High) = price_level containing 68% of volume above POC
VAL (Value Area Low) = price_level containing 68% of volume below POC
```

### 8.5 Trend Detection

```
SMA_20 = mean(C[-20:].close)
Trend = {
    UP:    close > SMA_20 AND slope(SMA_20) > 0.5%
    DOWN:  close < SMA_20 AND slope(SMA_20) < -0.5%
    SIDE:  otherwise
}
```

### 8.6 ATR Calculation

```
TR[i] = max(
    H[i] - L[i],
    |H[i] - C[i-1]|,
    |L[i] - C[i-1]|
)

ATR_14 = mean(TR[-14:])
ATR_Percent = (ATR_14 / Current_Price) × 100
```

---

## 9. PIPELINE COMPLETO

### 9.1 Flujo de Datos v2.0

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                           PIPELINE DE DATOS SMC                               │
└──────────────────────────────────────────────────────────────────────────────┘

CADA 5 MINUTOS (wf-orderflow.cjs):
┌──────────────┐
│  BINANCE     │
│  API         │
└──────┬───────┘
       │ GET /klines?limit=50
       ▼
┌──────────────┐
│  PARSE       │
│  OHLCV       │
└──────┬───────┘
       │
       ▼
┌──────────────────────────────────────────┐
│  REDIS                                 │
│  smc:history:{symbol}                   │
│  smc:orderblocks:{symbol}               │
│  smc:fvgs:{symbol}                      │
│  smc:liquidity:{symbol}                 │
└──────┬──────────────────────────────────┘
       │
       ▼ (cada 1 minuto)
┌──────────────────────────────────────────┐
│  smc-feature-extractor.py                │
│  - Lee Redis                             │
│  - Detecta OBs, FVGs, Liquidez           │
│  - Calcula features                      │
└──────┬──────────────────────────────────┘
       │
       ▼
┌──────────────────────────────────────────┐
│  PyTorch Model                           │
│  - SMC Transformer                       │
│  - Input: [batch, 25 features]            │
│  - Output: direction, SL, TP, confidence │
└──────┬──────────────────────────────────┘
       │
       ▼
┌──────────────────────────────────────────┐
│  Prediction                              │
│  - Save to Redis                         │
│  - smc:predictions:{symbol}             │
│  - smc:snapshot:latest                   │
└──────┬──────────────────────────────────┘
       │
       ▼
┌──────────────────────────────────────────┐
│  wf-executor.cjs                         │
│  - Lee predicción                        │
│  - Ajusta SL (detrás OB)                 │
│  - Ajusta TP (FVG)                       │
│  - Envía orden a Binance                 │
└──────────────────────────────────────────┘
```

### 9.2 Timing del Pipeline

| Componente | Frecuencia | Duración Estimada |
|------------|------------|-------------------|
| wf-orderflow.cjs | Cada 5 min | ~2 segundos |
| smc-feature-extractor.py | Cada 1 min | ~500ms |
| PyTorch Inference | Cada 1 min | ~100ms |
| wf-executor.cjs | Por señal | ~1 segundo |

---

## 10. ROADMAP DE IMPLEMENTACIÓN

### 10.1 Fase 1: Data Ingestion (Semana 1)

- [ ] Crear `wf-orderflow.cjs`
- [ ] Implementar descarga de 50 velas desde Binance
- [ ] Implementar detección básica de Order Blocks en JS
- [ ] Configurar Redis keys
- [ ] Testing con 3 símbolos

### 10.2 Fase 2: Feature Engineering (Semana 2)

- [ ] Crear módulo Python `smc/`
- [ ] Implementar `OrderBlockDetector` completo
- [ ] Implementar `FVGDetector` completo
- [ ] Implementar `LiquidityAnalyzer`
- [ ] Crear `feature_extractor.py`
- [ ] Testing de detección vs datos históricos

### 10.3 Fase 3: PyTorch Model (Semana 3)

- [ ] Crear dataset y dataloader
- [ ] Implementar `SMCTransformer`
- [ ] Preparar datos de entrenamiento
- [ ] Entrenar modelo inicial
- [ ] Evaluar performance

### 10.4 Fase 4: Integración (Semana 4)

- [ ] Modificar `wf-executor.cjs` para SL estructural
- [ ] Implementar TP basado en FVG
- [ ] Testing end-to-end
- [ ] Deploy a Frankfurt
- [ ] Monitoreo y ajustes

### 10.5 Métricas de Éxito

| Métrica | Target | Método de Medición |
|---------|--------|-------------------|
| Direction Accuracy | >55% | Backtest vs forward |
| SL Estructural | <2% SL hit | Monitoreo en producción |
| Risk/Reward Promedio | >1:2 | PnL / SL promedio |
| Latencia | <500ms | Logs de ejecución |

---

## APÉNDICE: Referencias

### Bibliografía SMC
- "Mastering the Trade" - John Carter
- "Secrets of a Pivot Boss" - Franklin Ochoa
- "Sprenger and Lue " - Order Flow Trading

### Recursos Técnicos
- Binance API Documentation
- PyTorch Transformers Tutorial
- Redis Data Types

---

**Documento generado por:** Lead Quant Architect  
**Fecha de creación:** 2026-04-21  
**Versión:** 1.0  
**Estado:** Listo para Implementación
