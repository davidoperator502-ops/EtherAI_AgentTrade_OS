// EtherAI Direct WebSocket - Optimizado para latencia mínima

const BINANCE_WS = {
    STREAM: 'wss://stream.binance.com:9443/ws',
    FUTURES: 'wss://fstream.binance.com/stream',
    COMBINED: 'wss://stream.binance.com:9443/stream'
};

class DirectWebSocket {
    constructor(config = {}) {
        this.config = {
            streams: config.streams || ['btcusdt@ticker', 'ethusdt@ticker'],
            mode: config.mode || 'futures',
            reconnect: config.reconnect !== false,
            reconnectDelay: config.reconnectDelay || 1000,
            maxReconnect: config.maxReconnect || 10,
            ...config
        };
        
        this.ws = null;
        this.reconnectCount = 0;
        this.isConnected = false;
        this.messageQueue = [];
        this.messageHandlers = new Map();
        
        this.latency = {
            samples: [],
            avg: 0,
            min: 0,
            max: 0
        };
    }

    connect() {
        const url = this.buildUrl();
        console.log(`[WS] Conectando a: ${url}`);
        
        this.ws = new WebSocket(url);
        
        this.ws.onopen = () => {
            console.log('[WS] ✅ Conectado');
            this.isConnected = true;
            this.reconnectCount = 0;
            this.flushQueue();
        };
        
        this.ws.onmessage = (event) => {
            const receiveTime = performance.now();
            const data = JSON.parse(event.data);
            
            if (data.stream) {
                const latency = receiveTime - (this.lastSend || receiveTime);
                this.recordLatency(latency);
                
                const handler = this.messageHandlers.get(data.stream);
                if (handler) {
                    handler(data.data);
                }
            }
            
            this.messageHandlers.forEach((handler, stream) => {
                if (data.stream === stream) {
                    handler(data.data);
                }
            });
        };
        
        this.ws.onerror = (err) => {
            console.error('[WS] Error:', err.message);
        };
        
        this.ws.onclose = () => {
            console.log('[WS] ⚠️ Cerrado');
            this.isConnected = false;
            
            if (this.config.reconnect && this.reconnectCount < this.config.maxReconnect) {
                this.reconnectCount++;
                console.log(`[WS] 🔄 Reconectando (${this.reconnectCount}/${this.config.maxReconnect})...`);
                setTimeout(() => this.connect(), this.config.reconnectDelay * this.reconnectCount);
            }
        };
    }

    buildUrl() {
        const streams = this.config.streams.join('/');
        
        switch (this.config.mode) {
            case 'futures':
                return `${BINANCE_WS.FUTURES}?streams=${streams}`;
            case 'combined':
                return `${BINANCE_WS.COMBINED}?streams=${streams}`;
            default:
                return `${BINANCE_WS.STREAM}/${streams.join('/')}`;
        }
    }

    subscribe(stream, handler) {
        this.messageHandlers.set(stream, handler);
        
        if (this.isConnected) {
            const subscribeMsg = {
                method: 'SUBSCRIBE',
                params: [stream],
                id: Date.now()
            };
            this.ws.send(JSON.stringify(subscribeMsg));
        }
    }

    unsubscribe(stream) {
        this.messageHandlers.delete(stream);
        
        if (this.isConnected) {
            const unsubscribeMsg = {
                method: 'UNSUBSCRIBE',
                params: [stream],
                id: Date.now()
            };
            this.ws.send(JSON.stringify(unsubscribeMsg));
        }
    }

    send(data) {
        this.lastSend = performance.now();
        
        if (this.isConnected && this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(JSON.stringify(data));
        } else {
            this.messageQueue.push(data);
        }
    }

    flushQueue() {
        while (this.messageQueue.length > 0) {
            const data = this.messageQueue.shift();
            this.send(data);
        }
    }

    recordLatency(latency) {
        this.latency.samples.push(latency);
        
        if (this.latency.samples.length > 100) {
            this.latency.samples.shift();
        }
        
        this.latency.avg = this.latency.samples.reduce((a, b) => a + b, 0) / this.latency.samples.length;
        this.latency.min = Math.min(...this.latency.samples);
        this.latency.max = Math.max(...this.latency.samples);
    }

    getLatency() {
        return { ...this.latency };
    }

    close() {
        this.config.reconnect = false;
        if (this.ws) {
            this.ws.close();
        }
    }
}

export function createDirectWS(config) {
    return new DirectWebSocket(config);
}

export function testDirectWS() {
    console.log('🚀 Testing Direct WebSocket\n');
    
    const ws = new DirectWebSocket({
        streams: ['btcusdt@ticker', 'ethusdt@ticker'],
        mode: 'futures'
    });
    
    ws.connect();
    
    ws.subscribe('btcusdt@ticker', (data) => {
        console.log(`[BTCUSDT] Price: ${data.c}, Vol: ${data.v}`);
    });
    
    setInterval(() => {
        const lat = ws.getLatency();
        console.log(`📡 Latencia WS: avg=${lat.avg.toFixed(2)}ms min=${lat.min.toFixed(2)}ms max=${lat.max.toFixed(2)}ms`);
    }, 5000);
    
    setTimeout(() => {
        console.log('\n✅ Test completado');
        ws.close();
    }, 30000);
}

export default { DirectWebSocket, createDirectWS, testDirectWS };
