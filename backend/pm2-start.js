import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const envPath = path.resolve(__dirname, '.env.local');

console.log('[BOOTSTRAP] Loading environment from:', envPath);

const envContent = fs.readFileSync(envPath, 'utf8');
envContent.split('\n').forEach(line => {
  const match = line.match(/^([^=]+)=(.*)$/);
  if (match) {
    const key = match[1].trim();
    const value = match[2].trim();
    if (key && value) {
      process.env[key] = value;
    }
  }
});

console.log('[BOOTSTRAP] JWT_SECRET loaded:', process.env.JWT_SECRET ? 'YES' : 'NO');

await import('./server.js');