#!/usr/bin/env node
import path from 'path';
import { fileURLToPath } from 'url';
import('dotenv').then(dotenv => {
    const __dirname = path.dirname(fileURLToPath(import.meta.url));
    dotenv.config({ path: path.resolve(__dirname, '../.env.local') });
    dotenv.config();
    
    const API_BASE = process.env.API_BASE || 'http://localhost:3001';
    
    async function checkCortexHealth() {
        console.log('\n🧠 [CORTEX HEALTH CHECK] Verificando servicios...\n');
        
        let allHealthy = true;
        
        // Test 1: /api/ai/daily-briefing
        try {
            const res = await fetch(`${API_BASE}/api/ai/daily-briefing`);
            const data = await res.json();
            
            if (data.success) {
                console.log(`✅ CORTEX AI: ONLINE (Source: ${data.aiSource || 'UNKNOWN'})`);
                console.log(`   - Thesis: ${data.thesisText?.substring(0, 60)}...`);
                console.log(`   - Risk Profile: Kelly ${data.riskProfile?.kellyCriterion}% | Sharpe ${data.riskProfile?.sharpeRatio}`);
            } else {
                console.log(`❌ CORTEX AI: OFFLINE (success: false)`);
                allHealthy = false;
            }
        } catch (error) {
            console.log(`❌ CORTEX AI: OFFLINE (${error.message})`);
            allHealthy = false;
        }
        
        // Test 2: /api/vanguard/radar
        try {
            const res = await fetch(`${API_BASE}/api/vanguard/radar`);
            const data = await res.json();
            
            if (data.success) {
                console.log(`✅ VANGUARD RADAR: ONLINE (${data.activeTargets?.length || 0} targets)`);
            } else {
                console.log(`❌ VANGUARD RADAR: OFFLINE`);
                allHealthy = false;
            }
        } catch (error) {
            console.log(`❌ VANGUARD RADAR: OFFLINE (${error.message})`);
            allHealthy = false;
        }
        
        // Test 3: /api/positions
        try {
            const res = await fetch(`${API_BASE}/api/positions`);
            const data = await res.json();
            
            if (Array.isArray(data)) {
                console.log(`✅ POSITIONS API: ONLINE (${data.length} posiciones)`);
            } else {
                console.log(`⚠️ POSITIONS API:Respuesta inesperada`);
            }
        } catch (error) {
            console.log(`❌ POSITIONS API: OFFLINE (${error.message})`);
            allHealthy = false;
        }
        
        // Test 4: /api/ticker/BTC
        try {
            const res = await fetch(`${API_BASE}/api/ticker/BTC`);
            const data = await res.json();
            
            if (data.price) {
                console.log(`✅ TICKER API: ONLINE (BTC: $${data.price.toLocaleString()})`);
            } else {
                console.log(`❌ TICKER API: OFFLINE`);
                allHealthy = false;
            }
        } catch (error) {
            console.log(`❌ TICKER API: OFFLINE (${error.message})`);
            allHealthy = false;
        }
        
        // Test 5: /api/execute-batch (dry run)
        try {
            const res = await fetch(`${API_BASE}/api/execute-batch`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ tranches: [] })
            });
            const data = await res.json();
            
            if (data.mode) {
                console.log(`✅ PAPER ENGINE: ONLINE (Mode: ${data.mode})`);
            } else {
                console.log(`⚠️ PAPER ENGINE:Respuesta inesperada`);
            }
        } catch (error) {
            console.log(`❌ PAPER ENGINE: OFFLINE (${error.message})`);
            allHealthy = false;
        }
        
        // Summary
        console.log('\n' + '='.repeat(50));
        if (allHealthy) {
            console.log('🎉 ESTADO GENERAL: TODOS LOS SERVICIOS OPERATIVOS');
        } else {
            console.log('⚠️ ESTADO GENERAL: ALGUNOS SERVICIOS PRESENTAN FALLOS');
        }
        console.log('='.repeat(50) + '\n');
        
        process.exit(allHealthy ? 0 : 1);
    }
    
    checkCortexHealth();
});