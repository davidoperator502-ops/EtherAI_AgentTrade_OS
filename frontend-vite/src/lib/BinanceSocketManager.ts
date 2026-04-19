interface WebSocketMessage {
  type: 'trade' | 'kline' | 'depth' | 'aggTrade';
  symbol: string;
  data: any;
}

type MessageCallback = (data: any) => void;

export class BinanceSocketManager {
  private static instance: BinanceSocketManager;
  private connections: Map<string, WebSocket> = new Map();
  private subscribers: Map<string, Set<MessageCallback>> = new Map();
  private lastEmit: Map<string, number> = new Map();
  private connectionStatus: Map<string, 'CONNECTANDO...' | 'CONNECTING' | 'LIVE DATA' | 'ERROR' | 'OFFLINE' | 'SYSTEM ONLINE' | 'ERROR DE CONEXIÓN'> = new Map();
  private statusListeners: Set<(key: string, status: string) => void> = new Set();
  private THROTTLE_MS = 500;
  private reconnectAttempts: Map<string, number> = new Map();
  private MAX_RECONNECT_ATTEMPTS = 5;

  private constructor() {
    console.log('[BinanceSocketManager] 🧠 Cerebro Central inicializado');
  }

  static getInstance(): BinanceSocketManager {
    if (!BinanceSocketManager.instance) {
      BinanceSocketManager.instance = new BinanceSocketManager();
    }
    return BinanceSocketManager.instance;
  }

  subscribe(symbol: string, stream: string, callback: MessageCallback): () => void {
    const key = `${symbol}@${stream}`;

    if (!this.subscribers.has(key)) {
      this.subscribers.set(key, new Set());
      this.createConnection(symbol, stream, key);
    }

    this.subscribers.get(key)!.add(callback);
    console.log(`[BinanceSocketManager] 📡 Suscrito a ${key} (${this.subscribers.get(key)!.size} listeners)`);

    return () => this.unsubscribe(symbol, stream, callback);
  }

  unsubscribe(symbol: string, stream: string, callback: MessageCallback): void {
    const key = `${symbol}@${stream}`;
    this.subscribers.get(key)?.delete(callback);

    console.log(`[BinanceSocketManager] 📤 Desuscrito de ${key} (${this.subscribers.get(key)?.size || 0} listeners)`);

    if (this.subscribers.get(key)?.size === 0) {
      this.closeConnection(key);
    }
  }

  subscribeToStatus(callback: (key: string, status: string) => void): () => void {
    this.statusListeners.add(callback);
    return () => this.statusListeners.delete(callback);
  }

  getStatus(symbol: string, stream: string): string {
    return this.connectionStatus.get(`${symbol}@${stream}`) || 'CONNECTANDO...';
  }

  private updateStatus(key: string, status: 'CONNECTANDO...' | 'CONNECTING' | 'LIVE DATA' | 'ERROR' | 'OFFLINE' | 'SYSTEM ONLINE' | 'ERROR DE CONEXIÓN') {
    this.connectionStatus.set(key, status);
    this.statusListeners.forEach(cb => cb(key, status));
  }

  private createConnection(symbol: string, stream: string, key: string): void {
    if (this.connections.has(key)) {
      console.log(`[BinanceSocketManager] ⚠️ Conexión ya existe para ${key}`);
      return;
    }

    this.updateStatus(key, 'CONNECTING');
    console.log(`[BinanceSocketManager] 🔌 Conectando a ${key}...`);

    const ws = new WebSocket(`wss://stream.binance.com:9443/ws/${key}`);
    this.connections.set(key, ws);
    this.reconnectAttempts.set(key, 0);

    ws.onopen = () => {
      console.log(`[BinanceSocketManager] ✅ Conectado a ${key}`);
      this.updateStatus(key, 'LIVE DATA');
      this.reconnectAttempts.set(key, 0);
    };

    ws.onmessage = (event) => {
      const now = Date.now();
      const last = this.lastEmit.get(key) || 0;

      if (now - last < this.THROTTLE_MS) return;

      this.lastEmit.set(key, now);

      try {
        const data = JSON.parse(event.data);
        this.subscribers.get(key)?.forEach(cb => cb(data));
      } catch (err) {
        console.error(`[BinanceSocketManager] ❌ Error parseando mensaje de ${key}:`, err);
      }
    };

    ws.onerror = (error) => {
      console.error(`[BinanceSocketManager] 🚨 Error en WebSocket ${key}:`, error);
      this.updateStatus(key, 'ERROR');
    };

    ws.onclose = () => {
      console.log(`[BinanceSocketManager] 🔴 Conexión cerrada para ${key}`);
      this.connections.delete(key);
      this.updateStatus(key, 'OFFLINE');

      const attempts = this.reconnectAttempts.get(key) || 0;
      if (attempts < this.MAX_RECONNECT_ATTEMPTS) {
        const delay = Math.min(1000 * Math.pow(2, attempts), 30000);
        console.log(`[BinanceSocketManager] 🔄 Reconectando en ${delay}ms (intento ${attempts + 1}/${this.MAX_RECONNECT_ATTEMPTS})...`);
        this.reconnectAttempts.set(key, attempts + 1);
        setTimeout(() => this.createConnection(symbol, stream, key), delay);
      } else {
        console.error(`[BinanceSocketManager] ❌ Máximo de intentos de reconexión alcanzado para ${key}`);
      }
    };
  }

  private closeConnection(key: string): void {
    const ws = this.connections.get(key);
    if (ws) {
      console.log(`[BinanceSocketManager] 🛑 Cerrando conexión ${key}`);
      ws.close();
      this.connections.delete(key);
      this.subscribers.delete(key);
      this.lastEmit.delete(key);
    }
  }

  disconnectAll(): void {
    console.log('[BinanceSocketManager] 🛑 Desconectando todas las conexiones...');
    this.connections.forEach((ws, key) => {
      ws.close();
      console.log(`  - Cerrado: ${key}`);
    });
    this.connections.clear();
    this.subscribers.clear();
    this.lastEmit.clear();
    this.connectionStatus.clear();
  }

  getActiveConnections(): string[] {
    return Array.from(this.connections.keys());
  }
}

export const socketManager = BinanceSocketManager.getInstance();
