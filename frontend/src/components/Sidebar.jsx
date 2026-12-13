import React from 'react';
import {
  Activity,
  Bell,
  CalendarClock,
  Cpu,
  FileText,
  HardDrive,
  LayoutDashboard,
  ListTree,
  MemoryStick,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';

export const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'cpu', label: 'CPU Monitor', icon: Cpu },
  { id: 'memory', label: 'Memory Monitor', icon: MemoryStick },
  { id: 'processes', label: 'Process Monitor', icon: ListTree },
  { id: 'disk', label: 'Disk Monitor', icon: HardDrive },
  { id: 'scheduler', label: 'Real-Time Scheduler', icon: CalendarClock },
  { id: 'alerts', label: 'Alerts', icon: Bell },
  { id: 'logs', label: 'System Logs', icon: FileText },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function Sidebar({
  activeTab,
  onSelectTab,
  unackAlertsCount = 0,
  version = '1.0.0',
  monitoringActive = true,
  meta = {},
  mobileOpen = false,
  onCloseMobile,
}) {
  const modeBadge =
    meta.mode === 'qnx_sim'
      ? { label: 'QNX Simulated', cls: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30' }
      : meta.mode === 'demo'
        ? { label: 'Demo Mode', cls: 'bg-purple-500/15 text-purple-300 border-purple-500/30' }
        : { label: 'Host OS (psutil)', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' };

  const sidebarBody = (
    <aside className="flex h-full w-64 flex-col border-r border-slate-800/90 bg-[#0B101B]">
      {/* Brand header */}
      <div className="flex items-center justify-between border-b border-slate-800/90 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-500 to-blue-600 text-white shadow-lg shadow-cyan-500/20">
            <Activity className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-slate-100">QNX Telemetry</div>
            <div className="text-[11px] font-medium text-slate-400">Resource &amp; Alert Suite</div>
          </div>
        </div>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100 lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                if (onCloseMobile) onCloseMobile();
              }}
              className={`group flex w-full items-center justify-between rounded-lg px-3.5 py-2.5 text-sm font-medium transition-all ${
                isActive
                  ? 'border border-cyan-500/30 bg-cyan-500/10 text-cyan-300 shadow-sm'
                  : 'border border-transparent text-slate-400 hover:bg-slate-800/60 hover:text-slate-100'
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon
                  className={`h-4 w-4 transition-colors ${
                    isActive ? 'text-cyan-400' : 'text-slate-500 group-hover:text-slate-300'
                  }`}
                />
                {item.label}
              </span>
              {item.id === 'alerts' && unackAlertsCount > 0 && (
                <span className="rounded-full bg-rose-500/20 px-2 py-0.5 font-mono text-[11px] font-semibold text-rose-300 tabular-nums">
                  {unackAlertsCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Footer status panel */}
      <div className="border-t border-slate-800/90 p-4">
        <div className="rounded-xl border border-slate-800 bg-[#0F1623] p-3.5">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 font-medium text-slate-300">
              <ShieldCheck className="h-3.5 w-3.5 text-cyan-400" />
              Agent Status
            </span>
            <span
              className={`font-mono text-[11px] font-semibold ${
                monitoringActive ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              {monitoringActive ? 'ACTIVE' : 'PAUSED'}
            </span>
          </div>
          <div className="mt-2.5 flex items-center justify-between gap-2">
            <span className={`rounded border px-2 py-0.5 text-[10px] font-medium ${modeBadge.cls}`}>
              {modeBadge.label}
            </span>
            <span className="font-mono text-[11px] text-slate-500">v{version}</span>
          </div>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <div className="hidden lg:block lg:shrink-0">{sidebarBody}</div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{sidebarBody}</div>
        </div>
      )}
    </>
  );
}
