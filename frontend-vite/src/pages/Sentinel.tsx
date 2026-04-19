import React, { useState } from 'react';
import { Shield, Check, Zap, Moon, AlertTriangle, TrendingUp, ChevronRight, Lock, Eye, Clock } from 'lucide-react';

interface Plan {
  id: string;
  name: string;
  price: number;
  period: string;
  description: string;
  features: string[];
  popular?: boolean;
  lifetime?: boolean;
}

const plans: Plan[] = [
  {
    id: 'sentinel',
    name: 'SENTINEL',
    price: 29,
    period: 'mes',
    description: 'Tu Guardaespaldas Cuántico Básico',
    features: [
      '🛡️ Chop Shield: Detecta zonas laterales',
      '📊 SITREP 2x/día (mañana/tarde)',
      '📱 Notificaciones Push',
      '🔒 Dashboard básico de riesgo',
      '⚡ Soporte por email'
    ]
  },
  {
    id: 'pro',
    name: 'PRO',
    price: 49,
    period: 'mes',
    description: 'Protección de Capital Avanzada',
    features: [
      '🛡️ Chop Shield + Detección defakeouts',
      '📊 SITREP con Sparklines en tiempo real',
      '🚨 PreCog: Alertas de crash en <3s',
      '🔮 Quantum Sleep Mode incluido',
      '📈 Dashboard de riesgo avanzado',
      '🎯 Señales de entrada/salida',
      '💬 Soporte prioritario'
    ],
    popular: true
  },
  {
    id: 'lifetime',
    name: 'LIFETIME FOUNDER',
    price: 490,
    period: 'único',
    description: 'Acceso de por vida - Cupo limitado',
    features: [
      '👑 TODO del plan PRO forever',
      '🎁 Acceso anticipado a nuevos features',
      '💎 Status "Founder" en la comunidad',
      '🚀 Actualizaciones premium incluidas',
      '📞 Soporte VIP dedicado',
      '🎓 Acceso a webinars exclusivos'
    ],
    lifetime: true
  }
];

const Sentinel: React.FC = () => {
  const [loading, setLoading] = useState<string | null>(null);

  const handleSubscribe = async (planId: string) => {
    setLoading(planId);
    
    await new Promise(resolve => setTimeout(resolve, 1500));
    
    console.log(`🔐 Suscribiendo al plan: ${planId}`);
    alert(`🚧 Sistema de pagos en construcción. ¡EtherAI Sentinel V185.0 desplegado!`);
    setLoading(null);
  };

  return (
    <div className="min-h-screen bg-neutral-950 text-white overflow-x-hidden">
      <div className="fixed inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-cyan-900/20 via-neutral-950 to-neutral-950 pointer-events-none" />
      
      <header className="relative z-10 border-b border-white/5 backdrop-blur-sm bg-neutral-950/80">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-cyan-500/10 rounded-lg border border-cyan-500/20">
              <Shield className="w-6 h-6 text-cyan-400" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight">ETHERAI SENTINEL</h1>
              <p className="text-xs text-neutral-500 font-mono">V185.0 | GUARDAESPALDAS CUÁNTICO</p>
            </div>
          </div>
          <button 
            onClick={() => window.history.back()}
            className="px-4 py-2 text-sm text-neutral-400 hover:text-white transition-colors"
          >
            ← Volver
          </button>
        </div>
      </header>

      <main className="relative z-10 max-w-6xl mx-auto px-6 py-16">
        <div className="text-center mb-16">
          <div className="inline-flex items-center gap-2 px-4 py-2 bg-cyan-500/10 border border-cyan-500/20 rounded-full mb-6">
            <Eye className="w-4 h-4 text-cyan-400" />
            <span className="text-sm font-mono text-cyan-400">SITREP-AS-A-SERVICE</span>
          </div>
          
          <h2 className="text-4xl md:text-5xl font-black mb-4 tracking-tight">
            No te vendemos señales.
            <br />
            <span className="bg-clip-text text-transparent bg-gradient-to-r from-cyan-400 to-green-400">
              Te vendemos PAZ MENTAL.
            </span>
          </h2>
          
          <p className="text-lg text-neutral-400 max-w-2xl mx-auto mb-8">
            El primer Guardaespaldas Cuántico Privado. Protegemos tu capital mientras duermes.
           Deja de operar más. Empieza a proteger más.
          </p>

          <div className="flex flex-wrap justify-center gap-4 text-sm">
            <div className="flex items-center gap-2 text-neutral-500">
              <Lock className="w-4 h-4" />
              <span>100% Automatizado</span>
            </div>
            <div className="flex items-center gap-2 text-neutral-500">
              <Clock className="w-4 h-4" />
              <span>24/7 Vigilancia</span>
            </div>
            <div className="flex items-center gap-2 text-neutral-500">
              <Zap className="w-4 h-4" />
              <span>Alertas en {'<3s'}</span>
            </div>
          </div>
        </div>

        <div className="grid md:grid-cols-3 gap-6 mb-16">
          {plans.map((plan) => (
            <div
              key={plan.id}
              className={`relative p-6 rounded-2xl border transition-all duration-300 ${
                plan.popular
                  ? 'bg-gradient-to-b from-cyan-950/40 to-neutral-950 border-cyan-500/30 shadow-lg shadow-cyan-500/10'
                  : plan.lifetime
                  ? 'bg-gradient-to-b from-purple-950/40 to-neutral-950 border-purple-500/30 shadow-lg shadow-purple-500/10'
                  : 'bg-neutral-900/40 border-white/5 hover:border-white/10'
              }`}
            >
              {plan.popular && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-1 bg-cyan-500 text-black text-xs font-bold rounded-full">
                  MÁS POPULAR
                </div>
              )}
              {plan.lifetime && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-1 bg-purple-500 text-white text-xs font-bold rounded-full">
                  ÚLTIMOS CUPOS
                </div>
              )}

              <div className="mb-6">
                <h3 className="text-xl font-bold mb-1">{plan.name}</h3>
                <p className="text-sm text-neutral-500">{plan.description}</p>
              </div>

              <div className="mb-6">
                <div className="flex items-baseline gap-1">
                  <span className="text-4xl font-black">${plan.price}</span>
                  <span className="text-neutral-500">/{plan.period}</span>
                </div>
                {plan.lifetime && (
                  <p className="text-xs text-purple-400 mt-1">Ahorra $598+</p>
                )}
              </div>

              <ul className="space-y-3 mb-8">
                {plan.features.map((feature, idx) => (
                  <li key={idx} className="flex items-start gap-2 text-sm text-neutral-300">
                    <Check className="w-4 h-4 text-cyan-400 mt-0.5 flex-shrink-0" />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>

              <button
                onClick={() => handleSubscribe(plan.id)}
                disabled={loading === plan.id}
                className={`w-full py-3 px-4 rounded-xl font-bold transition-all flex items-center justify-center gap-2 ${
                  plan.popular
                    ? 'bg-cyan-500 hover:bg-cyan-400 text-black'
                    : plan.lifetime
                    ? 'bg-purple-500 hover:bg-purple-400 text-white'
                    : 'bg-white/10 hover:bg-white/20 text-white'
                } disabled:opacity-50 disabled:cursor-not-allowed`}
              >
                {loading === plan.id ? (
                  <span className="animate-pulse">Procesando...</span>
                ) : (
                  <>
                    {plan.lifetime ? 'OBTENER ACCESO' : 'SUSCRIBIRSE'}
                    <ChevronRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          ))}
        </div>

        <div className="mb-16">
          <h3 className="text-2xl font-bold text-center mb-8">
            Las 4 Funciones Núcleo
          </h3>
          
          <div className="grid md:grid-cols-2 gap-4">
            <div className="p-6 rounded-xl bg-red-950/20 border border-red-500/20">
              <div className="flex items-center gap-3 mb-3">
                <AlertTriangle className="w-6 h-6 text-red-400" />
                <h4 className="font-bold text-red-400">🛡️ Chop Shield</h4>
              </div>
              <p className="text-sm text-neutral-400">
                "🚫 CHOP ZONE DETECTADO. Cierra todo. Yo vigilo por ti."
                <br />
                Detecta mercados laterales y te protege de falsos señales.
              </p>
            </div>

            <div className="p-6 rounded-xl bg-cyan-950/20 border border-cyan-500/20">
              <div className="flex items-center gap-3 mb-3">
                <TrendingUp className="w-6 h-6 text-cyan-400" />
                <h4 className="font-bold text-cyan-400">📊 Bloomberg SITREP Glass</h4>
              </div>
              <p className="text-sm text-neutral-400">
                Reporte horario/diario con minigráficos en tiempo real.
                <br />
                Análisis institucional en tu inbox.
              </p>
            </div>

            <div className="p-6 rounded-xl bg-orange-950/20 border border-orange-500/20">
              <div className="flex items-center gap-3 mb-3">
                <Zap className="w-6 h-6 text-orange-400" />
                <h4 className="font-bold text-orange-400">🚨 PreCog Crash Alert</h4>
              </div>
              <p className="text-sm text-neutral-400">
                Disparo inmediato si el movimiento es {'>'}2% en 5 min.
                <br />
                Protege tu capital antes de que ceda el mercado.
              </p>
            </div>

            <div className="p-6 rounded-xl bg-purple-950/20 border border-purple-500/20">
              <div className="flex items-center gap-3 mb-3">
                <Moon className="w-6 h-6 text-purple-400" />
                <h4 className="font-bold text-purple-400">🔮 Quantum Sleep Mode</h4>
              </div>
              <p className="text-sm text-neutral-400">
                Pausa automática de alertas menores durante la madrugada.
                <br />
                Recibe un "Resumen de Riesgo de Apertura" a las 23:00 o 06:00.
              </p>
            </div>
          </div>
        </div>

        <div className="text-center p-8 rounded-2xl bg-neutral-900/40 border border-white/5">
          <h3 className="text-xl font-bold mb-2">¿Listo para proteger tu capital?</h3>
          <p className="text-neutral-400 mb-6">
            Únete a los primeros 50 legionarios y construye la bóveda.
          </p>
          <button
            onClick={() => handleSubscribe('pro')}
            className="px-8 py-3 bg-cyan-500 hover:bg-cyan-400 text-black font-bold rounded-xl transition-all"
          >
            COMENZAR AHORA →
          </button>
        </div>
      </main>

      <footer className="relative z-10 border-t border-white/5 py-8">
        <div className="max-w-6xl mx-auto px-6 text-center text-neutral-500 text-sm">
          <p>🛡️ ETHERAI SENTINEL V185.0 | SITREP-AS-A-SERVICE</p>
          <p className="mt-2 text-xs">
            ⚠️ NFA: Este sistema es SaaS de análisis predictivo. No constituye consejo financiero.
            Resultados pasados no garantizan rendimientos futuros.
          </p>
        </div>
      </footer>
    </div>
  );
};

export default Sentinel;
