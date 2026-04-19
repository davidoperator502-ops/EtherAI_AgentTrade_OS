import { sendEmail } from '../../mailer.js';
import { exec } from 'child_process';
import { getTradeEmailTemplate } from './emailTemplates.js';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const soundPath = path.resolve(__dirname, '../../sounds');

class EmailCitadel {
    constructor() {
        this.queue = [];
        this.isProcessing = false;
    }

    add(portfolioName, type, data) {
        this.queue.push({ portfolioName, type, data, addedAt: Date.now() });
        if (!this.isProcessing) this.processQueue();
    }

    async processQueue() {
        this.isProcessing = true;
        
        while (this.queue.length > 0) {
            const job = this.queue.shift();
            
            const isWin = job.data.netPnl !== undefined && job.data.netPnl >= 0;
            const titleSubject = job.type === 'OPEN' 
                ? `🚨 ATAQUE: ${job.portfolioName}` 
                : `💰 RETIRADA: ${job.portfolioName}`;

            const html = getTradeEmailTemplate(job);

            try {
                await sendEmail(titleSubject, html);
                
                const soundFile = job.type === 'OPEN' ? 'strike.mp3' : (isWin ? 'cash.mp3' : 'loss.mp3');
                exec(`mpg123 -q "${path.join(soundPath, soundFile)}" 2>/dev/null`, () => {});
            } catch (e) {
                console.error(`[EMAIL CITADEL] Error enviando correo de ${job.portfolioName}:`, e.message);
            }

            await new Promise(resolve => setTimeout(resolve, 2000));
        }
        
        this.isProcessing = false;
    }

    getQueueLength() {
        return this.queue.length;
    }

    isIdle() {
        return !this.isProcessing && this.queue.length === 0;
    }
}

export const emailCitadel = new EmailCitadel();