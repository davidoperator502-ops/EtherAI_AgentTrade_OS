import { z } from 'zod';

const SUPPORTED_SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'ADAUSDT', 'XRPUSDT', 'BTC/USDT', 'ETH/USDT', 'SOL/USDT', 'BNB/USDT', 'ADA/USDT', 'XRP/USDT'];

export const tradeSideSchema = z.enum(['buy', 'sell']);
export const tradeTypeSchema = z.enum(['LONG', 'SHORT']);

export const shadowCloseSchema = z.object({
    tradeId: z.string().min(1, 'tradeId is required')
});

export const paperExecuteSchema = z.object({
    symbol: z.string()
        .min(2, 'Symbol must be at least 2 characters')
        .refine(val => SUPPORTED_SYMBOLS.some(s => s.toUpperCase() === val.toUpperCase().replace('/', '')), {
            message: `Symbol must be one of: ${SUPPORTED_SYMBOLS.join(', ')}`
        }),
    side: tradeSideSchema,
    size: z.number()
        .positive('Size must be positive')
        .max(100, 'Size too large, max 100'),
    strategy: z.string().optional().default('market')
}).strict();

export const forceMarketSchema = z.object({
    symbol: z.string()
        .min(2)
        .default('BTCUSDT'),
    side: tradeSideSchema,
    size: z.number()
        .positive()
        .min(0.0001, 'Minimum size is 0.0001')
        .max(10, 'Maximum size is 10')
        .default(0.005)
}).strict();

export const strategyApplySchema = z.object({
    strategy: z.object({
        emaShort: z.number().int().min(5).max(200),
        emaLong: z.number().int().min(20).max(300),
        rsiBuyThreshold: z.number().min(10).max(45),
        rsiSellThreshold: z.number().min(55).max(90),
        slPercent: z.number().min(0.002).max(0.05),
        tpPercent: z.number().min(0.005).max(0.10),
        tradeSize: z.number().positive().max(1)
    })
});

export const priceAlertSchema = z.object({
    symbol: z.string().toUpperCase(),
    targetPrice: z.number().positive(),
    direction: z.enum(['above', 'below'])
});

export const optimizeRequestSchema = z.object({
    symbol: z.string().default('BTC/USDT'),
    days: z.number().int().min(1).max(365).default(30),
    initialBalance: z.number().positive().default(10000)
});

export const backtestRequestSchema = z.object({
    symbol: z.string().default('BTC/USDT'),
    days: z.number().int().min(1).max(365).default(30),
    initialBalance: z.number().positive().default(10000),
    riskPercent: z.number().min(0.1).max(10).default(2)
});

export const batchTrancheSchema = z.object({
    name: z.string().min(1),
    type: z.enum(['HEDGE', 'TREND', 'SWING', 'SCALP']),
    amount: z.number().positive(),
    target: z.number().positive()
});

export const batchExecuteSchema = z.object({
    tranches: z.array(batchTrancheSchema).min(1).max(20),
    asset: z.string().default('BTC/USDT')
});

export function createValidationMiddleware(schema, source = 'body') {
    return (req, res, next) => {
        try {
            const dataToValidate = source === 'body' ? req.body : source === 'query' ? req.query : req.params;
            const result = schema.safeParse(dataToValidate);
            
            if (!result.success) {
                const errors = result.error.errors.map(err => ({
                    field: err.path.join('.'),
                    message: err.message
                }));
                
                return res.status(400).json({
                    success: false,
                    error: 'Validation failed',
                    code: 'VALIDATION_ERROR',
                    details: errors
                });
            }
            
            if (source === 'body') {
                req.body = result.data;
            } else if (source === 'query') {
                req.query = result.data;
            }
            
            next();
        } catch (err) {
            console.error('[VALIDATION ERROR]:', err.message);
            return res.status(500).json({
                success: false,
                error: 'Internal validation error',
                code: 'VALIDATION_INTERNAL_ERROR'
            });
        }
    };
}

export function validateShadowClose() {
    return createValidationMiddleware(shadowCloseSchema, 'body');
}

export function validatePaperExecute() {
    return createValidationMiddleware(paperExecuteSchema, 'body');
}

export function validateForceMarket() {
    return createValidationMiddleware(forceMarketSchema, 'body');
}

export function validateStrategyApply() {
    return createValidationMiddleware(strategyApplySchema, 'body');
}

export function validatePriceAlert() {
    return createValidationMiddleware(priceAlertSchema, 'body');
}

export function validateOptimizeRequest() {
    return createValidationMiddleware(optimizeRequestSchema, 'body');
}

export function validateBacktestRequest() {
    return createValidationMiddleware(backtestRequestSchema, 'body');
}

export function validateBatchExecute() {
    return createValidationMiddleware(batchExecuteSchema, 'body');
}

export const validationSchemas = {
    shadowClose: shadowCloseSchema,
    paperExecute: paperExecuteSchema,
    forceMarket: forceMarketSchema,
    strategyApply: strategyApplySchema,
    priceAlert: priceAlertSchema,
    optimize: optimizeRequestSchema,
    backtest: backtestRequestSchema,
    batchExecute: batchExecuteSchema
};
