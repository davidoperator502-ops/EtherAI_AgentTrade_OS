console.log('Starting HUD...');
const Redis = require('ioredis');
const redis = new Redis({host: '127.0.0.1', port: 6379, lazyConnect: true});

redis.on('error', e => console.log('Redis error:', e.message));
redis.on('connect', () => console.log('Redis connected'));

const green = (s) => '\x1B[32m' + s + '\x1B[0m';
const red = (s) => '\x1B[31m' + s + '\x1B[0m';
const cyan = (s) => '\x1B[36m' + s + '\x1B[0m';
const yellow = (s) => '\x1B[33m' + s + '\x1B[0m';
const magenta = (s) => '\x1B[35m' + s + '\x1B[0m';
const gray = (s) => '\x1B[90m' + s + '\x1B[0m';

async function render() {
    try {
        if (!redis.status || redis.status === 'wait') {
            await redis.connect();
        }
        
        const ts = new Date().toISOString().replace('T', ' ').split('.')[0];
        const stairLock = await redis.get('berserker:stairlock:core') || '100';
        const mode = await redis.get('mode:current') || 'PAPER';
        const vaultPnL = await redis.get('vault:daily_pnl') || '0';
        const bActive = await redis.get('berserker:active') || 'false';
        const wins = await redis.get('etherai:global_stats:wins') || '0';
        const losses = await redis.get('etherai:global_stats:losses') || '0';
        
        const winRate = (wins + losses) > 0 ? Math.round(100 * wins / (wins + losses)) + '%' : '0%';
        const bMode = bActive === 'true';
        
        console.clear();
        console.log(cyan('================================================================'));;
        console.log(cyan('  ETHERAI QUANTUM OS | V9.0 GOD-MODE HUD | ' + ts + ' | ' + mode));
        console.log(cyan('================================================================'));;

        console.log(yellow('\n[TI] TITANIUM & BERSERKER (CAPITAL SHIELD)'));
        console.log(' +----------------+----------------+----------------+----------------+--------+');
        console.log(' | BERSERKER: ' + (bMode ? red('ON ') : green('OFF')) + '  | CORE: $' + stairLock.padEnd(10) + ' | D.PNL: ' + vaultPnL.padEnd(10) + ' | MODE: ' + mode.padEnd(8) + ' | WIN: ' + winRate + ' |');
        console.log(' +----------------+----------------+----------------+----------------+--------+');

        console.log(magenta('\n[FO] FORESIGHT RADAR (TOP VOLATILITY)'));
        console.log(' +----------+------------+----------+--------+');
        console.log(' | ACTIVO    | ATR %      | PRECIO  | ESTADO |');
        console.log(' +----------+------------+----------+--------+');
        
        const topKeys = await redis.zrevrange('atr:ranked', 0, 4);
        for (let i = 0; i < topKeys.length; i++) {
            const sym = topKeys[i];
            const atr = await redis.get('atr_pct:' + sym) || '0';
            const price = await redis.get('current_price:' + sym) || '0';
            const status = parseFloat(atr) > 1.0 ? 'ALTO' : (parseFloat(atr) > 0.5 ? 'MED' : 'BAJ');
            console.log(' | ' + sym.padEnd(8) + ' | ' + atr.padEnd(10) + ' | ' + price.substring(0,8).padEnd(8) + ' | ' + status + ' |');
        }
        console.log(' +----------+------------+----------+--------+');

        console.log(cyan('\n[SN] ACTIVE SNIPER (OPEN TRADES)'));
        const openTrades = await redis.lrange('executor:open_trades_list', 0, 4);
        if (openTrades.length === 0) {
            console.log('  > ' + gray('Escaneando liquidez...'));
        } else {
            openTrades.forEach(t => {
                const trade = JSON.parse(t);
                console.log('  > ' + trade.symbol + ' | ' + trade.signal + ' | Entry: ' + trade.entry);
            });
        }

        console.log(gray('\n================================================================'));;
        console.log(gray('  Engine: simple-hud.cjs | StairLock: $' + stairLock + ' | Anti-Stop: ACTIVE | ==='));
        
    } catch(e) {
        console.log('Error:', e.message);
    }
}

setInterval(render, 3000);
render();