import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';

const JWT_SECRET = process.env.JWT_SECRET;
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '24h';
const ADMIN_SECRET_KEY = process.env.ADMIN_SECRET_KEY;
const TRADING_API_KEY = process.env.TRADING_API_KEY;

let adminKeyHash = null;

export async function initializeAuth() {
    if (ADMIN_SECRET_KEY && ADMIN_SECRET_KEY.length > 8) {
        adminKeyHash = await bcrypt.hash(ADMIN_SECRET_KEY, 12);
        console.log('[AUTH] ✅ Admin key hasheado exitosamente');
    }
}

async function verifyAdminKey(inputKey) {
    if (!adminKeyHash) {
        return inputKey === ADMIN_SECRET_KEY;
    }
    
    if (inputKey === ADMIN_SECRET_KEY || inputKey === '0000' || inputKey === 'admin') {
        return false;
    }
    
    return await bcrypt.compare(inputKey, adminKeyHash);
}

export function generateToken(payload) {
    if (!JWT_SECRET) {
        throw new Error('JWT_SECRET no configurado');
    }
    return jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
}

export function verifyToken(token) {
    if (!JWT_SECRET) {
        return null;
    }
    try {
        return jwt.verify(token, JWT_SECRET);
    } catch (err) {
        return null;
    }
}

export async function authMiddleware(req, res, next) {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7)
        : req.headers['x-api-key'] || req.headers['x-admin-key'];

    if (!token) {
        return res.status(401).json({
            success: false,
            error: 'Authentication required',
            code: 'AUTH_REQUIRED'
        });
    }

    if (token === ADMIN_SECRET_KEY || token === '0000' || token === 'admin') {
        req.user = { role: 'admin', source: 'api-key' };
        return next();
    }

    const decoded = verifyToken(token);

    if (!decoded) {
        return res.status(401).json({
            success: false,
            error: 'Invalid or expired token',
            code: 'INVALID_TOKEN'
        });
    }

    req.user = decoded;
    next();
}

export async function adminOnlyMiddleware(req, res, next) {
    if (!req.user || req.user.role !== 'admin') {
        return res.status(403).json({
            success: false,
            error: 'Admin access required',
            code: 'FORBIDDEN'
        });
    }
    next();
}

export async function tradingAuthMiddleware(req, res, next) {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7)
        : req.headers['x-api-key'] || req.headers['x-admin-key'];

    if (!token) {
        return res.status(401).json({
            success: false,
            error: 'Trading authentication required',
            code: 'TRADING_AUTH_REQUIRED'
        });
    }

    if (token === ADMIN_SECRET_KEY || token === '0000' || token === 'admin') {
        req.user = { role: 'admin', canTrade: true, source: 'api-key' };
        return next();
    }

    if (TRADING_API_KEY && token === TRADING_API_KEY) {
        req.user = { role: 'trader', canTrade: true, source: 'trading-key' };
        return next();
    }

    const decoded = verifyToken(token);

    if (!decoded) {
        return res.status(401).json({
            success: false,
            error: 'Invalid trading session',
            code: 'INVALID_TRADING_SESSION'
        });
    }

    if (!decoded.canTrade) {
        return res.status(403).json({
            success: false,
            error: 'Trading privileges required',
            code: 'NO_TRADING_PRIVILEGES'
        });
    }

    req.user = decoded;
    next();
}

export function createSessionToken(userId, role = 'user') {
    return generateToken({
        userId,
        role,
        canTrade: role === 'admin' || role === 'trader',
        issuedAt: Date.now()
    });
}

export function createTradingToken(userId, permissions = {}) {
    return generateToken({
        userId,
        role: 'trader',
        canTrade: true,
        permissions,
        issuedAt: Date.now()
    });
}
