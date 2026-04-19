import fs from 'fs/promises';
import path from 'path';
import { existsSync } from 'fs';

class WALEntry {
    constructor(operation, data, entity = 'default') {
        this.id = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
        this.operation = operation;
        this.data = data;
        this.entity = entity;
        this.timestamp = Date.now();
        this.committed = false;
    }

    toString() {
        return JSON.stringify({
            id: this.id,
            operation: this.operation,
            data: this.data,
            entity: this.entity,
            timestamp: this.timestamp,
            committed: this.committed
        });
    }

    static fromString(str) {
        try {
            return JSON.parse(str);
        } catch {
            return null;
        }
    }
}

class WAL {
    constructor(options = {}) {
        this.logDir = options.logDir || './logs';
        this.stateDir = options.stateDir || './data';
        this.flushInterval = options.flushInterval || 2000;
        this.maxLogSize = options.maxLogSize || 10 * 1024 * 1024;
        this.compressionEnabled = options.compressionEnabled || false;
        
        this.pendingOps = [];
        this.flushTimer = null;
        this.stateSnapshot = null;
        this.isFlushing = false;
        this.walFile = null;
        this.logSequence = 0;
    }

    async initialize() {
        try {
            await fs.mkdir(this.logDir, { recursive: true });
            await fs.mkdir(this.stateDir, { recursive: true });
            
            this.walFile = path.join(this.logDir, `wal-${Date.now()}.log`);
            
            console.log(`[WAL] ✅ Inicializado en ${this.logDir}`);
            this.startFlushTimer();
            
            return true;
        } catch (err) {
            console.error(`[WAL] ❌ Error inicializando:`, err.message);
            return false;
        }
    }

    startFlushTimer() {
        if (this.flushTimer) {
            clearInterval(this.flushTimer);
        }
        
        this.flushTimer = setInterval(() => {
            this.flush().catch(err => {
                console.error(`[WAL] Flush error:`, err.message);
            });
        }, this.flushInterval);
    }

    stopFlushTimer() {
        if (this.flushTimer) {
            clearInterval(this.flushTimer);
            this.flushTimer = null;
        }
    }

    async log(operation, data, entity = 'shadowState') {
        const entry = new WALEntry(operation, data, entity);
        this.pendingOps.push(entry);

        try {
            const logLine = entry.toString() + '\n';
            await fs.appendFile(this.walFile, logLine, 'utf8');
            
            if (this.stateSnapshot && this.stateSnapshot[entity]) {
                await this.applyOperation(this.stateSnapshot[entity], entry);
            }
            
            return entry.id;
        } catch (err) {
            console.error(`[WAL] Error escribiendo log:`, err.message);
            throw err;
        }
    }

    async applyOperation(state, entry) {
        switch (entry.operation) {
            case 'SET':
                if (entry.data.path) {
                    const keys = entry.data.path.split('.');
                    let obj = state;
                    for (let i = 0; i < keys.length - 1; i++) {
                        if (obj[keys[i]] === undefined) {
                            obj[keys[i]] = {};
                        }
                        obj = obj[keys[i]];
                    }
                    obj[keys[keys.length - 1]] = entry.data.value;
                }
                break;
                
            case 'PUSH':
                if (Array.isArray(state[entry.data.arrayKey])) {
                    state[entry.data.arrayKey].push(entry.data.value);
                }
                break;
                
            case 'POP':
                if (Array.isArray(state[entry.data.arrayKey])) {
                    state[entry.data.arrayKey].pop();
                }
                break;
                
            case 'SPLICE':
                if (Array.isArray(state[entry.data.arrayKey])) {
                    state[entry.data.arrayKey].splice(entry.data.index, entry.data.count);
                }
                break;
                
            case 'INCREMENT':
                if (entry.data.path) {
                    const keys = entry.data.path.split('.');
                    let obj = state;
                    for (let i = 0; i < keys.length - 1; i++) {
                        obj = obj[keys[i]];
                    }
                    const lastKey = keys[keys.length - 1];
                    obj[lastKey] = (obj[lastKey] || 0) + entry.data.value;
                }
                break;
                
            case 'DELETE':
                if (entry.data.path) {
                    const keys = entry.data.path.split('.');
                    let obj = state;
                    for (let i = 0; i < keys.length - 1; i++) {
                        obj = obj[keys[i]];
                    }
                    delete obj[keys[keys.length - 1]];
                }
                break;
        }
    }

    async flush() {
        if (this.isFlushing || this.pendingOps.length === 0) {
            return;
        }

        this.isFlushing = true;

        try {
            const opsToFlush = [...this.pendingOps];
            this.pendingOps = [];
            
            const groups = this.groupByEntity(opsToFlush);
            
            for (const [entity, ops] of groups) {
                const stateFile = path.join(this.stateDir, `${entity}.json`);
                
                let state = {};
                if (existsSync(stateFile)) {
                    try {
                        const content = await fs.readFile(stateFile, 'utf8');
                        state = JSON.parse(content);
                    } catch {
                        state = {};
                    }
                }
                
                for (const op of ops) {
                    await this.applyOperation(state, op);
                }
                
                const tempFile = `${stateFile}.tmp.${Date.now()}`;
                await fs.writeFile(tempFile, JSON.stringify(state, null, 2), 'utf8');
                await fs.rename(tempFile, stateFile);
                
                if (this.stateSnapshot) {
                    this.stateSnapshot[entity] = state;
                }
            }
            
            const committedLine = `COMMIT:${Date.now()}\n`;
            await fs.appendFile(this.walFile, committedLine, 'utf8');
            
            this.logSequence++;
            
        } catch (err) {
            console.error(`[WAL] ❌ Error en flush:`, err.message);
            this.pendingOps.unshift(...this.pendingOps);
        } finally {
            this.isFlushing = false;
        }
    }

    groupByEntity(ops) {
        const groups = new Map();
        for (const op of ops) {
            if (!groups.has(op.entity)) {
                groups.set(op.entity, []);
            }
            groups.get(op.entity).push(op);
        }
        return groups;
    }

    async recover(entity = 'shadowState') {
        try {
            const stateFile = path.join(this.stateDir, `${entity}.json`);
            const logFiles = await fs.readdir(this.logDir);
            const walFiles = logFiles
                .filter(f => f.startsWith('wal-') && f.endsWith('.log'))
                .sort();
            
            let lastCommitTime = 0;
            const pendingOps = [];
            
            for (const walFile of walFiles) {
                const content = await fs.readFile(path.join(this.logDir, walFile), 'utf8');
                const lines = content.trim().split('\n');
                
                for (const line of lines) {
                    if (line.startsWith('COMMIT:')) {
                        const commitTime = parseInt(line.split(':')[1]);
                        if (commitTime > lastCommitTime) {
                            lastCommitTime = commitTime;
                        }
                        pendingOps.length = 0;
                    } else if (line.startsWith('{')) {
                        const entry = WALEntry.fromString(line);
                        if (entry && entry.entity === entity) {
                            pendingOps.push(entry);
                        }
                    }
                }
            }
            
            let state = {};
            if (existsSync(stateFile)) {
                try {
                    const content = await fs.readFile(stateFile, 'utf8');
                    state = JSON.parse(content);
                } catch {
                    state = {};
                }
            }
            
            for (const op of pendingOps) {
                await this.applyOperation(state, op);
            }
            
            console.log(`[WAL] ✅ Recuperados ${pendingOps.length} operaciones para ${entity}`);
            return state;
            
        } catch (err) {
            console.error(`[WAL] ❌ Error en recovery:`, err.message);
            return null;
        }
    }

    async snapshotState(entity, state) {
        this.stateSnapshot = this.stateSnapshot || {};
        this.stateSnapshot[entity] = state;
    }

    getStats() {
        return {
            pendingOps: this.pendingOps.length,
            isFlushing: this.isFlushing,
            flushTimerActive: !!this.flushTimer,
            logSequence: this.logSequence,
            walFile: this.walFile,
            isInitialized: !!this.walFile
        };
    }

    async shutdown() {
        this.stopFlushTimer();
        await this.flush();
        console.log(`[WAL] 🔒 shutdown completado`);
    }
}

export const wal = new WAL({
    logDir: './logs/wal',
    stateDir: './data',
    flushInterval: 2000
});

export function createWAL(options = {}) {
    return new WAL(options);
}
