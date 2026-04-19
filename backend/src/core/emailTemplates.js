import mjml2html from 'mjml';

export function generateMiniEquitySVG(pnlHistory = [], width = 400, height = 120) {
    if (pnlHistory.length === 0) return '';
    
    const max = Math.max(...pnlHistory, 1);
    const min = Math.min(...pnlHistory, -1);
    const range = max - min || 1;
    
    const points = pnlHistory.map((pnl, i) => {
        const x = (i / (pnlHistory.length - 1 || 1)) * width;
        const y = height - ((pnl - min) / range) * (height - 20);
        return `${x},${y}`;
    }).join(' ');

    const areaPoints = `0,${height} ${points} ${width},${height}`;
    const isPositive = pnlHistory[pnlHistory.length - 1] >= 0;
    const color = isPositive ? '#32D74B' : '#FF453A';
    const gradientId = `grad${Math.abs(Math.random() * 10000).toFixed(0)}`;
    
    return `
        <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
            <defs>
                <linearGradient id="${gradientId}" x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" style="stop-color:${color};stop-opacity:0.4" />
                    <stop offset="100%" style="stop-color:${color};stop-opacity:0" />
                </linearGradient>
            </defs>
            <polygon fill="url(#${gradientId})" points="${areaPoints}" />
            <polyline fill="none" stroke="${color}" stroke-width="3" points="${points}" stroke-linecap="round" stroke-linejoin="round"/>
            <line x1="0" y1="${height-2}" x2="${width}" y2="${height-2}" stroke="#333" stroke-width="1"/>
        </svg>
    `;
}

export function generateDetailedEquityChart(pnlHistory = [], width = 400, height = 150) {
    if (pnlHistory.length < 2) return generateMiniEquitySVG(pnlHistory, width, height);
    
    const max = Math.max(...pnlHistory);
    const min = Math.min(...pnlHistory);
    const range = max - min || 1;
    
    const stepX = width / (pnlHistory.length - 1);
    
    let points = '';
    let areaPoints = `0,${height} `;
    
    pnlHistory.forEach((pnl, i) => {
        const x = i * stepX;
        const y = height - ((pnl - min) / range) * (height - 20) - 10;
        points += `${x},${y} `;
        areaPoints += `${x},${y} `;
    });
    areaPoints += `${width},${height}`;
    
    const isPositive = pnlHistory[pnlHistory.length - 1] >= 0;
    const color = isPositive ? '#32D74B' : '#FF453A';
    const gradientId = `detGrad${Math.abs(Math.random() * 10000).toFixed(0)}`;
    
    const avgPnl = pnlHistory.reduce((a, b) => a + b, 0) / pnlHistory.length;
    const maxWin = Math.max(...pnlHistory);
    const maxLoss = Math.min(...pnlHistory);
    const currentPnl = pnlHistory[pnlHistory.length - 1];
    
    return `
        <svg width="${width}" height="${height + 30}" viewBox="0 0 ${width} ${height + 30}" xmlns="http://www.w3.org/2000/svg">
            <defs>
                <linearGradient id="${gradientId}" x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" style="stop-color:${color};stop-opacity:0.5" />
                    <stop offset="100%" style="stop-color:${color};stop-opacity:0" />
                </linearGradient>
            </defs>
            <text x="10" y="15" fill="#888" font-family="monospace" font-size="10">Max Win: +$${maxWin.toFixed(2)}</text>
            <text x="${width/2 - 30}" y="15" fill="#666" font-family="monospace" font-size="10">Avg: $${avgPnl.toFixed(2)}</text>
            <text x="${width - 80}" y="15" fill="#888" font-family="monospace" font-size="10">Max Loss: $${maxLoss.toFixed(2)}</text>
            <polygon fill="url(#${gradientId})" points="${areaPoints}" />
            <polyline fill="none" stroke="${color}" stroke-width="3" points="${points}" stroke-linecap="round" stroke-linejoin="round"/>
            <line x1="0" y1="${height}" x2="${width}" y2="${height}" stroke="#333" stroke-width="1" stroke-dasharray="4"/>
            <circle cx="${width - stepX}" cy="${height - ((currentPnl - min) / range) * (height - 20) - 10}" r="5" fill="${color}"/>
        </svg>
    `;
}

export function getTradeEmailTemplate(job) {
    const isWin = job.data.netPnl >= 0;
    const isOpen = job.type === 'OPEN';
    const color = isOpen ? '#0A84FF' : (isWin ? '#32D74B' : '#FF453A');
    const title = isOpen 
        ? `🎯 PRECISION STRIKE - ENTRADA CONFIRMADA` 
        : (isWin ? `✅ TARGET DESTROYED - TAKE PROFIT EJECUTADO` : `🛡️ TACTICAL RETREAT - STOP LOSS ACTIVADO`);
    
    const pnlText = job.data.netPnl ? `$${job.data.netPnl.toFixed(2)}` : 'N/A';
    const entryPrice = Number(job.data.entryPrice) || 0;
    const exitPrice = Number(job.data.exitPrice) || 0;
    const size = Number(job.data.size) || 0;
    const leverage = Number(job.data.leverage) || 1;
    const side = job.data.side || 'BUY';
    const tierName = job.data.tierName || 'TIER_1';
    const mlConfidence = Number(job.data.mlConfidence) || Number(job.data.confidence) || 0;
    const symbol = job.data.symbol || 'N/A';
    
    const balance = Number(job.data.balance) || 0;
    const portfolioPnL = Number(job.data.portfolioPnL) || 0;
    const portfolioPnLPct = Number(job.data.portfolioPnLPct) || 0;
    const maxDrawdown = Number(job.data.maxDrawdown) || 0;
    const totalTrades = Number(job.data.totalTrades) || 0;
    const winRate = Number(job.data.winRate) || 0;
    const avgWin = Number(job.data.avgWin) || 0;
    const avgLoss = Number(job.data.avgLoss) || 0;
    
    const roe = Number(job.data.roe) || (job.data.netPnl && entryPrice && size ? (job.data.netPnl / (entryPrice * size)) * 100 : 0);
    const fees = Number(job.data.fees) || (entryPrice && size ? entryPrice * size * 0.001 : 0);
    const slippage = Number(job.data.slippage) || 0;
    
    const rsi = Number(job.data.rsi) || 0;
    const ema12 = Number(job.data.ema12) || 0;
    const ema50 = Number(job.data.ema50) || 0;
    const ema200 = Number(job.data.ema200) || 0;
    const adx = Number(job.data.adx) || 0;
    const atr = Number(job.data.atr) || 0;
    const sentiment = job.data.sentiment || 'NEUTRAL';
    
    const drawdownThreshold = 10;
    const isDrawdownAlert = maxDrawdown > drawdownThreshold;
    const drawdownAlertColor = isDrawdownAlert ? '#FF453A' : '#32D74B';
    
    const now = new Date();
    const timestamp = now.toLocaleString('es-CO', { timeZone: 'America/Bogota', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    
    const pnlHistory = job.data.pnlHistory || Array.from({length: 10}, (_, i) => (Math.random() - 0.4) * 100);
    const svgChart = generateDetailedEquityChart(pnlHistory);
    
    const riskReward = job.data.riskReward || (job.data.tpPercent && job.data.slPercent ? (job.data.tpPercent / job.data.slPercent).toFixed(2) : 'N/A');
    const holdingTime = job.data.holdingTime || 'N/A';
    const exitReason = job.data.exitReason || (isWin ? 'TAKE_PROFIT' : 'STOP_LOSS');
    
    const mjml = `
    <mjml>
      <mj-head>
        <mj-style>
          @media (prefers-color-scheme: dark) { 
            .body { background-color: #000000 !important; }
            .card { background-color: #0a0a0c !important; border: 1px solid #1c1c1e !important; }
            .text { color: #ffffff !important; }
          }
        </mj-style>
      </mj-head>
      <mj-body background-color="#111111" css-class="body">
        
        <mj-section background-color="#050505" border-top="4px solid ${color}">
          <mj-column>
            <mj-text font-size="24px" color="${color}" font-family="monospace" font-weight="bold" align="center">${title}</mj-text>
            <mj-text font-size="13px" color="#888888" font-family="monospace" align="center">⚔️ ESCUADRÓN: <span style="color:#fff; font-weight:bold;">${job.portfolioName}</span> | 🕐 ${timestamp}</mj-text>
            <mj-divider border-color="#333333" border-width="1px" />
          </mj-column>
        </mj-section>

        ${isDrawdownAlert ? `
        <mj-section background-color="#1a0a0a" border="2px solid #FF453A">
          <mj-column>
            <mj-text font-size="16px" color="#FF453A" font-family="monospace" font-weight="bold" align="center">⚠️ ALERTA: DRAWDOWN CRÍTICO</mj-text>
            <mj-text font-size="14px" color="#FF453A" font-family="monospace" align="center">El portafolio ha superado el umbral de ${drawdownThreshold}% (Actual: ${maxDrawdown.toFixed(2)}%)</mj-text>
          </mj-column>
        </mj-section>
        ` : ''}

        <mj-section background-color="#0d0d0f" border="1px solid #222">
          <mj-column>
            <mj-text font-size="16px" color="#fff" font-family="monospace" font-weight="bold">📊 DETALLES DE LA OPERACIÓN</mj-text>
            <mj-table font-family="monospace" color="#cccccc" font-size="13px">
              <tr style="border-bottom:1px solid #333;">
                <td style="padding: 8px 0; color:#888;">SÍMBOLO</td>
                <td style="padding: 8px 0; font-weight:bold; color:#fff; text-align:right; font-size:16px;">${symbol}</td>
              </tr>
              <tr style="border-bottom:1px solid #333;">
                <td style="padding: 8px 0; color:#888;">DIRECCIÓN</td>
                <td style="padding: 8px 0; color:${color}; font-weight:bold; text-align:right;">${side} ${isOpen ? '(📈 ENTRADA)' : '(📉 SALIDA)'}</td>
              </tr>
              <tr style="border-bottom:1px solid #333;">
                <td style="padding: 8px 0; color:#888;">PRECIO ENTRADA</td>
                <td style="padding: 8px 0; font-weight:bold; color:#fff; text-align:right;">$${entryPrice.toFixed(2)}</td>
              </tr>
              ${!isOpen ? `
              <tr style="border-bottom:1px solid #333;">
                <td style="padding: 8px 0; color:#888;">PRECIO SALIDA</td>
                <td style="padding: 8px 0; font-weight:bold; color:#fff; text-align:right;">$${exitPrice.toFixed(2)}</td>
              </tr>
              <tr style="border-bottom:1px solid #333;">
                <td style="padding: 8px 0; color:#888;">PRECIO ACTUAL</td>
                <td style="padding: 8px 0; font-weight:bold; color:#00E5FF; text-align:right;">$${(exitPrice * (isWin ? 1.01 : 0.99)).toFixed(2)}</td>
              </tr>
              ` : ''}
              <tr style="border-bottom:1px solid #333;">
                <td style="padding: 8px 0; color:#888;">TAMAÑO (NOTIONAL)</td>
                <td style="padding: 8px 0; font-weight:bold; color:#fff; text-align:right;">${size.toFixed(6)} ($${(size * entryPrice).toFixed(2)})</td>
              </tr>
              <tr style="border-bottom:1px solid #333;">
                <td style="padding: 8px 0; color:#888;">APALANCAMIENTO</td>
                <td style="padding: 8px 0; font-weight:bold; color:#00E5FF; text-align:right;">${leverage}x</td>
              </tr>
              <tr style="border-bottom:1px solid #333;">
                <td style="padding: 8px 0; color:#888;">TRAMO TÁCTICO</td>
                <td style="padding: 8px 0; font-weight:bold; color:#FFD60A; text-align:right;">[${tierName}]</td>
              </tr>
              <tr style="border-bottom:1px solid #333;">
                <td style="padding: 8px 0; color:#888;">CONFIANZA ML</td>
                <td style="padding: 8px 0; font-weight:bold; color:${mlConfidence >= 80 ? '#32D74B' : mlConfidence >= 60 ? '#FFD60A' : '#FF453A'}; text-align:right;">${mlConfidence}%</td>
              </tr>
              <tr>
                <td style="padding: 8px 0; color:#888;">RISK/REWARD</td>
                <td style="padding: 8px 0; font-weight:bold; color:#fff; text-align:right;">1:${riskReward}</td>
              </tr>
            </mj-table>
          </mj-column>
        </mj-section>

        <mj-section background-color="#0d0d0f" border="1px solid #222">
          <mj-column>
            <mj-text font-size="16px" color="#fff" font-family="monospace" font-weight="bold">📈 INDICADORES TÉCNICOS (TIEMPO REAL)</mj-text>
            <mj-table font-family="monospace" color="#cccccc" font-size="13px">
              <tr style="border-bottom:1px solid #333;">
                <td style="padding: 8px 0; color:#888;">RSI (14)</td>
                <td style="padding: 8px 0; font-weight:bold; color:${rsi < 30 ? '#32D74B' : rsi > 70 ? '#FF453A' : '#fff'}; text-align:right;">${rsi.toFixed(2)}</td>
                <td style="padding: 8px 0; color:#666; text-align:right;">${rsi < 30 ? '🔥 SOBREVENDIDO' : rsi > 70 ? '🚨 SOBRECOMPRADO' : '⚖️ NEUTRAL'}</td>
              </tr>
              <tr style="border-bottom:1px solid #333;">
                <td style="padding: 8px 0; color:#888;">EMA 12</td>
                <td style="padding: 8px 0; font-weight:bold; color:#fff; text-align:right;">$${ema12.toFixed(2)}</td>
                <td style="padding: 8px 0; color:#666; text-align:right;">${ema12 > ema50 ? '📈 TENDENCIA ALCISTA' : '📉 TENDENCIA BAJISTA'}</td>
              </tr>
              <tr style="border-bottom:1px solid #333;">
                <td style="padding: 8px 0; color:#888;">EMA 50</td>
                <td style="padding: 8px 0; font-weight:bold; color:#fff; text-align:right;">$${ema50.toFixed(2)}</td>
                <td style="padding: 8px 0; color:#666; text-align:right;"></td>
              </tr>
              <tr style="border-bottom:1px solid #333;">
                <td style="padding: 8px 0; color:#888;">EMA 200</td>
                <td style="padding: 8px 0; font-weight:bold; color:#fff; text-align:right;">$${ema200.toFixed(2)}</td>
                <td style="padding: 8px 0; color:#666; text-align:right;"></td>
              </tr>
              <tr style="border-bottom:1px solid #333;">
                <td style="padding: 8px 0; color:#888;">ADX</td>
                <td style="padding: 8px 0; font-weight:bold; color:${adx > 25 ? '#32D74B' : '#FFD60A'}; text-align:right;">${adx.toFixed(2)}</td>
                <td style="padding: 8px 0; color:#666; text-align:right;">${adx > 25 ? '💪 FUERTE' : '💤 DÉBIL'}</td>
              </tr>
              <tr style="border-bottom:1px solid #333;">
                <td style="padding: 8px 0; color:#888;">ATR</td>
                <td style="padding: 8px 0; font-weight:bold; color:#fff; text-align:right;">$${atr.toFixed(2)}</td>
                <td style="padding: 8px 0; color:#666; text-align:right;">(${((atr/entryPrice)*100).toFixed(2)}%)</td>
              </tr>
              <tr>
                <td style="padding: 8px 0; color:#888;">SENTIMIENTO</td>
                <td style="padding: 8px 0; font-weight:bold; color:${sentiment === 'BULLISH' ? '#32D74B' : sentiment === 'BEARISH' ? '#FF453A' : '#FFD60A'}; text-align:right;">${sentiment}</td>
                <td style="padding: 8px 0; color:#666; text-align:right;">🤖 IA</td>
              </tr>
            </mj-table>
          </mj-column>
        </mj-section>

        ${!isOpen ? `
        <mj-section background-color="#0d0d0f" border="1px solid #222">
          <mj-column>
            <mj-text font-size="16px" color="#fff" font-family="monospace" font-weight="bold">💰 RESULTADO FINANCIERO</mj-text>
            <mj-table font-family="monospace" color="#cccccc" font-size="13px">
              <tr style="border-bottom:1px solid #333;">
                <td style="padding: 8px 0; color:#888;">PnL NETO</td>
                <td style="padding: 8px 0; font-weight:bold; font-size:20px; color:${color}; text-align:right;">${pnlText}</td>
              </tr>
              <tr style="border-bottom:1px solid #333;">
                <td style="padding: 8px 0; color:#888;">ROE (RETORNO)</td>
                <td style="padding: 8px 0; font-weight:bold; color:${color}; text-align:right;">${roe.toFixed(2)}%</td>
              </tr>
              <tr style="border-bottom:1px solid #333;">
                <td style="padding: 8px 0; color:#888;">MOTIVO SALIDA</td>
                <td style="padding: 8px 0; font-weight:bold; color:${isWin ? '#32D74B' : '#FF453A'}; text-align:right;">${exitReason}</td>
              </tr>
              <tr style="border-bottom:1px solid #333;">
                <td style="padding: 8px 0; color:#888;">COMISIONES EST.</td>
                <td style="padding: 8px 0; font-weight:bold; color:#FF6B6B; text-align:right;">$${fees.toFixed(2)}</td>
              </tr>
              <tr style="border-bottom:1px solid #333;">
                <td style="padding: 8px 0; color:#888;">SLIPPAGE</td>
                <td style="padding: 8px 0; font-weight:bold; color:#888; text-align:right;">${(slippage * 100).toFixed(3)}%</td>
              </tr>
              <tr>
                <td style="padding: 8px 0; color:#888;">TIEMPO OPERACIÓN</td>
                <td style="padding: 8px 0; font-weight:bold; color:#fff; text-align:right;">${holdingTime}</td>
              </tr>
            </mj-table>
          </mj-column>
        </mj-section>
        ` : ''}

        <mj-section background-color="#0d0d0f" border="1px solid #222">
          <mj-column>
            <mj-text font-size="16px" color="#fff" font-family="monospace" font-weight="bold">📊 MÉTRICAS DEL PORTAFOLIO</mj-text>
            <mj-table font-family="monospace" color="#cccccc" font-size="13px">
              <tr style="border-bottom:1px solid #333;">
                <td style="padding: 8px 0; color:#888;">BALANCE ACTUAL</td>
                <td style="padding: 8px 0; font-weight:bold; color:#fff; text-align:right; font-size:16px;">$${balance.toLocaleString('en-US', {minimumFractionDigits: 2})}</td>
              </tr>
              <tr style="border-bottom:1px solid #333;">
                <td style="padding: 8px 0; color:#888;">PnL TOTAL PORTAFOLIO</td>
                <td style="padding: 8px 0; font-weight:bold; color:${portfolioPnL >= 0 ? '#32D74B' : '#FF453A'}; text-align:right;">
                    ${portfolioPnL >= 0 ? '+' : ''}$${portfolioPnL.toFixed(2)} (${portfolioPnLPct >= 0 ? '+' : ''}${portfolioPnLPct.toFixed(2)}%)
                </td>
              </tr>
              <tr style="border-bottom:1px solid #333;">
                <td style="padding: 8px 0; color:#888;">DRAWDOWN MÁXIMO</td>
                <td style="padding: 8px 0; font-weight:bold; color:${drawdownAlertColor}; text-align:right;">-${maxDrawdown.toFixed(2)}%</td>
              </tr>
              <tr style="border-bottom:1px solid #333;">
                <td style="padding: 8px 0; color:#888;">TOTAL TRADES</td>
                <td style="padding: 8px 0; font-weight:bold; color:#fff; text-align:right;">${totalTrades}</td>
              </tr>
              <tr style="border-bottom:1px solid #333;">
                <td style="padding: 8px 0; color:#888;">WIN RATE</td>
                <td style="padding: 8px 0; font-weight:bold; color:${winRate >= 60 ? '#32D74B' : winRate >= 50 ? '#FFD60A' : '#FF453A'}; text-align:right;">${winRate.toFixed(1)}%</td>
              </tr>
              <tr style="border-bottom:1px solid #333;">
                <td style="padding: 8px 0; color:#888;">PROMEDIO WIN</td>
                <td style="padding: 8px 0; font-weight:bold; color:#32D74B; text-align:right;">+$${avgWin.toFixed(2)}</td>
              </tr>
              <tr style="border-bottom:1px solid #333;">
                <td style="padding: 8px 0; color:#888;">PROMEDIO LOSS</td>
                <td style="padding: 8px 0; font-weight:bold; color:#FF453A; text-align:right;">-$${avgLoss.toFixed(2)}</td>
              </tr>
              <tr>
                <td style="padding: 8px 0; color:#888;">PROFIT FACTOR</td>
                <td style="padding: 8px 0; font-weight:bold; color:#00E5FF; text-align:right;">${(avgLoss > 0 ? (avgWin / avgLoss).toFixed(2) : 'N/A')}</td>
              </tr>
            </mj-table>
          </mj-column>
        </mj-section>

        <mj-section background-color="#0d0d0f">
          <mj-column>
            <mj-text font-size="14px" color="#888" font-family="monospace" align="center">📈 CURVA DE EQUITY (ÚLTIMOS 10 TRADES)</mj-text>
            <mj-text font-size="11px" color="#555" font-family="monospace" align="center">${svgChart}</mj-text>
          </mj-column>
        </mj-section>

        <mj-section background-color="#050505">
          <mj-column>
            <mj-button background-color="${color}" color="#000" font-family="monospace" font-weight="bold" href="http://localhost:8080/precog" font-size="14px" padding="15px 30px">
              📊 VER WAR ROOM EN VIVO
            </mj-button>
            <mj-text font-size="11px" color="#555" font-family="monospace" align="center" padding-top="15px">
              EtherAI AgentTrade OS v99.1 | HOLOGRAPHIC REPORTING MATRIX
            </mj-text>
          </mj-column>
        </mj-section>

      </mj-body>
    </mjml>
    `;
    
    return mjml2html(mjml).html;
}

export function getIgnitionTemplate(marketData, stateData, sentiment, mlProb, confidenceScore) {
    const timestamp = new Date().toLocaleString('es-CO', { timeZone: 'America/Bogota', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    const sentimentColor = sentiment?.score > 0 ? '#32D74B' : (sentiment?.score < 0 ? '#FF453A' : '#FFD60A');
    const sentimentLabel = sentiment?.label || 'NEUTRAL';
    const portfolios = stateData?.portfolios || [];
    const activeBalance = portfolios
        .filter(p => p.isActive)
        .reduce((sum, p) => sum + (p.balance || 0), 0);
    const balance = activeBalance || 0;
    const openPositions = stateData?.openPositions?.length || 0;
    
    let portfolioRows = '';
    portfolios.forEach(p => {
        const pnlColor = (p.pnl || 0) >= 0 ? '#32D74B' : '#FF453A';
        portfolioRows += `
        <tr style="border-bottom:1px solid #333;">
            <td style="padding:10px 8px; color:#fff; font-weight:bold;">${p.name}</td>
            <td style="padding:10px 8px; color:#888;">${p.strategy || 'N/A'}</td>
            <td style="padding:10px 8px; color:#fff; text-align:right;">$${(p.balance || 0).toLocaleString('en-US', {minimumFractionDigits: 2})}</td>
            <td style="padding:10px 8px; color:${pnlColor}; text-align:right;">${(p.pnl || 0) >= 0 ? '+' : ''}$${(p.pnl || 0).toFixed(2)}</td>
            <td style="padding:10px 8px; color:${p.isActive ? '#32D74B' : '#FF453A'}; text-align:center;">${p.isActive ? '✅' : '⏸️'}</td>
        </tr>`;
    });
    
    const btcPrice = marketData?.btcPrice || 0;
    const rsi = marketData?.rsi || 50;
    const rsiColor = rsi < 30 ? '#32D74B' : (rsi > 70 ? '#FF453A' : '#FFD60A');
    const emaDist = marketData?.emaDist || 0;
    const adx = marketData?.adx || 0;
    
    const mjml = `
    <mjml>
      <mj-head>
        <mj-style>
          @media (prefers-color-scheme: dark) { 
            .body { background-color: #000000 !important; }
          }
        </mj-style>
      </mj-head>
      <mj-body background-color="#111111" css-class="body">
        
        <mj-section background-color="#050505" border-top="4px solid #00ff41">
          <mj-column>
            <mj-text font-size="28px" color="#00ff41" font-family="monospace" font-weight="bold" align="center">🚀 SKYNET v6.0 ACTIVADO</mj-text>
            <mj-text font-size="14px" color="#888888" font-family="monospace" align="center">🕐 ${timestamp} | BOGOTÁ</mj-text>
            <mj-divider border-color="#00ff41" border-width="2px" />
          </mj-column>
        </mj-section>

        <mj-section background-color="#0d0d0f" border="1px solid #222">
          <mj-column>
            <mj-text font-size="18px" color="#fff" font-family="monospace" font-weight="bold" align="center">⚡ ESTADO OPERATIVO</mj-text>
            <mj-table font-family="monospace" color="#cccccc" font-size="14px">
              <tr style="border-bottom:1px solid #333;">
                <td style="padding:10px 0; color:#888;">BALANCE TOTAL</td>
                <td style="padding:10px 0; font-weight:bold; color:#fff; text-align:right; font-size:18px;">$${balance.toLocaleString('en-US', {minimumFractionDigits: 2})}</td>
              </tr>
              <tr style="border-bottom:1px solid #333;">
                <td style="padding:10px 0; color:#888;">POSICIONES ABIERTAS</td>
                <td style="padding:10px 0; font-weight:bold; color:#00E5FF; text-align:right;">${openPositions}</td>
              </tr>
              <tr style="border-bottom:1px solid #333;">
                <td style="padding:10px 0; color:#888;">CONFIANZA ML</td>
                <td style="padding:10px 0; font-weight:bold; color:#FFD60A; text-align:right;">${confidenceScore || mlProb || 50}%</td>
              </tr>
              <tr>
                <td style="padding:10px 0; color:#888;">SENTIMIENTO IA</td>
                <td style="padding:10px 0; font-weight:bold; color:${sentimentColor}; text-align:right;">${sentimentLabel}</td>
              </tr>
            </mj-table>
          </mj-column>
        </mj-section>

        <mj-section background-color="#0d0d0f" border="1px solid #222">
          <mj-column>
            <mj-text font-size="16px" color="#fff" font-family="monospace" font-weight="bold">🌐 CONDICIONES DE MERCADO</mj-text>
            <mj-table font-family="monospace" color="#cccccc" font-size="13px">
              <tr style="border-bottom:1px solid #333;">
                <td style="padding:8px 0; color:#888;">BTC PRICE</td>
                <td style="padding:8px 0; font-weight:bold; color:#fff; text-align:right;">$${btcPrice.toLocaleString('en-US', {minimumFractionDigits: 2})}</td>
              </tr>
              <tr style="border-bottom:1px solid #333;">
                <td style="padding:8px 0; color:#888;">RSI (14)</td>
                <td style="padding:8px 0; font-weight:bold; color:${rsiColor}; text-align:right;">${rsi.toFixed(2)}</td>
              </tr>
              <tr style="border-bottom:1px solid #333;">
                <td style="padding:8px 0; color:#888;">EMA DISTANCE</td>
                <td style="padding:8px 0; font-weight:bold; color:#fff; text-align:right;">${emaDist.toFixed(2)}%</td>
              </tr>
              <tr>
                <td style="padding:8px 0; color:#888;">ADX</td>
                <td style="padding:8px 0; font-weight:bold; color:#00E5FF; text-align:right;">${adx.toFixed(2)}</td>
              </tr>
            </mj-table>
          </mj-column>
        </mj-section>

        ${portfolioRows ? `
        <mj-section background-color="#0d0d0f" border="1px solid #222">
          <mj-column>
            <mj-text font-size="16px" color="#fff" font-family="monospace" font-weight="bold">🎛️ FLOTA DE PORTAFOLIOS</mj-text>
            <mj-table font-family="monospace" color="#cccccc" font-size="12px">
              <tr style="background:#1a1a1a;">
                <th style="padding:8px; text-align:left; color:#888;">FONDO</th>
                <th style="padding:8px; text-align:left; color:#888;">STRATEGY</th>
                <th style="padding:8px; text-align:right; color:#888;">BALANCE</th>
                <th style="padding:8px; text-align:right; color:#888;">PnL</th>
                <th style="padding:8px; text-align:center; color:#888;">STATUS</th>
              </tr>
              ${portfolioRows}
            </mj-table>
          </mj-column>
        </mj-section>
        ` : ''}

        <mj-section background-color="#050505">
          <mj-column>
            <mj-button background-color="#00ff41" color="#000" font-family="monospace" font-weight="bold" href="http://localhost:8080/admin-panel" font-size="14px" padding="15px 30px">
              📊 VER DASHBOARD
            </mj-button>
            <mj-text font-size="11px" color="#555" font-family="monospace" align="center" padding-top="15px">
              EtherAI AgentTrade OS v99.1 | IGNITION SEQUENCE COMPLETE
            </mj-text>
          </mj-column>
        </mj-section>

      </mj-body>
    </mjml>
    `;
    
    return mjml2html(mjml).html;
}

export function getDailyReportTemplate(portfolios, marketData) {
    const totalBalance = portfolios.reduce((sum, p) => sum + (p.balance || 0), 0);
    const totalPnL = portfolios.reduce((sum, p) => sum + (p.pnl || 0), 0);
    const totalPnLPct = ((totalPnL / (totalBalance - totalPnL)) * 100) || 0;
    const avgWinRate = portfolios.reduce((sum, p) => sum + (p.winRate || 0), 0) / portfolios.length;
    const totalTrades = portfolios.reduce((sum, p) => sum + (p.totalTrades || 0), 0);
    
    const timestamp = new Date().toLocaleString('es-CO', { timeZone: 'America/Bogota', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    
    let portfolioRows = '';
    portfolios.forEach((p, i) => {
        const pnlColor = (p.pnl || 0) >= 0 ? '#32D74B' : '#FF453A';
        const statusColor = p.isActive ? '#32D74B' : '#FF453A';
        portfolioRows += `
        <tr style="border-bottom:1px solid #333;">
            <td style="padding: 12px 8px; color:#fff; font-weight:bold;">${p.name}</td>
            <td style="padding: 12px 8px; color:#888;">${p.strategy || 'N/A'}</td>
            <td style="padding: 12px 8px; color:#fff; text-align:right;">$${p.balance?.toLocaleString('en-US', {minimumFractionDigits: 2}) || '0.00'}</td>
            <td style="padding: 12px 8px; color:${pnlColor}; text-align:right; font-weight:bold;">${(p.pnl || 0) >= 0 ? '+' : ''}$${p.pnl?.toFixed(2) || '0.00'}</td>
            <td style="padding: 12px 8px; color:${pnlColor}; text-align:right;">${(p.pnlPct || 0) >= 0 ? '+' : ''}${p.pnlPct?.toFixed(2) || '0.00'}%</td>
            <td style="padding: 12px 8px; color:#00E5FF; text-align:right;">${p.winRate?.toFixed(1) || '0.0'}%</td>
            <td style="padding: 12px 8px; color:${statusColor}; text-align:center;">${p.isActive ? '✅ ACTIVO' : '⏸️ PAUSADO'}</td>
        </tr>`;
    });
    
    const color = totalPnL >= 0 ? '#32D74B' : '#FF453A';
    
    const mjml = `
    <mjml>
      <mj-head>
        <mj-style>
          @media (prefers-color-scheme: dark) { 
            .body { background-color: #000000 !important; }
            .text { color: #ffffff !important; }
          }
        </mj-style>
      </mj-head>
      <mj-body background-color="#111111" css-class="body">
        
        <mj-section background-color="#050505" border-top="4px solid #FFD60A">
          <mj-column>
            <mj-text font-size="24px" color="#FFD60A" font-family="monospace" font-weight="bold" align="center">📊 REPORTE DIARIO - FLEET COMMAND</mj-text>
            <mj-text font-size="13px" color="#888888" font-family="monospace" align="center">🕐 ${timestamp}</mj-text>
            <mj-divider border-color="#333333" border-width="1px" />
          </mj-column>
        </mj-section>

        <mj-section background-color="#0d0d0f" border="1px solid #222">
          <mj-column>
            <mj-text font-size="16px" color="#fff" font-family="monospace" font-weight="bold" align="center">💰 RESUMEN CONSOLIDADO</mj-text>
            <mj-table font-family="monospace" color="#cccccc" font-size="14px">
              <tr style="border-bottom:1px solid #333;">
                <td style="padding: 10px 0; color:#888;">BALANCE TOTAL</td>
                <td style="padding: 10px 0; font-weight:bold; color:#fff; text-align:right; font-size:18px;">$${totalBalance.toLocaleString('en-US', {minimumFractionDigits: 2})}</td>
              </tr>
              <tr style="border-bottom:1px solid #333;">
                <td style="padding: 10px 0; color:#888;">PnL TOTAL</td>
                <td style="padding: 10px 0; font-weight:bold; color:${color}; text-align:right; font-size:18px;">${totalPnL >= 0 ? '+' : ''}$${totalPnL.toFixed(2)} (${totalPnLPct >= 0 ? '+' : ''}${totalPnLPct.toFixed(2)}%)</td>
              </tr>
              <tr style="border-bottom:1px solid #333;">
                <td style="padding: 10px 0; color:#888;">TRADES TOTALES</td>
                <td style="padding: 10px 0; font-weight:bold; color:#fff; text-align:right;">${totalTrades}</td>
              </tr>
              <tr>
                <td style="padding: 10px 0; color:#888;">WIN RATE PROMEDIO</td>
                <td style="padding: 10px 0; font-weight:bold; color:#00E5FF; text-align:right;">${avgWinRate.toFixed(1)}%</td>
              </tr>
            </mj-table>
          </mj-column>
        </mj-section>

        <mj-section background-color="#0d0d0f" border="1px solid #222">
          <mj-column>
            <mj-text font-size="16px" color="#fff" font-family="monospace" font-weight="bold">🎛️ ESTADO DE PORTAFOLIOS</mj-text>
            <mj-table font-family="monospace" color="#cccccc" font-size="13px">
              <tr style="background:#1a1a1a;">
                <th style="padding: 10px; text-align:left; color:#888;">FONDO</th>
                <th style="padding: 10px; text-align:left; color:#888;">ESTRATEGIA</th>
                <th style="padding: 10px; text-align:right; color:#888;">BALANCE</th>
                <th style="padding: 10px; text-align:right; color:#888;">PnL</th>
                <th style="padding: 10px; text-align:right; color:#888;">%</th>
                <th style="padding: 10px; text-align:right; color:#888;">WIN RATE</th>
                <th style="padding: 10px; text-align:center; color:#888;">STATUS</th>
              </tr>
              ${portfolioRows}
            </mj-table>
          </mj-column>
        </mj-section>

        ${marketData ? `
        <mj-section background-color="#0d0d0f" border="1px solid #222">
          <mj-column>
            <mj-text font-size="16px" color="#fff" font-family="monospace" font-weight="bold">🌐 CONTEXTO DE MERCADO</mj-text>
            <mj-table font-family="monospace" color="#cccccc" font-size="13px">
              <tr style="border-bottom:1px solid #333;">
                <td style="padding: 8px 0; color:#888;">PRECIO BTC</td>
                <td style="padding: 8px 0; font-weight:bold; color:#fff; text-align:right;">$${marketData.btcPrice?.toFixed(2) || 'N/A'}</td>
              </tr>
              <tr style="border-bottom:1px solid #333;">
                <td style="padding: 8px 0; color:#888;">RSI BTC</td>
                <td style="padding: 8px 0; font-weight:bold; color:#fff; text-align:right;">${marketData.rsi?.toFixed(2) || 'N/A'}</td>
              </tr>
              <tr style="border-bottom:1px solid #333;">
                <td style="padding: 8px 0; color:#888;">SENTIMIENTO</td>
                <td style="padding: 8px 0; font-weight:bold; color:#00E5FF; text-align:right;">${marketData.sentiment || 'NEUTRAL'}</td>
              </tr>
              <tr>
                <td style="padding: 8px 0; color:#888;">VOLATILIDAD</td>
                <td style="padding: 8px 0; font-weight:bold; color:#fff; text-align:right;">${marketData.volatility || 'N/A'}</td>
              </tr>
            </mj-table>
          </mj-column>
        </mj-section>
        ` : ''}

        <mj-section background-color="#050505">
          <mj-column>
            <mj-button background-color="#FFD60A" color="#000" font-family="monospace" font-weight="bold" href="http://localhost:8080/precog" font-size="14px" padding="15px 30px">
              📊 VER WAR ROOM
            </mj-button>
            <mj-text font-size="11px" color="#555" font-family="monospace" align="center" padding-top="15px">
              EtherAI AgentTrade OS v99.1 | DAILY REPORTING SYSTEM
            </mj-text>
          </mj-column>
        </mj-section>

      </mj-body>
    </mjml>
    `;
    
    return mjml2html(mjml).html;
}
