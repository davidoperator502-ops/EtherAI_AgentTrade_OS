interface RiskProfile {
  capital: number;
  maxDrawdown: number;
  experienceLevel: 'Novato' | 'Intermedio' | 'Avanzado';
  blockedStrategies: string[];
}

interface MarketContext {
  symbol: string;
  price: number;
  change24h?: number;
  volatility?: 'high' | 'medium' | 'low';
  trend?: 'bullish' | 'bearish' | 'neutral';
  volume?: number;
}

export const generateDynamicPodcastScript = (
  userName: string,
  marketData: MarketContext,
  profile: RiskProfile | null,
  options?: {
    includeMission?: boolean;
    includeMarketAnalysis?: boolean;
    includeStrategyRecommendation?: boolean;
  }
): string => {
  const opts = {
    includeMission: true,
    includeMarketAnalysis: true,
    includeStrategyRecommendation: true,
    ...options
  };

  const asset = marketData.symbol.toUpperCase().replace('USDT', '');
  const formattedPrice = marketData.price.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2
  });

  const trend = marketData.trend || (Math.random() > 0.5 ? 'bullish' : 'bearish');
  const volatility = marketData.volatility || 'medium';

  const trendDescription =
    trend === 'bullish' ? 'tendencia alcista con acumulación institucional' :
    trend === 'bearish' ? 'presión vendedora y barridas de liquidez' :
    'consolidación lateral con compresión de rangos';

  const volatilityDescription =
    volatility === 'high' ? 'alta volatilidad' :
    volatility === 'low' ? 'baja volatilidad y compresión de spreads' :
    'volatilidad moderada dentro de rangos esperados';

  let script = `Saludos ${userName}. Marcus V. al habla con tu Alpha Podcast diario. Acabo de procesar el flujo de órdenes en tiempo real de Binance. `;

  script += `En este momento, ${asset} cotiza en ${formattedPrice}, mostrando un entorno de ${trendDescription} con ${volatilityDescription}. `;

  if (marketData.change24h !== undefined) {
    const changeSign = marketData.change24h >= 0 ? '+' : '';
    script += `El cambio en 24 horas es de ${changeSign}${marketData.change24h.toFixed(2)} por ciento. `;
  }

  if (!profile) {
    script += `Aún no he calibrado tu Risk Twin, por lo que te sugiero operar en modo simulación hasta que completemos tu perfil de riesgo. El mercado esperará.`;
    return script;
  }

  script += `Cruzando la acción del precio con tu Adaptive Risk Twin de nivel ${profile.experienceLevel}, tengo directrices claras para hoy. `;

  if (opts.includeStrategyRecommendation) {
    if (profile.experienceLevel === 'Novato' || profile.maxDrawdown <= 2) {
      script += `Dado tu Drawdown máximo tolerable del ${profile.maxDrawdown} por ciento, el capital debe protegerse con prioridad absoluta. He bloqueado operaciones apalancadas y estrategias de alto riesgo. La estrategia óptima hoy es Market Making pasivo, atrapando el spread sin exposición direccional. Busca zonas de congestión donde el precio rebota entre soportes y resistencias claros. `;
    } else if (profile.experienceLevel === 'Intermedio') {
      script += `Con tu perfil moderado y un límite de riesgo del ${profile.maxDrawdown} por ciento, tenemos margen para capturar ineficiencias del mercado. Busca confirmaciones en el order book secundario antes de ejecutar posiciones swing. El modelo sugiere prestar atención a divergencias en timeframes de 1 hora. `;
    } else {
      script += `Tu perfil agresivo tolera hasta un ${profile.maxDrawdown} por ciento de Drawdown. El algoritmo detecta oportunidades direccionales. Podemos buscar entradas exactas en los vacíos de liquidez institucionales usando órdenes límite precisas. El ratio riesgo beneficio debe ser mínimo de 2 a 1. `;
    }
  }

  if (opts.includeMission) {
    const missionText = profile.experienceLevel === 'Novato'
      ? 'Tu misión del día: ejecuta una operación en modo demo usando confirmación del order book. Observa cómo los muros de órdenes influyen en el precio.'
      : profile.experienceLevel === 'Intermedio'
      ? 'Tu misión del día: identifica una divergencia en el gráfico de 1 hora y documenta tu análisis antes de operar.'
      : 'Tu misión del día: espera una barrida de liquidez y ejecuta una entrada contracorriente con gestión de riesgo estricta.';

    script += `Además, ${missionText} `;
  }

  if (opts.includeMarketAnalysis) {
    if (trend === 'bullish' && volatility === 'high') {
      script += `Cuidado con las extensiones. Los picos de volumen indican posible reversión. No persigas precio en máximos.`;
    } else if (trend === 'bearish' && volatility === 'high') {
      script += `La presión vendedora podría continuar. Evita capturar cuchillos. Espera estabilización antes de definir entradas.`;
    } else if (trend === 'neutral') {
      script += `El mercado está en pausa. Perfecto para identificar rangos y preparar configuraciones para cuando se defina la dirección.`;
    }
  }

  script += `Mantén la disciplina cuantitativa. Cambio y fuera.`;

  return script;
};

export const extractAlphaNugget = (
  fullScript: string,
  options?: {
    maxDuration?: number;
    style?: 'hook' | 'tip' | 'warning';
  }
): string => {
  const opts = { maxDuration: 30, style: 'hook' as const, ...options };

  const sentences = fullScript
    .replace(/[.,;:]/g, '')
    .split(/(?<=[.!?])\s+/)
    .filter(s => s.trim().length > 20);

  if (sentences.length === 0) return fullScript.substring(0, 150);

  if (opts.style === 'hook') {
    const hook = sentences.find(s =>
      s.toLowerCase().includes('marcus') ||
      s.toLowerCase().includes('alerta') ||
      s.toLowerCase().includes('directrices')
    );
    return hook || sentences[0];
  }

  if (opts.style === 'tip') {
    const tip = sentences.find(s =>
      s.toLowerCase().includes('estrategia') ||
      s.toLowerCase().includes('misión') ||
      s.toLowerCase().includes('oportunidad')
    );
    return tip || sentences[sentences.length - 1];
  }

  if (opts.style === 'warning') {
    const warning = sentences.find(s =>
      s.toLowerCase().includes('cuidado') ||
      s.toLowerCase().includes('evita') ||
      s.toLowerCase().includes('precaución')
    );
    return warning || sentences[1];
  }

  return sentences[0];
};

export const generateViralTitle = (
  symbol: string,
  price: number,
  trend: 'bullish' | 'bearish' | 'neutral'
): string => {
  const asset = symbol.toUpperCase().replace('USDT', '');
  const formattedPrice = price.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  });

  const titles = {
    bullish: [
      `${asset} ACELERANDO | ${formattedPrice}`,
      `${asset} EN MODO ACUMULACIÓN | ${formattedPrice}`,
      `POR QUÉ ${asset} SUBE AHORA | ${formattedPrice}`,
      `${asset} CAZANDO MÁXIMOS | ${formattedPrice}`
    ],
    bearish: [
      `${asset} CAZANDO LIQUIDEZ | ${formattedPrice}`,
      `EL ${asset} NO SE DETIENE A LA BAJA | ${formattedPrice}`,
      `${asset} EN ZONA DE PELIGRO | ${formattedPrice}`,
      `BARRIDA DE LIQUIDEZ EN ${asset} | ${formattedPrice}`
    ],
    neutral: [
      `${asset} EN PUNTO CRÍTICO | ${formattedPrice}`,
      `ESTO ES LO QUE ESPERA ${asset} | ${formattedPrice}`,
      `${asset} LISTO PARA EXPLOTAR | ${formattedPrice}`,
      `EL RANGO QUE DEFINE ${asset} | ${formattedPrice}`
    ]
  };

  const pool = titles[trend] || titles.neutral;
  return pool[Math.floor(Math.random() * pool.length)];
};

export const generateSubtitles = (
  script: string,
  maxLines: number = 3
): string[] => {
  const cleanScript = script
    .replace(/[.,;:]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const sentences = cleanScript.split(/(?<=[.!?])\s+/).filter(s => s.length > 10);

  if (sentences.length <= maxLines) return sentences;

  const step = Math.ceil(sentences.length / maxLines);
  const selected: string[] = [];

  for (let i = 0; i < maxLines && i * step < sentences.length; i++) {
    selected.push(sentences[i * step]);
  }

  return selected;
};

export const PODCAST_TEMPLATES = {
  morning: (data: { userName: string; symbol: string; price: number; level: string }) =>
    `Buenos días ${data.userName}. Marcus V. con tu sesión matutina. ${data.symbol} en ${data.price}. Prepárate para el día.`,
  analysis: (data: { userName: string; trend: string; level: string }) =>
    `Análisis completado para ${data.userName}. Tendencia ${data.trend}. Nivel de usuario: ${data.level}. Escucha las directrices.`,
  alert: (data: { userName: string; symbol: string; price: number; direction: string }) =>
    `Alerta para ${data.userName}. ${data.symbol} ha detectado ${data.direction} en ${data.price}. action requerida.`,
  closing: (data: { userName: string; pnl: number }) => {
    const result = data.pnl >= 0 ? 'positivo' : 'negativo';
    return `Cierre de sesión ${data.userName}. Resultado ${result}. Pnl de ${data.pnl.toFixed(2)} por ciento. Resumen disponible.`;
  }
};
