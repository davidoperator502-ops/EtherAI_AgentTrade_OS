/**
 * WALLET RADAR - BYBIT WALLET BALANCE SCANNER
 * ============================================
 * Propósito: Escanear todas las sub-billeteras de Bybit (Funding, Spot, Swap)
 *            para encontrar dónde están los fondos del usuario.
 */

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env.local') });
const ccxt = require('ccxt');

async function walletRadar() {
  console.log('[WALLET-RADAR] 🔦 INICIANDO ESCANEO DE BILLETERAS BYBIT');
  console.log('[WALLET-RADAR] Timestamp:', new Date().toISOString());
  console.log('');

  const apiKey = process.env.BYBIT_API_KEY;
  const secret = process.env.BYBIT_API_SECRET;

  if (!apiKey || !secret) {
    console.error('[WALLET-RADAR] ❌ CRÍTICO: Faltan credenciales BYBIT');
    process.exit(1);
  }

  const exchange = new ccxt.bybit({
    apiKey: apiKey,
    secret: secret,
    enableRateLimit: true,
    options: { defaultType: 'linear', recvWindow: 10000 }
  });

  console.log('[WALLET-RADAR] 🔑 API Key:', apiKey.slice(0, 10) + '...');
  console.log('');

  const wallets = [
    { name: 'FUNDING', type: 'funding', emoji: '💰' },
    { name: 'SPOT', type: 'spot', emoji: '📈' },
    { name: 'SWAP/DERIVATIVES', type: 'swap', emoji: '⚔️' }
  ];

  for (const wallet of wallets) {
    console.log(`${wallet.emoji} Escaneando: ${wallet.name}...`);
    try {
      const balance = await exchange.fetchBalance({ type: wallet.type });
      
      const usdtTotal = balance.USDT ? balance.USDT.total : 0;
      const usdtFree = balance.USDT ? balance.USDT.free : 0;
      const usdtUsed = balance.USDT ? balance.USDT.used : 0;
      
      console.log(`   ├── Total: $${usdtTotal}`);
      console.log(`   ├── Libre: $${usdtFree}`);
      console.log(`   └── Bloqueado: $${usdtUsed}`);
      
      if (usdtTotal > 0) {
        console.log(`   🎯 ¡FONDOS ENCONTRADOS AQUÍ!`);
      }
      
    } catch (error) {
      console.log(`   ❌ Error al leer ${wallet.name}: ${error.message}`);
    }
    console.log('');
  }

  console.log('[WALLET-RADAR] ✅ ESCANEO COMPLETADO');
  console.log('');
  console.log('[WALLET-RADAR] 📋 RESUMEN:');
  console.log('   Si hay fondos en FUNDING o SPOT, debes transferirlos a DERIVATIVES/SWAP.');
  console.log('   Usa la app de Bybit: Transferir → De [Origen] → A [Derivados/UTA]');
}

walletRadar();
