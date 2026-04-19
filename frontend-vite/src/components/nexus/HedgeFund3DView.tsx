import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, Text, Float, RoundedBox, Line } from '@react-three/drei';
import * as THREE from 'three';
import { TrendingUp, TrendingDown, Shield, Zap, Target, DollarSign } from 'lucide-react';

interface Portfolio {
  id: string;
  name: string;
  balance: number;
  initialBalance: number;
  mode: string;
  symbols: string[];
  maxDrawdownPct: number;
  isActive: boolean;
}

interface FundBarProps {
  portfolio: Portfolio;
  index: number;
  maxBalance: number;
}

const FundBar: React.FC<FundBarProps> = ({ portfolio, index, maxBalance }) => {
  const meshRef = useRef<THREE.Mesh>(null);
  const [hovered, setHovered] = useState(false);
  
  const roi = ((portfolio.balance - portfolio.initialBalance) / portfolio.initialBalance) * 100;
  const isProfitable = roi >= 0;
  const height = Math.max(0.2, (portfolio.balance / maxBalance) * 4);
  
  const xPos = (index - 1.5) * 2.5;
  
  const getColor = () => {
    if (!portfolio.isActive) return '#6b7280';
    switch (portfolio.mode) {
      case 'Aggressive': return '#ef4444';
      case 'Conservative': return '#3b82f6';
      default: return '#f59e0b';
    }
  };
  
  useFrame((state) => {
    if (meshRef.current && hovered) {
      meshRef.current.rotation.y += 0.02;
    }
  });
  
  return (
    <group position={[xPos, 0, 0]}>
      <Float speed={1.5} rotationIntensity={0.2} floatIntensity={0.3}>
        <RoundedBox
          ref={meshRef}
          args={[1.5, height, 1.5]}
          radius={0.1}
          smoothness={4}
          position={[0, height / 2, 0]}
          onPointerOver={() => setHovered(true)}
          onPointerOut={() => setHovered(false)}
          scale={hovered ? 1.1 : 1}
        >
          <meshStandardMaterial
            color={getColor()}
            emissive={getColor()}
            emissiveIntensity={hovered ? 0.5 : 0.2}
            roughness={0.3}
            metalness={0.7}
            transparent
            opacity={portfolio.isActive ? 1 : 0.5}
          />
        </RoundedBox>
        
        <Text
          position={[0, height + 0.5, 0]}
          fontSize={0.25}
          color="white"
          anchorX="center"
          anchorY="middle"
        >
          {portfolio.name}
        </Text>
        
        <Text
          position={[0, height + 0.8, 0]}
          fontSize={0.18}
          color={isProfitable ? '#10b981' : '#ef4444'}
          anchorX="center"
          anchorY="middle"
        >
          {isProfitable ? '+' : ''}{roi.toFixed(2)}%
        </Text>
        
        <Text
          position={[0, -0.3, 0]}
          fontSize={0.15}
          color="#9ca3af"
          anchorX="center"
          anchorY="middle"
        >
          ${portfolio.balance.toLocaleString(undefined, { maximumFractionDigits: 0 })}
        </Text>
      </Float>
      
      <mesh position={[xPos, -0.5, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[2, 2]} />
        <meshStandardMaterial color="#1f2937" transparent opacity={0.5} />
      </mesh>
    </group>
  );
};

const HeatmapCell: React.FC<{ symbol: string; exposure: number; maxExp: number; position: [number, number, number] }> = ({ 
  symbol, exposure, maxExp, position 
}) => {
  const intensity = Math.min(exposure / maxExp, 1);
  const color = new THREE.Color().setHSL(0.3 - intensity * 0.3, 0.8, 0.5);
  
  return (
    <group position={position}>
      <mesh>
        <boxGeometry args={[0.8, 0.1, 0.8]} />
        <meshStandardMaterial color={color} />
      </mesh>
      <Text
        position={[0, 0.15, 0]}
        fontSize={0.15}
        color="white"
        anchorX="center"
      >
        {symbol.replace('USDT', '')}
      </Text>
    </group>
  );
};

const Scene: React.FC<{ portfolios: Portfolio[] }> = ({ portfolios }) => {
  const maxBalance = useMemo(() => Math.max(...portfolios.map(p => p.balance), 1), [portfolios]);
  
  const symbolExposure = useMemo(() => {
    const exposure: Record<string, number> = {};
    portfolios.forEach(p => {
      p.symbols.forEach(s => {
        exposure[s] = (exposure[s] || 0) + p.balance;
      });
    });
    return exposure;
  }, [portfolios]);
  
  const maxExp = useMemo(() => Math.max(...Object.values(symbolExposure), 1), [symbolExposure]);
  
  return (
    <>
      <ambientLight intensity={0.4} />
      <pointLight position={[10, 10, 10]} intensity={1} />
      <pointLight position={[-10, -10, -10]} intensity={0.5} />
      
      {portfolios.map((p, i) => (
        <FundBar key={p.id} portfolio={p} index={i} maxBalance={maxBalance} />
      ))}
      
      <gridHelper args={[20, 20, '#374151', '#1f2937']} position={[0, -0.5, 0]} />
      <OrbitControls enablePan={false} minPolarAngle={Math.PI / 4} maxPolarAngle={Math.PI / 2} />
    </>
  );
};

export default function HedgeFund3DView() {
  const [portfolios, setPortfolios] = useState<Portfolio[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('http://158.180.47.254:3001/api/admin/portfolios')
      .then(res => res.json())
      .then(data => {
        setPortfolios(data.portfolios || []);
        setLoading(false);
      })
      .catch(console.error);

    const socket = (window as any).io?.('');
    if (socket) {
      socket.on('portfolios_updated', (data: Portfolio[]) => setPortfolios(data));
      socket.on('omni_state_update', (data: any) => {
        if (data.portfolios) setPortfolios(data.portfolios);
      });
      return () => {
        socket.off('portfolios_updated');
        socket.off('omni_state_update');
      };
    }
  }, []);

  const totalEquity = portfolios.reduce((sum, p) => sum + p.balance, 0);
  const totalInitial = portfolios.reduce((sum, p) => sum + p.initialBalance, 0);
  const totalROI = ((totalEquity - totalInitial) / totalInitial) * 100;
  const activeFunds = portfolios.filter(p => p.isActive).length;

  if (loading) {
    return (
      <div className="bg-[#1C1C1E] border border-[#2C2C2E] rounded-3xl p-6 shadow-2xl h-[500px] flex items-center justify-center">
        <div className="animate-pulse text-[#32D74B]">Cargando Hedge Fund 3D...</div>
      </div>
    );
  }

  return (
    <div className="bg-[#1C1C1E] border border-[#2C2C2E] rounded-3xl p-6 shadow-2xl">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-bold text-[#32D74B] flex items-center gap-2">
          <Zap className="w-5 h-5" />
          HEDGE FUND 3D MATRIX
        </h3>
        <div className="flex items-center gap-4 text-xs font-mono">
          <div className="flex items-center gap-1 text-[#8E8E93]">
            <Target className="w-3 h-3" />
            {activeFunds}/{portfolios.length} ACTIVOS
          </div>
          <div className={`flex items-center gap-1 ${totalROI >= 0 ? 'text-[#32D74B]' : 'text-[#FF453A]'}`}>
            {totalROI >= 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
            TOTAL: {totalROI >= 0 ? '+' : ''}{totalROI.toFixed(2)}%
          </div>
        </div>
      </div>

      <div className="h-[400px] rounded-xl overflow-hidden bg-gradient-to-b from-[#0a0a0a] to-[#1a1a1a]">
        <Canvas camera={{ position: [0, 3, 8], fov: 50 }}>
          <Scene portfolios={portfolios} />
        </Canvas>
      </div>

      <div className="grid grid-cols-4 gap-2 mt-4">
        {portfolios.map(p => {
          const roi = ((p.balance - p.initialBalance) / p.initialBalance) * 100;
          return (
            <div key={p.id} className={`p-2 rounded-lg ${p.isActive ? 'bg-[#2C2C2E]' : 'bg-[#1C1C1E] opacity-50'}`}>
              <div className="text-xs text-[#8E8E93] truncate">{p.name}</div>
              <div className={`text-sm font-bold ${roi >= 0 ? 'text-[#32D74B]' : 'text-[#FF453A]'}`}>
                {roi >= 0 ? '+' : ''}{roi.toFixed(1)}%
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
