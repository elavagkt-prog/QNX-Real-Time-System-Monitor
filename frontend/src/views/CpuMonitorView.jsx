import React from 'react';
import { AlertTriangle, Cpu, Gauge, Zap } from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import StatCard from '../components/StatCard';
import StatusBadge from '../components/StatusBadge';
import { classifyMetricSeverity, formatShortTime } from '../utils/formatters';

export default function CpuMonitorView({ telemetry }) {
  if (!telemetry) return null;

  const { cpu, history = [], settings = {} } = telemetry;
  const threshold = Number(settings.cpu_threshold ?? 80);
  const severity = classifyMetricSeverity(cpu.percent, threshold);
  const isHighCpu = cpu.percent > threshold;

  const chartData = history.map((point) => ({
    time: formatShortTime(point.timestamp),
    cpu: point.cpu_percent,
  }));

  const perCore = cpu.per_core || [];

  return (
    <div className="space-y-6">
      {isHighCpu && (
        <div
          className={`flex items-center gap-3 rounded-xl border p-4 text-sm ${
            severity === 'Critical'
              ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
              : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
          }`}
        >
          <AlertTriangle className="h-5 w-5 shrink-0" />
          <div>
            <span className="font-semibold">High CPU Utilization Detected:</span> Current load is{' '}
            <span className="font-mono font-bold">{cpu.percent.toFixed(1)}%</span>, exceeding the{' '}
            <span className="font-mono">{threshold}%</span> alert threshold.
          </div>
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Aggregate CPU Load"
          value={`${cpu.percent.toFixed(1)}%`}
          percent={cpu.percent}
          severity={severity}
          icon={Cpu}
          subtitle={`Alert threshold: > ${threshold}%`}
          footer={<StatusBadge status={severity} pulse />}
        />
        <StatCard
          title="Processor Cores"
          value={`${cpu.logical_cores} Logical`}
          icon={Gauge}
          accentColor="text-sky-400"
          subtitle={`${cpu.physical_cores} physical core(s)`}
        />
        <StatCard
          title="Clock Frequency"
          value={cpu.freq_mhz ? `${cpu.freq_mhz.toFixed(0)} MHz` : 'N/A'}
          icon={Zap}
          accentColor="text-purple-400"
          subtitle={cpu.max_freq_mhz ? `Max: ${cpu.max_freq_mhz.toFixed(0)} MHz` : 'Dynamic scaling'}
        />
        <StatCard
          title="Load Average"
          value={cpu.load_avg ? cpu.load_avg.join(' / ') : 'Host N/A'}
          icon={Cpu}
          accentColor="text-emerald-400"
          subtitle={cpu.load_avg ? '1m / 5m / 15m load' : 'Not exposed on Windows host'}
        />
      </div>

      {/* CPU History Line Chart */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0F1623] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">CPU Utilization History</h2>
            <p className="text-xs text-slate-400">
              Dashed line indicates configured {threshold}% alert threshold
            </p>
          </div>
          <StatusBadge status={severity} size="md" />
        </div>

        <div className="h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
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
              <Line
                type="monotone"
                dataKey="cpu"
                name="CPU Usage %"
                stroke="#06B6D4"
                strokeWidth={2.5}
                dot={false}
                activeDot={{ r: 5 }}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Per-core breakdown */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0F1623] p-5">
        <h2 className="mb-4 text-sm font-semibold text-slate-100">
          Per-Core Utilization ({perCore.length} cores)
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {perCore.map((val, idx) => {
            const coreSev = classifyMetricSeverity(val, threshold);
            const barColor =
              coreSev === 'Critical'
                ? 'bg-rose-500'
                : coreSev === 'Warning'
                  ? 'bg-amber-400'
                  : 'bg-cyan-400';
            return (
              <div
                key={idx}
                className="rounded-lg border border-slate-800 bg-[#0B101B] p-3.5"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono text-slate-400">CORE {idx}</span>
                  <span className="font-mono font-semibold text-slate-100 tabular-nums">
                    {val.toFixed(1)}%
                  </span>
                </div>
                <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                    style={{ width: `${Math.min(100, Math.max(0, val))}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
