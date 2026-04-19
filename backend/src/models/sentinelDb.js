import fs from 'fs';
import path from 'path';

const DB_PATH = path.join(process.cwd(), 'data', 'sentinel_users.json');

export const PLANS = {
    DEMO: 'demo',
    SENTINEL: 'sentinel',
    PRO: 'pro',
    LIFETIME: 'lifetime'
};

export const PLAN_PRICES = {
    [PLANS.SENTINEL]: 29,
    [PLANS.PRO]: 49,
    [PLANS.LIFETIME]: 490
};

export const PLAN_FEATURES = {
    [PLANS.DEMO]: ['chop_shield', 'sitrep_1x'],
    [PLANS.SENTINEL]: ['chop_shield', 'sitrep_2x', 'push_notifications', 'basic_dashboard'],
    [PLANS.PRO]: ['chop_shield', 'sitrep_sparklines', 'precog_crash', 'quantum_sleep', 'telegram_alerts', 'advanced_dashboard'],
    [PLANS.LIFETIME]: ['all_pro', 'lifetime_updates', 'founder_status', 'vip_support', 'webinars']
};

export const SUBSCRIPTION_STATUS = {
    ACTIVE: 'active',
    EXPIRED: 'expired',
    CANCELLED: 'cancelled',
    PAUSED: 'paused'
};

function ensureDbExists() {
    const dir = path.dirname(DB_PATH);
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
    if (!fs.existsSync(DB_PATH)) {
        fs.writeFileSync(DB_PATH, JSON.stringify({ users: [], paymentEvents: [] }, null, 2));
    }
}

function readDb() {
    ensureDbExists();
    try {
        const data = fs.readFileSync(DB_PATH, 'utf-8');
        return JSON.parse(data);
    } catch (error) {
        return { users: [], paymentEvents: [] };
    }
}

function writeDb(data) {
    ensureDbExists();
    fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
}

export async function initDatabase() {
    ensureDbExists();
    console.log('🛡️ [SENTINEL DB] Base de datos JSON inicializada');
    return true;
}

export async function createUser(userData) {
    const db = readDb();
    const now = Date.now();
    
    const existing = db.users.find(u => u.email === userData.email);
    if (existing) {
        return getUserByEmail(userData.email);
    }
    
    const newUser = {
        id: `user_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        email: userData.email,
        name: userData.name || null,
        telegram_id: userData.telegramId || null,
        plan: userData.plan || PLANS.DEMO,
        status: userData.status || SUBSCRIPTION_STATUS.ACTIVE,
        expires_at: userData.expiresAt || (now + 24 * 60 * 60 * 1000),
        created_at: now,
        updated_at: now,
        last_payment_at: null,
        payment_method: null,
        total_paid: 0,
        sitrep_count: 0,
        preferences: {}
    };
    
    db.users.push(newUser);
    writeDb(db);
    
    console.log(`👤 [SENTINEL DB] Usuario creado: ${newUser.email}`);
    return newUser;
}

export async function getUserByEmail(email) {
    const db = readDb();
    return db.users.find(u => u.email === email) || null;
}

export async function getUserById(id) {
    const db = readDb();
    return db.users.find(u => u.id === id) || null;
}

export async function updateUser(email, updates) {
    const db = readDb();
    const now = Date.now();
    
    const index = db.users.findIndex(u => u.email === email);
    if (index === -1) return null;
    
    const allowedFields = ['name', 'telegram_id', 'plan', 'status', 'expires_at', 'last_payment_at', 'payment_method', 'total_paid', 'sitrep_count', 'preferences'];
    
    for (const key of allowedFields) {
        if (updates[key] !== undefined) {
            db.users[index][key] = updates[key];
        }
    }
    
    db.users[index].updated_at = now;
    writeDb(db);
    
    return db.users[index];
}

export async function getActiveSubscribers() {
    const db = readDb();
    const now = Date.now();
    
    return db.users.filter(u => 
        u.status === SUBSCRIPTION_STATUS.ACTIVE && 
        (u.expires_at === null || u.expires_at > now)
    );
}

export async function getSubscribersByPlan(plan) {
    const db = readDb();
    const now = Date.now();
    
    return db.users.filter(u => 
        u.plan === plan && 
        u.status === SUBSCRIPTION_STATUS.ACTIVE && 
        (u.expires_at === null || u.expires_at > now)
    );
}

export async function getAllUsers(filters = {}) {
    const db = readDb();
    let users = [...db.users];
    
    if (filters.status) {
        users = users.filter(u => u.status === filters.status);
    }
    if (filters.plan) {
        users = users.filter(u => u.plan === filters.plan);
    }
    if (filters.search) {
        const search = filters.search.toLowerCase();
        users = users.filter(u => 
            u.email.toLowerCase().includes(search) || 
            (u.name && u.name.toLowerCase().includes(search))
        );
    }
    
    return users.sort((a, b) => b.created_at - a.created_at);
}

export async function cleanupExpiredUsers() {
    const db = readDb();
    const now = Date.now();
    let changed = 0;
    
    db.users.forEach(user => {
        if (user.status === SUBSCRIPTION_STATUS.ACTIVE && 
            user.expires_at && 
            user.expires_at < now) {
            user.status = SUBSCRIPTION_STATUS.EXPIRED;
            changed++;
        }
    });
    
    if (changed > 0) {
        writeDb(db);
    }
    
    console.log(`🧹 [SENTINEL DB] ${changed} usuarios marcados como expirados`);
    return changed;
}

export async function recordPaymentEvent(eventData) {
    const db = readDb();
    
    const existing = db.paymentEvents.find(e => e.event_id === eventData.eventId);
    if (existing) return true;
    
    const newEvent = {
        id: `evt_${Date.now()}`,
        user_email: eventData.email,
        event_id: eventData.eventId,
        event_type: eventData.eventType,
        amount: eventData.amount,
        currency: eventData.currency || 'USD',
        status: eventData.status,
        payment_method: eventData.paymentMethod,
        created_at: Date.now(),
        raw_data: eventData.rawData || {}
    };
    
    db.paymentEvents.push(newEvent);
    writeDb(db);
    
    return true;
}

export async function processPayment(paymentData) {
    const { email, eventId, eventType, amount, currency, status, paymentMethod, plan: requestedPlan, rawData } = paymentData;
    
    await recordPaymentEvent({
        email,
        eventId,
        eventType,
        amount,
        currency,
        status,
        paymentMethod,
        rawData
    });
    
    if (status !== 'completed' && status !== 'succeeded') {
        console.log(`💳 [SENTINEL] Payment ${eventId} no completado: ${status}`);
        return null;
    }
    
    let user = await getUserByEmail(email);
    
    if (!user) {
        console.log(`👤 [SENTINEL] Creando nuevo usuario: ${email}`);
        user = await createUser({ email, plan: PLANS.DEMO });
    }
    
    const planMap = {
        'sentinel_monthly': PLANS.SENTINEL,
        'pro_monthly': PLANS.PRO,
        'lifetime': PLANS.LIFETIME,
        'sentinel': PLANS.SENTINEL,
        'pro': PLANS.PRO
    };
    
    const plan = planMap[requestedPlan] || requestedPlan || determinePlanFromAmount(amount);
    
    let newExpiresAt = user.expires_at;
    if (plan === PLANS.LIFETIME) {
        newExpiresAt = null;
    } else {
        const days = plan === PLANS.LIFETIME ? 365 * 100 : 30;
        newExpiresAt = Date.now() + (days * 24 * 60 * 60 * 1000);
    }
    
    const updates = {
        plan,
        status: SUBSCRIPTION_STATUS.ACTIVE,
        expires_at: newExpiresAt,
        last_payment_at: Date.now(),
        payment_method: paymentMethod,
        total_paid: (user.total_paid || 0) + (amount || 0)
    };
    
    user = await updateUser(email, updates);
    
    console.log(`✅ [SENTINEL] Usuario ${email} actualizado a plan ${plan}`);
    
    return user;
}

function determinePlanFromAmount(amount) {
    if (amount >= 490) return PLANS.LIFETIME;
    if (amount >= 49) return PLANS.PRO;
    if (amount >= 29) return PLANS.SENTINEL;
    return PLANS.DEMO;
}

export function hasFeatureAccess(user, feature) {
    if (!user || user.status !== SUBSCRIPTION_STATUS.ACTIVE) return false;
    if (user.expires_at && user.expires_at < Date.now()) return false;
    
    const features = PLAN_FEATURES[user.plan] || [];
    return features.includes(feature) || features.includes('all_pro') || features.includes('lifetime_updates');
}

export function shouldReceiveSitrep(user) {
    if (!user || user.status !== SUBSCRIPTION_STATUS.ACTIVE) return false;
    if (user.expires_at && user.expires_at < Date.now()) return false;
    
    return hasFeatureAccess(user, 'sitrep_1x') || hasFeatureAccess(user, 'sitrep_2x') || hasFeatureAccess(user, 'sitrep_sparklines');
}

export function shouldReceivePrecog(user) {
    return hasFeatureAccess(user, 'precog_crash');
}

export function shouldReceiveQuantumSleep(user) {
    return hasFeatureAccess(user, 'quantum_sleep');
}

export async function getUserStats() {
    const db = readDb();
    const now = Date.now();
    const active = db.users.filter(u => u.status === SUBSCRIPTION_STATUS.ACTIVE && (!u.expires_at || u.expires_at > now));
    
    return {
        total: db.users.length,
        active: active.length,
        lifetime: active.filter(u => u.plan === PLANS.LIFETIME).length,
        pro: active.filter(u => u.plan === PLANS.PRO).length,
        sentinel: active.filter(u => u.plan === PLANS.SENTINEL).length,
        demo: db.users.filter(u => u.plan === PLANS.DEMO).length,
        mrr: active.reduce((sum, u) => sum + (u.total_paid || 0), 0)
    };
}

export default {
    initDatabase,
    PLANS,
    SUBSCRIPTION_STATUS,
    PLAN_FEATURES,
    createUser,
    getUserByEmail,
    getUserById,
    updateUser,
    getActiveSubscribers,
    getSubscribersByPlan,
    getAllUsers,
    cleanupExpiredUsers,
    processPayment,
    hasFeatureAccess,
    shouldReceiveSitrep,
    shouldReceivePrecog,
    shouldReceiveQuantumSleep,
    getUserStats
};
