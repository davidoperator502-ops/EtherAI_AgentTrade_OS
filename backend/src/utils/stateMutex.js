class AsyncMutex {
    constructor(name = 'default') {
        this.name = name;
        this.locked = false;
        this.queue = [];
        this.lockCount = 0;
        this.maxLockCount = 10000;
        this.waitTime = 0;
        this.holdTime = 0;
        this.lastLockedAt = null;
    }

    async acquire(timeout = 60000) { // Increased default timeout to 60s
        const startTime = Date.now();
        
        if (!this.locked && this.queue.length === 0) {
            this.locked = true;
            this.lockCount++;
            this.lastLockedAt = Date.now();
            return Promise.resolve();
        }

        return new Promise((resolve, reject) => {
            const timeoutId = setTimeout(() => {
                const index = this.queue.findIndex(item => item.resolve === resolve);
                if (index !== -1) {
                    this.queue.splice(index, 1);
                    const error = new Error(`Mutex acquisition timeout after ${timeout}ms for ${this.name} (Queue: ${this.queue.length})`);
                    error.code = 'MUTEX_TIMEOUT';
                    reject(error);
                }
            }, timeout);

            this.queue.push({
                resolve: () => {
                    clearTimeout(timeoutId);
                    this.lockCount++;
                    this.lastLockedAt = Date.now();
                    resolve();
                },
                reject,
                timeoutId
            });
            
            // Proactive queue processing check
            if (!this.locked && this.queue.length > 0) {
                this.release();
            }
        });
    }

    release() {
        if (this.queue.length > 0) {
            this.locked = true;
            const next = this.queue.shift();
            if (next && typeof next.resolve === 'function') {
                next.resolve();
            }
        } else {
            this.locked = false;
            if (this.lastLockedAt) {
                this.holdTime += Date.now() - this.lastLockedAt;
                this.lastLockedAt = null;
            }
        }
    }

    async withLock(fn, timeout = 60000) {
        await this.acquire(timeout);
        try {
            return await fn();
        } finally {
            this.release();
        }
    }

    async withLockTimeout(fn, timeout = 60000) {
        await this.acquire(timeout);
        try {
            return await fn();
        } finally {
            this.release();
        }
    }

    getStats() {
        return {
            name: this.name,
            locked: this.locked,
            queueLength: this.queue.length,
            lockCount: this.lockCount,
            waitTimeMs: this.waitTime,
            holdTimeMs: this.holdTime,
            lastLockedAt: this.lastLockedAt
        };
    }

    isLocked() {
        return this.locked;
    }

    getQueueLength() {
        return this.queue.length;
    }
}

class MutexManager {
    constructor() {
        this.mutexes = new Map();
    }

    getMutex(name) {
        if (!this.mutexes.has(name)) {
            this.mutexes.set(name, new AsyncMutex(name));
        }
        return this.mutexes.get(name);
    }

    async withLock(mutexName, fn) {
        const mutex = this.getMutex(mutexName);
        return mutex.withLock(fn);
    }

    getAllStats() {
        const stats = {};
        for (const [name, mutex] of this.mutexes) {
            stats[name] = mutex.getStats();
        }
        return stats;
    }

    clear() {
        for (const mutex of this.mutexes.values()) {
            mutex.release();
        }
        this.mutexes.clear();
    }
}

export const shadowStateMutex = new AsyncMutex('shadowState');
export const skynetStateMutex = new AsyncMutex('skynetState');
export const tradeExecutionMutex = new AsyncMutex('tradeExecution');
export const priceUpdateMutex = new AsyncMutex('priceUpdate');
export const mutexManager = new MutexManager();

export async function withShadowStateLock(fn) {
    return shadowStateMutex.withLock(fn);
}

export async function withSkynetStateLock(fn) {
    return skynetStateMutex.withLock(fn);
}

export async function withTradeLock(fn) {
    return tradeExecutionMutex.withLock(fn);
}

export async function withPriceLock(fn) {
    return priceUpdateMutex.withLock(fn);
}

export function getMutexStats() {
    return {
        shadowState: shadowStateMutex.getStats(),
        skynetState: skynetStateMutex.getStats(),
        tradeExecution: tradeExecutionMutex.getStats(),
        priceUpdate: priceUpdateMutex.getStats(),
        manager: mutexManager.getAllStats()
    };
}
