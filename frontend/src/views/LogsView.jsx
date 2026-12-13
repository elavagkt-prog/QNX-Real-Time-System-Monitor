import React, { useCallback, useEffect, useState } from 'react';
import { Download, FileText, RefreshCw, Search } from 'lucide-react';
import { api } from '../api/client';
import StatusBadge from '../components/StatusBadge';
import { formatDateTime } from '../utils/formatters';

export default function LogsView() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [severity, setSeverity] = useState('All');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [search, setSearch] = useState('');

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getLogs({ severity, startDate, endDate, search });
      setLogs(data.logs || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [severity, startDate, endDate, search]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const exportUrl = api.getLogsCsvExportUrl({ severity, startDate, endDate, search });

  return (
    <div className="space-y-5">
      {/* Filters & CSV Export */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-800/90 bg-[#0F1623] p-4 md:grid-cols-12">
        <div className="relative md:col-span-4">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search message, category, or source..."
            className="w-full rounded-lg border border-slate-800 bg-[#0B101B] py-2 pl-9 pr-3 text-xs text-slate-100 placeholder-slate-500 focus:border-cyan-500/60 focus:outline-none"
          />
        </div>

        <div className="md:col-span-2">
          <select
            value={severity}
            onChange={(e) => setSeverity(e.target.value)}
            className="w-full rounded-lg border border-slate-800 bg-[#0B101B] px-3 py-2 text-xs text-slate-200 focus:border-cyan-500/60 focus:outline-none"
            aria-label="Filter logs by severity"
          >
            <option value="All">Severity: All</option>
            <option value="Critical">Critical</option>
            <option value="Warning">Warning</option>
            <option value="Normal">Normal</option>
          </select>
        </div>

        <div className="md:col-span-2">
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="w-full rounded-lg border border-slate-800 bg-[#0B101B] px-3 py-2 text-xs text-slate-200 focus:border-cyan-500/60 focus:outline-none"
            aria-label="Start date"
          />
        </div>

        <div className="md:col-span-2">
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="w-full rounded-lg border border-slate-800 bg-[#0B101B] px-3 py-2 text-xs text-slate-200 focus:border-cyan-500/60 focus:outline-none"
            aria-label="End date"
          />
        </div>

        <div className="flex items-center justify-end gap-2 md:col-span-2">
          <button
            type="button"
            onClick={fetchLogs}
            className="rounded-lg border border-slate-800 bg-[#0B101B] p-2 text-slate-300 hover:border-slate-700"
            title="Reload logs"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <a
            href={exportUrl}
            download
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-xs font-medium text-cyan-300 transition hover:bg-cyan-500/20"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </a>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          Failed to load system logs: {error}
        </div>
      )}

      {/* Logs Table */}
      <div className="overflow-hidden rounded-xl border border-slate-800/90 bg-[#0F1623]">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3 text-xs text-slate-400">
          <span>
            SQLite System Event History ({logs.length} event{logs.length === 1 ? '' : 's'})
          </span>
          {(startDate || endDate || severity !== 'All' || search) && (
            <button
              type="button"
              onClick={() => {
                setSeverity('All');
                setStartDate('');
                setEndDate('');
                setSearch('');
              }}
              className="text-cyan-400 hover:text-cyan-300"
            >
              Reset filters
            </button>
          )}
        </div>

        {logs.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 text-xs text-slate-500">
            <FileText className="mb-2 h-6 w-6 text-slate-600" />
            No log events match the selected criteria.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-[#0B101B] text-slate-400">
                  <th className="px-5 py-3 font-medium">Timestamp</th>
                  <th className="px-4 py-3 font-medium">Severity</th>
                  <th className="px-4 py-3 font-medium">Category</th>
                  <th className="px-4 py-3 font-medium">Source</th>
                  <th className="px-5 py-3 font-medium">Event Message</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-800/30">
                    <td className="whitespace-nowrap px-5 py-2.5 font-mono text-[11px] text-slate-400">
                      {formatDateTime(log.timestamp)}
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusBadge status={log.severity} />
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-cyan-300">
                      {log.category}
                    </td>
                    <td className="px-4 py-2.5 text-slate-400">{log.source}</td>
                    <td className="px-5 py-2.5 text-slate-200">{log.message}</td>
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
