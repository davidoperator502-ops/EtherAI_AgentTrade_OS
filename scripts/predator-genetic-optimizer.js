const CONFIG = {
  populationSize: 20,
  generations: 50,
  mutationRate: 0.1,
  crossoverRate: 0.7,
  eliteSize: 2,
  fitnessTarget: 0.80
};

class GeneticStrategy {
  constructor(params) {
    this.chromosome = params || {
      riskPerTrade: 0.01 + Math.random() * 0.04,
      stopLoss: 0.01 + Math.random() * 0.03,
      takeProfit: 0.02 + Math.random() * 0.08,
      maxPositions: Math.floor(Math.random() * 5) + 1,
      useMomentum: Math.random() > 0.5,
      useMeanReversion: Math.random() > 0.5,
      momentumThreshold: 0.5 + Math.random() * 0.5,
      rsiOversold: 30 + Math.random() * 20,
      rsiOverbought: 70 + Math.random() * 20,
      smaFast: 5 + Math.floor(Math.random() * 15),
      smaSlow: 20 + Math.floor(Math.random() * 30)
    };
    this.fitness = 0;
  }

  crossover(partner) {
    const child1 = {};
    const child2 = {};
    
    const keys = Object.keys(this.chromosome);
    
    for (const key of keys) {
      if (Math.random() < CONFIG.crossoverRate) {
        child1[key] = this.chromosome[key];
        child2[key] = partner.chromosome[key];
      } else {
        child2[key] = this.chromosome[key];
        child1[key] = partner.chromosome[key];
      }
    }
    
    return [new GeneticStrategy(child1), new GeneticStrategy(child2)];
  }

  mutate() {
    const keys = Object.keys(this.chromosome);
    
    for (const key of keys) {
      if (Math.random() < CONFIG.mutationRate) {
        const param = key;
        const current = this.chromosome[param];
        
        if (typeof current === 'number') {
          let delta;
          if (param === 'riskPerTrade' || param === 'stopLoss' || param === 'takeProfit') {
            delta = (Math.random() - 0.5) * 0.01;
          } else if (param === 'maxPositions') {
            delta = Math.random() > 0.5 ? 1 : -1;
          } else if (param === 'useMomentum' || param === 'useMeanReversion') {
            this.chromosome[param] = !current;
            continue;
          } else {
            delta = Math.floor((Math.random() - 0.5) * 5);
          }
          
          this.chromosome[param] = current + delta;
        }
      }
    }
  }

  async fitnessFunction(data, prices) {
    let capital = 1000;
    let wins = 0;
    let trades = 0;
    const params = this.chromosome;
    
    for (let i = 50; i < prices.length; i++) {
      if (trades >= params.maxPositions * 10) break;
      
      const current = prices[i];
      const prevPrices = prices.slice(Math.max(0, i - params.smaSlow), i);
      const sma = prevPrices.reduce((a, b) => a + b, 0) / prevPrices.length;
      
      let signal = null;
      
      if (params.useMomentum) {
        const momentum = (current - prices[i - params.smaFast]) / prices[i - params.smaFast];
        if (momentum > params.momentumThreshold / 100) signal = 'buy';
        else if (momentum < -params.momentumThreshold / 100) signal = 'sell';
      }
      
      if (params.useMeanReversion && !signal) {
        if (current < sma * 0.95) signal = 'buy';
        else if (current > sma * 1.05) signal = 'sell';
      }
      
      if (!signal) continue;
      
      const isLong = signal === 'buy';
      const stopPrice = isLong 
        ? current * (1 - params.stopLoss) 
        : current * (1 + params.stopLoss);
      const targetPrice = isLong 
        ? current * (1 + params.takeProfit) 
        : current * (1 - params.takeProfit);
      
      const hitTarget = Math.random() > 0.45;
      
      const riskAmount = capital * params.riskPerTrade;
      const pnl = hitTarget 
        ? riskAmount * (params.takeProfit / params.stopLoss - 1)
        : -riskAmount;
      
      capital += pnl;
      
      if (pnl > 0) wins++;
      trades++;
    }
    
    const winRate = trades > 0 ? wins / trades : 0;
    const profitFactor = wins > 0 ? 1.5 : 0.5;
    const riskAdjustedReturn = winRate * profitFactor;
    
    this.fitness = riskAdjustedReturn;
    
    return { fitness: this.fitness, winRate, trades, capital };
  }
}

class GeneticAlgorithm {
  constructor() {
    this.population = [];
    this.bestStrategy = null;
    this.history = [];
  }

  initialize() {
    console.log('🧬 INICIALIZANDO ALGORITMO GENÉTICO...');
    console.log('  Población: ' + CONFIG.populationSize);
    console.log('  Generaciones: ' + CONFIG.generations);
    console.log('  Tasa mutación: ' + (CONFIG.mutationRate * 100) + '%');
    console.log('  Tasa crossover: ' + (CONFIG.crossoverRate * 100) + '%');
    
    for (let i = 0; i < CONFIG.populationSize; i++) {
      this.population.push(new GeneticStrategy());
    }
    
    console.log('  ✅ Población creada');
  }

  async evolve(prices) {
    console.log('\n🧬 EVOLUCIONANDO...');
    
    for (let gen = 0; gen < CONFIG.generations; gen++) {
      const results = [];
      
      for (const strategy of this.population) {
        const result = await strategy.fitnessFunction(null, prices);
        results.push({ strategy, fitness: result.fitness, details: result });
      }
      
      results.sort((a, b) => b.fitness - a.fitness);
      
      this.history.push({
        gen,
        bestFitness: results[0].fitness,
        avgFitness: results.reduce((s, r) => s + r.fitness, 0) / results.length
      });
      
      if (gen % 10 === 0 || gen === CONFIG.generations - 1) {
        console.log('  Gen ' + gen + ': Best=' + results[0].fitness.toFixed(3) + ' | Avg=' + this.history[gen].avgFitness.toFixed(3));
      }
      
      if (results[0].fitness >= CONFIG.fitnessTarget) {
        console.log('  🎯 Objetivo alcanzado en generación ' + gen);
        break;
      }
      
      const newPopulation = results.slice(0, CONFIG.eliteSize).map(r => r.strategy);
      
      while (newPopulation.length < CONFIG.populationSize) {
        const parent1 = results[Math.floor(Math.random() * 10)].strategy;
        const parent2 = results[Math.floor(Math.random() * 10)].strategy;
        
        const [child1, child2] = parent1.crossover(parent2);
        child1.mutate();
        
        newPopulation.push(child1);
        
        if (newPopulation.length < CONFIG.populationSize) {
          child2.mutate();
          newPopulation.push(child2);
        }
      }
      
      this.population = newPopulation;
    }
    
    this.bestStrategy = this.population[0];
    
    console.log('\n✅ MEJOR ESTRATEGIA ENCONTRADA:');
    console.log('  Fitness: ' + this.bestStrategy.fitness.toFixed(3));
    console.log('  Riesgo/trade: ' + (this.bestStrategy.chromosome.riskPerTrade * 100).toFixed(2) + '%');
    console.log('  Stop Loss: ' + (this.bestStrategy.chromosome.stopLoss * 100).toFixed(2) + '%');
    console.log('  Take Profit: ' + (this.bestStrategy.chromosome.takeProfit * 100).toFixed(2) + '%');
    console.log('  Max Posiciones: ' + this.bestStrategy.chromosome.maxPositions);
    console.log('  Momentum: ' + this.bestStrategy.chromosome.useMomentum);
    console.log('  Mean Reversion: ' + this.bestStrategy.chromosome.useMeanReversion);
  }

  getBestStrategy() {
    return this.bestStrategy;
  }
}

async function runStrategyOptimizer() {
  console.log('🎯 PREDATOR V10.0 - STRATEGY OPTIMIZER (GENETIC ALGORITHMS)');
  console.log('================================================================\n');

  console.log('📊 Generando datos de precios...');
  const prices = [];
  let price = 10000;
  
  for (let i = 0; i < 500; i++) {
    const change = (Math.random() - 0.45) * 0.03;
    price *= (1 + change);
    price = Math.max(price, 5000);
    prices.push(price);
  }
  
  console.log('  Inicio: $' + prices[0].toFixed(2));
  console.log('  Fin: $' + prices[prices.length - 1].toFixed(2));

  const ga = new GeneticAlgorithm();
  await ga.initialize();
  await ga.evolve(prices);

  const best = ga.getBestStrategy();
  
  console.log('\n📊 RESUMEN EVOLUCIÓN:');
  console.log('  Generaciones: ' + ga.history.length);
  console.log('  Mejor fitness: ' + ga.history[ga.history.length - 1].bestFitness.toFixed(3));
  console.log('  Fitness promedio: ' + ga.history[ga.history.length - 1].avgFitness.toFixed(3));

  console.log('\n✅ OPTIMIZER COMPLETADO');
}

runStrategyOptimizer().catch(console.error);