#!/usr/bin/env python3
# MonteCarlo_Alpha.py — v19.2 APEX Validator
# 500 iteraciones, data de 12 trades reales extraídos de Frankfurt
# Uso: python3 MonteCarlo_Alpha.py

import random
import math

# --- DATOS CRUDOS DE LA SESIÓN (extraídos de livefire:history) ---
TRADE_PNLS = [-0.219, -4.939, -0.321, -0.435, 0.045, -0.177,
              -0.266, 0.187, 0.061, 0.068, 0.020, -0.221]
BALANCE = 391.45          # titanium:balance actual
ALPHA_TARGET = 0.004      # +0.4%
TARGET_USD = BALANCE * ALPHA_TARGET  # $1.566
TRADES_PER_30MIN = 0.5    # ~1 trade/hora observado
N_SIMULATIONS = 500
SEED = 1778464627         # timestamp del último trade

random.seed(SEED)

def simulate_30min():
    """Simula 30 minutos: 0 o 1 trade (Poisson con lambda=0.5)"""
    n_trades = 1 if random.random() < TRADES_PER_30MIN else 0
    total_pnl = 0.0
    for _ in range(n_trades):
        total_pnl += random.choice(TRADE_PNLS)
    return total_pnl

def main():
    results = [simulate_30min() for _ in range(N_SIMULATIONS)]

    prob_positive = sum(1 for r in results if r > 0) / N_SIMULATIONS * 100
    prob_alpha = sum(1 for r in results if r >= TARGET_USD) / N_SIMULATIONS * 100

    mean_pnl = sum(results) / N_SIMULATIONS
    variance = sum((r - mean_pnl)**2 for r in results) / N_SIMULATIONS
    std_dev = math.sqrt(variance)

    sorted_r = sorted(results)
    var_95 = sorted_r[int(N_SIMULATIONS * 0.05)]

    print("=" * 60)
    print("  MONTE CARLO ALPHA — v19.2 APEX VALIDATOR")
    print("  500 iteraciones | Datos: 12 trades reales")
    print("=" * 60)
    print(f"  Balance:              ${BALANCE:.2f}")
    print(f"  Target Alpha (+0.4%): ${TARGET_USD:.2f}")
    print(f"  Trades/30min (lambda): {TRADES_PER_30MIN}")
    print(f"  Seed:                 {SEED}")
    print("-" * 60)
    print(f"  P(PnL > 0):          {prob_positive:.1f}%")
    print(f"  P(Alpha > +0.4%):    {prob_alpha:.1f}%")
    print(f"  Mean PnL:            ${mean_pnl:+.3f}")
    print(f"  Std Dev:             ${std_dev:.3f}")
    print(f"  VaR 95%:             ${var_95:.3f}")
    print("-" * 60)

    verdict = "SUPERADO" if prob_alpha >= 65 else "NO SUPERADO"
    print(f"  VEREDICTO (>65%):     {verdict}")
    print()
    if prob_alpha < 65:
        print("  Diagnostico: Las senales actuales (hot=48-50) no generan")
        print(f"  suficiente alpha direccional. Probabilidad actual: {prob_alpha:.1f}%")
        print("  Recomendacion: Esperar regimen de mayor volatilidad o")
        print("  reducir threshold cognitivo de 0.4->0.3 en BULLISH+High Alpha.")
    print("=" * 60)

if __name__ == "__main__":
    main()
