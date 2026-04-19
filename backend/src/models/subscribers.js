import fs from 'fs';
import path from 'path';

const DB_PATH = path.join(process.cwd(), 'data', 'subscribers.json');

function ensureDbExists() {
    const dir = path.dirname(DB_PATH);
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
    if (!fs.existsSync(DB_PATH)) {
        fs.writeFileSync(DB_PATH, JSON.stringify({ subscribers: [] }, null, 2));
    }
}

function readSubscribers() {
    ensureDbExists();
    try {
        const data = fs.readFileSync(DB_PATH, 'utf-8');
        return JSON.parse(data);
    } catch (error) {
        return { subscribers: [] };
    }
}

function writeSubscribers(data) {
    ensureDbExists();
    fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
}

export const SUBSCRIPTION_TIERS = {
    SENTINEL: 'sentinel',
    PRO: 'pro',
    LIFETIME: 'lifetime'
};

export const PLAN_FEATURES = {
    [SUBSCRIPTION_TIERS.SENTINEL]: {
        name: 'SENTINEL',
        price: 29,
        features: ['chop_shield', 'sitrep_2x']
    },
    [SUBSCRIPTION_TIERS.PRO]: {
        name: 'PRO',
        price: 49,
        features: ['chop_shield', 'sitrep_sparklines', 'precog_crash', 'quantum_sleep']
    },
    [SUBSCRIPTION_TIERS.LIFETIME]: {
        name: 'LIFETIME FOUNDER',
        price: 490,
        features: ['all_pro', 'lifetime']
    }
};

export function getAllSubscribers() {
    const data = readSubscribers();
    return data.subscribers || [];
}

export function getActiveSubscribers() {
    const data = readSubscribers();
    const now = Date.now();
    return (data.subscribers || []).filter(sub => 
        sub.status === 'active' && 
        (sub.expiresAt === null || sub.expiresAt > now)
    );
}

export function getSubscribersByPlan(plan) {
    const active = getActiveSubscribers();
    return active.filter(sub => sub.plan === plan);
}

export function addSubscriber(subscriber) {
    const data = readSubscribers();
    const newSubscriber = {
        id: `sub_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        email: subscriber.email,
        name: subscriber.name || 'Subscriber',
        plan: subscriber.plan || SUBSCRIPTION_TIERS.SENTINEL,
        status: 'active',
        createdAt: Date.now(),
        expiresAt: subscriber.plan === SUBSCRIPTION_TIERS.LIFETIME 
            ? null 
            : Date.now() + (30 * 24 * 60 * 60 * 1000),
        lastSitrepSent: null,
        sitrepCount: 0,
        preferences: {
            chopShield: true,
            sitrep: true,
            precogCrash: true,
            quantumSleep: true,
            sitrepTimes: ['09:00', '21:00']
        }
    };
    
    data.subscribers.push(newSubscriber);
    writeSubscribers(data);
    
    console.log(`📧 [SUBSCRIBER DB] Nuevo suscriptor: ${newSubscriber.email} (${newSubscriber.plan})`);
    return newSubscriber;
}

export function updateSubscriber(email, updates) {
    const data = readSubscribers();
    const index = data.subscribers.findIndex(s => s.email === email);
    
    if (index !== -1) {
        data.subscribers[index] = { ...data.subscribers[index], ...updates };
        writeSubscribers(data);
        return data.subscribers[index];
    }
    return null;
}

export function removeSubscriber(email) {
    const data = readSubscribers();
    const initialLength = data.subscribers.length;
    data.subscribers = data.subscribers.filter(s => s.email !== email);
    
    if (data.subscribers.length < initialLength) {
        writeSubscribers(data);
        return true;
    }
    return false;
}

export function hasFeatureAccess(subscriber, feature) {
    const plan = PLAN_FEATURES[subscriber.plan];
    if (!plan) return false;
    return plan.features.includes(feature) || plan.features.includes('all_pro') || plan.features.includes('lifetime');
}

export function isInQuantumSleepHours() {
    const now = new Date();
    const hour = now.getHours();
    return hour >= 0 && hour < 6;
}

export function shouldSendSitrep(subscriber) {
    if (!subscriber.preferences?.sitrep) return false;
    
    if (subscriber.preferences?.quantumSleep && isInQuantumSleepHours()) {
        const hour = new Date().getHours();
        if (hour === 23 || hour === 6) return true;
        return false;
    }
    
    return true;
}
