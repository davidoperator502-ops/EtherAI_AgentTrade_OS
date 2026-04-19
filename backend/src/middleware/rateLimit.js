import rateLimit from 'express-rate-limit';

export const tradingLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 100,
    message: {
        success: false,
        error: 'Rate limit exceeded for trading operations',
        code: 'RATE_LIMIT_TRADING',
        retryAfter: '60 seconds'
    },
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => {
        return req.headers['x-forwarded-for'] ||
               req.headers['x-real-ip'] ||
               req.connection?.remoteAddress ||
               'unknown';
    }
});

export const strictTradingLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 20,
    message: {
        success: false,
        error: 'Strict rate limit exceeded for market orders',
        code: 'RATE_LIMIT_STRICT',
        retryAfter: '60 seconds'
    },
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => {
        return req.headers['x-forwarded-for'] ||
               req.headers['x-real-ip'] ||
               req.connection?.remoteAddress ||
               'unknown';
    }
});

export const generalLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 300,
    message: {
        success: false,
        error: 'Too many requests',
        code: 'RATE_LIMIT_GENERAL',
        retryAfter: '60 seconds'
    },
    standardHeaders: true,
    legacyHeaders: false
});

export const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: {
        success: false,
        error: 'Too many authentication attempts',
        code: 'RATE_LIMIT_AUTH',
        retryAfter: '900 seconds'
    },
    standardHeaders: true,
    legacyHeaders: false
});

export const shadowTradeLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 50,
    message: {
        success: false,
        error: 'Shadow trading rate limit exceeded',
        code: 'RATE_LIMIT_SHADOW',
        retryAfter: '60 seconds'
    },
    standardHeaders: true,
    legacyHeaders: false
});

export function createCustomLimiter(windowMs, max, keyPrefix = 'custom') {
    return rateLimit({
        windowMs,
        max,
        message: {
            success: false,
            error: 'Rate limit exceeded',
            code: `RATE_LIMIT_${keyPrefix.toUpperCase()}`,
            retryAfter: `${Math.ceil(windowMs / 1000)} seconds`
        },
        standardHeaders: true,
        legacyHeaders: false,
        keyGenerator: (req) => {
            return `${keyPrefix}:${req.headers['x-forwarded-for'] ||
                   req.headers['x-real-ip'] ||
                   req.connection?.remoteAddress ||
                   'unknown'}`;
        }
    });
}
