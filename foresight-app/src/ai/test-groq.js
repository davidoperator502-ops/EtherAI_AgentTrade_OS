import Groq from 'groq-sdk';
import dotenv from 'dotenv';

dotenv.config();

const GROQ_API_KEY = process.env.GROQ_API_KEY;

if (!GROQ_API_KEY || GROQ_API_KEY === 'tu_clave_aqui') {
  console.error('❌ ERROR: GROQ_API_KEY no configurada en archivo .env');
  console.log('📝 Pasos para configurar:');
  console.log('   1. Ve a https://console.groq.com/keys');
  console.log('   2. Crea una nueva API key');
  console.log('   3. Edita el archivo .env y reemplaza GROQ_API_KEY=tu_clave_aqui');
  process.exit(1);
}

const groq = new Groq({ apiKey: GROQ_API_KEY });

const mockHistory = [
  { timestamp: Date.now() - 100000, price: 45000, averageConfidence: 72, volume: 15000000000 },
  { timestamp: Date.now() - 80000, price: 45200, averageConfidence: 75, volume: 12000000000 },
  { timestamp: Date.now() - 60000, price: 45100, averageConfidence: 78, volume: 18000000000 },
  { timestamp: Date.now() - 40000, price: 45300, averageConfidence: 80, volume: 20000000000 },
  { timestamp: Date.now() - 20000, price: 45400, averageConfidence: 82, volume: 16000000000 },
];

const mockPortfolio = {
  totalValue: 125000,
  assets: [
    { symbol: 'BTC', price: 45400, mlConfidence: 82, trend: 'bullish' },
    { symbol: 'ETH', price: 2800, mlConfidence: 75, trend: 'bullish' },
    { symbol: 'SOL', price: 120, mlConfidence: 68, trend: 'neutral' },
  ]
};

console.log('🧪 TESTEANDO CONEXIÓN CON GROQ...\n');

async function testGroq() {
  try {
    console.log('📡 Paso 1: Llama3-8B (Análisis rápido)...');
    
    const start1 = Date.now();
    const rawAnalysis = await groq.chat.completions.create({
      messages: [
        { role: "system", content: "Eres un analista Quant ultra-rápido. Lee este JSON de precios y confianza ML. Devuelve UNA SOLA LÍNEA indicando el patrón técnico más crítico detectado. Cero saludos." },
        { role: "user", content: JSON.stringify(mockHistory) }
      ],
      model: "llama-3.1-8b-instant",
      temperature: 0.2,
      max_tokens: 100
    });
    
    const patternFound = rawAnalysis.choices[0]?.message?.content || "Anomalía no detectada.";
    console.log(`   ✅ Patrón detectado: ${patternFound}`);
    console.log(`   ⏱️ Tiempo: ${Date.now() - start1}ms\n`);

    console.log('📡 Paso 2: Llama3-70B (Síntesis táctica)...');
    
    const start2 = Date.now();
    const finalSitrep = await groq.chat.completions.create({
      messages: [
        { role: "system", content: "Actúa como el Oráculo del sistema EtherAI AgentTrade OS. Redacta un Briefing Militar (SITREP) de máximo 3 líneas para el Comandante. Tono: Sobrio, letal, SRE-grade. Usa términos como 'Escuadrón Vanguardia', 'Anomalía Volumétrica'. NUNCA saludes, ve directo al reporte." },
        { role: "user", content: `Contexto Técnico: ${patternFound}\nEstado del Capital: ${JSON.stringify(mockPortfolio)}` }
      ],
      model: "llama-3.3-70b-versatile",
      temperature: 0.7,
      max_tokens: 150
    });
    
    const sitrep = finalSitrep.choices[0]?.message?.content;
    console.log(`   ✅ SITREP: ${sitrep}`);
    console.log(`   ⏱️ Tiempo: ${Date.now() - start2}ms\n`);

    console.log('═══════════════════════════════════════');
    console.log('✅ PRUEBA EXITOSA - GROQ CONECTADO');
    console.log('═══════════════════════════════════════');
    console.log(`📊 Tiempo total: ${Date.now() - start1 + (Date.now() - start2)}ms`);
    console.log(`🎯 Modelos: Llama3-8B + Llama3-70B`);
    console.log(`🚀 Sistema listo para producción`);

  } catch (error) {
    console.error('\n═══════════════════════════════════════');
    console.error('❌ ERROR EN CONEXIÓN');
    console.error('═══════════════════════════════════════');
    console.error(`Código: ${error.status || 'DESCONOCIDO'}`);
    console.error(`Mensaje: ${error.message}`);
    
    if (error.status === 401) {
      console.error('\n⚠️ La API key parece ser inválida.');
      console.error('   Verifica que tu GROQ_API_KEY sea correcta.');
    } else if (error.status === 429) {
      console.error('\n⚠️ Has excedido el límite de cuotas.');
      console.error('   Espera un momento e intenta de nuevo.');
    }
    
    process.exit(1);
  }
}

testGroq();
