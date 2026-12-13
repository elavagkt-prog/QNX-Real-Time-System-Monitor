import React from 'react';
import { AlertTriangle, HardDrive, Layers } from 'lucide-react';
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
import {
  classifyMetricSeverity,
  formatBytes,
  formatShortTime,
  getSeverityStyle,
} from '../utils/formatters';

export default function DiskMonitorView({ telemetry }) {
  if (!telemetry) return null;

  const { disk, history = [], settings = {} } = telemetry;
  const threshold = Number(settings.disk_threshold ?? 90);
  const severity = classifyMetricSeverity(disk.percent, threshold);
  const partitions = disk.partitions || [];
  const isHighDisk = disk.percent > threshold || partitions.some((p) => p.percent > threshold);

  const chartData = history.map((point) => ({
    time: formatShortTime(point.timestamp),
    disk: point.disk_percent,
  }));

  return (
    <div className="space-y-6">
      {isHighDisk && (
        <div
          className={`flex items-center gap-3 rounded-xl border p-4 text-sm ${
            severity === 'Critical'
              ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
              : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
          }`}
        >
          <AlertTriangle className="h-5 w-5 shrink-0" />
          <div>
            <span className="font-semibold">Storage Capacity Alert:</span> Disk utilization has
            crossed the <span className="font-mono">{threshold}%</span> threshold.
          </div>
        </div>
      )}

      {/* Disk Summary KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Aggregate Disk Usage"
          value={`${disk.percent.toFixed(1)}%`}
          percent={disk.percent}
          severity={severity}
          icon={HardDrive}
          accentColor="text-sky-400"
          subtitle={`Alert threshold: > ${threshold}%`}
          footer={<StatusBadge status={severity} pulse />}
        />
        <StatCard
          title="Total Storage"
          value={formatBytes(disk.total_bytes)}
          icon={Layers}
          accentColor="text-cyan-400"
          subtitle={`${partitions.length} mounted partition(s)`}
        />
        <StatCard
          title="Used Space"
          value={formatBytes(disk.used_bytes)}
          icon={HardDrive}
          accentColor="text-amber-300"
          subtitle="Allocated filesystem blocks"
        />
        <StatCard
          title="Free Space"
          value={formatBytes(disk.free_bytes)}
          icon={HardDrive}
          accentColor="text-emerald-400"
          subtitle="Available storage capacity"
        />
      </div>

      {/* Partition Progress Bars */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0F1623] p-5">
        <h2 className="mb-4 text-sm font-semibold text-slate-100">
          Mounted Volumes &amp; Filesystems
        </h2>
        <div className="space-y-4">
          {partitions.map((part) => {
            const pSev = classifyMetricSeverity(part.percent, threshold);
            const sevStyle = getSeverityStyle(pSev);
            return (
              <div
                key={`${part.device}-${part.mountpoint}`}
                className="rounded-xl border border-slate-800 bg-[#0B101B] p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-semibold text-slate-100">
                        {part.mountpoint}
                      </span>
                      <span className="rounded border border-slate-700 bg-slate-800/70 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                        {part.fstype}
                      </span>
                      <StatusBadge status={pSev} />
                    </div>
                    <p className="mt-1 font-mono text-xs text-slate-500">{part.device}</p>
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-lg font-semibold text-slate-100 tabular-nums">
                      {part.percent.toFixed(1)}%
                    </div>
                    <div className="text-xs text-slate-400">
                      {formatBytes(part.used_bytes)} / {formatBytes(part.total_bytes)}
                    </div>
                  </div>
                </div>

                <div className="mt-3 h-3 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      pSev === 'Normal' ? 'bg-sky-400' : sevStyle.bar
                    }`}
                    style={{ width: `${Math.min(100, Math.max(0, part.percent))}%` }}
                  />
                </div>

                <div className="mt-2 flex items-center justify-between text-xs text-slate-400">
                  <span>Used: {formatBytes(part.used_bytes)}</span>
                  <span>Free: {formatBytes(part.free_bytes)}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Disk History Chart */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0F1623] p-5">
        <h2 className="mb-1 text-sm font-semibold text-slate-100">Disk Utilization Trend</h2>
        <p className="mb-4 text-xs text-slate-400">
          Historical disk consumption against {threshold}% alert threshold
        </p>
        <div className="h-64 w-full">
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
              <ReferenceLine y={threshold} stroke="#F43F5E" strokeDasharray="5 5" />
              <Line
                type="monotone"
                dataKey="disk"
                name="Disk %"
                stroke="#38BDF8"
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
