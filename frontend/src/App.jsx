import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { api } from './api/client';
import HeaderBar from './components/HeaderBar';
import Sidebar from './components/Sidebar';
import AlertsView from './views/AlertsView';
import CpuMonitorView from './views/CpuMonitorView';
import DashboardView from './views/DashboardView';
import DiskMonitorView from './views/DiskMonitorView';
import LogsView from './views/LogsView';
import MemoryMonitorView from './views/MemoryMonitorView';
import ProcessMonitorView from './views/ProcessMonitorView';
import SchedulerView from './views/SchedulerView';
import SettingsView from './views/SettingsView';

class ViewErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, message: error?.message || 'Unexpected rendering error' };
  }

  componentDidUpdate(prevProps) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false, message: '' });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-5 text-xs text-rose-200">
          <div className="font-semibold">View failed to render: {this.state.message}</div>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="mt-3 rounded border border-rose-400/40 px-3 py-1 font-medium hover:bg-rose-500/20"
          >
            Reload View
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const TAB_META = {
  dashboard: {
    title: 'Overview Dashboard',
    subtitle: 'Real-time system health, resource utilization, and active alerts',
  },
  cpu: {
    title: 'CPU Monitor',
    subtitle: 'Processor utilization, per-core activity, and threshold tracking',
  },
  memory: {
    title: 'Memory Monitor',
    subtitle: 'Physical RAM capacity, allocation breakdown, and usage history',
  },
  processes: {
    title: 'Process Monitor',
    subtitle: 'Active processes with live search, status filter, and CPU/RAM sorting',
  },
  disk: {
    title: 'Disk Monitor',
    subtitle: 'Filesystem partition capacity, utilization bars, and storage alerts',
  },
  scheduler: {
    title: 'Real-Time Task Scheduler Simulator',
    subtitle: 'Simulated RTOS scheduling (RMS, EDF, Priority), interactive Gantt timeline, and deadline analysis',
  },
  alerts: {
    title: 'Alert Management',
    subtitle: 'Threshold breach history, severity classification, and operator acknowledgment',
  },
  logs: {
    title: 'System Logs',
    subtitle: 'SQLite-persisted monitoring events with date/severity filtering and CSV export',
  },
  settings: {
    title: 'Settings & QNX Adapter',
    subtitle: 'Configurable thresholds, telemetry source mode, and QNX Neutrino integration spec',
  },
};

export default function App() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [telemetry, setTelemetry] = useState(null);
  const [alerts, setAlerts] = useState([]);
  const [apiError, setApiError] = useState(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const pollTimerRef = useRef(null);

  const fetchDashboardData = useCallback(async (forceRefresh = false) => {
    try {
      const [telData, alertData] = await Promise.all([
        api.getTelemetry(forceRefresh, 60),
        api.getAlerts({ limit: 200 }),
      ]);
      if (!telData || typeof telData !== 'object' || !telData.cpu) {
        throw new Error(
          'Received invalid telemetry payload. Verify VITE_API_BASE points to your Render backend URL.'
        );
      }
      setTelemetry(telData);
      setAlerts(alertData.alerts || []);
      setApiError(null);
    } catch (err) {
      setApiError(err.message || 'Unable to reach monitoring backend');
    }
  }, []);

  useEffect(() => {
    fetchDashboardData(true);
  }, [fetchDashboardData]);

  // Dynamic 1-2s (configurable) polling loop
  useEffect(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
    }
    const intervalMs = Math.max(
      1000,
      Number(telemetry?.settings?.poll_interval ?? 1.5) * 1000
    );

    pollTimerRef.current = setInterval(() => {
      // Even when monitoring is paused, keep UI status synced if user toggles elsewhere,
      // but only trigger fresh host sampling when active.
      fetchDashboardData(false);
    }, intervalMs);

    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, [fetchDashboardData, telemetry?.settings?.poll_interval]);

  const handleManualSample = async () => {
    setIsRefreshing(true);
    await fetchDashboardData(true);
    setIsRefreshing(false);
  };

  const handleToggleMonitoring = async () => {
    try {
      if (telemetry?.monitoring_active) {
        await api.stopMonitoring();
      } else {
        await api.startMonitoring();
      }
      await fetchDashboardData(false);
    } catch (err) {
      setApiError(err.message);
    }
  };

  const handleAcknowledgeAlert = async (alertId) => {
    try {
      await api.acknowledgeAlert(alertId);
      await fetchDashboardData(false);
    } catch (err) {
      setApiError(err.message);
    }
  };

  const handleAcknowledgeAll = async () => {
    try {
      await api.acknowledgeAllAlerts();
      await fetchDashboardData(false);
    } catch (err) {
      setApiError(err.message);
    }
  };

  const handleSaveSettings = async (payload) => {
    await api.updateSettings(payload);
    await fetchDashboardData(true);
  };

  const handleTriggerSpike = async (resource, level, durationSeconds) => {
    const res = await api.triggerSpike(resource, level, durationSeconds);
    await fetchDashboardData(false);
    return res;
  };

  const tabInfo = TAB_META[activeTab] || TAB_META.dashboard;
  const unackCount =
    telemetry?.unacknowledged_alerts_count ??
    alerts.filter((a) => !a.acknowledged).length;

  return (
    <div className="flex min-h-screen bg-[#080C14] text-slate-100">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        unackAlertsCount={unackCount}
        version={telemetry?.version || '1.0.0'}
        monitoringActive={telemetry?.monitoring_active ?? true}
        meta={telemetry?.meta || {}}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <HeaderBar
          title={tabInfo.title}
          subtitle={tabInfo.subtitle}
          healthStatus={telemetry?.health_status || 'Normal'}
          monitoringActive={telemetry?.monitoring_active ?? true}
          onToggleMonitoring={handleToggleMonitoring}
          onRefreshNow={handleManualSample}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          meta={telemetry?.meta || {}}
          lastUpdated={telemetry?.timestamp}
          reportJsonUrl={api.getReportDownloadUrl('json')}
          reportCsvUrl={api.getReportDownloadUrl('csv')}
          isRefreshing={isRefreshing}
        />

        <main className="flex-1 p-5 lg:p-7">
          {apiError && (
            <div className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
                <span>
                  Backend communication error: <span className="font-mono">{apiError}</span>. Verify
                  the backend API is running and <span className="font-mono">VITE_API_BASE</span> is
                  configured.
                </span>
              </div>
              <button
                type="button"
                onClick={() => fetchDashboardData(true)}
                className="shrink-0 rounded border border-rose-400/40 px-2.5 py-1 font-medium hover:bg-rose-500/20"
              >
                Retry
              </button>
            </div>
          )}

          {!telemetry && !apiError ? (
            <div className="flex h-64 items-center justify-center rounded-xl border border-slate-800 bg-[#0F1623] text-sm text-slate-400">
              Connecting to QNX System Resource Monitoring backend...
            </div>
          ) : (
            <ViewErrorBoundary resetKey={activeTab}>
              {activeTab === 'dashboard' && (
                <DashboardView
                  telemetry={telemetry}
                  alerts={alerts}
                  onNavigate={setActiveTab}
                  onAcknowledgeAlert={handleAcknowledgeAlert}
                />
              )}
              {activeTab === 'cpu' && <CpuMonitorView telemetry={telemetry} />}
              {activeTab === 'memory' && <MemoryMonitorView telemetry={telemetry} />}
              {activeTab === 'processes' && <ProcessMonitorView telemetry={telemetry} />}
              {activeTab === 'disk' && <DiskMonitorView telemetry={telemetry} />}
              {activeTab === 'scheduler' && <SchedulerView />}
              {activeTab === 'alerts' && (
                <AlertsView
                  alerts={alerts}
                  onAcknowledge={handleAcknowledgeAlert}
                  onAcknowledgeAll={handleAcknowledgeAll}
                  onRefreshAlerts={() => fetchDashboardData(false)}
                />
              )}
              {activeTab === 'logs' && <LogsView />}
              {activeTab === 'settings' && (
                <SettingsView
                  settings={telemetry?.settings}
                  meta={telemetry?.meta}
                  monitoringActive={telemetry?.monitoring_active ?? true}
                  onSaveSettings={handleSaveSettings}
                  onToggleMonitoring={handleToggleMonitoring}
                  onTriggerSpike={handleTriggerSpike}
                />
              )}
            </ViewErrorBoundary>
          )}
        </main>
      </div>
    </div>
  );
}
