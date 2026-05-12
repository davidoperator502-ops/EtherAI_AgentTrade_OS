#!/usr/bin/env python3
"""
MissedAlpha_Simulator.py — v19.6 Forensic Impact Simulator
Comandante Davicho's Zero-Fee Oracle Tool

Simula el PnL hipotético si se hubieran relajado filtros críticos durante
la sesión del 2026-05-11. Usa datos forenses reales extraídos de Redis.

Modo de uso:
  python3 MissedAlpha_Simulator.py
  python3 MissedAlpha_Simulator.py --relax-choppy
  python3 MissedAlpha_Simulator.py --relax-atr
  python3 MissedAlpha_Simulator.py --relax-both
"""

import argparse
import json
import sys
from datetime import datetime

FORENSIC_DATA = {
    "session": "2026-05-11 21:30 UTC",
    "macro": {
        "fear_greed": 48,
        "btc_dominance": 58.34,
        "regime": "NEUTRAL-BAJISTA"
    },
    "rejected_signals": [
        {"symbol": "APTUSDT", "direction": "buy", "entry": 1.14,
         "rejection": "ATR_FUERA_TOP50", "count": 20,
         "exit_actual": 1.13, "movement_pct": -0.88},
        {"symbol": "SUIUSDT", "direction": "buy", "entry": 2.80,
         "rejection": "baja_confianza", "count": 15,
         "exit_actual": 2.78, "movement_pct": -0.72},
        {"symbol": "TAOUSDT", "direction": "buy", "entry": 324.0,
         "rejection": "baja_confianza", "count": 5,
         "exit_actual": 320.0, "movement_pct": -1.23},
        {"symbol": "WIFUSDT", "direction": "buy", "entry": 2.50,
         "rejection": "baja_confianza", "count": 3,
         "exit_actual": 2.47, "movement_pct": -1.20},
    ],
    "maker_stats": {
        "attempts": 39,
        "fills": 0,
        "fill_rate_pct": 0.0
    }
}

KELLY_FRACTION = 0.5
BASE_POSITION_USD = 10.57
LEVERAGE = 10
TAKER_FEE_RATE = 0.00055


def simulate(relax_choppy, relax_atr):
    total_pnl = 0.0
    total_fees = 0.0
    trades_executed = 0
    trades_won = 0
    trades_lost = 0

    print(f"\n{'='*65}")
    print(f" SIMULACIÓN — CHOPPY={'OFF' if relax_choppy else 'ON'}  "
          f"ATR_TOP50={'OFF' if relax_atr else 'ON'}")

    for signal in FORENSIC_DATA["rejected_signals"]:
        passes = True
        reason = ""
        if signal["rejection"] == "baja_confianza" and not relax_choppy:
            passes = False
            reason = "CHOPPY"
        if signal["rejection"] == "ATR_FUERA_TOP50" and not relax_atr:
            passes = False
            reason = "ATR_TOP50"

        if not passes:
            pnl = 0.0
            fees = 0.0
            status = f"🧊 BLOQUEADO ({reason})"
        else:
            movement = signal["movement_pct"] / 100.0
            direction = 1 if signal["direction"] == "buy" else -1
            gross_pnl_pct = movement * LEVERAGE * direction
            notional = BASE_POSITION_USD * LEVERAGE
            gross_pnl = notional * gross_pnl_pct
            fees = notional * TAKER_FEE_RATE * 2
            pnl = gross_pnl - fees
            trades_executed += 1
            if pnl > 0:
                trades_won += 1
            else:
                trades_lost += 1
            status = "✅ GANADOR" if pnl > 0 else "❌ PERDEDOR"

        total_pnl += pnl
        total_fees += fees
        print(f"  {signal['symbol']:12s} | "
              f"Mov: {signal['movement_pct']:+6.2f}% | "
              f"PnL: ${pnl:+7.2f} | Fees: ${fees:.4f} | {status}")

    maker_saving = FORENSIC_DATA["maker_stats"]["attempts"] * BASE_POSITION_USD * LEVERAGE * TAKER_FEE_RATE
    print(f"\n{'─'*65}")
    print(f"  Trades ejecutadas: {trades_executed}  |  "
          f"W: {trades_won}  L: {trades_lost}")
    wr = trades_won / max(trades_executed, 1) * 100
    print(f"  Win Rate: {wr:.1f}%  |  "
          f"PnL Neto: ${total_pnl - total_fees:.2f}")
    print(f"  Zero-Fee Ahorro (est.): ${maker_saving:.4f}")
    return total_pnl


def main():
    parser = argparse.ArgumentParser(description="MissedAlpha Simulator v19.6")
    parser.add_argument("--relax-choppy", action="store_true")
    parser.add_argument("--relax-atr", action="store_true")
    parser.add_argument("--relax-both", action="store_true")
    args = parser.parse_args()

    rc = args.relax_choppy or args.relax_both
    ra = args.relax_atr or args.relax_both

    fg = FORENSIC_DATA["macro"]
    print(f"\n🚀 MissedAlpha Simulator v19.6 — {FORENSIC_DATA['session']}")
    print(f"   Fear & Greed: {fg['fear_greed']}  |  "
          f"BTC Dom: {fg['btc_dominance']:.1f}%  |  "
          f"Régimen: {fg['regime']}")

    total_rejected = sum(s["count"] for s in FORENSIC_DATA["rejected_signals"])
    pnl = simulate(rc, ra)

    worst_case = total_rejected * (
        BASE_POSITION_USD * LEVERAGE * -0.0088
        - BASE_POSITION_USD * LEVERAGE * TAKER_FEE_RATE * 2
    )
    best_case = total_rejected * 1.30

    print(f"\n{'='*65}")
    print(" PRONÓSTICO EXTENDIDO — Sesión completa")
    print(f"{'='*65}")
    print(f"  Señales rechazadas:  {total_rejected}")
    print(f"  Peor caso (100% loss): ${worst_case:+.2f}")
    print(f"  Mejor caso ($1.30/t):  ${best_case:+.2f}")
    print(f"  Escenario real:        ${pnl:+.2f}")
    print(f"\n  ▶ Filtros evitaron pérdida estimada: ${abs(worst_case):.2f}")
    print(f"  ▶ No relajar filtros en régimen "
          f"{fg['regime']} con F&G={fg['fear_greed']}")

    return 0 if pnl >= -1.0 else 1


if __name__ == "__main__":
    sys.exit(main())
