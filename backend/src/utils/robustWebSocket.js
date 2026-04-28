import WebSocket from 'ws';
import { binanceCircuitBreaker, getCircuitBreakerStats } from './circuitBreaker.js';

let dispatchQuantLog = global.dispatchQuantLog || ((type, msg) => console.log(`[${type}] ${msg}`));

export class RobustWebSocket {
        constructor(options = {}) {
            this.url = options.url || '';
            this.symbols = options.symbols || [];
            this.onPriceUpdate = options.onPriceUpdate || (() => {});
            this.onConnectionChange = options.onConnectionChange || (() => {});
            this.onError = options.onError || console.error;
            this.onReconnect = options.onReconnect || (() => {});
            this.onOpen = options.onOpen || (() => {});
            this.parser = options.parser || null;
            
            this.ws = null;
            this.reconnectAttempts = 0;
            this.maxReconnectAttempts = Infinity;
            this.baseDelay = 1000;
            this.maxDelay = 30000;
            // CORE UNBLOCK V245.0: Set heartbeat to 10s as requested
            this.heartbeatInterval = 10000;
            
            this.heartbeatTimer = null;
            this.isAlive = false;
            this.lastSuccessfulConnection = null;
            this.isManualClose = false;
            
            this.messageCount = 0;
            this.errorCount = 0;
            this.reconnectCount = 0;
            
            this.currentDelay = this.baseDelay;
            this.reconnectTimer = null;
        }
    
        connect() {
            if (this.reconnectTimer) {
                clearTimeout(this.reconnectTimer);
                this.reconnectTimer = null;
            }
    
            if (this.ws && (this.ws.readyState === WebSocket.CONNECTING || this.ws.readyState === WebSocket.OPEN)) {
                return;
            }
    
            this.isManualClose = false;
            console.log(`[RobustWS] 🔌 Conectando a ${this.url}...`);
            
            try {
                this.ws = new WebSocket(this.url);
                this.setupEventHandlers();
            } catch (err) {
                this.onError(err);
                this.scheduleReconnect();
            }
        }
    
        setupEventHandlers() {
            this.ws.onopen = () => {
                console.log(`[RobustWS] ✅ WebSocket conectado: ${this.url}`);
                dispatchQuantLog('SUCCESS', `✅ [WS FORTRESS] Conectado. Escuchando: ${this.symbols.join(', ')}`);
                this.reconnectAttempts = 0;
                this.currentDelay = this.baseDelay;
                this.lastSuccessfulConnection = Date.now();
                this.onConnectionChange(true);
                this.onOpen(this.ws);
                this.startHeartbeat();
                this.reconnectCount = 0;
                
                if (global.io) global.io.emit('ws_status', { status: 'CONNECTED', url: this.url });
                
                if (this.url.includes('binance')) {
                    binanceCircuitBreaker.recordSuccess();
                }
            };
    
            this.ws.on('ping', () => {
                if (this.ws && typeof this.ws.pong === 'function') {
                    this.ws.pong();
                }
            });
    
            // CORE UNBLOCK V245.0: Listen for pong to confirm connection is alive
            this.ws.on('pong', () => {
                this.isAlive = true;
            });
    
            this.ws.onmessage = (event) => {
                this.isAlive = true; // Also treat any message as a sign of life
                this.messageCount++;
                
                try {
                    const data = JSON.parse(event.data);
                    
                    if (this.parser) {
                        const parsed = this.parser(data);
                        if (parsed) {
                            this.onPriceUpdate(parsed);
                        }
                        return;
                    }

                    // Default Binance parser
                    const payload = data.data || data;
                    if (payload && payload.s && payload.c) {
                        this.onPriceUpdate({
                            symbol: payload.s,
                            price: parseFloat(payload.c),
                            change24h: payload.P ? parseFloat(payload.P) : 0,
                            timestamp: payload.E || Date.now(),
                            raw: payload
                        });
                    }
                } catch (err) {
                    this.onError(err);
                }
            };
    
            this.ws.onclose = (event) => {
                dispatchQuantLog('WARN', `⚠️ [WS FORTRESS] Desconectado. Code: ${event.code}`);
                console.log(`[RobustWS] 🔌 WebSocket cerrado (code: ${event.code})`);
                this.stopHeartbeat();
                this.onConnectionChange(false);
                
                if (global.io) global.io.emit('ws_status', { status: 'DISCONNECTED', code: event.code });
                
                if (!this.isManualClose) {
                    this.scheduleReconnect();
                }
            };
    
            this.ws.onerror = (err) => {
                this.errorCount++;
                this.onError(err);
                console.error(`[RobustWS] ❌ Error completo:`, JSON.stringify(err, Object.getOwnPropertyNames(err)));
                console.error(`[RobustWS] ❌ Error: ${err.message || 'Unknown error'}`);
                
                if (this.url.includes('binance')) {
                    binanceCircuitBreaker.recordFailure();
                }
            };
        }
    
        startHeartbeat() {
            this.stopHeartbeat();
            this.isAlive = true; // Assume connection is alive when starting
            
            this.heartbeatTimer = setInterval(() => {
                if (this.ws?.readyState !== WebSocket.OPEN) return;
    
                if (this.isAlive === false) {
                    console.warn('[RobustWS] ⚠️ Heartbeat PONG no recibido. Terminando conexión para forzar reinicio...');
                    // Use terminate for immediate, unclean close. The 'onclose' handler will trigger reconnection.
                    this.ws.terminate();
                    return;
                }
    
                // Assume the connection is dead until a pong proves otherwise
                this.isAlive = false;
                
                try {
                    this.ws.ping();
                } catch (e) {
                    console.error('[RobustWS] Error enviando ping:', e.message);
                }
            }, this.heartbeatInterval);
        }
    stopHeartbeat() {
        if (this.heartbeatTimer) {
            clearInterval(this.heartbeatTimer);
            this.heartbeatTimer = null;
        }
    }

    scheduleReconnect() {
        if (this.reconnectAttempts >= this.maxReconnectAttempts) {
            console.error(`[RobustWS] 🚫 Max reconnect attempts (${this.maxReconnectAttempts}) alcanzado`);
            this.onConnectionChange(false, 'max_attempts');
            return;
        }

        this.reconnectAttempts++;
        this.reconnectCount++;

        const delay = Math.min(this.baseDelay * Math.pow(2, this.reconnectAttempts - 1), this.maxDelay);

        this.currentDelay = Math.min(this.currentDelay * 1.5, this.maxDelay);

        dispatchQuantLog('INFO', `🔌 [WS FORTRESS] Reconectando en ${(delay/1000).toFixed(1)}s (Intento ${this.reconnectAttempts})...`);
        console.log(`[RobustWS] 🔄 Reconectando en ${Math.round(delay)}ms (intento ${this.reconnectAttempts}/${this.maxReconnectAttempts})`);
        this.onReconnect(this.reconnectAttempts, delay);
        
        setTimeout(() => this.connect(), delay);
    }

    disconnect() {
        this.isManualClose = true;
        this.stopHeartbeat();
        
        if (this.ws) {
            this.ws.close(1000, 'Manual disconnect');
            this.ws = null;
        }
    }

    getStats() {
        return {
            url: this.url,
            readyState: this.ws?.readyState,
            reconnectAttempts: this.reconnectAttempts,
            reconnectCount: this.reconnectCount,
            messageCount: this.messageCount,
            errorCount: this.errorCount,
            lastMessageTime: this.lastMessageTime,
            lastSuccessfulConnection: this.lastSuccessfulConnection,
            timeSinceLastMessage: Date.now() - this.lastMessageTime,
            isConnected: this.ws?.readyState === WebSocket.OPEN,
            currentDelay: this.currentDelay
        };
    }

    resetStats() {
        this.messageCount = 0;
        this.errorCount = 0;
        this.reconnectCount = 0;
    }
}

export function createBinanceWebSocket(symbols, callbacks, isFutures = true) {
    const streams = symbols.map(s => `${s.toLowerCase()}@ticker`).join('/');
    const baseUrl = isFutures ? 'wss://fstream.binance.com/stream' : 'wss://stream.binance.com:9443/stream';
    const url = `${baseUrl}?streams=${streams}`;
    
    return new RobustWebSocket({
        url,
        symbols: symbols.map(s => s.toLowerCase()),
        heartbeatInterval: 15000,
        maxHeartbeatMiss: 2,
        ...callbacks
    });
}

export function createBybitWebSocket(symbols, callbacks) {
    const url = 'wss://stream.bybit.com/v5/public/linear';
    
    return new RobustWebSocket({
        url,
        symbols: symbols.map(s => s.toUpperCase()),
        onOpen: (ws) => {
            const msg = {
                op: 'subscribe',
                args: symbols.map(s => `tickers.${s.toUpperCase()}`)
            };
            ws.send(JSON.stringify(msg));
            console.log('[BybitWS] 🛰️ Subscripción enviada:', msg.args);
        },
        parser: (data) => {
            if (data.topic && data.topic.startsWith('tickers.') && data.data) {
                const ticker = data.data;
                return {
                    symbol: ticker.symbol,
                    price: parseFloat(ticker.lastPrice),
                    change24h: parseFloat(ticker.price24hPcnt) * 100, // Bybit format might vary, pcnt is usually 0.01 for 1%
                    timestamp: data.ts || Date.now(),
                    raw: data
                };
            }
            return null;
        },
        ...callbacks
    });
}

export function createMultiStreamWebSocket(streams, callbacks) {
    const url = `wss://stream.binance.com:9443/stream?streams=${streams}`;
    
    return new RobustWebSocket({
        url,
        symbols: streams,
        ...callbacks
    });
}
