import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const DEMO_CAPITAL_OPTIONS = [500, 1000, 5000, 10000];

const API_URL = import.meta.env.VITE_API_URL || 'http://158.180.47.254:3001';

type DemoState = "idle" | "provisioning" | "success";

const Demo = () => {
  const [capital, setCapital] = useState(1000);
  const [email, setEmail] = useState("");
  const [state, setState] = useState<DemoState>("idle");
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!email || !email.includes("@")) {
      setError("Ingresa un correo electrónico válido");
      return;
    }

    setState("provisioning");

    try {
      const res = await fetch(`${API_URL}/api/demo/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, capital }),
      });

      const contentType = res.headers.get("content-type");
      
      if (!res.ok) {
        if (contentType && contentType.indexOf("application/json") !== -1) {
          const errData = await res.json();
          throw new Error(errData.error || errData.message || 'Error en el servidor');
        } else {
          throw new Error(`Error HTTP: ${res.status}`);
        }
      }

      const data = await res.json();

      setTimeout(() => {
        setState("success");
      }, 3000);
    } catch (err) {
      setState("idle");
      setError(err instanceof Error ? err.message : "Error de conexión");
    }
  };

  if (state === "success") {
    return (
      <div className="min-h-screen bg-[#050505] flex items-center justify-center p-4">
        <Card className="w-full max-w-md bg-black border border-nx-green/30 shadow-glow-green">
          <CardHeader>
            <CardTitle className="text-nx-green font-mono text-center text-2xl">
              🟢 NODO FANTASMA ACTIVADO
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-center">
            <div className="text-nx-cyan font-mono text-sm">
              <p>📧 {email}</p>
              <p className="mt-2">💰 Simulación: ${capital.toLocaleString()}</p>
            </div>
            <div className="border-t border-nx-green/20 pt-4">
              <p className="text-gray-400 font-mono text-sm">
                Recibirás tu primer reporte SITREP en la próxima hora.
              </p>
              <p className="text-nx-amber font-mono text-xs mt-2">
                Duración: 24 horas | Luego se acabó la simulación.
              </p>
            </div>
            <Button
              onClick={() => (window.location.href = "/")}
              className="w-full bg-nx-cyan/20 hover:bg-nx-cyan/30 text-nx-cyan border border-nx-cyan/50 font-mono"
            >
              VOLVER AL RADAR
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#050505] flex items-center justify-center p-4">
      <Card className="w-full max-w-md bg-black border border-gray-800">
        <CardHeader className="text-center">
          <div className="text-nx-cyan font-mono text-xs tracking-[0.3em] mb-2">
            ETHERAI AGENTTRADE OS
          </div>
          <CardTitle className="text-white font-mono text-xl">
            �Ghost Node // Demo
          </CardTitle>
          <p className="text-gray-500 font-mono text-xs mt-2">
            Simula cómo la IA maneja tu capital
          </p>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="space-y-2">
              <label className="text-gray-400 font-mono text-xs uppercase tracking-wider">
                Capital de Simulación (USD)
              </label>
              <div className="grid grid-cols-4 gap-2 mb-2">
                {DEMO_CAPITAL_OPTIONS.map((amount) => (
                  <button
                    key={amount}
                    type="button"
                    onClick={() => setCapital(amount)}
                    className={`font-mono text-xs py-2 px-1 rounded border transition-all ${
                      capital === amount
                        ? "bg-nx-cyan/20 border-nx-cyan text-nx-cyan"
                        : "border-gray-700 text-gray-500 hover:border-gray-500"
                    }`}
                  >
                    ${amount.toLocaleString()}
                  </button>
                ))}
              </div>
              <Input
                type="number"
                value={capital}
                onChange={(e) => setCapital(Number(e.target.value))}
                className="font-mono bg-[#0a0a0a] border-gray-800 text-white focus:border-nx-cyan focus:ring-nx-cyan"
                placeholder="1000"
              />
            </div>

            <div className="space-y-2">
              <label className="text-gray-400 font-mono text-xs uppercase tracking-wider">
                Correo Electrónico
              </label>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="font-mono bg-[#0a0a0a] border-gray-800 text-white focus:border-nx-cyan focus:ring-nx-cyan"
                placeholder="tu@email.com"
                disabled={state === "provisioning"}
              />
            </div>

            {error && (
              <p className="text-red-500 font-mono text-xs text-center">{error}</p>
            )}

            {state === "provisioning" ? (
              <div className="space-y-3">
                <div className="h-1 bg-gray-800 rounded overflow-hidden">
                  <div
                    className="h-full bg-nx-green animate-pulse"
                    style={{ width: "100%" }}
                  />
                </div>
                <p className="text-nx-green font-mono text-xs text-center animate-pulse">
                  ⚡ APROVISIONANDO NODO FANTASMA...
                </p>
              </div>
            ) : (
              <Button
                type="submit"
                className="w-full bg-nx-green/20 hover:bg-nx-green/30 text-nx-green border border-nx-green/50 font-mono py-6 shadow-glow-green transition-all hover:shadow-[0_0_30px_rgba(0,255,65,0.4)]"
              >
                🚀 INICIAR NODO FANTASMA
              </Button>
            )}
          </form>

          <div className="mt-6 pt-4 border-t border-gray-800 text-center">
            <p className="text-gray-600 font-mono text-[10px]">
              Sistema de simulación V183.0 • Reportes estilo Bloomberg
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default Demo;
