import React, { useState, useEffect } from 'react';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  BarChart, Bar, ComposedChart, Line, PieChart, Pie, Cell
} from 'recharts';
import {
  TrendingUp, TrendingDown, Activity, Clock, Layers,
  ArrowUpRight, ArrowDownRight, BarChart2, Zap
} from 'lucide-react';

// Simulated price data generator
const generatePriceData = (count: number, basePrice: number, volatility: number) => {
  const data = [];
  let price = basePrice;
  const now = Date.now();
  for (let i = 0; i < count; i++) {
    const change = (Math.random() - 0.48) * volatility;
    price = Math.max(price + change, basePrice * 0.9);
    const volume = Math.floor(Math.random() * 5000 + 1000);
    data.push({
      time: new Date(now - (count - i) * 60000).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }),
      price: parseFloat(price.toFixed(2)),
      volume,
      ma20: parseFloat((price + (Math.random() - 0.5) * volatility * 0.3).toFixed(2)),
      high: parseFloat((price + Math.random() * volatility * 0.5).toFixed(2)),
      low: parseFloat((price - Math.random() * volatility * 0.5).toFixed(2)),
    });
  }
  return data;
};

const generatePortfolioData = () => [
  { name: 'BTC', value: 42, color: '#22d3ee' },
  { name: 'ETH', value: 28, color: '#f59e0b' },
  { name: 'SOL', value: 15, color: '#ec4899' },
  { name: 'USDT', value: 10, color: '#22c55e' },
  { name: 'Otros', value: 5, color: '#737373' },
];

const orderFlowData = Array.from({ length: 20 }, (_, i) => ({
  level: `$${(62000 + i * 50).toLocaleString()}`,
  bids: Math.floor(Math.random() * 800 + 100),
  asks: -Math.floor(Math.random() * 800 + 100),
}));

interface MiniStatProps {
  label: string;
  value: string;
  change?: string;
  positive?: boolean;
}

const MiniStat: React.FC<MiniStatProps> = ({ label, value, change, positive }) => (
  <div className="bg-card/40 backdrop-blur-md border border-foreground/5 rounded-squircle p-3 md:p-4">
    <p className="text-[9px] md:text-[10px] uppercase tracking-widest text-muted-foreground/60 mb-1">{label}</p>
    <p className="text-base md:text-lg font-black font-mono text-foreground">{value}</p>
    {change && (
      <div className={`flex items-center gap-1 mt-1 text-[10px] font-mono font-bold ${positive ? 'text-nx-cyan' : 'text-nx-red'}`}>
        {positive ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
        {change}
      </div>
    )}
  </div>
);

const CustomTooltip = ({ active, payload, label }: any) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-background/90 backdrop-blur-xl border border-foreground/10 rounded-squircle p-3 shadow-2xl">
        <p className="text-[10px] text-muted-foreground font-mono mb-1">{label}</p>
        {payload.map((p: any, i: number) => (
          <p key={i} className="text-xs font-mono font-bold" style={{ color: p.color }}>
            {p.name}: {typeof p.value === 'number' ? p.value.toLocaleString() : p.value}
          </p>
        ))}
      </div>
    );
  }
  return null;
};

const HoloChartsView: React.FC = () => {
  const [priceData, setPriceData] = useState(() => generatePriceData(60, 62450, 150));
  const [selectedTimeframe, setSelectedTimeframe] = useState('1H');
  const portfolioData = generatePortfolioData();
  const currentPrice = priceData[priceData.length - 1]?.price || 0;
  const prevPrice = priceData[priceData.length - 2]?.price || 0;
  const priceChange = currentPrice - prevPrice;
  const isUp = priceChange >= 0;

  // Simulate live data
  useEffect(() => {
    const interval = setInterval(() => {
      setPriceData(prev => {
        const last = prev[prev.length - 1];
        const change = (Math.random() - 0.48) * 150;
        const newPrice = parseFloat((last.price + change).toFixed(2));
        const volume = Math.floor(Math.random() * 5000 + 1000);
        const newPoint = {
          time: new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }),
          price: newPrice,
          volume,
          ma20: parseFloat((newPrice + (Math.random() - 0.5) * 45).toFixed(2)),
          high: parseFloat((newPrice + Math.random() * 75).toFixed(2)),
          low: parseFloat((newPrice - Math.random() * 75).toFixed(2)),
        };
        return [...prev.slice(1), newPoint];
      });
    }, 3000);
    return () => clearInterval(interval);
  }, []);

  const timeframes = ['5M', '15M', '1H', '4H', '1D'];

  return (
    <div className="p-4 md:p-6 space-y-4 md:space-y-6 pb-20 md:pb-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div>
          <div className="flex items-center gap-3">
            <h2 className="text-xl md:text-2xl font-black text-foreground tracking-tight">BTC/USD</h2>
            <div className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold border ${isUp ? 'bg-nx-cyan/10 border-nx-cyan/30 text-nx-cyan' : 'bg-nx-red/10 border-nx-red/30 text-nx-red'}`}>
              {isUp ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
              {isUp ? '+' : ''}{priceChange.toFixed(2)}
            </div>
          </div>
          <div className="flex items-center gap-2 mt-1">
            <span className="text-2xl md:text-3xl font-black font-mono text-foreground">${currentPrice.toLocaleString()}</span>
            <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
              <div className="w-1.5 h-1.5 bg-nx-green rounded-full animate-pulse" />
              <span>LIVE</span>
            </div>
          </div>
        </div>

        {/* Timeframe pills */}
        <div className="flex gap-1 bg-card/40 backdrop-blur-md border border-foreground/5 rounded-squircle p-1">
          {timeframes.map(tf => (
            <button
              key={tf}
              onClick={() => setSelectedTimeframe(tf)}
              className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-widest transition-all ${selectedTimeframe === tf ? 'bg-foreground/10 text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground/70'}`}
            >
              {tf}
            </button>
          ))}
        </div>
      </div>

      {/* Stats Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <MiniStat label="Máximo 24H" value="$63,240" change="+1.2%" positive />
        <MiniStat label="Mínimo 24H" value="$61,890" change="-0.8%" positive={false} />
        <MiniStat label="Volumen 24H" value="$3.2B" change="+15%" positive />
        <MiniStat label="Open Interest" value="$890M" change="+4.2%" positive />
      </div>

      {/* Main Chart */}
      <div className="bg-card/40 backdrop-blur-md border border-foreground/5 rounded-squircle p-4 md:p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-nx-cyan" />
            <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Precio & Media Móvil</h3>
          </div>
          <div className="flex items-center gap-3 text-[10px]">
            <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-nx-cyan" /> Precio</span>
            <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-nx-amber" /> MA20</span>
          </div>
        </div>
        <div className="h-[250px] sm:h-[300px] md:h-[350px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={priceData} margin={{ top: 5, right: 5, left: -15, bottom: 5 }}>
              <defs>
                <linearGradient id="priceGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#22d3ee" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#22d3ee" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.03)" />
              <XAxis dataKey="time" tick={{ fontSize: 10, fill: '#737373' }} interval="preserveStartEnd" tickLine={false} axisLine={false} />
              <YAxis tick={{ fontSize: 10, fill: '#737373' }} domain={['auto', 'auto']} tickLine={false} axisLine={false} tickFormatter={(v: number) => `$${(v / 1000).toFixed(1)}k`} />
              <Tooltip content={<CustomTooltip />} />
              <Area type="monotone" dataKey="price" stroke="#22d3ee" strokeWidth={2} fill="url(#priceGradient)" name="Precio" />
              <Line type="monotone" dataKey="ma20" stroke="#f59e0b" strokeWidth={1.5} dot={false} strokeDasharray="4 4" name="MA20" />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Bottom Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 md:gap-6">
        {/* Volume Chart */}
        <div className="bg-card/40 backdrop-blur-md border border-foreground/5 rounded-squircle p-4 md:p-6">
          <div className="flex items-center gap-2 mb-4">
            <BarChart2 className="w-4 h-4 text-nx-amber" />
            <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Volumen de Trading</h3>
          </div>
          <div className="h-[180px] sm:h-[200px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={priceData.slice(-30)} margin={{ top: 5, right: 5, left: -15, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.03)" />
                <XAxis dataKey="time" tick={{ fontSize: 9, fill: '#737373' }} interval="preserveStartEnd" tickLine={false} axisLine={false} />
                <YAxis tick={{ fontSize: 9, fill: '#737373' }} tickLine={false} axisLine={false} />
                <Tooltip content={<CustomTooltip />} />
                <Bar dataKey="volume" name="Volumen" radius={[4, 4, 0, 0]}>
                  {priceData.slice(-30).map((entry, index) => (
                    <Cell key={index} fill={index === priceData.slice(-30).length - 1 ? '#22d3ee' : 'rgba(34,211,238,0.25)'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Portfolio Allocation */}
        <div className="bg-card/40 backdrop-blur-md border border-foreground/5 rounded-squircle p-4 md:p-6">
          <div className="flex items-center gap-2 mb-4">
            <Layers className="w-4 h-4 text-nx-pink" />
            <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Asignación de Portfolio</h3>
          </div>
          <div className="flex flex-col sm:flex-row items-center gap-4">
            <div className="h-[180px] w-[180px] shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={portfolioData}
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={80}
                    paddingAngle={3}
                    dataKey="value"
                    stroke="none"
                  >
                    {portfolioData.map((entry, index) => (
                      <Cell key={index} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip content={<CustomTooltip />} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="flex-1 space-y-2 w-full">
              {portfolioData.map((item) => (
                <div key={item.name} className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                    <span className="text-xs font-medium text-foreground/80">{item.name}</span>
                  </div>
                  <span className="text-xs font-bold font-mono text-foreground">{item.value}%</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Order Flow Heatmap */}
      <div className="bg-card/40 backdrop-blur-md border border-foreground/5 rounded-squircle p-4 md:p-6">
        <div className="flex items-center gap-2 mb-4">
          <Zap className="w-4 h-4 text-nx-green" />
          <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Order Flow (Bids vs Asks)</h3>
        </div>
        <div className="h-[250px] sm:h-[280px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={orderFlowData} layout="vertical" margin={{ top: 5, right: 20, left: 10, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.03)" horizontal={false} />
              <XAxis type="number" tick={{ fontSize: 9, fill: '#737373' }} tickLine={false} axisLine={false} />
              <YAxis dataKey="level" type="category" tick={{ fontSize: 8, fill: '#737373' }} tickLine={false} axisLine={false} width={70} />
              <Tooltip content={<CustomTooltip />} />
              <Bar dataKey="bids" fill="#22d3ee" name="Bids" radius={[0, 4, 4, 0]} opacity={0.8} />
              <Bar dataKey="asks" fill="#ef4444" name="Asks" radius={[4, 0, 0, 4]} opacity={0.8} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};

export default HoloChartsView;
