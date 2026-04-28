import Redis from 'ioredis';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;
const REDIS_CLUSTER_NODES = process.env.REDIS_CLUSTER_NODES;
const REDIS_MODE = process.env.REDIS_MODE || 'standalone';

let redisClient = null;
let redisCluster = null;
let pubClient = null;
let subClient = null;

function parseClusterNodes(nodesString) {
    if (!nodesString) return [];
    return nodesString.split(',').map(node => {
        const [host, port] = node.trim().split(':');
        return { host, port: parseInt(port) || 6379 };
    });
}

export async function createRedisClient() {
    if (redisClient) return redisClient;
    
    if (REDIS_MODE === 'cluster' && REDIS_CLUSTER_NODES) {
        console.log('[REDIS] 🔄 Modo Cluster detectado');
        
        const nodes = parseClusterNodes(REDIS_CLUSTER_NODES);
        
        redisCluster = new Redis.Cluster(nodes, {
            redisOptions: {
                enableReadyCheck: true,
                maxRetriesPerRequest: 3,
                retryStrategy: (times) => Math.min(times * 100, 2000)
            },
            clusterRetryStrategy: (times) => Math.min(times * 100, 3000),
            enableOfflineQueue: true
        });
        
        redisCluster.on('connect', () => console.log('[REDIS] ✅ Cluster conectado'));
        redisCluster.on('error', (err) => console.error('[REDIS] Cluster error:', err.message));
        
        redisClient = redisCluster;
    } else if (REDIS_MODE === 'sentinel') {
        console.log('[REDIS] 🔄 Modo Sentinel detectado');
        
        const sentinels = parseClusterNodes(REDIS_CLUSTER_NODES).map(n => ({
            host: n.host,
            port: n.port
        }));
        
        const sentinelMasterName = process.env.REDIS_SENTINEL_MASTER || 'mymaster';
        
        redisClient = new Redis({
            sentinels,
            name: sentinelMasterName,
            enableReadyCheck: true,
            retryStrategy: (times) => Math.min(times * 100, 2000)
        });
        
        redisClient.on('connect', () => console.log('[REDIS] ✅ Sentinel conectado'));
    } else {
        console.log('[REDIS] 🔄 Modo Standalone');
        
        redisClient = new Redis({
            host: REDIS_HOST,
            port: REDIS_PORT,
            maxRetriesPerRequest: 3,
            retryStrategy: (times) => Math.min(times * 100, 2000),
            enableReadyCheck: true,
            lazyConnect: true,
            connectTimeout: 10000
        });
        
        redisClient.on('connect', () => console.log('[REDIS] ✅ Standalone conectado'));
    }
    
    redisClient.on('error', (err) => {
        if (err.message.includes('EPIPE') || err.code === 'EPIPE') {
          console.log('⚠️ [SAFE] Redis EPIPE error atrapado (Standalone):', err.message);
        } else {
          console.error('[REDIS] Error:', err.message);
        }
    });
    
    redisClient.on('end', () => {
        console.log('⚠️ [SAFE] Redis desconectado (Standalone). ioredis reintentará automáticamente');
    });
    
    try {
        await redisClient.connect();
    } catch (err) {
        console.warn('[REDIS] ⚠️ Connect lazy - será conectado automáticamente');
    }
    
    return redisClient;
}

export async function createPubSub() {
    if (pubClient && subClient) return { pub: pubClient, sub: subClient };
    
    pubClient = new Redis({
        host: REDIS_HOST,
        port: REDIS_PORT,
        maxRetriesPerRequest: 1
    });
    
    pubClient.on('error', (err) => {
      if (err.message.includes('EPIPE') || err.code === 'EPIPE') {
        console.log('⚠️ [SAFE] Redis EPIPE error atrapado (pubClient):', err.message);
      } else {
        console.error('[REDIS] PubClient error:', err.message);
      }
    });
    pubClient.on('end', () => {
      console.log('⚠️ [SAFE] Redis pubClient desconectado. ioredis reintentará automáticamente');
    });
    
    subClient = pubClient.duplicate();
    
    subClient.on('error', (err) => {
      if (err.message.includes('EPIPE') || err.code === 'EPIPE') {
        console.log('⚠️ [SAFE] Redis EPIPE error atrapado (subClient):', err.message);
      } else {
        console.error('[REDIS] SubClient error:', err.message);
      }
    });
    subClient.on('end', () => {
      console.log('⚠️ [SAFE] Redis subClient desconectado. ioredis reintentará automáticamente');
    });
    
    return { pub: pubClient, sub: subClient };
}

export function getRedisClient() {
    return redisClient;
}

export function getRedisCluster() {
    return redisCluster;
}

export async function closeRedis() {
    if (redisClient) {
        await redisClient.quit();
        redisClient = null;
    }
    if (pubClient) {
        await pubClient.quit();
        pubClient = null;
    }
    if (subClient) {
        await subClient.quit();
        subClient = null;
    }
    console.log('[REDIS] 🔴 Conexiones cerradas');
}

export default {
    createRedisClient,
    createPubSub,
    getRedisClient,
    getRedisCluster,
    closeRedis
};
