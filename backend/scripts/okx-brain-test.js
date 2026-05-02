
import ccxt from 'ccxt';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env.local') });

async function testOkxBrain() {
    console.log('📡 Testing OKX (BRAIN) Connectivity...');
    
    const exchange = new ccxt.okx({
        apiKey: process.env.OKX_API_KEY,
        secret: process.env.OKX_API_SECRET,
        password: process.env.OKX_PASSWORD,
        enableRateLimit: true
    });

    try {
        const startTime = Date.now();
        const ticker = await exchange.fetchTicker('BTC/USDT');
        const latency = Date.now() - startTime;
        
        console.log(`✅ OKX BRAIN connected. Latency: ${latency}ms`);
        console.log(`📊 BTC/USDT Price: ${ticker.last}`);
        
        // Test if private methods work (checking credentials)
        const balance = await exchange.fetchBalance();
        console.log('✅ OKX Private Access OK (Balance fetched)');
        
    } catch (e) {
        console.error(`❌ OKX BRAIN Test Failed: ${e.message}`);
    }
}

testOkxBrain();
