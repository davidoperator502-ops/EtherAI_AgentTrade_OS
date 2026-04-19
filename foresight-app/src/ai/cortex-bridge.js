import { generateIntelligenceSitrep } from './cortex.js';

export class CortexBridge {
  constructor(io) {
    this.io = io;
    this.history = [];
    this.portfolio = null;
    this.isRunning = false;
  }

  updateData(history, portfolio) {
    if (history) {
      this.history = [...this.history, ...history].slice(-50);
    }
    if (portfolio) {
      this.portfolio = portfolio;
    }
  }

  async runAnalysis() {
    if (this.history.length === 0) {
      console.log('[CORTEX-BRIDGE] ⚠️ Sin datos para analizar');
      return;
    }

    try {
      console.log('[CORTEX-BRIDGE] 🧠 Iniciando análisis dual Groq...');
      
      const result = await generateIntelligenceSitrep(this.history, this.portfolio);

      const payload = {
        history: this.history,
        recommendation: {
          text: result.sitrep
        },
        assets: this.portfolio?.assets || this.extractAssets()
      };

      this.io.emit('radar-update', payload);
      
      console.log(`[CORTEX-BRIDGE] ✅ SITREP emitido: ${result.sitrep?.substring(0, 60)}...`);
      
      return result;

    } catch (error) {
      console.error(`[CORTEX-BRIDGE] 💥 Error: ${error.message}`);
      
      this.io.emit('radar-update', {
        history: this.history,
        recommendation: {
          text: "SITREP TÁCTICO: Anomalía crítica en el córtex. Ejecutando protocolo de respaldo."
        },
        assets: this.extractAssets()
      });
    }
  }

  extractAssets() {
    if (this.history.length === 0) return [];
    const latest = this.history[this.history.length - 1];
    return latest.assets || [];
  }

  startAutoAnalysis(intervalMs = 60000) {
    if (this.isRunning) {
      console.log('[CORTEX-BRIDGE] ⚠️ Auto-análisis ya está activo');
      return;
    }

    this.isRunning = true;
    
    setInterval(() => {
      this.runAnalysis();
    }, intervalMs);

    console.log(`[CORTEX-BRIDGE] 🔄 Auto-análisis iniciado (cada ${intervalMs/1000}s)`);
  }

  stopAutoAnalysis() {
    this.isRunning = false;
    console.log('[CORTEX-BRIDGE] ⏹️ Auto-análisis detenido');
  }
}

export function createCortexSocketHandler(io) {
  const bridge = new CortexBridge(io);

  io.on('connection', (socket) => {
    console.log(`[CORTEX-BRIDGE] 👤 Cliente conectado: ${socket.id}`);

    socket.on('update-market', (data) => {
      if (data?.history) bridge.updateData(data.history, data.portfolio);
    });

    socket.on('request-analysis', async () => {
      await bridge.runAnalysis();
    });

    socket.on('disconnect', () => {
      console.log(`[CORTEX-BRIDGE] 👤 Cliente desconectado: ${socket.id}`);
    });
  });

  return bridge;
}
