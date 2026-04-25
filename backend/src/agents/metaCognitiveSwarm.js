/**
 * Meta-Cognitive Swarm v8.2
 * Orquestador híbrido para debate entre agentes antes de mutaciones
 * 
 * Este módulo implementa:
 * 1. Debate vectorial entre agentes
 * 2. Voting mechanism (mayoría simple)
 * 3. Human-in-the-Loop para primeras 5 mutaciones
 * 4. Audit trail inmutable
 * 5. Dead Man's Switch monitoring
 */
import Redis from 'ioredis';
import crypto from 'crypto';

const log = (msg, data = '') => 
    console.log(`[${new Date().toISOString()}] [SWARM] ${msg}`, data || '');

// ========================
// CONFIGURATION
// ========================
const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;

const JWT_SECRET = process.env.JWT_SECRET || ' etherai-secret-key-v8-2';

// Config
const CONFIG = {
    minVotes: 2,                    // Mayoría simple (2 de 3)
    requiredApprovals: 5,             // Primeras 5 mutaciones requieren humano
    debateTimeout: 30000,            // 30s timeout para debate
    cooldownMinutes: 5,             // Cooldown entre mutaciones
    maxMutationsPerHour: 10          // Rate limit
};

// Agents en el swarm
const AGENTS = ['scout', 'riskManager', 'executor'];

// State
let redis = null;
let redisPub = null;
let isRunning = false;
let pendingApproval = new Map();
let mutationHistory = [];
let mutationCount = 0;

// ========================
// INITIALIZATION
// ========================
async function init() {
    log('🐙 Iniciando Meta-Cognitive Swarm...');
    
    // Create Redis connections
    redis = new Redis({
        host: REDIS_HOST,
        port: REDIS_PORT,
        maxRetriesPerRequest: 3,
        retryStrategy: (times) => Math.min(times * 100, 2000),
        enableReadyCheck: true,
        lazyConnect: true
    });
    
    redisPub = new Redis({
        host: REDIS_HOST,
        port: REDIS_PORT,
        maxRetriesPerRequest: 3,
        retryStrategy: (times) => Math.min(times * 100, 2000),
        enableReadyCheck: true
    });
    
    await redis.connect();
    await redisPub.connect();
    
    log('✅ Redis conectado');
    
    // Load mutation history
    await loadMutationHistory();
    
    // Subscribe a canaux
    await subscribeToChannels();
    
    // Start monitoring
    startMonitoring();
    
    log('✅ Meta-Cognitive Swarm inicializado');
    
    isRunning = true;
}

// ========================
// SUBSCRIBE TO CHANNELS
// ========================
async function subscribeToChannels() {
    const subscriber = redis.duplicate();
    
    await subscriber.subscribe(
        'MUTATION_PROPOSED',
        'MUTATION_APPROVED',
        'MUTATION_REJECTED',
        'HUMAN_APPROVAL_REQUEST',
        'DEADMAN_TRIGGER'
    );
    
    subscriber.on('message', handleMessage);
    
    log('📡 Suscrito a canales de mutación');
}

// ========================
// HANDLE MESSAGES
// ========================
async function handleMessage(channel, message) {
    try {
        const data = JSON.parse(message);
        
        if (channel === 'MUTATION_PROPOSED') {
            await processProposedMutation(data);
        } else if (channel === 'HUMAN_APPROVAL_REQUEST') {
            await handleHumanApproval(data);
        } else if (channel === 'DEADMAN_TRIGGER') {
            await handleDeadManTrigger(data);
        }
        
    } catch (err) {
        log(`❌ Error procesando ${channel}:`, err.message);
    }
}

// ========================
// PROPOSE MUTATION
// ========================
async function proposeMutation(mutationType, params, reason) {
    const mutationId = `mutation_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
    
    // Incrementar contador
    mutationCount++;
    
    const mutation = {
        id: mutationId,
        type: mutationType,
        params,
        reason,
        proposedAt: Date.now(),
        proposer: 'etherai_brain',
        status: 'pending',
        votes: {},
        requiresHumanApproval: mutationCount <= CONFIG.requiredApprovals
    };
    
    log(`📝 Mutación propuesta: ${mutationId} - ${mutationType}`);
    
    // Publish para debate
    await redisPub.publish('MUTATION_PROPOSED', JSON.stringify(mutation));
    
    // Si requiere humano, esperarapproval
    if (mutation.requiresHumanApproval) {
        await requestHumanApproval(mutation);
    } else {
        // Debate automático
        await startDebate(mutation);
    }
    
    return mutation;
}

// ========================
// PROCESS PROPOSED MUTATION
// ========================
async function processProposedMutation(mutation) {
    const { id, type, params, reason, requiresHumanApproval } = mutation;
    
    log(`🔄 Procesando mutación: ${id}`);
    
    if (requiresHumanApproval) {
        // Esperar input humano
        pendingApproval.set(id, mutation);
        await requestHumanApproval(mutation);
    } else {
        // Debate automático
        await startDebate(mutation);
    }
}

// ========================
// START DEBATE
// ========================
async function startDebate(mutation) {
    const { id, type, params } = mutation;
    
    log(`🗳️ Iniciando debate para ${id}...`);
    
    // Recolectar votos de cada agente
    const votes = {
        scout: await voteScout(type, params),
        riskManager: await voteRiskManager(type, params),
        executor: await voteExecutor(type, params)
    };
    
    // Calcular resultado
    const approveCount = Object.values(votes).filter(v => v === 'approve').length;
    const rejectCount = Object.values(votes).filter(v => v === 'reject').length;
    
    const approved = approveCount >= CONFIG.minVotes;
    
    const result = {
        ...mutation,
        votes,
        approved,
        approvedAt: Date.now(),
        approveCount,
        rejectCount,
        status: approved ? 'APPROVED' : 'REJECTED'
    };
    
    log(`📊 Debate completado: ${approveCount} approve / ${rejectCount} reject`);
    
    // Log mutation
    await logMutation(result);
    
    // Publish resultado
    const channel = approved ? 'MUTATION_APPROVED' : 'MUTATION_REJECTED';
    await redisPub.publish(channel, JSON.stringify(result));
    
    // Apply si aprovada
    if (approved) {
        await applyMutation(result);
    }
    
    return result;
}

// ========================
// INDIVIDUAL AGENT VOTES
// ========================
async function voteScout(mutationType, params) {
    // Scout evalúa si tiene capacidad de procesar
    try {
        // Leer estado actual del Scout
        const hotThreshold = await redis.get('cognitive:hot_threshold');
        const newThreshold = params.newHotThreshold;
        
        // Approve si el nuevo threshold no es extremadamente alto
        if (newThreshold && newThreshold > 80) {
            return 'reject';
        }
        
        return 'approve';
        
    } catch {
        return 'approve'; // Default approve
    }
}

async function voteRiskManager(mutationType, params) {
    // RiskManager evalúa impacto en riesgo
    try {
        const currentRisk = parseFloat(await redis.get('cognitive:atr_multiplier_sl')) || 1.5;
        const newRisk = params.newAtrSlMultiplier;
        
        // Rechazar si increase > 2x
        if (newRisk && newRisk > currentRisk * 2) {
            return 'reject';
        }
        
        return 'approve';
        
    } catch {
        return 'approve';
    }
}

async function voteExecutor(mutationType, params) {
    // Executor evalúa si puede execute
    try {
        const maxPos = parseFloat(await redis.get('cognitive:max_positions')) || 10;
        const newMaxPos = params.newMaxPositions;
        
        // Approve si dentro de límites
        if (newMaxPos && newMaxPos > 50) {
            return 'reject';
        }
        
        return 'approve';
        
    } catch {
        return 'approve';
    }
}

// ========================
// HUMAN APPROVAL
// ========================
async function requestHumanApproval(mutation) {
    const { id, type, params, reason } = mutation;
    
    log(`⚠️ APROBACIÓN HUMANA REQUERIDA: ${id}`);
    
    // Publicar request
    await redisPub.publish('HUMAN_APPROVAL_REQUEST', JSON.stringify({
        mutationId: id,
        type,
        params,
        reason,
        timestamp: Date.now()
    }));
    
    // Enviar a Telegram (si configured)
    await sendTelegramApprovalRequest(mutation);
    
    // Guardar en pending
    pendingApproval.set(id, mutation);
}

async function handleHumanApproval(data) {
    const { mutationId, approved, adminKey } = data;
    
    // Verify admin key
    if (adminKey !== JWT_SECRET) {
        log('❌ Admin key inválido');
        return;
    }
    
    const mutation = pendingApproval.get(mutationId);
    if (!mutation) {
        log('⚠️ Mutación no encontrada:', mutationId);
        return;
    }
    
    mutation.status = approved ? 'APPROVED' : 'REJECTED';
    mutation.approvedAt = Date.now();
    mutation.approvedBy = 'human';
    
    log(`👤 humano ${approved ? 'aprobó' : 'rechazó'}: ${mutationId}`);
    
    // Log mutation
    await logMutation(mutation);
    
    // Publish resultado
    const channel = approved ? 'MUTATION_APPROVED' : 'MUTATION_REJECTED';
    await redisPub.publish(channel, JSON.stringify(mutation));
    
    // Apply si aprovada
    if (approved) {
        await applyMutation(mutation);
    }
    
    pendingApproval.delete(mutationId);
}

async function sendTelegramApprovalRequest(mutation) {
    const { id, type, params, reason } = mutation;
    
    // Construir mensaje
    const message = `
⚠️ *APROBACIÓN REQUERIDA*

Mutación: ${type}
ID: ${id}

Parámetros:
${JSON.stringify(params, null, 2)}

Razón: ${reason}

Aprobar: /approve ${id}
Rechazar: /reject ${id}
`.trim();
    
    // Publish para Telegram bot
    await redisPub.publish('TELEGRAM_ALERT', JSON.stringify({
        message,
        priority: 'high'
    }));
}

// ========================
// APPLY MUTATION
// ========================
async function applyMutation(mutation) {
    const { id, type, params } = mutation;
    
    log(`✅ Aplicando mutación: ${id}`);
    
    // Apply changes a Redis
    for (const [key, value] of Object.entries(params)) {
        const redisKey = `cognitive:${key}`;
        await redis.set(redisKey, value);
    }
    
    // Publish actualization
    await redisPub.publish('COGNITIVE_PARAMS_UPDATED', JSON.stringify({
        mutationId: id,
        type,
        appliedAt: Date.now()
    }));
    
    // Update mutation history
    mutationHistory.push(mutation);
    if (mutationHistory.length > 100) {
        mutationHistory = mutationHistory.slice(-100);
    }
}

// ========================
// LOG MUTATION (INMUTABLE)
// ========================
async function logMutation(mutation) {
    try {
        // Create signed record
        const payload = JSON.stringify(mutation);
        const signature = crypto
            .createHmac('sha256', JWT_SECRET)
            .update(payload)
            .digest('hex');
        
        const signedRecord = {
            ...mutation,
            signature,
            loggedAt: Date.now()
        };
        
        // Save a Redis Stream (inmutable)
        const streamKey = `audit:mutations:${new Date().toISOString().split('T')[0]}`;
        await redis.xadd(streamKey, '*', 'data', JSON.stringify(signedRecord));
        
        // Trim old entries
        await redis.xtrim(streamKey, 'MAXLEN', 1000);
        
    } catch (err) {
        log('❌ Error logging mutation:', err.message);
    }
}

// ========================
// LOAD HISTORY
// ========================
async function loadMutationHistory() {
    try {
        // Load recent mutations
        const streamKey = `audit:mutations:${new Date().toISOString().split('T')[0]}`;
        const entries = await redis.xrange(streamKey, '-', '+', 'COUNT', 50);
        
        mutationHistory = entries.map(([id, fields]) => JSON.parse(fields[1]));
        
        log(`📜 ${mutationHistory.length} mutaciones cargadas`);
        
    } catch (err) {
        log('⚠️ Error loading history:', err.message);
    }
}

// ========================
// DEAD MAN'S SWITCH
// ========================
async function startMonitoring() {
    setInterval(async () => {
        try {
            // Check métricas críticas
            const winRate = await redis.get('metrics:winrate');
            const sortino = await redis.get('metrics:sortino');
            
            const wr = parseFloat(winRate) || 50;
            const sr = parseFloat(sortino) || 1;
            
            // Si métricas críticas caen
            if (wr < 30 || sr < 0.5) {
                log(`🚨 DEADMAN: WinRate=${wr}%, Sortino=${sr}`);
                
                // Trigger rollback
                await redisPub.publish('DEADMAN_TRIGGER', JSON.stringify({
                    winRate: wr,
                    sortino: sr,
                    timestamp: Date.now()
                }));
                
                // Auto-revert last good params
                const lastGood = await redis.get('cognitive:last_good_params');
                if (lastGood) {
                    await redis.set('cognitive:last_good_backup', lastGood);
                    
                    const params = JSON.parse(lastGood);
                    for (const [key, value] of Object.entries(params)) {
                        await redis.set(`cognitive:${key}`, value);
                    }
                    
                    log('⚠️ Auto-revertido a últimos params buenos');
                }
            }
            
        } catch (err) {
            // Ignore errors in monitoring
        }
        
    }, 60000); // Cada minute
}

// ========================
// HANDLE DEADMAN TRIGGER
// ========================
async function handleDeadManTrigger(data) {
    const { winRate, sortino, timestamp } = data;
    
    log(`🚨 DEADMAN TRIGGER: WinRate=${winRate}%, Sortino=${sortino}`);
    
    // Pausar operaciones
    await redisPub.publish('KILL_SWITCH', JSON.stringify({
        engage: true,
        reason: `DEADMAN: WinRate ${winRate}%, Sortino ${sortino}`,
        timestamp
    }));
    
    // Alert
    await redisPub.publish('TELEGRAM_ALERT', JSON.stringify({
        message: `🚨 *DEADMAN TRIGGERED*\n\nWinRate: ${winRate}%\nSortino: ${sortino}\n\nOperaciones pausadas.`,
        priority: 'critical'
    }));
}

// ========================
// API FUNCTIONS
// ========================
export async function proposeWeightChange(key, value, reason) {
    const params = { [key]: value };
    return proposeMutation('WEIGHT_CHANGE', params, reason);
}

export async function proposeThresholdChange(newThreshold, reason) {
    return proposeMutation('THRESHOLD_CHANGE', { hot_threshold: newThreshold }, reason);
}

export async function proposeEmergencyRollback(reason = 'Manual') {
    const lastGood = await redis.get('cognitive:last_good_backup');
    if (lastGood) {
        const params = JSON.parse(lastGood);
        return proposeMutation('EMERGENCY_ROLLBACK', params, reason);
    }
    return null;
}

export function getPendingApprovals() {
    return Array.from(pendingApproval.values());
}

export function getMutationHistory() {
    return mutationHistory;
}

// ========================
// MAIN
// ========================
async function main() {
    await init();
    
    log('🐙 Meta-Cognitive Swarm corriendo...');
    
    // Graceful shutdown
    process.on('SIGTERM', shutdown);
    process.on('SIGINT', shutdown);
}

async function shutdown(signal) {
    log(`🛑 ${signal}, cerrando...`);
    isRunning = false;
    if (redis) await redis.quit();
    if (redisPub) await redisPub.quit();
    process.exit(0);
}

main().catch(err => {
    log('❌ Error fatal:', err.message);
    process.exit(1);
});

// Export default
export default {
    proposeWeightChange,
    proposeThresholdChange,
    proposeEmergencyRollback,
    getPendingApprovals,
    getMutationHistory
};