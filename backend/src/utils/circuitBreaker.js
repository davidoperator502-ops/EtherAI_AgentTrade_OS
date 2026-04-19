import Decimal from 'decimal.js';

const CircuitState = {
    CLOSED: 'CLOSED',
    OPEN: 'OPEN',
    HALF_OPEN: 'HALF_OPEN'
};

const CircuitEvents = {
    SUCCESS: 'success',
    FAILURE: 'failure',
    TIMEOUT: 'timeout'
};

export class CircuitBreaker {
    constructor(options = {}) {
        this.failureThreshold = options.failureThreshold || 5;
        this.successThreshold = options.successThreshold || 2;
        this.timeout = options.timeout || 30000;
        this.resetTimeout = options.resetTimeout || 60000;
        
        this.state = CircuitState.CLOSED;
        this.failures = 0;
        this.successes = 0;
        this.lastFailureTime = null;
        this.nextAttempt = Date.now();
        
        this.onStateChange = options.onStateChange || (() => {});
        this.onOpen = options.onOpen || (() => {});
        this.onClose = options.onClose || (() => {});
    }

    async execute(promiseFn) {
        if (this.state === CircuitState.OPEN) {
            if (Date.now() < this.nextAttempt) {
                throw new Error('Circuit breaker is OPEN - request blocked');
            }
            this.transitionTo(CircuitState.HALF_OPEN);
        }

        try {
            const result = await promiseFn();
            this.recordSuccess();
            return result;
        } catch (error) {
            this.recordFailure();
            throw error;
        }
    }

    recordSuccess() {
        this.failures = 0;
        
        if (this.state === CircuitState.HALF_OPEN) {
            this.successes++;
            if (this.successes >= this.successThreshold) {
                this.transitionTo(CircuitState.CLOSED);
            }
        }
    }

    recordFailure() {
        this.failures++;
        this.lastFailureTime = Date.now();
        
        if (this.state === CircuitState.HALF_OPEN) {
            this.transitionTo(CircuitState.OPEN);
        } else if (this.state === CircuitState.CLOSED && this.failures >= this.failureThreshold) {
            this.transitionTo(CircuitState.OPEN);
        }
    }

    transitionTo(newState) {
        const oldState = this.state;
        this.state = newState;
        this.onStateChange(oldState, newState);
        
        if (newState === CircuitState.OPEN) {
            this.nextAttempt = Date.now() + this.resetTimeout;
            this.onOpen();
        } else if (newState === CircuitState.CLOSED) {
            this.successes = 0;
            this.onClose();
        } else if (newState === CircuitState.HALF_OPEN) {
            this.successes = 0;
        }
    }

    getState() {
        return {
            state: this.state,
            failures: this.failures,
            successes: this.successes,
            nextAttempt: this.nextAttempt,
            lastFailureTime: this.lastFailureTime
        };
    }

    reset() {
        this.state = CircuitState.CLOSED;
        this.failures = 0;
        this.successes = 0;
        this.lastFailureTime = null;
        this.nextAttempt = Date.now();
    }
}

export class BinanceCircuitBreaker extends CircuitBreaker {
    constructor(options = {}) {
        super({
            failureThreshold: options.failureThreshold || 5,
            successThreshold: options.successThreshold || 2,
            timeout: options.timeout || 30000,
            resetTimeout: options.resetTimeout || 60000,
            onStateChange: options.onStateChange || (() => {}),
            onOpen: options.onOpen || (() => console.warn('[CIRCUIT] Binance API circuit OPEN')),
            onClose: options.onClose || (() => console.log('[CIRCUIT] Binance API circuit CLOSED'))
        });
        this.name = 'BinanceAPI';
    }
}

export const binanceCircuitBreaker = new BinanceCircuitBreaker({
    failureThreshold: 5,
    successThreshold: 2,
    resetTimeout: 60000,
    onStateChange: (oldState, newState) => {
        console.log(`[CIRCUIT] ${newState} - Failures: ${binanceCircuitBreaker.failures}`);
        
        if (global.io) {
            global.io.emit('circuit_breaker', {
                name: 'BinanceAPI',
                oldState,
                newState,
                failures: binanceCircuitBreaker.failures,
                timestamp: Date.now()
            });
        }
        
        if (global.healthSentinel) {
            global.healthSentinel.recordRecoveryAction(
                `CIRCUIT_${newState}`,
                `BinanceAPI circuit: ${oldState} → ${newState}`
            );
        }
    },
    onOpen: () => {
        console.warn('🚨 [CIRCUIT] Binance API BLOQUEADA - Demasiados fallos');
        
        if (global.io) {
            global.io.emit('system_alert', {
                type: 'CIRCUIT_BREAKER_OPEN',
                message: 'Binance API bloqueada por demasiados fallos',
                component: 'BinanceAPI',
                timestamp: Date.now()
            });
        }
    },
    onClose: () => {
        console.log('✅ [CIRCUIT] Binance API RECUPERADA');
        
        if (global.io) {
            global.io.emit('system_alert', {
                type: 'CIRCUIT_BREAKER_CLOSED',
                message: 'Binance API recuperada',
                component: 'BinanceAPI',
                timestamp: Date.now()
            });
        }
    }
});

export async function withCircuitBreaker(promiseFn) {
    return binanceCircuitBreaker.execute(promiseFn);
}

export function getCircuitBreakerStats() {
    return binanceCircuitBreaker.getState();
}