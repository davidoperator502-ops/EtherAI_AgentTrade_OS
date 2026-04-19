const tf = require('@tensorflow/tfjs-node');

const CONFIG = {
  lookback: 30,
  horizon: 5,
  epochs: 30,
  batchSize: 32,
  layers: [
    { type: 'LSTM', units: 64, returnSequences: true },
    { type: 'Dropout', rate: 0.2 },
    { type: 'LSTM', units: 32, returnSequences: false },
    { type: 'Dropout', rate: 0.2 },
    { type: 'Dense', units: 16, activation: 'relu' },
    { type: 'Dense', units: 3, activation: 'softmax' }
  ],
  optimizer: 'adam',
  learningRate: 0.001
};

class DeepLearningPredictor {
  constructor() {
    this.model = null;
    this.history = null;
    this.isTrained = false;
    this.scaler = { min: 0, max: 1 };
  }

  normalizeData(data) {
    const min = Math.min(...data);
    const max = Math.max(...data);
    this.scaler = { min, max };
    return data.map(v => (v - min) / (max - min));
  }

  denormalizeData(normalized) {
    return normalized.map(v => v * (this.scaler.max - this.scaler.min) + this.scaler.min);
  }

  createSequences(data) {
    const X = [];
    const y = [];
    
    for (let i = CONFIG.lookback; i < data.length - CONFIG.horizon; i++) {
      X.push(data.slice(i - CONFIG.lookback, i));
      
      const future = data.slice(i, i + CONFIG.horizon);
      const current = data[i - 1];
      
      let signal = 1;
      const avgFuture = future.reduce((a, b) => a + b, 0) / future.length;
      
      if (avgFuture < current * 0.98) signal = 0;
      else if (avgFuture > current * 1.02) signal = 2;
      
      y.push(signal);
    }
    
    return {
      X: tf.tensor3d(X.map(x => x.map(v => [v]))),
      y: tf.oneHot(tf.tensor1d(y, 'int32'), 3)
    };
  }

  buildModel() {
    const input = tf.input({ shape: [CONFIG.lookback, 1] });
    
    let x = input;
    
    for (const layer of CONFIG.layers) {
      if (layer.type === 'LSTM') {
        x = tf.layers.lstm({
          units: layer.units,
          returnSequences: layer.returnSequences,
          activation: 'tanh'
        }).apply(x);
      } else if (layer.type === 'Dropout') {
        x = tf.layers.dropout({ rate: layer.rate }).apply(x);
      } else if (layer.type === 'Dense') {
        x = tf.layers.dense({
          units: layer.units,
          activation: layer.activation
        }).apply(x);
      }
    }
    
    const model = tf.model({ inputs: input, outputs: x });
    
    model.compile({
      optimizer: tf.train.adam(CONFIG.learningRate),
      loss: 'categoricalCrossentropy',
      metrics: ['accuracy']
    });
    
    this.model = model;
    
    return model;
  }

  async train(data, validationSplit = 0.2) {
    console.log('🧠 ENTRENANDO DEEP LEARNING (LSTM)...');
    console.log('  Datos: ' + data.length);
    console.log('  Lookback: ' + CONFIG.lookback);
    console.log('  Capas: LSTM 64 -> LSTM 32 -> Dense');
    console.log('  Epochs: ' + CONFIG.epochs);
    
    const normalized = this.normalizeData(data);
    const { X, y } = this.createSequences(normalized);
    
    this.model = this.buildModel();
    
    this.history = await this.model.fit(X, y, {
      epochs: CONFIG.epochs,
      batchSize: CONFIG.batchSize,
      validationSplit,
      verbose: 1,
      callbacks: {
        onEpochEnd: (epoch, logs) => {
          if (epoch % 5 === 0) {
            console.log('  Epoch ' + epoch + ': loss=' + logs.loss.toFixed(5) + ', val_loss=' + logs.val_loss.toFixed(5));
          }
        }
      }
    });
    
    this.isTrained = true;
    
    X.dispose();
    y.dispose();
    
    console.log('✅ MODELO LSTM ENTRENADO');
    
    return this.history;
  }

  async predict(recentData) {
    if (!this.isTrained || !this.model) {
      return { direction: 'neutral', confidence: 0.33, probabilities: [0.33, 0.34, 0.33] };
    }
    
    const normalized = this.normalizeData(recentData);
    const input = normalized.slice(-CONFIG.lookback);
    
    const inputTensor = tf.tensor3d([input.map(v => [v])]);
    const prediction = this.model.predict(inputTensor);
    const probs = await prediction.data();
    
    inputTensor.dispose();
    prediction.dispose();
    
    const probsArray = Array.from(probs);
    const classPred = probsArray.indexOf(Math.max(...probsArray));
    
    let direction = 'neutral';
    let confidence = probsArray[classPred];
    
    if (classPred === 2) direction = 'buy';
    else if (classPred === 0) direction = 'sell';
    
    return {
      direction,
      confidence,
      probabilities: probsArray,
      class: classPred
    };
  }

  async evaluate(testData) {
    if (!this.isTrained) return null;
    
    const normalized = this.normalizeData(testData);
    const { X, y } = this.createSequences(normalized);
    
    const eval = await this.model.evaluate(X, y);
    
    X.dispose();
    y.dispose();
    
    return {
      loss: await eval[0].data(),
      accuracy: await eval[1].data()
    };
  }

  async saveModel(path) {
    if (this.model) {
      await this.model.save('file://' + path);
      console.log('💾 Modelo guardado: ' + path);
    }
  }

  async loadModel(path) {
    try {
      this.model = await tf.loadLayersModel('file://' + path);
      this.isTrained = true;
      console.log('📂 Modelo cargado: ' + path);
    } catch (e) {
      console.log('❌ Error: ' + e.message);
    }
  }
}

async function testDeepLearning() {
  console.log('🧠 PREDATOR V10.0 - DEEP LEARNING (LSTM)');
  console.log('============================================================\n');
  
  const predictor = new DeepLearningPredictor();
  
  console.log('📊 Generando datos de precios...');
  const prices = [];
  let price = 10000;
  
  for (let i = 0; i < 500; i++) {
    const change = (Math.random() - 0.48) * 0.04;
    price *= (1 + change);
    price = Math.max(price, 1000);
    prices.push(price);
  }
  
  console.log('  Inicio: $' + prices[0].toFixed(2));
  console.log('  Fin: $' + prices[prices.length - 1].toFixed(2));
  
  await predictor.train(prices);
  
  console.log('\n🎯 Probando predicción...');
  const recent = prices.slice(-50);
  const result = await predictor.predict(recent);
  
  console.log('  Dirección: ' + result.direction.toUpperCase());
  console.log('  Confianza: ' + (result.confidence * 100).toFixed(1) + '%');
  console.log('  Probs: SELL ' + (result.probabilities[0] * 100).toFixed(1) + '% | ' +
              'NEUTRAL ' + (result.probabilities[1] * 100).toFixed(1) + '% | ' +
              'BUY ' + (result.probabilities[2] * 100).toFixed(1) + '%');
  
  console.log('\n✅ DEEP LEARNING LSTM FUNCIONANDO');
}

testDeepLearning().catch(console.error);