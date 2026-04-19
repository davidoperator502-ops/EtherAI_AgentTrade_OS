import React from 'react';

interface MetricCardProps {
  title: string;
  value: string;
  highlight?: 'cyan' | 'amber' | 'pink' | 'green';
}

const MetricCard: React.FC<MetricCardProps> = ({ title, value, highlight = 'cyan' }) => {
  const highlightMap = {
    cyan: 'border-nx-cyan/20 shadow-[0_0_15px_hsl(187_82%_53%/0.05)]',
    amber: 'border-nx-amber/20 shadow-[0_0_15px_hsl(38_92%_50%/0.05)]',
    pink: 'border-nx-pink/20 shadow-[0_0_15px_hsl(330_81%_60%/0.05)]',
    green: 'border-nx-green/20 shadow-[0_0_15px_hsl(142_71%_45%/0.05)]',
  };

  const valueColorMap = {
    cyan: 'text-nx-cyan',
    amber: 'text-nx-amber',
    pink: 'text-nx-pink',
    green: 'text-nx-green',
  };

  return (
    <div className={`bg-card/40 backdrop-blur-md border ${highlightMap[highlight]} rounded-squircle p-4 min-w-[140px] shrink-0`}>
      <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold mb-1">{title}</p>
      <p className={`text-lg font-black font-mono ${valueColorMap[highlight]}`}>{value}</p>
    </div>
  );
};

export default MetricCard;
