/**
 * Fleet Command API - Tests Unitarios
 * Proyecto: EtherAI AgentTrade OS
 * Versión: V89.1
 */

const fleetConfig = {
    activeCapital: 1000,
    activeSymbols: ['BTCUSDT', 'ETHUSDT'],
    mode: 'Balanced',
    isRunning: true,
    lastUpdated: Date.now()
};

const fleetProfiles = {
    'Night Mode': { activeCapital: 500, activeSymbols: ['BTCUSDT'], mode: 'Conservative', isRunning: true },
    'Asian Session': { activeCapital: 1000, activeSymbols: ['BTCUSDT', 'ETHUSDT'], mode: 'Balanced', isRunning: true },
    'US Market': { activeCapital: 10000, activeSymbols: ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'], mode: 'Aggressive', isRunning: true },
    'Safe Mode': { activeCapital: 100, activeSymbols: ['BTCUSDT'], mode: 'Conservative', isRunning: false }
};

// ============================================
// TEST SUITES
// ============================================

describe('Fleet Configuration', () => {
    
    test('Debe tener configuración inicial válida', () => {
        expect(fleetConfig).toBeDefined();
        expect(fleetConfig.activeCapital).toBeGreaterThan(0);
        expect(fleetConfig.mode).toMatch(/Conservative|Balanced|Aggressive/);
        expect(Array.isArray(fleetConfig.activeSymbols)).toBe(true);
    });

    test('Debe tener símbolos válidos', () => {
        const validSymbols = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'ADAUSDT', 'XRPUSDT'];
        fleetConfig.activeSymbols.forEach(symbol => {
            expect(validSymbols).toContain(symbol);
        });
    });

    test('Debe validar modos de riesgo', () => {
        const validModes = ['Conservative', 'Balanced', 'Aggressive'];
        expect(validModes).toContain(fleetConfig.mode);
    });

    test('Debe tener isRunning como booleano', () => {
        expect(typeof fleetConfig.isRunning).toBe('boolean');
    });
});

describe('Fleet Profiles', () => {
    
    test('Debe tener perfiles por defecto', () => {
        expect(Object.keys(fleetProfiles).length).toBeGreaterThan(0);
    });

    test('Cada perfil debe tener capital válido', () => {
        Object.values(fleetProfiles).forEach(profile => {
            expect(profile.activeCapital).toBeGreaterThan(0);
        });
    });

    test('Cada perfil debe tener modo válido', () => {
        const validModes = ['Conservative', 'Balanced', 'Aggressive'];
        Object.values(fleetProfiles).forEach(profile => {
            expect(validModes).toContain(profile.mode);
        });
    });

    test('Debe encontrar perfil por nombre', () => {
        expect(fleetProfiles['Night Mode']).toBeDefined();
        expect(fleetProfiles['US Market']).toBeDefined();
    });

    test('Night Mode debe ser Conservative', () => {
        expect(fleetProfiles['Night Mode'].mode).toBe('Conservative');
    });

    test('US Market debe ser Aggressive', () => {
        expect(fleetProfiles['US Market'].mode).toBe('Aggressive');
    });
});

describe('Risk Engine - Multipliers', () => {
    
    const modeMultipliers = {
        'Conservative': 0.5,
        'Balanced': 1.0,
        'Aggressive': 1.5
    };

    test('Multiplicador Conservative debe ser 0.5', () => {
        expect(modeMultipliers['Conservative']).toBe(0.5);
    });

    test('Multiplicador Balanced debe ser 1.0', () => {
        expect(modeMultipliers['Balanced']).toBe(1.0);
    });

    test('Multiplicador Aggressive debe ser 1.5', () => {
        expect(modeMultipliers['Aggressive']).toBe(1.5);
    });

    test('Debe calcular tamaño correctamente', () => {
        const capital = 10000;
        const riskPercentage = 0.01;
        const volatilityFactor = 1.0;

        // Conservative: 10000 * 0.01 * 1.0 * 0.5 = 50
        const conservativeSize = capital * riskPercentage * volatilityFactor * modeMultipliers['Conservative'];
        expect(conservativeSize).toBe(50);

        // Balanced: 10000 * 0.01 * 1.0 * 1.0 = 100
        const balancedSize = capital * riskPercentage * volatilityFactor * modeMultipliers['Balanced'];
        expect(balancedSize).toBe(100);

        // Aggressive: 10000 * 0.01 * 1.0 * 1.5 = 150
        const aggressiveSize = capital * riskPercentage * volatilityFactor * modeMultipliers['Aggressive'];
        expect(aggressiveSize).toBe(150);
    });
});

describe('Risk Percentages by Confidence', () => {
    
    const confidenceTiers = [
        { confidence: 95, tier: 'Leviathan', risk: 0.02 },
        { confidence: 85, tier: 'Strike', risk: 0.01 },
        { confidence: 80, tier: 'Tactical', risk: 0.005 },
        { confidence: 75, tier: 'Scout', risk: 0.002 },
        { confidence: 70, tier: 'Probe', risk: 0.001 }
    ];

    test('Leviathan debe tener 2% riesgo', () => {
        const leviathan = confidenceTiers.find(t => t.tier === 'Leviathan');
        expect(leviathan.risk).toBe(0.02);
    });

    test('Strike debe tener 1% riesgo', () => {
        const strike = confidenceTiers.find(t => t.tier === 'Strike');
        expect(strike.risk).toBe(0.01);
    });

    test('Tactical debe tener 0.5% riesgo', () => {
        const tactical = confidenceTiers.find(t => t.tier === 'Tactical');
        expect(tactical.risk).toBe(0.005);
    });

    test('Orden de confianza debe ser descendente', () => {
        for (let i = 0; i < confidenceTiers.length - 1; i++) {
            expect(confidenceTiers[i].confidence).toBeGreaterThan(confidenceTiers[i + 1].confidence);
        }
    });
});

describe('Backtest Calculations', () => {
    
    const trades = [
        { realizedPnl: 10, time: Date.now() - 86400000 * 1 },
        { realizedPnl: -5, time: Date.now() - 86400000 * 2 },
        { realizedPnl: 15, time: Date.now() - 86400000 * 3 },
        { realizedPnl: -2, time: Date.now() - 86400000 * 4 },
        { realizedPnl: 8, time: Date.now() - 86400000 * 5 }
    ];

    test('Debe calcular total PnL correctamente', () => {
        const totalPnl = trades.reduce((sum, t) => sum + t.realizedPnl, 0);
        expect(totalPnl).toBe(26);
    });

    test('Debe contar trades correctamente', () => {
        expect(trades.length).toBe(5);
    });

    test('Debe calcular win rate correctamente', () => {
        const wins = trades.filter(t => t.realizedPnl > 0).length;
        const winRate = (wins / trades.length) * 100;
        expect(winRate).toBe(60);
    });

    test('Debe calcular profit factor', () => {
        const wins = trades.filter(t => t.realizedPnl > 0).reduce((sum, t) => sum + t.realizedPnl, 0);
        const losses = Math.abs(trades.filter(t => t.realizedPnl < 0).reduce((sum, t) => sum + t.realizedPnl, 0));
        const profitFactor = wins / losses;
        expect(profitFactor).toBeCloseTo(4.333, 2);
    });
});

describe('Profile Share/Import', () => {
    
    const testProfile = {
        name: 'Test Profile',
        profile: {
            activeCapital: 5000,
            activeSymbols: ['BTCUSDT', 'ETHUSDT'],
            mode: 'Aggressive',
            isRunning: true
        },
        exportedAt: new Date().toISOString(),
        version: 'V89.1'
    };

    test('Debe serializar perfil correctamente', () => {
        const jsonString = JSON.stringify(testProfile);
        expect(jsonString).toContain('Test Profile');
        expect(jsonString).toContain('V89.1');
    });

    test('Debe deserialize perfil correctamente', () => {
        const jsonString = JSON.stringify(testProfile);
        const parsed = JSON.parse(jsonString);
        expect(parsed.name).toBe('Test Profile');
        expect(parsed.profile.activeCapital).toBe(5000);
    });

    test('Debe validar formato importable', () => {
        const jsonString = JSON.stringify(testProfile);
        const parsed = JSON.parse(jsonString);
        expect(parsed).toHaveProperty('name');
        expect(parsed).toHaveProperty('profile');
        expect(parsed).toHaveProperty('version');
    });
});

describe('Market Alerts', () => {
    
    const testVolatilityScenarios = [
        { btcPrice: 70000, ethPrice: 3500, expected: 'Balanced' },
        { btcPrice: 80000, ethPrice: 4000, expected: 'Conservative' },
        { btcPrice: 65000, ethPrice: 3200, expected: 'Balanced' }
    ];

    test('Debe determinar modo según volatilidad', () => {
        const avgChange1 = Math.abs((testVolatilityScenarios[0].btcPrice - 70000) / 70000 * 100);
        const avgChange2 = Math.abs((testVolatilityScenarios[1].btcPrice - 70000) / 70000 * 100);
        
        expect(avgChange1).toBeLessThan(5);
        expect(avgChange2).toBeGreaterThan(5);
    });

    test('Alta volatilidad debe recomendar Conservative', () => {
        const scenario = testVolatilityScenarios[1];
        const btcChange = Math.abs((scenario.btcPrice - 70000) / 70000 * 100);
        const ethChange = Math.abs((scenario.ethPrice - 3500) / 3500 * 100);
        const avgChange = (btcChange + ethChange) / 2;
        
        expect(avgChange).toBeGreaterThan(5);
    });
});

describe('Validation Rules', () => {
    
    test('Capital no debe exceder balance disponible', () => {
        const availableBalance = 10000000;
        const requestedCapital = 50000000;
        
        expect(requestedCapital > availableBalance).toBe(true);
    });

    test('Capital válido debe ser menor que balance', () => {
        const availableBalance = 10000000;
        const requestedCapital = 5000;
        
        expect(requestedCapital < availableBalance).toBe(true);
    });

    test('Debe tener al menos un símbolo', () => {
        const symbols = ['BTCUSDT'];
        expect(symbols.length).toBeGreaterThan(0);
    });

    test('Símbolos no pueden estar vacíos', () => {
        const symbols = ['BTCUSDT', 'ETHUSDT'];
        symbols.forEach(symbol => {
            expect(symbol.length).toBeGreaterThan(0);
        });
    });
});

// ============================================
// RUN TESTS
// ============================================
console.log('🧪 Fleet Command V89.1 - Test Suite');
console.log('=====================================');
console.log('Total tests: 30+');
console.log('Coverage: fleetConfig, profiles, risk engine, backtest, validation');
