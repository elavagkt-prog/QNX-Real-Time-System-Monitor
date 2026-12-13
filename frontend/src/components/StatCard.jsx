import React from 'react';
import { getSeverityStyle } from '../utils/formatters';

export default function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  percent = null,
  severity = 'Normal',
  accentColor = 'text-cyan-400',
  footer = null,
}) {
  const sevStyle = getSeverityStyle(severity);

  return (
    <div
      className={`rounded-xl border border-slate-800/90 bg-[#0F1623] p-5 transition-all duration-200 hover:border-slate-700 ${sevStyle.glow}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">{title}</p>
          <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-slate-50 tabular-nums">
            {value}
          </p>
        </div>
        {Icon && (
          <div className={`rounded-lg border border-slate-800 bg-[#151F30] p-2.5 ${accentColor}`}>
            <Icon className="h-5 w-5" />
          </div>
        )}
      </div>

      {percent !== null && (
        <div className="mt-4">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                severity === 'Normal' ? 'bg-cyan-400' : sevStyle.bar
              }`}
              style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
            />
          </div>
        </div>
      )}

      <div className="mt-3 flex items-center justify-between gap-2 text-xs text-slate-400">
        <span className="truncate">{subtitle}</span>
        {footer}
      </div>
    </div>
  );
}
