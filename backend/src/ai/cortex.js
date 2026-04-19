// ============================================
// CORTEX SINTÉTICO - MODO LOCAL ONLY
// AI Externo eliminado por usuario
// ============================================

global.latestAISitrep = 'SITREP TÁCTICO: Inicializando córtex sintético local...';
global.cortexStatus = {
    local: true,
    external: false,
    lastUpdate: null,
    errors: []
};

function initCortex() {
    console.log('🧠 [CORTEX] Modo LOCAL ONLY - Sin IA externa');
    global.cortexStatus.local = true;
    global.cortexStatus.external = false;
}

async function generateIntelligenceSitrep(historyData, portfolioData) {
    try {
        const timestamp = new Date().toISOString();
        const portfolioSummary = portfolioData ? 
            `Balance: $${portfolioData.balance || 0} USD | Posiciones: ${portfolioData.positions?.length || 0}` :
            'Sin datos de portafolio';

        const recentData = historyData?.slice(-5) || [];
        const symbols = recentData.map(d => d.symbol).join(', ') || 'sin datos';
        
        const patterns = recentData.map(d => {
            if (d.rsi > 70) return `${d.symbol}: SOBRECOMPRA`;
            if (d.rsi < 30) return `${d.symbol}: SOBREVENTA`;
            if (d.volume > d.avgVolume * 2) return `${d.symbol}: VOLUMEN ANÓMALO`;
            return `${d.symbol}: CONSOLIDACIÓN`;
        }).join(' | ') || 'sin patrones';

        const finalSitrep = `SITREP: Mercado en ${recentData.length > 0 ? 'vigilancia activa' : 'modo espera'} | ${patterns}`;

        global.latestAISitrep = finalSitrep;
        global.cortexStatus.lastUpdate = timestamp;
        
        console.log('🧠 [CORTEX] Inteligencia actualizada (local):', finalSitrep);
        return global.latestAISitrep;

    } catch (err) {
        console.error('❌ [CORTEX] Error crítico en generateIntelligenceSitrep:', err.message);
        global.cortexStatus.errors.push(`Critical: ${err.message}`);
        return 'SITREP: Modo LOCAL activo';
    }
}

function getCortexStatus() {
    return {
        ...global.cortexStatus,
        currentSitrep: global.latestAISitrep,
        uptime: global.cortexStatus.lastUpdate ? 
            `${Math.floor((Date.now() - new Date(global.cortexStatus.lastUpdate).getTime()) / 60000)} min` :
            'Sin actualizar'
    };
}

export { initCortex, generateIntelligenceSitrep, getCortexStatus };