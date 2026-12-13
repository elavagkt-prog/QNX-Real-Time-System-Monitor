import React, { useMemo, useState } from 'react';
import { ArrowDownUp, Search } from 'lucide-react';
import { formatBytes } from '../utils/formatters';

export default function ProcessMonitorView({ telemetry }) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('cpu_percent');
  const [sortOrder, setSortOrder] = useState('desc');

  const processes = telemetry?.processes || [];

  const availableStatuses = useMemo(() => {
    const set = new Set(processes.map((p) => (p.status || 'unknown').toLowerCase()));
    return ['all', ...Array.from(set).sort()];
  }, [processes]);

  const filteredProcesses = useMemo(() => {
    const term = search.trim().toLowerCase();
    return processes
      .filter((p) => {
        if (statusFilter !== 'all' && (p.status || '').toLowerCase() !== statusFilter) {
          return false;
        }
        if (!term) return true;
        return (
          p.name.toLowerCase().includes(term) ||
          String(p.pid).includes(term) ||
          (p.username || '').toLowerCase().includes(term)
        );
      })
      .sort((a, b) => {
        const valA = a[sortBy];
        const valB = b[sortBy];
        let cmp = 0;
        if (typeof valA === 'string') {
          cmp = valA.localeCompare(valB);
        } else {
          cmp = (valA ?? 0) - (valB ?? 0);
        }
        return sortOrder === 'asc' ? cmp : -cmp;
      });
  }, [processes, search, statusFilter, sortBy, sortOrder]);

  const handleSort = (column) => {
    if (sortBy === column) {
      setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(column);
      setSortOrder(column === 'name' || column === 'pid' ? 'asc' : 'desc');
    }
  };

  return (
    <div className="space-y-5">
      {/* Controls bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/90 bg-[#0F1623] p-4">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by process name, PID, or user..."
            className="w-full rounded-lg border border-slate-800 bg-[#0B101B] py-2 pl-9 pr-3 text-sm text-slate-100 placeholder-slate-500 focus:border-cyan-500/60 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-800 bg-[#0B101B] px-3 py-2 text-xs font-medium text-slate-200 focus:border-cyan-500/60 focus:outline-none"
            aria-label="Filter by process status"
          >
            {availableStatuses.map((st) => (
              <option key={st} value={st}>
                Status: {st === 'all' ? 'All' : st}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => handleSort('cpu_percent')}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition ${
              sortBy === 'cpu_percent'
                ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-300'
                : 'border-slate-800 bg-[#0B101B] text-slate-300 hover:border-slate-700'
            }`}
          >
            <ArrowDownUp className="h-3.5 w-3.5" />
            Sort CPU {sortBy === 'cpu_percent' ? `(${sortOrder.toUpperCase()})` : ''}
          </button>

          <button
            type="button"
            onClick={() => handleSort('memory_percent')}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition ${
              sortBy === 'memory_percent'
                ? 'border-indigo-500/40 bg-indigo-500/10 text-indigo-300'
                : 'border-slate-800 bg-[#0B101B] text-slate-300 hover:border-slate-700'
            }`}
          >
            <ArrowDownUp className="h-3.5 w-3.5" />
            Sort Memory {sortBy === 'memory_percent' ? `(${sortOrder.toUpperCase()})` : ''}
          </button>
        </div>
      </div>

      {/* Process table */}
      <div className="overflow-hidden rounded-xl border border-slate-800/90 bg-[#0F1623]">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3 text-xs text-slate-400">
          <span>
            Showing <span className="font-mono font-semibold text-slate-200">{filteredProcesses.length}</span>{' '}
            of <span className="font-mono text-slate-300">{processes.length}</span> sampled processes
          </span>
          <span className="font-mono text-[11px] text-slate-500">
            Click column headers to sort
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-[#0B101B] text-slate-400">
                <th
                  onClick={() => handleSort('pid')}
                  className="cursor-pointer px-5 py-3 font-medium hover:text-slate-200"
                >
                  PID
                </th>
                <th
                  onClick={() => handleSort('name')}
                  className="cursor-pointer px-4 py-3 font-medium hover:text-slate-200"
                >
                  Process Name
                </th>
                <th className="px-4 py-3 font-medium">User</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Threads</th>
                <th
                  onClick={() => handleSort('cpu_percent')}
                  className="cursor-pointer px-4 py-3 text-right font-medium hover:text-cyan-300"
                >
                  CPU %
                </th>
                <th
                  onClick={() => handleSort('memory_percent')}
                  className="cursor-pointer px-4 py-3 text-right font-medium hover:text-indigo-300"
                >
                  Memory %
                </th>
                <th className="px-5 py-3 text-right font-medium">RSS Memory</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filteredProcesses.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-slate-500">
                    No matching processes found.
                  </td>
                </tr>
              ) : (
                filteredProcesses.map((proc) => (
                  <tr key={proc.pid} className="transition-colors hover:bg-slate-800/35">
                    <td className="px-5 py-2.5 font-mono text-slate-400 tabular-nums">{proc.pid}</td>
                    <td className="px-4 py-2.5 font-medium text-slate-100">{proc.name}</td>
                    <td className="px-4 py-2.5 text-slate-400">{proc.username || '--'}</td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`inline-block rounded px-2 py-0.5 text-[10px] font-medium uppercase ${
                          proc.status === 'running'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-slate-700/40 text-slate-300'
                        }`}
                      >
                        {proc.status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-slate-400 tabular-nums">
                      {proc.threads ?? 1}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      <span
                        className={
                          proc.cpu_percent >= 50
                            ? 'font-semibold text-rose-400'
                            : proc.cpu_percent >= 20
                              ? 'text-amber-300'
                              : 'text-cyan-300'
                        }
                      >
                        {proc.cpu_percent.toFixed(1)}%
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-indigo-300 tabular-nums">
                      {proc.memory_percent.toFixed(2)}%
                    </td>
                    <td className="px-5 py-2.5 text-right font-mono text-slate-300 tabular-nums">
                      {formatBytes(proc.memory_rss_bytes)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
