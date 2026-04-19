import './globals.css';

export const metadata = {
  title: 'EtherAI Foresight Signals',
  description: 'Live Holographic Uplink - Quantum Trading Intelligence',
};

export default function RootLayout({ children }) {
  return (
    <html lang="es" suppressHydrationWarning>
      <body suppressHydrationWarning className="bg-[#000000] text-white">{children}</body>
    </html>
  );
}
