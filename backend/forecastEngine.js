import mlPredictor from './mlPredictor.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const HISTORY_FILE = './data/forecast-history.json';

class ForecastEngine {
    constructor() {
        this.history = this.loadHistory();
    }

    loadHistory() {
        try {
            if (fs.existsSync(HISTORY_FILE)) {
                const data = JSON.parse(fs.readFileSync(HISTORY_FILE, 'utf8'));
                return Array.isArray(data) ? data : [];
            }
        } catch (e) { console.warn('[FORECAST] Error loading history:', e.message); }
        return [];
    }

    saveHistory() {
        try {
            const dir = path.dirname(HISTORY_FILE);
            if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
            fs.writeFileSync(HISTORY_FILE, JSON.stringify(this.history, null, 2));
        } catch (e) { console.warn('[FORECAST] Error saving history:', e.message); }
    }

    saveForecast(projection, omniData) {
        const record = {
            timestamp: Date.now(),
            date: new Date().toISOString(),
            projection: {
                monthly: {
                    p10: projection.monthly.p10,
                    p50: projection.monthly.p50,
                    p90: projection.monthly.p90,
                    ruinProb: projection.monthly.ruinProb,
                    expectedReturn: projection.monthly.expectedReturn,
                    expectedTrades: projection.monthly.expectedTrades,
                    sharpeRatio: projection.monthly.sharpeRatio,
                    maxDrawdown: projection.monthly.maxDrawdown,
                    volatility: projection.monthly.volatility
                },
                weeklyOutlook: projection.weeklyOutlook
            },
            omniData: {
                globalMultiplier: omniData.globalMultiplier,
                nasdaq: omniData.nasdaq,
                oil: omniData.oil,
                onchainScore: omniData.onchainScore
            },
            currentBalance: projection.currentBalance
        };
        
        this.history.unshift(record);
        if (this.history.length > 100) this.history = this.history.slice(0, 100);
        this.saveHistory();
        
        return record;
    }

    getHistory(limit = 10) {
        return this.history.slice(0, limit);
    }

    async generateMacroProjection(currentBalance, rsi, omniData) {
        const simulations = 1000;
        let weeklyOutlook = [];
        const simulationFinalValues = [];
        const allDailyBalances = [];
        
        for (let sim = 0; sim < simulations; sim++) {
            let balance = currentBalance;
            const dailyBalances = [currentBalance];
            for (let day = 0; day < 30; day++) {
                const dayOfWeek = (new Date().getDay() + day) % 7;
                const volMult = [0.6, 1.3, 1.1, 1.3, 1.2, 1.0, 0.7][dayOfWeek]; 
                
                const mlProb = (mlPredictor.predict({ rsi, emaDistance: 0, adx: 25, atr: 0.01, sentimentScore: 0 }) / 100);
                const tradeProb = Math.min(0.95, mlProb * volMult * (omniData?.globalMultiplier || 1));
                
                if (Math.random() < tradeProb) {
                    const outcome = Math.random() < 0.45 ? -0.01 : 0.03;
                    balance *= (1 + outcome);
                }
                balance = Math.max(80, balance);
                dailyBalances.push(balance);
            }
            simulationFinalValues.push(balance);
            allDailyBalances.push(dailyBalances);
        }

        const sorted = [...simulationFinalValues].sort((a,b) => a-b);
        const p10 = sorted[Math.floor(0.1 * simulations)];
        const p50 = sorted[Math.floor(0.5 * simulations)];
        const p90 = sorted[Math.floor(0.9 * simulations)];
        const ruinProb = (sorted.filter(b => b < 80).length / simulations) * 100;

        const returns = allDailyBalances.map(daily => {
            const dayReturns = [];
            for (let i = 1; i < daily.length; i++) {
                if (daily[i-1] > 80) {
                    dayReturns.push((daily[i] - daily[i-1]) / daily[i-1]);
                }
            }
            return dayReturns;
        }).flat();

        const avgReturn = returns.reduce((a, b) => a + b, 0) / returns.length;
        const variance = returns.reduce((sum, r) => sum + Math.pow(r - avgReturn, 2), 0) / returns.length;
        const stdDev = Math.sqrt(variance);
        const annualizedVol = stdDev * Math.sqrt(252);
        const sharpeRatio = stdDev > 0 ? (avgReturn * 252) / annualizedVol : 0;

        let maxDrawdowns = [];
        for (const daily of allDailyBalances) {
            let peak = currentBalance;
            let maxDD = 0;
            for (const bal of daily) {
                if (bal > peak) peak = bal;
                const dd = (peak - bal) / peak;
                if (dd > maxDD) maxDD = dd;
            }
            maxDrawdowns.push(maxDD);
        }
        maxDrawdowns.sort((a, b) => a - b);
        const expectedMaxDrawdown = maxDrawdowns[Math.floor(0.5 * simulations)] * 100;

        const expectedTrades = Math.round(30 * 0.55 * (omniData?.globalMultiplier || 1));

        const avgDailyGrowth = Math.pow(p50 / currentBalance, 1/30);
        const chartData = [];
        let runningBalance = currentBalance;
        for (let day = 0; day <= 30; day++) {
            chartData.push({ day, balance: runningBalance });
            runningBalance *= avgDailyGrowth;
        }

        for (let i = 0; i < 7; i++) {
            const targetDay = new Date();
            targetDay.setDate(targetDay.getDate() + i);
            const dayIndex = targetDay.getDay();
            
            const volMult = [0.6, 1.3, 1.1, 1.3, 1.2, 1.0, 0.7][dayIndex]; 
            const prob = Math.round(35 * volMult * (omniData?.globalMultiplier || 1));
            const finalProb = Math.min(95, Math.max(10, prob));

            let posture = 'Neutral';
            let volatility = 'Baja';
            let targetAssets = 'BTC, ETH';
            let advice = 'Mantener posiciones. Solo reaccionar a rupturas confirmadas.';

            if (finalProb > 65) {
                posture = 'Agresiva (Risk-ON)';
                volatility = 'Alta / Extrema';
                targetAssets = 'SOL, XRP, BNB (Alta Beta)';
                advice = 'Día óptimo para breakouts. El motor buscará entradas direccionales fuertes con trailing stops ajustados.';
            } else if (finalProb < 40) {
                posture = 'Defensiva (Risk-OFF)';
                volatility = 'Baja / Rango';
                targetAssets = 'USDT, BTC (Refugio)';
                advice = 'Evitar falsos rompimientos (Choppy Market). Alta probabilidad de barrido de stops. Reducir apalancamiento.';
            } else {
                posture = 'Acumulación / Distribución';
                volatility = 'Media';
                targetAssets = 'BTC, ETH, ADA';
                advice = 'Mercado lateral. Operar de soporte a resistencia (Reversión a la media). No forzar trades largos.';
            }

            if (dayIndex === 0 || dayIndex === 6) {
                advice = 'Falta de liquidez institucional. Riesgo de manipulación de bajo volumen.';
                targetAssets = 'Observación';
            }

            weeklyOutlook.push({ 
                day: i === 0 ? 'Hoy' : targetDay.toLocaleDateString('es-CO', {weekday: 'short'}).toUpperCase(), 
                probability: finalProb,
                posture,
                volatility,
                targetAssets,
                advice
            });
        }

        return { 
            weeklyOutlook, 
            monthly: { 
                p10, 
                p50, 
                p90, 
                ruinProb, 
                chartData,
                expectedReturn: ((p50 - currentBalance) / currentBalance * 100).toFixed(2),
                expectedTrades,
                sharpeRatio: sharpeRatio.toFixed(2),
                maxDrawdown: expectedMaxDrawdown.toFixed(2),
                volatility: (annualizedVol * 100).toFixed(2)
            }, 
            currentBalance 
        };
    }

    generateIntradayProfile(dayName, baseProbability, posture) {
        const hours = [];
        let expectedDailyVolume = 0;

        for (let h = 0; h < 24; h++) {
            let session = 'Mercado Asiático / Pacífico';
            let volatilityMult = 0.5; 
            let advice = 'Rango lateral esperado. Algoritmos en modo Market Maker. Operar soportes y resistencias.';
            
            if (h >= 3 && h < 8) {
                session = 'Sesión de Londres (Europa)';
                volatilityMult = 1.2;
                advice = 'Fase de expansión de liquidez. Buscar rupturas (breakouts) del rango asiático.';
            } else if (h >= 8 && h < 11) {
                session = 'Apertura Nueva York + Superposición Londres';
                volatilityMult = 2.5;
                advice = 'ZONA DE GUERRA. Alto riesgo de cacería de stops (Whipsaws). Alta volatilidad direccional.';
            } else if (h >= 11 && h < 15) {
                session = 'Tarde Nueva York (Continuación)';
                volatilityMult = 1.0;
                advice = 'Tendencia establecida. Operar retrocesos a la media móvil (Pullbacks).';
            } else if (h >= 15 && h < 18) {
                session = 'Cierre NY / Transición Diaria';
                volatilityMult = 0.8;
                advice = 'Toma de ganancias institucional. Reducir exposición y ajustar Stop Loss.';
            } else if (h >= 18 && h < 24) {
                session = 'Apertura Asiática Temprana';
                volatilityMult = 0.6;
                advice = 'Consolidación de precios. Construcción de nuevos rangos.';
            }

            let hourlyVol = Math.max(0, Math.round(baseProbability * volatilityMult));
            if (posture && posture.includes('Defensiva')) hourlyVol = Math.round(hourlyVol * 0.6);
            
            hourlyVol = Math.min(99, hourlyVol);
            expectedDailyVolume += hourlyVol;

            hours.push({
                time: `${h.toString().padStart(2, '0')}:00`,
                session,
                actionProbability: hourlyVol,
                advice
            });
        }

        return { dayName, baseProbability, expectedDailyVolume, hours };
    }
}
export default new ForecastEngine();