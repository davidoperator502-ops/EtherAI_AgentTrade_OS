export class CacheEntry {
    constructor(value, ttl = 60000) {
        this.value = value;
        this.expiresAt = Date.now() + ttl;
        this.createdAt = Date.now();
    }
    
    isExpired() {
        return Date.now() > this.expiresAt;
    }
    
    getRemainingTTL() {
        return Math.max(0, this.expiresAt - Date.now());
    }
}

export class MemoryCache {
    constructor(options = {}) {
        this.cache = new Map();
        this.maxSize = options.maxSize || 1000;
        this.defaultTTL = options.defaultTTL || 60000;
        this.hitCount = 0;
        this.missCount = 0;
    }
    
    set(key, value, ttl = this.defaultTTL) {
        if (this.cache.size >= this.maxSize) {
            const firstKey = this.cache.keys().next().value;
            this.cache.delete(firstKey);
        }
        
        this.cache.set(key, new CacheEntry(value, ttl));
    }
    
    get(key) {
        const entry = this.cache.get(key);
        
        if (!entry) {
            this.missCount++;
            return null;
        }
        
        if (entry.isExpired()) {
            this.cache.delete(key);
            this.missCount++;
            return null;
        }
        
        this.hitCount++;
        return entry.value;
    }
    
    has(key) {
        const entry = this.cache.get(key);
        return entry && !entry.isExpired();
    }
    
    delete(key) {
        return this.cache.delete(key);
    }
    
    clear() {
        this.cache.clear();
        this.hitCount = 0;
        this.missCount = 0;
    }
    
    getStats() {
        const total = this.hitCount + this.missCount;
        const hitRate = total > 0 ? this.hitCount / total : 0;
        
        return {
            size: this.cache.size,
            hits: this.hitCount,
            misses: this.missCount,
            hitRate: (hitRate * 100).toFixed(2) + '%'
        };
    }
}

export class RedisCache {
    constructor(redisClient, options = {}) {
        this.redis = redisClient;
        this.prefix = options.prefix || 'cache:';
        this.defaultTTL = options.defaultTTL || 60;
    }
    
    buildKey(key) {
        return `${this.prefix}${key}`;
    }
    
    async set(key, value, ttl = this.defaultTTL) {
        try {
            const serialized = JSON.stringify(value);
            await this.redis.setex(this.buildKey(key), ttl, serialized);
            return true;
        } catch (err) {
            console.error('[RedisCache] Set error:', err.message);
            return false;
        }
    }
    
    async get(key) {
        try {
            const value = await this.redis.get(this.buildKey(key));
            if (!value) return null;
            return JSON.parse(value);
        } catch (err) {
            console.error('[RedisCache] Get error:', err.message);
            return null;
        }
    }
    
    async has(key) {
        try {
            const exists = await this.redis.exists(this.buildKey(key));
            return exists === 1;
        } catch (err) {
            return false;
        }
    }
    
    async delete(key) {
        try {
            await this.redis.del(this.buildKey(key));
            return true;
        } catch (err) {
            return false;
        }
    }
    
    async clear() {
        try {
            const keys = await this.redis.keys(`${this.prefix}*`);
            if (keys.length > 0) {
                await this.redis.del(...keys);
            }
            return true;
        } catch (err) {
            return false;
        }
    }
    
    async getStats() {
        return {
            type: 'redis',
            prefix: this.prefix,
            defaultTTL: this.defaultTTL
        };
    }
}

export class MultiLayerCache {
    constructor(redisClient, options = {}) {
        this.memoryCache = new MemoryCache({
            maxSize: options.maxSize || 500,
            defaultTTL: options.memoryTTL || 30000
        });
        
        this.redisCache = new RedisCache(redisClient, {
            prefix: options.prefix || 'mlcache:',
            defaultTTL: options.redisTTL || 300
        });
        
        this.useMultiLayer = options.useMultiLayer !== false;
    }
    
    async set(key, value, options = {}) {
        this.memoryCache.set(key, value, options.memoryTTL);
        
        if (this.useMultiLayer) {
            await this.redisCache.set(key, value, options.redisTTL);
        }
    }
    
    async get(key) {
        const memValue = this.memoryCache.get(key);
        if (memValue) return memValue;
        
        if (this.useMultiLayer) {
            const redisValue = await this.redisCache.get(key);
            if (redisValue) {
                this.memoryCache.set(key, redisValue, 30000);
                return redisValue;
            }
        }
        
        return null;
    }
    
    async has(key) {
        if (this.memoryCache.has(key)) return true;
        if (this.useMultiLayer) return await this.redisCache.has(key);
        return false;
    }
    
    async delete(key) {
        this.memoryCache.delete(key);
        if (this.useMultiLayer) await this.redisCache.delete(key);
    }
    
    async clear() {
        this.memoryCache.clear();
        if (this.useMultiLayer) await this.redisCache.clear();
    }
    
    getMemoryStats() {
        return this.memoryCache.getStats();
    }
}

export function createCache(redisClient, options) {
    if (options.type === 'memory') {
        return new MemoryCache(options);
    }
    if (options.type === 'redis') {
        return new RedisCache(redisClient, options);
    }
    if (options.type === 'multilayer') {
        return new MultiLayerCache(redisClient, options);
    }
    return new MemoryCache(options);
}
