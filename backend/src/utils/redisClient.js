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

// ─── Shared sync singletons for connection pooling [v13.7] ───
// Use these replacements across all agents to reduce ~75 connections → ~3 per process.
// - getSharedClient(): commands (GET, SET, PUBLISH on non-sub connection)
// - getSharedSubscriber(): subscribe-only (one per process)
// - getSharedPublisher(): publish-only (one per process)
let _sharedCmd = null;
let _sharedPub = null;
let _sharedSub = null;

function _makeSharedConfig() {
  return {
    host: REDIS_HOST,
    port: REDIS_PORT,
    maxRetriesPerRequest: 3,
    retryStrategy: (times) => Math.min(times * 100, 2000),
    enableReadyCheck: true,
    lazyConnect: true,
    connectTimeout: 10000,
  };
}

export function getSharedClient() {
  if (!_sharedCmd) {
    _sharedCmd = new Redis(_makeSharedConfig());
    _sharedCmd.on('error', (err) => {
      if (!err.message.includes('EPIPE') && err.code !== 'EPIPE') {
        console.error('[REDIS-SHARED] Error:', err.message);
      }
    });
  }
  return _sharedCmd;
}

export function getSharedPublisher() {
  if (!_sharedPub) {
    _sharedPub = new Redis({ ..._makeSharedConfig(), maxRetriesPerRequest: 1 });
    _sharedPub.on('error', (err) => {
      if (!err.message.includes('EPIPE') && err.code !== 'EPIPE') {
        console.error('[REDIS-SHARED] Pub error:', err.message);
      }
    });
  }
  return _sharedPub;
}

export function getSharedSubscriber() {
  if (!_sharedSub) {
    _sharedSub = new Redis({ ..._makeSharedConfig(), maxRetriesPerRequest: 1 });
    _sharedSub.on('error', (err) => {
      if (!err.message.includes('EPIPE') && err.code !== 'EPIPE') {
        console.error('[REDIS-SHARED] Sub error:', err.message);
      }
    });
  }
  return _sharedSub;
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
    closeRedis,
    getSharedClient,
    getSharedPublisher,
    getSharedSubscriber,
};
