const fs = require('fs');
const path = require('path');

class AuditLogger {
    constructor() {
        this.logPath = path.join(__dirname, '..', 'data', 'audit-logs.json');
        this.maxLogs = 5000;
        this.initFile();
    }

    initFile() {
        const dir = path.dirname(this.logPath);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        if (!fs.existsSync(this.logPath)) fs.writeFileSync(this.logPath, JSON.stringify([]));
    }

    logDecision(level, decision, pair, amount, price, reason, broadcastCallback) {
        const timestamp = new Date().toISOString();
        const tsTime = new Date().toLocaleTimeString('es-CO', { hour12: false });
        
        let icon = '⚪ [SKIP]';
        if (decision === 'BUY') icon = '🟢 [BUY] ';
        else if (decision === 'SELL') icon = '🔴 [SELL]';
        else if (level === 'error') icon = '⛔ [ERR] ';
        else if (level === 'warn') icon = '⚠️ [WRN] ';

        const text = `${icon} [${tsTime}] ${pair} | Vol: ${amount} @ $${price} | Motivo: ${reason}`;
        const logEntry = { timestamp, level, decision, pair, text };

        try {
            const history = JSON.parse(fs.readFileSync(this.logPath, 'utf8'));
            history.push(logEntry);
            if (history.length > this.maxLogs) history.shift();
            fs.writeFileSync(this.logPath, JSON.stringify(history));
        } catch (e) {
            console.error("Error crítico guardando auditoría:", e);
        }

        if (broadcastCallback) {
            broadcastCallback({ type: 'audit_log', data: logEntry });
        }
    }

    getHistory() {
        try {
            return JSON.parse(fs.readFileSync(this.logPath, 'utf8'));
        } catch (e) { 
            console.warn('[AUDIT] No se pudo leer historial:', e.message);
            return []; 
        }
    }
}

module.exports = new AuditLogger();
