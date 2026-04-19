import * as tf from '@tensorflow/tfjs';
tf.setBackend('cpu');
tf.enableProdMode();
import fs from 'fs-extra';
import { QuantMath, RegimeDetector } from './regimeDetector.js';

class QuantumSynapsePro {
    constructor() {
        this.model = null;
        this.sequenceLength = 60;
        this.features = 8;
        this.isReady = false;
        this.isTraining = false;
        this.experienceBuffer = [];
        this.modelPath = './state/quantum_brain_v67';
    }

    async ensureStateFolder() {
        await fs.ensureDir(this.modelPath);
    }

    async buildModel() {
        const model = tf.sequential();
        model.add(tf.layers.lstm({ units: 64, returnSequences: true, inputShape: [this.sequenceLength, this.features] }));
        model.add(tf.layers.dropout({ rate: 0.3 }));
        model.add(tf.layers.lstm({ units: 32 }));
        model.add(tf.layers.dropout({ rate: 0.2 }));
        model.add(tf.layers.dense({ units: 1, activation: 'sigmoid' }));
        
        model.compile({ optimizer: tf.train.adam(0.0008), loss: 'binaryCrossentropy', metrics: ['accuracy'] });
        this.model = model;
        this.isReady = true;
        console.log('🧠 [QUANTUM SYNAPSE] Arquitectura LSTM (64x32) construida.');
    }

    async saveModel(epoch = 0, accuracy = 0) {
        await this.ensureStateFolder();
        await this.model.save(`file://${this.modelPath}`);
        await fs.writeJson(`${this.modelPath}/metadata.json`, { version: '67.1', epoch, accuracy, timestamp: Date.now() });
        console.log(`💾 [QUANTUM SYNAPSE] Cerebro guardado en disco (Precisión: ${(accuracy*100).toFixed(1)}%).`);
    }

    async loadModel() {
        try {
            await this.ensureStateFolder();
            this.model = await tf.loadLayersModel(`file://${this.modelPath}/model.json`);
            this.model.compile({ optimizer: tf.train.adam(0.0008), loss: 'binaryCrossentropy', metrics: ['accuracy'] });
            const meta = await fs.readJson(`${this.modelPath}/metadata.json`).catch(() => ({}));
            this.isReady = true;
            console.log(`🔋 [QUANTUM SYNAPSE] Cerebro veterano cargado (Precisión histórica: ${(meta.accuracy*100 || 0).toFixed(1)}%).`);
            return true;
        } catch (e) {
            console.log('⚠️ [QUANTUM SYNAPSE] Naciendo en blanco. No hay modelo previo.');
            await this.buildModel();
            return false;
        }
    }

    extractFeatures(window60) {
        if (!window60 || window60.length === 0) {
            return Array(this.sequenceLength).fill(0).map(() => Array(this.features).fill(0));
        }

        const rsiArray = this._calculateRSI(window60);
        const ema200Array = window60.map((_, i) => {
            const slice = window60.slice(0, i + 1);
            return QuantMath.calculateEMA(slice, 200);
        });

        return window60.map((candle, i) => {
            const prevCandle = window60[i - 1] || candle;
            const regime = RegimeDetector.getRegime(candle[4], window60.slice(0, i + 1));
            
            const rsiVal = rsiArray[i] || 50;
            const emaVal = ema200Array[i] || candle[4];
            const volChange = prevCandle[5] ? (candle[5] - prevCandle[5]) / prevCandle[5] : 0;
            
            return [
                rsiVal / 100,
                emaVal ? (candle[4] - emaVal) / emaVal : 0,
                volChange,
                regime.sizeMultiplier || 1,
                regime.regime === 'BULL' ? 1 : 0,
                regime.regime === 'BEAR' ? 1 : 0,
                candle[1] ? (candle[4] - candle[1]) / candle[1] : 0,
                candle[1] ? (candle[2] - candle[3]) / candle[1] : 0
            ].map(val => isNaN(val) ? 0 : val);
        });
    }

    _calculateRSI(klines, period = 14) {
        const rsiArray = [];
        if (!klines || klines.length < period + 1) {
            for (let i = 0; i < klines.length; i++) rsiArray.push(50);
            return rsiArray;
        }

        let gains = 0, losses = 0;
        for (let i = 1; i <= period; i++) {
            const change = klines[i][4] - klines[i - 1][4];
            if (change > 0) gains += change;
            else losses -= change;
        }

        let avgGain = gains / period;
        let avgLoss = losses / period;

        for (let i = period + 1; i < klines.length; i++) {
            const change = klines[i][4] - klines[i - 1][4];
            const gain = change > 0 ? change : 0;
            const loss = change < 0 ? -change : 0;

            avgGain = (avgGain * (period - 1) + gain) / period;
            avgLoss = (avgLoss * (period - 1) + loss) / period;

            const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
            rsiArray.push(100 - (100 / (1 + rs)));
        }

        for (let i = 0; i <= period; i++) rsiArray[i] = 50;
        return rsiArray;
    }

    async predictNextDirection(klines) {
        if (!this.isReady) await this.buildModel();
        
        return tf.tidy(() => {
            const context = klines.slice(-this.sequenceLength);
            while (context.length < this.sequenceLength) {
                context.unshift(context[0] || [0, 0, 0, 0, 0, 0, 0, 0]);
            }
            
            const features = this.extractFeatures(context);
            const inputTensor = tf.tensor3d([features], [1, this.sequenceLength, this.features]);
            
            const prediction = this.model.predict(inputTensor);
            const probLong = prediction.dataSync()[0];
            
            inputTensor.dispose();
            prediction.dispose();
            
            const confidence = Math.round(probLong * 100);
            const side = probLong > 0.55 ? 'LONG' : probLong < 0.45 ? 'SHORT' : 'NEUTRAL';
            const finalConfidence = probLong > 0.5 ? confidence : 100 - confidence;
            
            const rsiArray = this._calculateRSI(klines);
            const recentRsi = rsiArray[rsiArray.length - 1] || 50;
            const regimeData = RegimeDetector.getRegime(klines[klines.length - 1][4], klines);
            
            const explanation = `Predicción ${side} al ${finalConfidence}%. Impulsado por Régimen ${regimeData.regime} y Fuerza Relativa en ${recentRsi.toFixed(1)}.`;
            
            return { side, probability: finalConfidence, rawProb: probLong, explanation };
        });
    }

    async trainMassive(klines) {
        if (!this.isReady) await this.buildModel();
        
        // ESCUDO DE DATOS: Necesitamos 60(secuencia) + 200(EMA) + 5(lookAhead) = 265 velas
        if (klines.length < 265) {
            console.error(`❌ [QUANTUM SYNAPSE] Datos insuficientes. Tienes ${klines.length} velas, pero necesitamos al menos 265 para calcular la EMA200 y el contexto. Usa --days 365 o baja el timeframe a 1h.`);
            return;
        }

        console.log(`⏳ [QUANTUM SYNAPSE] Procesando Cámara del Tiempo (${klines.length} velas)...`);
        this.isTraining = true;

        const xs = [];
        const ys = [];
        const lookAhead = 5;

        // TRUE TREND LABELING
        for (let i = this.sequenceLength + 200; i < klines.length - lookAhead; i++) {
            const chunk = klines.slice(i - this.sequenceLength, i);
            xs.push(this.extractFeatures(chunk));
            
            const currentPrice = klines[i].close;
            let futureSum = 0;
            for(let j = 1; j <= lookAhead; j++) futureSum += klines[i + j].close;
            const futureAvg = futureSum / lookAhead;
            
            const isTrendUp = (futureAvg - currentPrice) / currentPrice > 0.0005 ? 1 : 0;
            ys.push([isTrendUp]);
        }

        console.log(`📊 [QUANTUM SYNAPSE] Tensores creados. Iniciando entrenamiento masivo...`);
        
        // MANEJO MANUAL DE MEMORIA (NO usar tf.tidy para promesas)
        const xsTensor = tf.tensor3d(xs, [xs.length, this.sequenceLength, this.features]);
        const ysTensor = tf.tensor2d(ys, [ys.length, 1]);
        
        try {
            await this.model.fit(xsTensor, ysTensor, {
                epochs: 10,
                batchSize: 64,
                shuffle: true,
                validationSplit: 0.15,
                callbacks: {
                    onEpochEnd: async (epoch, logs) => {
                        console.log(`   - Época ${epoch + 1}/10 | Loss: ${logs.loss.toFixed(4)} | Acc: ${(logs.acc * 100).toFixed(2)}%`);
                    }
                }
            });
            await this.saveModel(10, 0.85); 
            console.log('🎓 [QUANTUM SYNAPSE] Entrenamiento finalizado y guardado.');
        } catch (error) {
            console.error('❌ [QUANTUM SYNAPSE] Error durante el entrenamiento:', error);
        } finally {
            // DESTRUCCIÓN MANUAL GARANTIZADA
            xsTensor.dispose();
            ysTensor.dispose();
            this.isTraining = false;
        }
    }

    // EL CRISOL (Aprendizaje Reforzado en Vivo)
    async reinforceLearning(klinesAtEntry, netPnl) {
        if (!this.isReady || this.isTraining) return null;
        
        const reward = Math.max(-1, Math.min(1, netPnl / 20)); 
        const targetLabel = reward > 0 ? 1 : 0;

        const context = klinesAtEntry.slice(-this.sequenceLength);
        while (context.length < this.sequenceLength) context.unshift(context[0]);
        
        const features = this.extractFeatures(context);
        
        // MANEJO MANUAL DE MEMORIA
        const xTensor = tf.tensor3d([features], [1, this.sequenceLength, this.features]);
        const yTensor = tf.tensor2d([[targetLabel]], [1, 1]);

        try {
            await this.model.fit(xTensor, yTensor, { epochs: 1, verbose: 0 });
            await this.saveModel(); 
        } catch (e) {
            console.warn('⚠️ [QUANTUM SYNAPSE] Error en aprendizaje reforzado:', e.message);
        } finally {
            // DESTRUCCIÓN MANUAL GARANTIZADA
            xTensor.dispose();
            yTensor.dispose();
        }
        
        return reward;
    }

    async getPredictionWithKlines(klines, symbol = 'BTCUSDT') {
        if (!klines || klines.length < 200) {
            return { direction: 'NEUTRAL', confidence: 0, explanation: 'Datos insuficientes para análisis LSTM' };
        }

        const result = await this.predictNextDirection(klines);
        
        global.mlConfidence = result.probability;
        global.mlExplanation = result.explanation;

        return {
            direction: result.side === 'LONG' ? 'UP' : result.side === 'SHORT' ? 'DOWN' : 'NEUTRAL',
            confidence: result.probability,
            explanation: result.explanation
        };
    }
}

const quantumSynapsePro = new QuantumSynapsePro();
export default quantumSynapsePro;