import React from 'react';
import { AlertTriangle, Database, Layers, MemoryStick } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import StatCard from '../components/StatCard';
import StatusBadge from '../components/StatusBadge';
import { classifyMetricSeverity, formatBytes, formatShortTime } from '../utils/formatters';

export default function MemoryMonitorView({ telemetry }) {
  if (!telemetry) return null;

  const { memory, history = [], settings = {} } = telemetry;
  const threshold = Number(settings.memory_threshold ?? 85);
  const severity = classifyMetricSeverity(memory.percent, threshold);
  const isHighMem = memory.percent > threshold;

  const chartData = history.map((point) => ({
    time: formatShortTime(point.timestamp),
    memory: point.memory_percent,
  }));

  return (
    <div className="space-y-6">
      {isHighMem && (
        <div
          className={`flex items-center gap-3 rounded-xl border p-4 text-sm ${
            severity === 'Critical'
              ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
              : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
          }`}
        >
          <AlertTriangle className="h-5 w-5 shrink-0" />
          <div>
            <span className="font-semibold">Memory Pressure Alert:</span> RAM utilization is{' '}
            <span className="font-mono font-bold">{memory.percent.toFixed(1)}%</span> (threshold:{' '}
            <span className="font-mono">{threshold}%</span>).
          </div>
        </div>
      )}

      {/* RAM Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="RAM Utilization"
          value={`${memory.percent.toFixed(1)}%`}
          percent={memory.percent}
          severity={severity}
          icon={MemoryStick}
          accentColor="text-indigo-400"
          subtitle={`Alert threshold: > ${threshold}%`}
          footer={<StatusBadge status={severity} pulse />}
        />
        <StatCard
          title="Total RAM"
          value={formatBytes(memory.total_bytes)}
          icon={Database}
          accentColor="text-cyan-400"
          subtitle="Installed physical memory"
        />
        <StatCard
          title="Used RAM"
          value={formatBytes(memory.used_bytes)}
          icon={Layers}
          accentColor="text-amber-300"
          subtitle="Active & wired allocations"
        />
        <StatCard
          title="Available RAM"
          value={formatBytes(memory.available_bytes)}
          icon={MemoryStick}
          accentColor="text-emerald-400"
          subtitle={`Swap: ${formatBytes(memory.swap_used_bytes)} / ${formatBytes(memory.swap_total_bytes)}`}
        />
      </div>

      {/* Allocation Bar */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0F1623] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">Physical Memory Allocation</h2>
            <p className="text-xs text-slate-400">
              {formatBytes(memory.used_bytes)} used of {formatBytes(memory.total_bytes)} total
            </p>
          </div>
          <span className="font-mono text-lg font-semibold text-indigo-300 tabular-nums">
            {memory.percent.toFixed(1)}%
          </span>
        </div>

        <div className="mt-4 h-4 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              severity === 'Critical'
                ? 'bg-rose-500'
                : severity === 'Warning'
                  ? 'bg-amber-400'
                  : 'bg-indigo-500'
            }`}
            style={{ width: `${Math.min(100, Math.max(0, memory.percent))}%` }}
          />
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between text-xs text-slate-400">
          <span>Used: {formatBytes(memory.used_bytes)}</span>
          <span>Available: {formatBytes(memory.available_bytes)}</span>
          <span>
            Swap Usage: {memory.swap_percent?.toFixed(1) ?? '0.0'}% ({formatBytes(memory.swap_used_bytes)})
          </span>
        </div>
      </div>

      {/* Memory History Chart */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0F1623] p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">Memory Usage History</h2>
            <p className="text-xs text-slate-400">
              Rolling SQLite telemetry with {threshold}% threshold line
            </p>
          </div>
          <StatusBadge status={severity} size="md" />
        </div>

        <div className="h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
              <defs>
                <linearGradient id="memHistoryGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#818CF8" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#818CF8" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
              <XAxis dataKey="time" stroke="#64748B" tick={{ fontSize: 11 }} minTickGap={24} />
              <YAxis domain={[0, 100]} stroke="#64748B" tick={{ fontSize: 11 }} unit="%" />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0B101B',
                  borderColor: '#1E293B',
                  borderRadius: '0.5rem',
                  fontSize: '12px',
                }}
              />
              <ReferenceLine
                y={threshold}
                stroke="#F59E0B"
                strokeDasharray="5 5"
                label={{
                  value: `Threshold ${threshold}%`,
                  position: 'insideTopRight',
                  fill: '#F59E0B',
                  fontSize: 11,
                }}
              />
              <Area
                type="monotone"
                dataKey="memory"
                name="Memory %"
                stroke="#818CF8"
                strokeWidth={2.5}
                fillOpacity={1}
                fill="url(#memHistoryGrad)"
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
