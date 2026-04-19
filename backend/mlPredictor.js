import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

process.env.BRAINJS_USE_GPU = 'false';
process.env.GPUCPU = 'cpu';
process.env.CPU_ONLY = 'true';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let brain = null;
let neuralNet = null;

function loadBrain() {
    if (!brain) {
        brain = require('brain.js');
    }
    return brain;
}

class MLPredictor {
    constructor() {
        try {
            const Brain = loadBrain();
            neuralNet = new Brain.NeuralNetwork({ hiddenLayers: [6, 4], activation: 'sigmoid' });
        } catch (err) {
            console.warn('[ML] ⚠️ brain.js GPU fallback no disponible, usando modo CPU puro');
            neuralNet = null;
        }
        this.trainingData = [];
        this.modelPath = path.join(__dirname, 'state', 'ml-model.json');
        this.loadModel();
    }

    normalize(f) {
        let regimeValue = 0.5;
        if (f.regime === 'BULL') regimeValue = 1;
        else if (f.regime === 'BEAR') regimeValue = 0;
        else if (f.regime === 'LATERAL') regimeValue = 0.5;
        
        return [
            (f.rsi || 50) / 100,
            Math.max(-1, Math.min(1, (f.emaDistance || 0) / 50)),
            (f.adx || 25) / 100,
            Math.min((f.atr || 0.008) / 0.02, 1),
            Math.min((f.volumeRatio || 1) / 2, 1),
            ((f.sentimentScore || 0) + 1) / 2,
            (f.trendStrength || 25) / 100,
            regimeValue
        ];
    }

    addTradeToTraining(trade) {
        if (!neuralNet) {
            return;
        }
        const input = this.normalize(trade);
        const output = [(trade.profitPercent || 0) > 0 ? 1 : 0];
        this.trainingData.push({ input, output });
        
        if (this.trainingData.length >= 5) {
            try {
                neuralNet.train(this.trainingData, { iterations: 2000, log: false });
                this.saveModel();
                console.log(`[ML PREDICTOR] 🧠 Modelo re-entrenado (${this.trainingData.length} trades)`);
            } catch (e) {
                console.warn('[ML] Error entrenando:', e.message);
            }
        }
    }

    predict(features) {
        if (!neuralNet || this.trainingData.length < 2) return 50;
        try {
            const output = neuralNet.run(this.normalize(features))[0] || 0.5;
            return Math.round(output * 100);
        } catch (e) {
            return 50;
        }
    }

    saveModel() {
        if (!neuralNet) return;
        try {
            if (!fs.existsSync(path.join(__dirname, 'state'))) {
                fs.mkdirSync(path.join(__dirname, 'state'), { recursive: true });
            }
            fs.writeFileSync(this.modelPath, JSON.stringify(neuralNet.toJSON()));
        } catch (e) {
            console.error('[ML] Error guardando modelo:', e.message);
        }
    }

    loadModel() {
        if (!neuralNet) return;
        try {
            if (fs.existsSync(this.modelPath)) {
                neuralNet.fromJSON(JSON.parse(fs.readFileSync(this.modelPath, 'utf8')));
                console.log(`[ML PREDICTOR] ✅ Modelo cargado`);
            }
        } catch (e) {
            console.log('[ML PREDICTOR] Nuevo modelo inicializado');
        }
    }
}

export default new MLPredictor();