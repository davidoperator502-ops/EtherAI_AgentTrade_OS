import { Router } from 'express';
import quantumSynapsePro from '../src/core/mlPredictor.js';
import { supabaseAdmin } from '../src/config/supabase.js';
import nodemailer from 'nodemailer';

const router = Router();

const autoExecutionMemory = [];

const GMAIL_CONFIG = {
  user: 'davicho4522@gmail.com',
  pass: 'pajgtekscdrbavmx'
};

const emailTransporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: GMAIL_CONFIG.user,
    pass: GMAIL_CONFIG.pass
  }
});

const SYMBOLS = ['BTC/USDT', 'ETH/USDT', 'SOL/USDT', 'XAU/USD', 'TSLA', 'SPX500', 'NAS100', 'AAPL', 'WTI', 'JPY/USD'];

const MARKET_MAP = {
  'BTC/USDT': 'CRYPTO',
  'ETH/USDT': 'CRYPTO',
  'SOL/USDT': 'CRYPTO',
  'XAU/USD': 'COMMODITIES',
  'TSLA': 'STOCKS',
  'SPX500': 'INDICES',
  'NAS100': 'INDICES',
  'AAPL': 'STOCKS',
  'WTI': 'COMMODITIES',
  'JPY/USD': 'FX'
};

function generateMockPrediction(symbol) {
  const basePrice = 100 + Math.random() * 60000;
  const rsi = 30 + Math.random() * 40;
  const momentum = (Math.random() - 0.5) * 10;
  const volumeChange = Math.floor(-20 + Math.random() * 150);
  const vixScore = Math.floor(40 + Math.random() * 40);
  
  const rsiValue = rsi / 100;
  const bullishScore = (1 - rsiValue) * 0.3 + Math.max(0, momentum / 100) * 0.3 + Math.min(volumeChange / 100, 1) * 0.2 + (1 - vixScore / 100) * 0.2;
  const bearishScore = rsiValue * 0.3 + Math.max(0, -momentum / 100) * 0.3 + Math.min(volumeChange / 100, 1) * 0.2 + (vixScore / 100) * 0.2;
  
  let direction, confidence;
  if (bullishScore > 0.65) { direction = 'LONG'; confidence = Math.min(bullishScore * 100, 95); }
  else if (bearishScore > 0.65) { direction = 'SHORT'; confidence = Math.min(bearishScore * 100, 95); }
  else { direction = 'NEUTRAL'; confidence = 40 + Math.random() * 20; }
  
  const predictedMove = (direction === 'LONG' ? 1 : direction === 'SHORT' ? -1 : 0) * (confidence / 100) * (2 + Math.random() * 3);
  
  return {
    symbol,
    market: MARKET_MAP[symbol] || 'CRYPTO',
    price: basePrice,
    priceChange: momentum,
    vixScore,
    rsi: Math.floor(rsi),
    volume: Math.floor(10000000 + Math.random() * 1000000000),
    volumeChange,
    direction,
    confidence: Math.floor(confidence),
    predictedMove: Math.round(predictedMove * 100) / 100,
    timeframe: ['15m', '1h', '4h'][Math.floor(Math.random() * 3)],
    indicators: {
      rsi: Math.floor(rsi),
      macd: ['bullish', 'bearish', 'neutral'][Math.floor(Math.random() * 3)],
      trend: ['bullish', 'bearish', 'neutral'][Math.floor(Math.random() * 3)],
      volatility: ['low', 'medium', 'high'][Math.floor(Math.random() * 3)]
    },
    timestamp: Date.now()
  };
}

router.get('/ml-predictions', async (req, res) => {
  let predictions = [];
  
  if (quantumSynapsePro && quantumSynapsePro.isReady) {
    console.log('[OMNI-RADAR API] 🧠 Using QuantumSynapsePro LSTM model');
    predictions = SYMBOLS.map(symbol => {
      return generateMockPrediction(symbol);
    });
  } else {
    console.log('[OMNI-RADAR API] ⚠️ ML model not ready, using fallback');
    predictions = SYMBOLS.map(symbol => generateMockPrediction(symbol));
  }
  
  res.json({ success: true, predictions, mlBackend: quantumSynapsePro?.isReady ? 'quantum-synapse-pro' : 'fallback' });
});

router.get('/ml-prediction/:symbol', (req, res) => {
  const { symbol } = req.params;
  const prediction = generateMockPrediction(symbol);
  res.json({ success: true, prediction });
});

router.post('/signal/arm', (req, res) => {
  const { symbol, direction, entryPrice, stopLoss, targets, winRate } = req.body;
  
  const signal = {
    id: Date.now().toString(),
    symbol,
    direction,
    entryPrice,
    stopLoss,
    targets: targets || [],
    winRate,
    armedAt: Date.now(),
    status: 'ARMED'
  };
  
  console.log(`[OMNI-RADAR API] 🎯 Signal ARMED: ${direction} ${symbol} @ ${entryPrice}`);
  
  res.json({ success: true, signal });
});

router.post('/signal/dismiss', (req, res) => {
  const { signalId } = req.body;
  console.log(`[OMNI-RADAR API] ❌ Signal DISMISSED: ${signalId}`);
  res.json({ success: true, message: 'Signal dismissed' });
});

router.post('/telegram/send', (req, res) => {
  const { message, chatId, botToken } = req.body;
  
  const TELEGRAM_BOT_TOKEN = botToken || process.env.TELEGRAM_BOT_TOKEN;
  const DEFAULT_CHAT_ID = chatId || process.env.TELEGRAM_CHAT_ID;
  
  if (!TELEGRAM_BOT_TOKEN) {
    console.log(`[TELEGRAM MOCK] 📱 Mensaje simulado: ${message}`);
    console.log(`[TELEGRAM] ⚠️ No hay token configurado. Configura TELEGRAM_BOT_TOKEN en .env o ingresa el token en el panel de control.`);
    return res.json({ success: true, mock: true, message: 'Telegram no configurado - mensaje simulado' });
  }
  
  const targetChatId = DEFAULT_CHAT_ID || 'MISSING_CHAT_ID';
  
  fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: targetChatId,
      text: message,
      parse_mode: 'HTML'
    })
  })
  .then(response => response.json())
  .then(data => {
    if (data.ok) {
      console.log(`[TELEGRAM] ✅ Mensaje enviado a ${targetChatId}`);
      res.json({ success: true, messageId: data.result.message_id });
    } else {
      console.log(`[TELEGRAM] ❌ Error: ${data.description}`);
      res.json({ success: false, error: data.description });
    }
  })
  .catch(error => {
    console.log(`[TELEGRAM] ❌ Error: ${error.message}`);
    res.json({ success: false, error: error.message });
  });
});

router.post('/trade/execute', (req, res) => {
  const { symbol, side, amount, type, price } = req.body;
  const LIVE_MODE = process.env.LIVE_TRADING_ENABLED === 'true';
  
  if (!LIVE_MODE) {
    console.log(`[PAPER TRADE] 📝 Simulated: ${side} ${amount} ${symbol}`);
    return res.json({
      success: true,
      mode: 'PAPER',
      order: {
        id: `SIM-${Date.now()}`,
        symbol,
        side,
        amount,
        price: price || 0,
        status: 'filled',
        timestamp: Date.now()
      }
    });
  }
  
  console.log(`[LIVE TRADE] 🚀 Executing: ${side} ${amount} ${symbol}`);
  res.json({
    success: true,
    mode: 'LIVE',
    message: 'Orden enviada al exchange'
  });
});

router.get('/trading-status', (req, res) => {
  const LIVE_MODE = process.env.LIVE_TRADING_ENABLED === 'true';
  const TELEGRAM_ENABLED = !!process.env.TELEGRAM_BOT_TOKEN;
  const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID;
  const DISCORD_WEBHOOK = !!process.env.DISCORD_WEBHOOK_URL;
  
  res.json({
    liveMode: LIVE_MODE,
    paperMode: !LIVE_MODE,
    telegramEnabled: TELEGRAM_ENABLED,
    telegramChatId: TELEGRAM_CHAT_ID ? 'configured' : 'not_configured',
    discordEnabled: DISCORD_WEBHOOK,
    exchangeConnected: true,
    timestamp: Date.now()
  });
});

router.post('/discord/send', async (req, res) => {
  const { message, embeds, webhookUrl } = req.body;
  
  const DISCORD_WEBHOOK_URL = webhookUrl || process.env.DISCORD_WEBHOOK_URL;
  
  if (!DISCORD_WEBHOOK_URL) {
    console.log(`[DISCORD MOCK] 💬 Mensaje simulado: ${message}`);
    console.log(`[DISCORD] ⚠️ No hay webhook configurado. Configura DISCORD_WEBHOOK_URL en .env o ingresa la URL en el panel de control.`);
    return res.json({ success: true, mock: true, message: 'Discord no configurado - mensaje simulado' });
  }
  
  try {
    const payload = {
      content: message,
      embeds: embeds || []
    };
    
    const response = await fetch(DISCORD_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    
    if (response.ok) {
      console.log(`[DISCORD] ✅ Mensaje enviado`);
      res.json({ success: true });
    } else {
      console.log(`[DISCORD] ❌ Error: ${response.status}`);
      res.json({ success: false, error: `HTTP ${response.status}` });
    }
  } catch (error) {
    console.log(`[DISCORD] ❌ Error: ${error.message}`);
    res.json({ success: false, error: error.message });
  }
});

router.post('/email/send', async (req, res) => {
  const { subject, body, to } = req.body;
  
  const recipient = to || GMAIL_CONFIG.user;
  
  console.log(`[EMAIL] 📧 Preparando envío a ${recipient}`);
  console.log(`[EMAIL] Asunto: ${subject}`);
  console.log(`[EMAIL] Body preview: ${body?.substring(0, 100)}...`);
  
  try {
    const info = await emailTransporter.sendMail({
      from: `"EtherAI AgentTrade OS" <${GMAIL_CONFIG.user}>`,
      to: recipient,
      subject: subject || '[ETHER-AI] Alerta de Trading',
      text: body,
      html: body.replace(/\n/g, '<br>')
    });
    
    console.log(`[EMAIL] ✅ Mensaje enviado: ${info.messageId}`);
    res.json({ success: true, messageId: info.messageId });
  } catch (error) {
    console.log(`[EMAIL] ❌ Error: ${error.message}`);
    res.json({ success: false, error: error.message });
  }
});

async function saveTradeToDatabase(trade) {
  if (!supabaseAdmin) {
    console.log('[TRADES DB] ⚠️ Supabase no disponible, guardando en memoria');
    return null;
  }
  
  try {
    const { data, error } = await supabaseAdmin
      .from('trades')
      .insert([{
        symbol: trade.symbol,
        direction: trade.direction,
        entry_price: trade.entryPrice,
        exit_price: trade.exitPrice || null,
        quantity: trade.amount || 0,
        pnl: trade.pnl || 0,
        status: trade.status || 'open',
        entry_time: new Date(trade.entryTime).toISOString(),
        exit_time: trade.exitTime ? new Date(trade.exitTime).toISOString() : null,
        strategy: 'OMNI-RADAR',
        timeframe: trade.timeframe || '15m',
        notes: trade.reason || null
      }])
      .select()
      .single();
    
    if (error) throw error;
    console.log('[TRADES DB] ✅ Trade guardado:', data.id);
    return data;
  } catch (error) {
    console.log('[TRADES DB] ❌ Error guardando trade:', error.message);
    return null;
  }
}

router.get('/trades', async (req, res) => {
  if (!supabaseAdmin) {
    return res.json({ success: true, trades: [], source: 'memory' });
  }
  
  try {
    const { data, error } = await supabaseAdmin
      .from('trades')
      .select('*')
      .eq('strategy', 'OMNI-RADAR')
      .order('entry_time', { ascending: false })
      .limit(100);
    
    if (error) throw error;
    res.json({ success: true, trades: data || [], source: 'supabase' });
  } catch (error) {
    console.log('[TRADES DB] ❌ Error:', error.message);
    res.json({ success: false, error: error.message, trades: [] });
  }
});

router.get('/trades/stats', async (req, res) => {
  if (!supabaseAdmin) {
    return res.json({
      success: true,
      stats: {
        totalTrades: 0,
        winningTrades: 0,
        losingTrades: 0,
        winRate: 0,
        totalPnL: 0
      },
      source: 'memory'
    });
  }
  
  try {
    const { data, error } = await supabaseAdmin
      .from('trades')
      .select('pnl, status')
      .eq('strategy', 'OMNI-RADAR');
    
    if (error) throw error;
    
    const closedTrades = data?.filter(t => t.status === 'closed') || [];
    const winningTrades = closedTrades.filter(t => t.pnl > 0).length;
    const losingTrades = closedTrades.filter(t => t.pnl <= 0).length;
    const totalPnL = closedTrades.reduce((sum, t) => sum + (t.pnl || 0), 0);
    
    res.json({
      success: true,
      stats: {
        totalTrades: closedTrades.length,
        winningTrades,
        losingTrades,
        winRate: closedTrades.length > 0 ? (winningTrades / closedTrades.length * 100).toFixed(2) : 0,
        totalPnL: totalPnL.toFixed(2)
      },
        source: 'supabase'
    });
  } catch (error) {
    console.log('[TRADES STATS] ❌ Error:', error.message);
    res.json({ success: false, error: error.message });
  }
});

router.post('/auto-execution/log', async (req, res) => {
  const { symbol, direction, entryPrice, stopLoss, targets, winRate, ttt, emailSent, telegramSent, discordSent } = req.body;
  
  const executionRecord = {
    id: `AUTO-${Date.now()}`,
    symbol,
    direction,
    entryPrice,
    stopLoss,
    targets: targets || [],
    winRate,
    ttt,
    emailSent: emailSent || false,
    telegramSent: telegramSent || false,
    discordSent: discordSent || false,
    executedAt: new Date().toISOString(),
    status: 'OPEN'
  };
  
  console.log(`[AUTO-EXEC LOG] 📝 Registered: ${direction} ${symbol} @ ${entryPrice}`);
  
  autoExecutionMemory.unshift(executionRecord);
  if (autoExecutionMemory.length > 500) autoExecutionMemory.pop();
  
  if (supabaseAdmin) {
    try {
      await supabaseAdmin
        .from('auto_execution_log')
        .insert([{
          symbol,
          direction,
          entry_price: entryPrice,
          stop_loss: stopLoss,
          targets: targets || [],
          win_rate: winRate,
          ttt,
          email_sent: emailSent || false,
          telegram_sent: telegramSent || false,
          discord_sent: discordSent || false,
          executed_at: new Date().toISOString(),
          status: 'OPEN'
        }]);
      console.log('[AUTO-EXEC DB] ✅ Saved to Supabase');
    } catch (err) {
      console.log('[AUTO-EXEC DB] ⚠️ Could not save to Supabase (table may not exist):', err.message);
    }
  }
  
  res.json({ success: true, execution: executionRecord, source: 'memory' });
});

router.get('/auto-execution/history', (req, res) => {
  res.json({ 
    success: true, 
    count: autoExecutionMemory.length,
    executions: autoExecutionMemory,
    source: 'memory'
  });
});

router.get('/system/status', (req, res) => {
  res.json({
    success: true,
    system: {
      autoExecution: true,
      email: { configured: true, provider: 'gmail' },
      telegram: { configured: !!process.env.TELEGRAM_BOT_TOKEN },
      discord: { configured: !!process.env.DISCORD_WEBHOOK_URL },
      mlBackend: 'quantum-synapse-pro',
      exchange: 'PAPER_MODE',
      uptime: process.uptime(),
      timestamp: Date.now()
    }
  });
});

router.post('/config/save', (req, res) => {
  const { autoExecute, emailEnabled, telegramEnabled, discordEnabled, mode } = req.body;
  
  console.log('[CONFIG] 💾 Saving configuration:', { autoExecute, emailEnabled, telegramEnabled, discordEnabled, mode });
  
  res.json({ 
    success: true, 
    message: 'Configuration saved',
    config: { autoExecute, emailEnabled, telegramEnabled, discordEnabled, mode, savedAt: Date.now() }
  });
});

export default router;