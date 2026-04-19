import {
    getAllSubscribers,
    getActiveSubscribers,
    getSubscribersByPlan,
    addSubscriber,
    updateSubscriber,
    removeSubscriber,
    hasFeatureAccess,
    shouldSendSitrep,
    isInQuantumSleepHours,
    SUBSCRIPTION_TIERS,
    PLAN_FEATURES
} from '../models/subscribers.js';

export function getSubscribers(req, res) {
    try {
        const { status, plan } = req.query;
        
        let subscribers;
        if (status === 'active') {
            subscribers = getActiveSubscribers();
        } else if (plan) {
            subscribers = getSubscribersByPlan(plan);
        } else {
            subscribers = getAllSubscribers();
        }
        
        res.json({
            success: true,
            count: subscribers.length,
            data: subscribers
        });
    } catch (error) {
        console.error('❌ [SUBSCRIBER CONTROLLER] Error:', error.message);
        res.status(500).json({ success: false, error: error.message });
    }
}

export function createSubscriber(req, res) {
    try {
        const { email, name, plan } = req.body;
        
        if (!email) {
            return res.status(400).json({ success: false, error: 'Email requerido' });
        }
        
        const existing = getAllSubscribers().find(s => s.email === email);
        if (existing) {
            return res.status(409).json({ success: false, error: 'Email ya registrado' });
        }
        
        const subscriber = addSubscriber({ email, name, plan });
        
        res.json({
            success: true,
            message: 'Suscripción creada',
            data: subscriber
        });
    } catch (error) {
        console.error('❌ [SUBSCRIBER CONTROLLER] Error:', error.message);
        res.status(500).json({ success: false, error: error.message });
    }
}

export function updateSubscriberHandler(req, res) {
    try {
        const { id } = req.params;
        const updates = req.body;
        
        const subscribers = getAllSubscribers();
        const subscriber = subscribers.find(s => s.id === id || s.email === id);
        
        if (!subscriber) {
            return res.status(404).json({ success: false, error: 'Suscriptor no encontrado' });
        }
        
        const updated = updateSubscriber(subscriber.email, updates);
        
        res.json({
            success: true,
            message: 'Suscriptor actualizado',
            data: updated
        });
    } catch (error) {
        console.error('❌ [SUBSCRIBER CONTROLLER] Error:', error.message);
        res.status(500).json({ success: false, error: error.message });
    }
}

export function deleteSubscriber(req, res) {
    try {
        const { id } = req.params;
        
        const subscribers = getAllSubscribers();
        const subscriber = subscribers.find(s => s.id === id || s.email === id);
        
        if (!subscriber) {
            return res.status(404).json({ success: false, error: 'Suscriptor no encontrado' });
        }
        
        removeSubscriber(subscriber.email);
        
        res.json({
            success: true,
            message: 'Suscriptor eliminado'
        });
    } catch (error) {
        console.error('❌ [SUBSCRIBER CONTROLLER] Error:', error.message);
        res.status(500).json({ success: false, error: error.message });
    }
}

export function getPlans(req, res) {
    res.json({
        success: true,
        plans: PLAN_FEATURES
    });
}

export {
    getActiveSubscribers,
    hasFeatureAccess,
    shouldSendSitrep,
    isInQuantumSleepHours,
    SUBSCRIPTION_TIERS
};
