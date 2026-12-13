import React from 'react';
import {
  Activity,
  AlertTriangle,
  Clock,
  Cpu,
  HardDrive,
  ListTree,
  MemoryStick,
  ShieldAlert,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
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
  formatDateTime,
  formatShortTime,
  formatUptime,
} from '../utils/formatters';

export default function DashboardView({
  telemetry,
  alerts = [],
  onNavigate,
  onAcknowledgeAlert,
}) {
  if (!telemetry) return null;

  const { cpu, memory, disk, system, processes = [], history = [], settings = {}, health_status } =
    telemetry;

  const cpuThreshold = Number(settings.cpu_threshold ?? 80);
  const memThreshold = Number(settings.memory_threshold ?? 85);
  const diskThreshold = Number(settings.disk_threshold ?? 90);

  const cpuSeverity = classifyMetricSeverity(cpu.percent, cpuThreshold);
  const memSeverity = classifyMetricSeverity(memory.percent, memThreshold);
  const diskSeverity = classifyMetricSeverity(disk.percent, diskThreshold);

  const chartData = history.map((point) => ({
    time: formatShortTime(point.timestamp),
    cpu: point.cpu_percent,
    memory: point.memory_percent,
    disk: point.disk_percent,
  }));

  const topProcesses = [...processes].slice(0, 5);
  const recentAlerts = alerts.slice(0, 5);

  return (
    <div className="space-y-6">
      {/* Top KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard
          title="CPU Utilization"
          value={`${cpu.percent.toFixed(1)}%`}
          percent={cpu.percent}
          severity={cpuSeverity}
          icon={Cpu}
          subtitle={`${cpu.logical_cores} logical / ${cpu.physical_cores} physical cores`}
          footer={<StatusBadge status={cpuSeverity} />}
        />

        <StatCard
          title="Memory Usage"
          value={`${memory.percent.toFixed(1)}%`}
          percent={memory.percent}
          severity={memSeverity}
          icon={MemoryStick}
          accentColor="text-indigo-400"
          subtitle={`Available: ${formatBytes(memory.available_bytes)} / ${formatBytes(memory.total_bytes)}`}
          footer={<StatusBadge status={memSeverity} />}
        />

        <StatCard
          title="Disk Utilization"
          value={`${disk.percent.toFixed(1)}%`}
          percent={disk.percent}
          severity={diskSeverity}
          icon={HardDrive}
          accentColor="text-sky-400"
          subtitle={`Free: ${formatBytes(disk.free_bytes)} of ${formatBytes(disk.total_bytes)}`}
          footer={<StatusBadge status={diskSeverity} />}
        />

        <StatCard
          title="System Uptime"
          value={formatUptime(system.uptime_seconds)}
          icon={Clock}
          accentColor="text-emerald-400"
          subtitle={`${system.hostname} (${system.architecture})`}
          footer={<span className="font-mono text-[11px] text-slate-500">{system.os_name}</span>}
        />

        <StatCard
          title="Running Processes"
          value={String(telemetry.process_count ?? processes.length)}
          icon={ListTree}
          accentColor="text-purple-400"
          subtitle="Active sampled OS tasks"
          footer={
            <button
              type="button"
              onClick={() => onNavigate('processes')}
              className="text-xs font-medium text-cyan-400 hover:text-cyan-300"
            >
              Inspect →
            </button>
          }
        />

        <StatCard
          title="Overall System Health"
          value={health_status}
          severity={health_status}
          icon={Activity}
          accentColor={
            health_status === 'Critical'
              ? 'text-rose-400'
              : health_status === 'Warning'
                ? 'text-amber-300'
                : 'text-emerald-400'
          }
          subtitle={`Unacknowledged alerts: ${telemetry.unacknowledged_alerts_count ?? 0}`}
          footer={<StatusBadge status={health_status} pulse />}
        />
      </div>

      {/* Real-time Telemetry Chart + QNX/Host Info */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="rounded-xl border border-slate-800/90 bg-[#0F1623] p-5 xl:col-span-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Real-Time CPU &amp; Memory Telemetry
              </h2>
              <p className="text-xs text-slate-400">
                Live rolling window ({chartData.length} samples, thresholds: CPU {cpuThreshold}% / RAM{' '}
                {memThreshold}%)
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-cyan-400" /> CPU %
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-indigo-400" /> Memory %
              </span>
            </div>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="cpuGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#06B6D4" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#06B6D4" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="memGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#818CF8" stopOpacity={0.3} />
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
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <ReferenceLine
                  y={cpuThreshold}
                  stroke="#F59E0B"
                  strokeDasharray="4 4"
                  strokeOpacity={0.7}
                />
                <Area
                  type="monotone"
                  dataKey="cpu"
                  name="CPU %"
                  stroke="#06B6D4"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#cpuGrad)"
                  isAnimationActive={false}
                />
                <Area
                  type="monotone"
                  dataKey="memory"
                  name="Memory %"
                  stroke="#818CF8"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#memGrad)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Target Platform & Scheduler / Host Info */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-800/90 bg-[#0F1623] p-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">Target Node Profile</h2>
            <p className="mt-0.5 text-xs text-slate-400">
              {telemetry.meta?.is_simulated
                ? 'Simulated QNX / Demo target environment'
                : 'Actual host system telemetry via psutil'}
            </p>

            <dl className="mt-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                <dt className="text-slate-400">Hostname</dt>
                <dd className="font-mono text-slate-200">{system.hostname}</dd>
              </div>
              <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                <dt className="text-slate-400">Platform</dt>
                <dd className="font-mono text-slate-200">
                  {system.os_name} {system.os_release}
                </dd>
              </div>
              <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                <dt className="text-slate-400">Architecture</dt>
                <dd className="font-mono text-slate-200">{system.architecture}</dd>
              </div>
              <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                <dt className="text-slate-400">RAM Capacity</dt>
                <dd className="font-mono text-slate-200">{formatBytes(memory.total_bytes)}</dd>
              </div>
              <div className="flex items-center justify-between pb-1">
                <dt className="text-slate-400">Active Thresholds</dt>
                <dd className="font-mono text-cyan-300">
                  {cpuThreshold}% / {memThreshold}% / {diskThreshold}%
                </dd>
              </div>
            </dl>

            {system.qnx_scheduler && (
              <div className="mt-4 rounded-lg border border-cyan-500/20 bg-cyan-500/5 p-3">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                  Simulated QNX APS Partitions
                </div>
                <div className="mt-2 space-y-1.5">
                  {system.qnx_scheduler.partitions.map((part) => (
                    <div key={part.name} className="flex items-center justify-between text-xs">
                      <span className="font-mono text-slate-300">{part.name}</span>
                      <span className="font-mono text-slate-400">
                        {part.used_percent}% / {part.budget_percent}% budget
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="mt-4 w-full rounded-lg border border-slate-700 bg-[#151F30] px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-cyan-500/40 hover:text-cyan-300"
          >
            Configure Mode &amp; Thresholds
          </button>
        </div>
      </div>

      {/* Bottom split: Top Processes & Recent Alerts */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {/* Top Processes */}
        <div className="rounded-xl border border-slate-800/90 bg-[#0F1623] p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">Top Resource Consumers</h2>
            <button
              type="button"
              onClick={() => onNavigate('processes')}
              className="text-xs font-medium text-cyan-400 hover:text-cyan-300"
            >
              View all processes →
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 pr-3 font-medium">PID</th>
                  <th className="py-2 pr-3 font-medium">Process</th>
                  <th className="py-2 pr-3 text-right font-medium">CPU %</th>
                  <th className="py-2 text-right font-medium">RAM %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {topProcesses.map((proc) => (
                  <tr key={proc.pid} className="hover:bg-slate-800/30">
                    <td className="py-2.5 pr-3 font-mono text-slate-400">{proc.pid}</td>
                    <td className="py-2.5 pr-3 font-medium text-slate-200">{proc.name}</td>
                    <td className="py-2.5 pr-3 text-right font-mono text-cyan-300 tabular-nums">
                      {proc.cpu_percent.toFixed(1)}%
                    </td>
                    <td className="py-2.5 text-right font-mono text-indigo-300 tabular-nums">
                      {proc.memory_percent.toFixed(2)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Recent Alerts */}
        <div className="rounded-xl border border-slate-800/90 bg-[#0F1623] p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <ShieldAlert className="h-4 w-4 text-amber-400" />
              Recent Alert Events
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('alerts')}
              className="text-xs font-medium text-cyan-400 hover:text-cyan-300"
            >
              Manage alerts →
            </button>
          </div>

          {recentAlerts.length === 0 ? (
            <div className="flex h-40 flex-col items-center justify-center rounded-lg border border-dashed border-slate-800 text-center text-xs text-slate-500">
              <AlertTriangle className="mb-2 h-5 w-5 text-slate-600" />
              No threshold alerts recorded yet.
            </div>
          ) : (
            <div className="space-y-2.5">
              {recentAlerts.map((alert) => (
                <div
                  key={alert.id}
                  className="flex items-start justify-between gap-3 rounded-lg border border-slate-800/80 bg-[#0B101B] p-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={alert.severity} />
                      <span className="text-xs font-semibold text-slate-200">{alert.resource}</span>
                      <span className="font-mono text-[11px] text-slate-500">
                        {formatDateTime(alert.timestamp)}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-xs text-slate-300">{alert.message}</p>
                  </div>
                  {!alert.acknowledged ? (
                    <button
                      type="button"
                      onClick={() => onAcknowledgeAlert(alert.id)}
                      className="shrink-0 rounded border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-medium text-cyan-300 hover:bg-cyan-500/20"
                    >
                      Ack
                    </button>
                  ) : (
                    <span className="shrink-0 text-[11px] text-slate-500">Acked</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
