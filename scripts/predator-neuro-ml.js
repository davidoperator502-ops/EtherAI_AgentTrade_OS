const tf = require('@tensorflow/tfjs-node');

const CONFIG = {
  lookback: 20,
 PredictForward: 5,
  layers: [32, 16],
  epochs: 50,
  batchSize: 32,
  learningRate: 0.001
};

class NeuroPredictor {
  constructor() {
    this.model = null;
    this.scaler = { mean: 0, std: 1 };
    this.isTrained = false;
  }

  normalize(data) {
    const mean = data.reduce((a, b) => a + b, 0) / data.length;
    const std = Math.sqrt(data.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / data.length);
    return { mean, std, normalized: data.map(d => (d - mean) / std) };
  }

  denormalize(normalized, mean, std) {
    return normalized * std + mean;
  }

  createModel(inputShape) {
    const model = tf.sequential();
    
    model.add(tf.layers.dense({
      units: CONFIG.layers[0],
      activation: 'relu',
      inputShape: [inputShape]
    }));
    
    model.add(tf.layers.dropout({ rate: 0.2 }));
    
    model.add(tf.layers.dense({
      units: CONFIG.layers[1],
      activation: 'relu'
    }));
    
    model.add(tf.layers.dense({
      units: CONFIG.PredictForward,
      activation: 'tanh'
    }));
    
    model.compile({
      optimizer: tf.train.adam(CONFIG.learningRate),
      loss: 'meanSquaredError'
    }));
    
    return model;
  }

  createSequences(data, lookback) {
    const X = [];
    const y = [];
    
    for (let i = lookback; i < data.length - CONFIG.PredictForward; i++) {
      X.push(data.slice(i - lookback, i));
      y.push(data.slice(i, i + CONFIG.PredictForward));
    }
    
    return { X: tf.tensor2d(X), y: tf.tensor2d(y) };
  }

  async train(historicalData) {
    console.log('🧠 ENTRENANDO RED NEURONAL...');
    console.log('  Datos: ' + historicalData.length);
    console.log('  Lookback: ' + CONFIG.lookback);
    console.log('  Epochs: ' + CONFIG.epochs);
    
    const normalized = this.normalize(historicalData);
    this.scaler = normalized;
    
    const { X, y } = this.createSequences(normalized.normalized, CONFIG.lookback);
    
    this.model = this.createModel(CONFIG.lookback);
    
    await this.model.fit(X, y, {
      epochs: CONFIG.epochs,
      batchSize: CONFIG.batchSize,
      validationSplit: 0.2,
      verbose: 0,
      callbacks: {
        onEpochEnd: (epoch, logs) => {
          if (epoch % 10 === 0) {
            console.log('  Epoch ' + epoch + ': loss=' + logs.loss.toFixed(5));
          }
        }
      }
    });
    
    this.isTrained = true;
    
    X.dispose();
    y.dispose();
    
    console.log('✅ RED NEURONAL ENTRENADA');
    
    return this.model;
  }

  async predict(recentData) {
    if (!this.isTrained || !this.model) {
      return null;
    }
    
    const normalized = (recentData - this.scaler.mean) / this.scaler.std;
    const input = tf.tensor2d([normalized.slice(-CONFIG.lookback)]);
    
    const prediction = this.model.predict(input);
    const predictionData = await prediction.data();
    
    input.dispose();
    prediction.dispose();
    
    return Array.from(predictionData).map(v => 
      this.denormalize(v, this.scaler.mean, this.scaler.std)
    );
  }

  async predictDirection(symbol, historicalPrices) {
    if (!this.isTrained) {
      return { direction: 'neutral', confidence: 0.5 };
    }
    
    const prediction = await this.predict(historicalPrices);
    
    if (!prediction || prediction.length < 3) {
      return { direction: 'neutral', confidence: 0.5 };
    }
    
    const lastPrice = historicalPrices[historicalPrices.length - 1];
    const avgPrediction = prediction.reduce((a, b) => a + b, 0) / prediction.length;
    
    const change = (avgPrediction - lastPrice) / lastPrice;
    let direction = 'neutral';
    let confidence = 0.5;
    
    if (change > 0.02) {
      direction = 'buy';
      confidence = Math.min(0.5 + change * 10, 0.95);
    } else if (change < -0.02) {
      direction = 'sell';
      confidence = Math.min(0.5 + Math.abs(change) * 10, 0.95);
    }
    
    return { direction, confidence, prediction, change };
  }

  async evaluate(symbol, testData) {
    if (!this.isTrained) {
      return null;
    }
    
    const normalized = (testData - this.scaler.mean) / this.scaler.std;
    const { X, y } = this.createSequences(normalized.slice(0, -CONFIG.PredictForward), CONFIG.lookback);
    
    const evaluation = this.model.evaluate(X, y);
    const loss = await evaluation.data();
    
    X.dispose();
    y.dispose();
    evaluation.dispose();
    
    return loss[0];
  }

  saveModel(path) {
    if (this.model) {
      this.model.save('file://' + path);
      console.log('💾 Modelo guardado en: ' + path);
    }
  }

  loadModel(path) {
    tf.loadLayersModel('file://' + path).then(model => {
      this.model = model;
      this.isTrained = true;
      console.log('📂 Modelo cargado desde: ' + path);
    });
  }
}

async function testNeuroPredictor() {
  console.log('🧠 PREDATOR V10.0 - NEURO PREDICTOR TEST');
  console.log('============================================================\n');
  
  const predictor = new NeuroPredictor();
  
  console.log('📊 Generando datos históricos...');
  const historicalData = [];
  let price = 1000;
  
  for (let i = 0; i < 200; i++) {
    const change = (Math.random() - 0.48) * 0.05;
    price *= (1 + change);
    historicalData.push(price);
  }
  
  console.log('  Precio inicial: $' + historicalData[0].toFixed(2));
  console.log('  Precio final: $' + historicalData[historicalData.length - 1].toFixed(2));
  
  await predictor.train(historicalData);
  
  console.log('\n🎯 Prediciendo próximos...');
  const recentData = historicalData.slice(-30);
  const result = await predictor.predictDirection('BTCUSDT', recentData);
  
  console.log('  Dirección:    ' + result.direction.toUpperCase());
  console.log('  Confianza:    ' + (result.confidence * 100).toFixed(1) + '%');
  console.log('  Cambio:       ' + (result.change * 100).toFixed(2) + '%');
  
  console.log('\n✅ NEURO PREDICTOR FUNCIONANDO');
}

testNeuroPredictor().catch(console.error);