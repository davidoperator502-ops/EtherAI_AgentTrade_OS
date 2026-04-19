import React, { useState, useEffect, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, Text, Float } from '@react-three/drei';
import * as THREE from 'three';
import { TrendingUp, TrendingDown, Loader2 } from 'lucide-react';

interface Position3D {
  symbol: string;
  size: number;
  entryPrice: number;
  currentPrice: number;
  pnl: number;
  color: string;
}

interface CryptoOrbProps {
  position: Position3D;
  onClick: () => void;
}

const CryptoOrb: React.FC<CryptoOrbProps> = ({ position, onClick }) => {
  const meshRef = useRef<THREE.Mesh>(null);
  const [hovered, setHovered] = useState(false);
  
  useFrame((state) => {
    if (meshRef.current) {
      meshRef.current.rotation.x += 0.01;
      meshRef.current.rotation.y += 0.01;
      meshRef.current.position.y = Math.sin(state.clock.elapsedTime + position.size * 10) * 0.2;
    }
  });

  const size = 0.3 + position.size * 0.5;
  const isProfitable = position.pnl >= 0;

  return (
    <Float speed={2} rotationIntensity={0.5} floatIntensity={0.5}>
      <mesh
        ref={meshRef}
        position={[position.size * 2, 0, 0]}
        onClick={onClick}
        onPointerOver={() => setHovered(true)}
        onPointerOut={() => setHovered(false)}
        scale={hovered ? 1.2 : 1}
      >
        <sphereGeometry args={[size, 32, 32]} />
        <meshStandardMaterial
          color={isProfitable ? '#10b981' : '#ef4444'}
          emissive={isProfitable ? '#10b981' : '#ef4444'}
          emissiveIntensity={hovered ? 0.8 : 0.3}
          roughness={0.2}
          metalness={0.8}
        />
      </mesh>
      <Text
        position={[position.size * 2, size + 0.5, 0]}
        fontSize={0.2}
        color="white"
        anchorX="center"
        anchorY="middle"
      >
        {position.symbol.replace('USDT', '')}
      </Text>
      <Text
        position={[position.size * 2, size + 0.8, 0]}
        fontSize={0.15}
        color={isProfitable ? '#10b981' : '#ef4444'}
        anchorX="center"
        anchorY="middle"
      >
        {position.pnl >= 0 ? '+' : ''}{position.pnl.toFixed(2)}
      </Text>
    </Float>
  );
};

const GridFloor: React.FC = () => {
  return (
    <gridHelper args={[20, 20, '#1e293b', '#1e293b']} position={[0, -1, 0]} />
  );
};

export const Portfolio3DView: React.FC = () => {
  const [positions, setPositions] = useState<Position3D[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedPos, setSelectedPos] = useState<Position3D | null>(null);

  useEffect(() => {
    const fetchPositions = async () => {
      try {
        const posRes = await fetch('http://158.180.47.254:3001/api/positions');
        const balanceRes = await fetch('http://158.180.47.254:3001/api/balance');
        const priceRes = await fetch('http://158.180.47.254:3001/api/ticker/BTC');
        
        const posData = await posRes.json();
        const balanceData = await balanceRes.json();
        const priceData = await priceRes.json();
        
        const colors = ['#f7931a', '#627eea', '#14f195', '#f3ba2f', '#0033ad', '#00aa44'];
        
        const mappedPositions: Position3D[] = (posData || []).map((p: any, i: number) => {
          const symbolKey = p.symbol;
          const priceMultiplier = symbolKey === 'BTCUSDT' ? 1 : 
                                 symbolKey === 'ETHUSDT' ? 0.05 : 0.002;
          return {
            symbol: p.symbol,
            size: p.size,
            entryPrice: p.entryPrice,
            currentPrice: priceData.price * priceMultiplier,
            pnl: p.unrealizedPnl || 0,
            color: colors[i % colors.length]
          };
        });
        
        setPositions(mappedPositions);
      } catch (error) {
        console.error('Error fetching positions:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchPositions();
    const interval = setInterval(fetchPositions, 5000);
    return () => clearInterval(interval);
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="w-8 h-8 text-cyan-400 animate-spin" />
        <span className="ml-3 text-slate-400">Loading 3D Portfolio...</span>
      </div>
    );
  }

  return (
    <div className="w-full h-full relative">
      <Canvas camera={{ position: [5, 5, 5], fov: 50 }}>
        <ambientLight intensity={0.5} />
        <pointLight position={[10, 10, 10]} intensity={1} />
        <pointLight position={[-10, -10, -10]} intensity={0.5} color="#06b6d4" />
        
        <GridFloor />
        
        {positions.map((pos, i) => (
          <CryptoOrb
            key={pos.symbol}
            position={pos}
            onClick={() => setSelectedPos(pos)}
          />
        ))}
        
        <OrbitControls enablePan={true} enableZoom={true} enableRotate={true} />
      </Canvas>
      
      <div className="absolute top-4 left-4 bg-black/80 border border-slate-700 rounded-xl p-4 max-w-xs">
        <h3 className="text-lg font-bold text-white mb-2">Portfolio 3D</h3>
        {positions.length > 0 ? (
          <div className="space-y-2">
            {positions.map((pos) => (
              <div key={pos.symbol} className="flex items-center justify-between text-sm">
                <span className="text-slate-400">{pos.symbol.replace('USDT', '')}</span>
                <span className={`flex items-center gap-1 ${pos.pnl >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                  {pos.pnl >= 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                  ${pos.pnl.toFixed(2)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-slate-500 text-sm">No positions open</p>
        )}
      </div>
      
      {selectedPos && (
        <div className="absolute bottom-4 left-4 bg-black/80 border border-cyan-500/50 rounded-xl p-4">
          <h4 className="text-cyan-400 font-bold">{selectedPos.symbol.replace('USDT', '')}</h4>
          <p className="text-white">Size: {selectedPos.size}</p>
          <p className="text-white">Entry: ${selectedPos.entryPrice.toFixed(2)}</p>
          <p className={selectedPos.pnl >= 0 ? 'text-emerald-400' : 'text-red-400'}>
            PnL: ${selectedPos.pnl.toFixed(2)}
          </p>
        </div>
      )}
    </div>
  );
};
