import React from 'react';
import { LucideIcon } from 'lucide-react';

interface TimelineNodeProps {
  active: boolean;
  title: string;
  desc: string;
  icon: LucideIcon;
  color?: 'cyan' | 'amber' | 'neutral';
  pulse?: boolean;
}

const TimelineNode: React.FC<TimelineNodeProps> = ({ active, title, desc, icon: Icon, color = 'neutral', pulse = false }) => {
  const colorMap = {
    cyan: 'border-nx-cyan/40 bg-nx-cyan/10 text-nx-cyan',
    amber: 'border-nx-amber/40 bg-nx-amber/10 text-nx-amber',
    neutral: 'border-foreground/20 bg-foreground/5 text-foreground/70',
  };

  const lineColor = {
    cyan: 'bg-nx-cyan/30',
    amber: 'bg-nx-amber/30',
    neutral: 'bg-foreground/10',
  };

  return (
    <div className={`relative pl-10 transition-all duration-500 ${active ? 'opacity-100' : 'opacity-30'}`}>
      <div className={`absolute left-0 top-0 w-7 h-7 rounded-full border-2 flex items-center justify-center ${colorMap[color]} ${pulse ? 'animate-pulse-slow' : ''}`}>
        <Icon className="w-3.5 h-3.5" />
      </div>
      <div className="absolute left-[13px] top-7 w-[2px] h-full bg-gradient-to-b from-foreground/10 to-transparent" />
      <h4 className="text-sm font-bold text-foreground mb-1">{title}</h4>
      <p className="text-xs text-muted-foreground leading-relaxed">{desc}</p>
    </div>
  );
};

export default TimelineNode;
