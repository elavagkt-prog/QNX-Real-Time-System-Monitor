import React from 'react';
import { Download, Info, Menu, Pause, Play, RefreshCw, Server } from 'lucide-react';
import StatusBadge from './StatusBadge';
import { formatShortTime } from '../utils/formatters';

export default function HeaderBar({
  title,
  subtitle,
  healthStatus,
  monitoringActive,
  onToggleMonitoring,
  onRefreshNow,
  onOpenMobileNav,
  meta = {},
  lastUpdated,
  reportJsonUrl,
  reportCsvUrl,
  isRefreshing = false,
}) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#080C14]/90 backdrop-blur-md">
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 lg:px-7">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onOpenMobileNav}
            className="rounded-lg border border-slate-800 bg-[#0F1623] p-2 text-slate-300 hover:border-slate-700 hover:text-white lg:hidden"
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-lg font-semibold tracking-tight text-slate-50">{title}</h1>
              <StatusBadge status={healthStatus} pulse size="sm" />
            </div>
            <p className="text-xs text-slate-400">{subtitle}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Telemetry Source pill */}
          <div
            className={`hidden items-center gap-2 rounded-lg border px-3 py-1.5 text-xs md:flex ${
              meta.is_simulated
                ? 'border-amber-500/30 bg-amber-500/10 text-amber-200'
                : 'border-slate-800 bg-[#0F1623] text-slate-300'
            }`}
            title={meta.notice || ''}
          >
            <Server className="h-3.5 w-3.5 text-cyan-400" />
            <span className="font-medium">{meta.source_label || 'Connecting...'}</span>
          </div>

          {/* Last updated */}
          {lastUpdated && (
            <span className="hidden font-mono text-xs text-slate-500 xl:inline">
              Sync {formatShortTime(lastUpdated)}
            </span>
          )}

          {/* Refresh button */}
          <button
            type="button"
            onClick={onRefreshNow}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#0F1623] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-700 hover:bg-[#151F30]"
            title="Collect immediate telemetry sample"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-cyan-400 ${isRefreshing ? 'animate-spin' : ''}`} />
            Sample
          </button>

          {/* Start / Stop Monitoring */}
          <button
            type="button"
            onClick={onToggleMonitoring}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              monitoringActive
                ? 'border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
                : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
            }`}
          >
            {monitoringActive ? (
              <>
                <Pause className="h-3.5 w-3.5" />
                Stop Monitoring
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" />
                Start Monitoring
              </>
            )}
          </button>

          {/* Download Reports */}
          <div className="flex items-center overflow-hidden rounded-lg border border-slate-800 bg-[#0F1623]">
            <a
              href={reportJsonUrl}
              download
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-[#151F30]"
              title="Download full monitoring report (JSON)"
            >
              <Download className="h-3.5 w-3.5 text-cyan-400" />
              Report JSON
            </a>
            <span className="h-4 w-px bg-slate-800" />
            <a
              href={reportCsvUrl}
              download
              className="px-2.5 py-1.5 text-xs font-medium text-slate-400 transition hover:bg-[#151F30] hover:text-slate-100"
              title="Download monitoring summary (CSV)"
            >
              CSV
            </a>
          </div>
        </div>
      </div>

      {/* Truthful Host vs Simulated QNX banner */}
      {meta.notice && (
        <div
          className={`flex items-center gap-2 border-t px-5 py-1.5 text-[11px] lg:px-7 ${
            meta.is_simulated
              ? 'border-amber-500/20 bg-amber-500/5 text-amber-200/90'
              : 'border-slate-800/80 bg-[#0B101B] text-slate-400'
          }`}
        >
          <Info className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
          <span>{meta.notice}</span>
        </div>
      )}
    </header>
  );
}
