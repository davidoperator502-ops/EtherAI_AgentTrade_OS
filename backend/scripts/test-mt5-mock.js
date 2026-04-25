/**
 * ETHERAI AGENTTRADE OS V10.0 - MT5 MOCK SIMULATION
 * FASE 2: SIMULACRO INSTITUCIONAL (ISOLATED TEST)
 */
import propFirmEngine from '../src/engine/propFirmEngine.js';

async function runSim() {
    console.log('╔══════════════════════════════════════════════════════════════════════╗');
    console.log('║             ETHERAI AGENTTRADE OS v10.0 - SIMULACIÓN MT5             ║');
    console.log('╚══════════════════════════════════════════════════════════════════════╝');

    // Datos de la señal simulada
    const signal = {
        symbol: 'BTCUSDT',
        direction: 'buy',
        qty: 0.05,
        price: 77000,
        tp: 79000,
        sl: 75000
    };

    console.log(`[TEST] 📡 Recibiendo señal: ${signal.symbol} ${signal.direction.toUpperCase()} | Qty: ${signal.qty} | Price: ${signal.price}`);

    try {
        // Ejecutar simulación (caerá en mockExecute porque no hay credenciales)
        const result = await propFirmEngine.executeOrder(
            signal.symbol,
            signal.direction,
            signal.qty,
            signal.price,
            'MARKET',
            signal.sl,
            signal.tp
        );

        console.log('\n[TEST] 📊 RESULTADO DEL PUENTE INSTITUCIONAL:');
        console.log(`   - Símbolo Traducido: ${result.symbol}`);
        console.log(`   - Lotes Calculados: ${result.amount}`);
        console.log(`   - Ticket ID: ${result.id}`);
        console.log(`   - Status: ${result.status}`);
        
        console.log('\n✅ SIMULACIÓN COMPLETADA SIN ERRORES.');
    } catch (error) {
        console.error('\n❌ ERROR EN LA SIMULACIÓN:', error.message);
    }
}

runSim();
