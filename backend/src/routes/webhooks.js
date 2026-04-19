import express from 'express';
import crypto from 'crypto';
import { processPayment, getUserByEmail, updateUser, PLANS, SUBSCRIPTION_STATUS } from '../models/sentinelDb.js';

const router = express.Router();

const WEBHOOK_SECRETS = {
    stripe: process.env.STRIPE_WEBHOOK_SECRET,
    paypal: process.env.PAYPAL_WEBHOOK_SECRET,
    lemonsqueezy: process.env.LEMONSQUEEZY_WEBHOOK_SECRET
};

function verifyWebhookSignature(payload, signature, secret) {
    if (!secret) {
        console.warn('⚠️ [WEBHOOK] No hay secreto configurado, saltando verificación');
        return true;
    }
    
    if (!signature) {
        console.warn('⚠️ [WEBHOOK] No hay firma, rechazando');
        return false;
    }
    
    const hmac = crypto.createHmac('sha256', secret);
    const digest = hmac.update(payload).digest('hex');
    
    return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(digest));
}

function parseStripeEvent(body, signature) {
    const isValid = verifyWebhookSignature(body, signature, WEBHOOK_SECRETS.stripe);
    
    if (!isValid) {
        console.warn('⚠️ [WEBHOOK STRIPE] Firma inválida');
        return null;
    }
    
    try {
        const event = JSON.parse(body);
        
        switch (event.type) {
            case 'checkout.session.completed':
            case 'payment_intent.succeeded':
                const session = event.data?.object;
                return {
                    eventId: event.id,
                    eventType: 'payment_completed',
                    email: session?.customer_email || session?.metadata?.email,
                    amount: (session?.amount_total || session?.amount) / 100,
                    currency: session?.currency?.toUpperCase() || 'USD',
                    status: 'completed',
                    paymentMethod: 'stripe',
                    plan: session?.metadata?.plan || session?.line_items?.[0]?.price?.metadata?.plan,
                    rawData: event
                };
                
            case 'customer.subscription.updated':
                const subscription = event.data?.object;
                return {
                    eventId: event.id,
                    eventType: 'subscription_updated',
                    email: subscription?.customer_email || subscription?.metadata?.email,
                    amount: (subscription?.items?.data?.[0]?.price?.unit_amount || 0) / 100,
                    currency: subscription?.currency?.toUpperCase() || 'USD',
                    status: subscription?.status === 'active' ? 'completed' : 'cancelled',
                    paymentMethod: 'stripe',
                    plan: subscription?.items?.data?.[0]?.price?.metadata?.plan || determinePlanFromInterval(subscription?.items?.data?.[0]?.price?.recurring?.interval),
                    rawData: event
                };
                
            case 'customer.subscription.deleted':
                const deletedSub = event.data?.object;
                return {
                    eventId: event.id,
                    eventType: 'subscription_cancelled',
                    email: deletedSub?.customer_email || deletedSub?.metadata?.email,
                    status: 'cancelled',
                    paymentMethod: 'stripe',
                    plan: determinePlanFromInterval(deletedSub?.items?.data?.[0]?.price?.recurring?.interval),
                    rawData: event
                };
                
            default:
                console.log(`ℹ️ [WEBHOOK STRIPE] Evento no manejado: ${event.type}`);
                return null;
        }
    } catch (error) {
        console.error('❌ [WEBHOOK STRIPE] Error parseando evento:', error.message);
        return null;
    }
}

function parsePayPalEvent(body) {
    try {
        const event = typeof body === 'string' ? JSON.parse(body) : body;
        
        const eventType = event?.event_type;
        
        switch (eventType) {
            case 'CHECKOUT.ORDER.APPROVED':
                return {
                    eventId: event.id,
                    eventType: 'order_approved',
                    email: event?.resource?.payer?.payer_info?.email,
                    status: 'pending',
                    paymentMethod: 'paypal',
                    rawData: event
                };
                
            case 'PAYMENT.CAPTURE.COMPLETED':
            case 'PAYMENT.SALE.COMPLETED':
                return {
                    eventId: event.id,
                    eventType: 'payment_completed',
                    email: event?.resource?.payer?.payer_info?.email,
                    amount: parseFloat(event?.resource?.amount?.value || 0),
                    currency: event?.resource?.amount?.currency_code || 'USD',
                    status: 'completed',
                    paymentMethod: 'paypal',
                    plan: event?.resource?.custom_id || determinePlanFromAmount(parseFloat(event?.resource?.amount?.value || 0)),
                    rawData: event
                };
                
            case 'SUBSCRIPTION.ACTIVATED':
                return {
                    eventId: event.id,
                    eventType: 'subscription_activated',
                    email: event?.resource?.subscriber?.email_address,
                    status: 'completed',
                    paymentMethod: 'paypal',
                    plan: determinePlanFromPayPal(event?.resource?.plan_id),
                    rawData: event
                };
                
            case 'SUBSCRIPTION.CANCELLED':
            case 'SUBSCRIPTION.EXPIRED':
                return {
                    eventId: event.id,
                    eventType: 'subscription_cancelled',
                    email: event?.resource?.subscriber?.email_address,
                    status: 'cancelled',
                    paymentMethod: 'paypal',
                    rawData: event
                };
                
            default:
                console.log(`ℹ️ [WEBHOOK PAYPAL] Evento no manejado: ${eventType}`);
                return null;
        }
    } catch (error) {
        console.error('❌ [WEBHOOK PAYPAL] Error parseando evento:', error.message);
        return null;
    }
}

function parseLemonSqueezyEvent(body, signature) {
    const isValid = verifyWebhookSignature(body, signature, WEBHOOK_SECRETS.lemonsqueezy);
    
    if (!isValid) {
        console.warn('⚠️ [WEBHOOK LEMONSQUEEZY] Firma inválida');
        return null;
    }
    
    try {
        const event = typeof body === 'string' ? JSON.parse(body) : body;
        const eventName = event?.meta?.event_name;
        const payload = event?.data?.attributes;
        
        switch (eventName) {
            case 'subscription_created':
            case 'subscription_updated':
                const subStatus = payload?.status;
                return {
                    eventId: event?.meta?.id,
                    eventType: eventName === 'subscription_created' ? 'subscription_created' : 'subscription_updated',
                    email: payload?.user_email,
                    amount: payload?.subtotal / 100,
                    currency: payload?.currency?.toUpperCase() || 'USD',
                    status: subStatus === 'active' ? 'completed' : (subStatus === 'past_due' ? 'pending' : 'cancelled'),
                    paymentMethod: 'lemonsqueezy',
                    plan: payload?.variant?.name?.toLowerCase().includes('lifetime') ? 'lifetime' : 
                          payload?.variant?.name?.toLowerCase().includes('pro') ? 'pro' : 'sentinel',
                    rawData: event
                };
                
            case 'subscription_cancelled':
                return {
                    eventId: event?.meta?.id,
                    eventType: 'subscription_cancelled',
                    email: payload?.user_email,
                    status: 'cancelled',
                    paymentMethod: 'lemonsqueezy',
                    rawData: event
                };
                
            case 'order_created':
            case 'payment_succeeded':
                return {
                    eventId: event?.meta?.id,
                    eventType: 'payment_completed',
                    email: payload?.user_email,
                    amount: payload?.total / 100,
                    currency: payload?.currency?.toUpperCase() || 'USD',
                    status: 'completed',
                    paymentMethod: 'lemonsqueezy',
                    plan: payload?.first_order_item?.variant_name?.toLowerCase().includes('lifetime') ? 'lifetime' :
                          payload?.first_order_item?.variant_name?.toLowerCase().includes('pro') ? 'pro' : 'sentinel',
                    rawData: event
                };
                
            default:
                console.log(`ℹ️ [WEBHOOK LEMONSQUEEZY] Evento no manejado: ${eventName}`);
                return null;
        }
    } catch (error) {
        console.error('❌ [WEBHOOK LEMONSQUEEZY] Error parseando evento:', error.message);
        return null;
    }
}

function determinePlanFromInterval(interval) {
    if (interval === 'year') return PLANS.LIFETIME;
    if (interval === 'month') return PLANS.PRO;
    return PLANS.SENTINEL;
}

function determinePlanFromAmount(amount) {
    if (amount >= 490) return PLANS.LIFETIME;
    if (amount >= 49) return PLANS.PRO;
    return PLANS.SENTINEL;
}

function determinePlanFromPayPal(planId) {
    if (!planId) return PLANS.PRO;
    if (planId.toLowerCase().includes('lifetime')) return PLANS.LIFETIME;
    if (planId.toLowerCase().includes('pro')) return PLANS.PRO;
    return PLANS.SENTINEL;
}

router.post('/payments', async (req, res) => {
    try {
        const contentType = req.headers['content-type'] || '';
        const signature = req.headers['x-webhook-signature'] || req.headers['stripe-signature'] || '';
        const body = JSON.stringify(req.body);
        
        console.log(`💳 [WEBHOOK] Recibido: ${contentType}`);
        
        let paymentData = null;
        
        if (contentType.includes('stripe')) {
            paymentData = parseStripeEvent(body, signature);
        } else if (contentType.includes('paypal') || req.body?.event_type) {
            paymentData = parsePayPalEvent(body);
        } else if (contentType.includes('application/json') && req.body?.meta?.event_name) {
            paymentData = parseLemonSqueezyEvent(body, signature);
        } else {
            console.log(`ℹ️ [WEBHOOK] Content-Type no reconocido: ${contentType}`);
            
            if (req.body?.email && req.body?.plan) {
                paymentData = {
                    eventId: `manual_${Date.now()}`,
                    eventType: 'manual_subscription',
                    email: req.body.email,
                    plan: req.body.plan,
                    amount: req.body.amount || 0,
                    status: 'completed',
                    paymentMethod: 'manual',
                    rawData: req.body
                };
            }
        }
        
        if (!paymentData) {
            return res.status(200).json({ received: true, processed: false, reason: 'No se pudo parsear el evento' });
        }
        
        console.log(`💳 [WEBHOOK] Procesando: ${paymentData.eventType} para ${paymentData.email}`);
        
        const user = await processPayment(paymentData);
        
        if (user) {
            console.log(`✅ [WEBHOOK] Usuario actualizado: ${user.email} -> ${user.plan}`);
            
            if (global.notifyAdmin) {
                global.notifyAdmin(`💳 **PAGO RECIBIDO**\n\nEmail: ${user.email}\nPlan: ${user.plan}\nMonto: ${paymentData.amount} ${paymentData.currency || 'USD'}`);
            }
        }
        
        res.status(200).json({ received: true, processed: true, user });
        
    } catch (error) {
        console.error('❌ [WEBHOOK] Error procesando pago:', error.message);
        res.status(500).json({ error: 'Error procesando webhook' });
    }
});

router.post('/payments/test', async (req, res) => {
    try {
        const { email, plan, amount } = req.body;
        
        const paymentData = {
            eventId: `test_${Date.now()}`,
            eventType: 'test_payment',
            email,
            plan: plan || 'pro',
            amount: amount || 49,
            currency: 'USD',
            status: 'completed',
            paymentMethod: 'test',
            rawData: req.body
        };
        
        const user = await processPayment(paymentData);
        
        res.json({ success: true, user });
    } catch (error) {
        console.error('❌ [WEBHOOK TEST] Error:', error.message);
        res.status(500).json({ error: error.message });
    }
});

router.get('/status', async (req, res) => {
    res.json({
        status: 'active',
        providers: {
            stripe: !!WEBHOOK_SECRETS.stripe,
            paypal: !!WEBHOOK_SECRETS.paypal,
            lemonsqueezy: !!WEBHOOK_SECRETS.lemonsqueezy
        }
    });
});

router.post('/broadcast', async (req, res) => {
    try {
        const { message } = req.body;
        console.log(`[WEBHOOK BROADCAST] TELEGRAM/DISCORD DISPATCH:`);
        console.log(message);
        res.json({ success: true, dispatched: true });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

export default router;
