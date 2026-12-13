import React, { useMemo, useState } from 'react';
import { Bell, CheckCheck, CheckCircle2, ShieldAlert } from 'lucide-react';
import StatusBadge from '../components/StatusBadge';
import { formatDateTime } from '../utils/formatters';

export default function AlertsView({
  alerts = [],
  onAcknowledge,
  onAcknowledgeAll,
  onRefreshAlerts,
}) {
  const [severityFilter, setSeverityFilter] = useState('All');
  const [ackFilter, setAckFilter] = useState('all');

  const counts = useMemo(() => {
    return {
      total: alerts.length,
      unacked: alerts.filter((a) => !a.acknowledged).length,
      critical: alerts.filter((a) => a.severity === 'Critical').length,
      warning: alerts.filter((a) => a.severity === 'Warning').length,
      normal: alerts.filter((a) => a.severity === 'Normal').length,
    };
  }, [alerts]);

  const filtered = useMemo(() => {
    return alerts.filter((a) => {
      if (severityFilter !== 'All' && a.severity !== severityFilter) return false;
      if (ackFilter === 'unacked' && a.acknowledged) return false;
      if (ackFilter === 'acked' && !a.acknowledged) return false;
      return true;
    });
  }, [alerts, severityFilter, ackFilter]);

  return (
    <div className="space-y-6">
      {/* Summary Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-[#0F1623] p-4">
          <div className="text-xs text-slate-400">Unacknowledged</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-rose-400 tabular-nums">
            {counts.unacked}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0F1623] p-4">
          <div className="text-xs text-slate-400">Critical Alerts</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-rose-300 tabular-nums">
            {counts.critical}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0F1623] p-4">
          <div className="text-xs text-slate-400">Warning Alerts</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-amber-300 tabular-nums">
            {counts.warning}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#0F1623] p-4">
          <div className="text-xs text-slate-400">Normal / Recovered</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-emerald-400 tabular-nums">
            {counts.normal}
          </div>
        </div>
      </div>

      {/* Filter & Actions Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/90 bg-[#0F1623] p-4">
        <div className="flex flex-wrap items-center gap-2">
          {['All', 'Critical', 'Warning', 'Normal'].map((sev) => (
            <button
              key={sev}
              type="button"
              onClick={() => setSeverityFilter(sev)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                severityFilter === sev
                  ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300'
                  : 'border-slate-800 bg-[#0B101B] text-slate-400 hover:text-slate-200'
              }`}
            >
              {sev}
            </button>
          ))}

          <select
            value={ackFilter}
            onChange={(e) => setAckFilter(e.target.value)}
            className="ml-1 rounded-lg border border-slate-800 bg-[#0B101B] px-3 py-1.5 text-xs text-slate-200 focus:border-cyan-500/60 focus:outline-none"
            aria-label="Filter by acknowledgment"
          >
            <option value="all">All Statuses</option>
            <option value="unacked">Unacknowledged Only</option>
            <option value="acked">Acknowledged Only</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRefreshAlerts}
            className="rounded-lg border border-slate-800 bg-[#0B101B] px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-slate-700"
          >
            Refresh
          </button>
          <button
            type="button"
            onClick={onAcknowledgeAll}
            disabled={counts.unacked === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <CheckCheck className="h-3.5 w-3.5" />
            Acknowledge All ({counts.unacked})
          </button>
        </div>
      </div>

      {/* Alert History List */}
      <div className="overflow-hidden rounded-xl border border-slate-800/90 bg-[#0F1623]">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center text-xs text-slate-500">
            <Bell className="mb-2 h-6 w-6 text-slate-600" />
            <p>No alerts match the active filters.</p>
            <p className="mt-1 text-slate-600">
              Alerts trigger automatically when CPU, Memory, or Disk exceed configured thresholds.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-[#0B101B] text-slate-400">
                  <th className="px-5 py-3 font-medium">Severity</th>
                  <th className="px-4 py-3 font-medium">Resource</th>
                  <th className="px-4 py-3 font-medium">Observed / Threshold</th>
                  <th className="px-4 py-3 font-medium">Message</th>
                  <th className="px-4 py-3 font-medium">Mode</th>
                  <th className="px-4 py-3 font-medium">Timestamp</th>
                  <th className="px-5 py-3 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filtered.map((alert) => (
                  <tr key={alert.id} className="hover:bg-slate-800/30">
                    <td className="px-5 py-3">
                      <StatusBadge status={alert.severity} />
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-200">{alert.resource}</td>
                    <td className="px-4 py-3 font-mono text-slate-300 tabular-nums">
                      {Number(alert.metric_value).toFixed(1)}% / {Number(alert.threshold_value).toFixed(1)}%
                    </td>
                    <td className="max-w-md px-4 py-3 text-slate-300">{alert.message}</td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-400">{alert.mode}</td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-400">
                      {formatDateTime(alert.timestamp)}
                    </td>
                    <td className="px-5 py-3 text-right">
                      {alert.acknowledged ? (
                        <span className="inline-flex items-center gap-1 text-emerald-400/80">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Acknowledged
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onAcknowledge(alert.id)}
                          className="inline-flex items-center gap-1 rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-medium text-cyan-300 transition hover:bg-cyan-500/20"
                        >
                          <ShieldAlert className="h-3 w-3" />
                          Acknowledge
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
