
import React from 'react';

interface StatsCardProps {
  label: string;
  value: string | number;
  subValue?: string;
  icon?: React.ReactNode;
  trend?: 'up' | 'down' | 'neutral';
  color?: string;
}

export const StatsCard: React.FC<StatsCardProps> = ({ label, value, subValue, icon, trend, color }) => {
  return (
    <div className="glass p-5 rounded-2xl flex flex-col justify-between">
      <div className="flex justify-between items-start mb-4">
        <div className="p-2 rounded-xl bg-slate-800/50">
          {icon}
        </div>
        {trend && (
          <span className={`text-xs font-medium px-2 py-1 rounded-full ${
            trend === 'up' ? 'bg-green-500/20 text-green-400' : 
            trend === 'down' ? 'bg-red-500/20 text-red-400' : 
            'bg-slate-500/20 text-slate-400'
          }`}>
            {trend === 'up' ? '↑' : trend === 'down' ? '↓' : '→'}
          </span>
        )}
      </div>
      <div>
        <p className="text-slate-400 text-sm font-medium">{label}</p>
        <div className="flex items-baseline gap-2">
          <h3 className="text-2xl font-bold mt-1 text-white">{value}</h3>
          {subValue && <span className="text-xs text-slate-500">{subValue}</span>}
        </div>
      </div>
    </div>
  );
};
