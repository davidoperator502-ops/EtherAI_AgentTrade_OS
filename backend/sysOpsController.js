import { exec } from 'child_process';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

class SysOpsController {
    execCommand(cmd) {
        return new Promise((resolve, reject) => {
            exec(cmd, { cwd: __dirname }, (error, stdout, stderr) => {
                if (error) {
                    resolve({ success: false, message: stderr || error.message, output: stdout });
                } else {
                    resolve({ success: true, message: 'Comando ejecutado', output: stdout });
                }
            });
        });
    }

    async startBackend() {
        return this.execCommand('sstart');
    }

    async stopBackend() {
        return this.execCommand('sstop');
    }

    async getLogs() {
        return this.execCommand('slogs 2>&1 | head -100');
    }

    async getStatus() {
        return this.execCommand('sudo docker ps --format "table {{.Names}}\\t{{.Status}}\\t{{.Ports}}"');
    }

    async getTailLogs(lines = 50) {
        return this.execCommand(`sudo docker logs --tail ${lines} etherai-server 2>&1 || echo "Contenedor no encontrado"`);
    }

    async getTailscaleIP() {
        return this.execCommand('tailscale ip -4 2>/dev/null || echo "Tailscale no instalado"');
    }

    async getSystemMetrics() {
        return new Promise((resolve) => {
            exec('df -h / | tail -1 && free -h | grep Mem && uptime', (error, stdout) => {
                if (error) {
                    resolve({ success: false, metrics: null, error: error.message });
                } else {
                    resolve({ success: true, metrics: stdout });
                }
            });
        });
    }

    async getDockerContainers() {
        return this.execCommand('sudo docker ps -a --format "{{.Names}}|{{.Status}}|{{.Image}}"');
    }

    async getPortStatus() {
        return this.execCommand('sudo lsof -i :3001 -i :3002 -i :8080 2>/dev/null | grep LISTEN || echo "Puertos libres"');
    }

    async createBackup() {
        return new Promise((resolve, reject) => {
            const dataPath = path.join(__dirname, 'data');
            const backupDir = path.join(__dirname, 'backups');
            const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
            const backupName = `backup_skynet_${timestamp}.tar.gz`;
            
            if (!fs.existsSync(dataPath)) {
                return resolve({ success: false, message: 'No hay carpeta /data para respaldar' });
            }

            if (!fs.existsSync(backupDir)) {
                fs.mkdirSync(backupDir, { recursive: true });
            }

            const backupPath = path.join(backupDir, backupName);
            
            exec(`tar -czf "${backupPath}" ./data`, { cwd: __dirname }, (error) => {
                if (error) return reject(error);
                const stats = fs.statSync(backupPath);
                resolve({ 
                    success: true, 
                    message: `Backup creado exitosamente`, 
                    file: backupName,
                    size: (stats.size / 1024 / 1024).toFixed(2) + ' MB',
                    path: backupPath
                });
            });
        });
    }

    async listBackups() {
        return new Promise((resolve) => {
            const backupDir = path.join(__dirname, 'backups');
            if (!fs.existsSync(backupDir)) {
                return resolve({ success: true, backups: [] });
            }
            const files = fs.readdirSync(backupDir)
                .filter(f => f.endsWith('.tar.gz'))
                .map(f => {
                    const stats = fs.statSync(path.join(backupDir, f));
                    return {
                        name: f,
                        size: (stats.size / 1024 / 1024).toFixed(2) + ' MB',
                        created: stats.birthtime
                    };
                })
                .sort((a, b) => new Date(b.created) - new Date(a.created));
            resolve({ success: true, backups: files });
        });
    }

    async restoreBackup(backupName) {
        return new Promise((resolve, reject) => {
            const backupPath = path.join(__dirname, 'backups', backupName);
            const dataPath = path.join(__dirname, 'data');
            
            if (!fs.existsSync(backupPath)) {
                return resolve({ success: false, message: 'Backup no encontrado' });
            }

            exec(`rm -rf "${dataPath}" && tar -xzf "${backupPath}"`, { cwd: __dirname }, (error) => {
                if (error) return reject(error);
                resolve({ success: true, message: `Backup ${backupName} restaurado exitosamente` });
            });
        });
    }

    getSystemHealth() {
        return {
            uptime: process.uptime(),
            memory: process.memoryUsage(),
            nodeVersion: process.version,
            platform: process.platform,
            pid: process.pid,
            timestamp: new Date().toISOString()
        };
    }
}

export default new SysOpsController();
