/**
 * API client for QNX System Resource Monitoring & Alert Tool backend.
 */

function resolveApiBase() {
  const raw = (import.meta.env.VITE_API_BASE || '').trim();
  if (!raw) return '/api';
  const cleaned = raw.replace(/\/+$/, '');
  return cleaned.endsWith('/api') ? cleaned : `${cleaned}/api`;
}

const API_BASE = resolveApiBase();

async function request(path, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs || 25000);

  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...options,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });

    const contentType = res.headers.get('content-type') || '';
    if (!res.ok) {
      let message = `HTTP ${res.status}`;
      if (contentType.includes('application/json')) {
        const errData = await res.json().catch(() => ({}));
        message = errData.error || message;
      }
      throw new Error(message);
    }

    if (contentType.includes('application/json')) {
      return await res.json();
    }
    throw new Error(
      `Expected JSON from API (${API_BASE}${path}) but received '${contentType || 'unknown'}'. ` +
        'Ensure VITE_API_BASE is set to your live Render backend URL (e.g. https://<service>.onrender.com/api).'
    );
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error('Request timed out while contacting monitoring backend');
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

export const api = {
  getHealth: () => request('/health'),

  getTelemetry: (refresh = false, historyLimit = 60) =>
    request(`/telemetry?refresh=${refresh}&history_limit=${historyLimit}`),

  getProcesses: ({ search = '', sortBy = 'cpu_percent', order = 'desc', status = 'all', refresh = false } = {}) => {
    const params = new URLSearchParams({
      search,
      sort_by: sortBy,
      order,
      status,
      refresh: String(refresh),
    });
    return request(`/processes?${params.toString()}`);
  },

  getAlerts: ({ severity = 'All', acknowledged = '' } = {}) => {
    const params = new URLSearchParams();
    if (severity && severity !== 'All') params.set('severity', severity);
    if (acknowledged !== '') params.set('acknowledged', String(acknowledged));
    return request(`/alerts?${params.toString()}`);
  },

  acknowledgeAlert: (alertId) =>
    request(`/alerts/${alertId}/acknowledge`, { method: 'POST' }),

  acknowledgeAllAlerts: () =>
    request('/alerts/acknowledge-all', { method: 'POST' }),

  getLogs: ({ severity = 'All', startDate = '', endDate = '', search = '', limit = 300 } = {}) => {
    const params = new URLSearchParams({ limit: String(limit) });
    if (severity && severity !== 'All') params.set('severity', severity);
    if (startDate) params.set('start_date', startDate);
    if (endDate) params.set('end_date', endDate);
    if (search) params.set('search', search);
    return request(`/logs?${params.toString()}`);
  },

  getLogsCsvExportUrl: ({ severity = 'All', startDate = '', endDate = '', search = '' } = {}) => {
    const params = new URLSearchParams();
    if (severity && severity !== 'All') params.set('severity', severity);
    if (startDate) params.set('start_date', startDate);
    if (endDate) params.set('end_date', endDate);
    if (search) params.set('search', search);
    return `${API_BASE}/logs/export?${params.toString()}`;
  },

  getSettings: () => request('/settings'),

  updateSettings: (payload) =>
    request('/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  startMonitoring: () => request('/monitoring/start', { method: 'POST' }),

  stopMonitoring: () => request('/monitoring/stop', { method: 'POST' }),

  triggerSpike: (resource, level = 93, durationSeconds = 12) =>
    request('/simulate/spike', {
      method: 'POST',
      body: JSON.stringify({ resource, level, duration_seconds: durationSeconds }),
    }),

  getReportDownloadUrl: (format = 'json') => `${API_BASE}/report?format=${format}`,

  // Real-Time Task Scheduler Simulator endpoints
  getSchedulerTasks: () => request('/scheduler/tasks'),

  createSchedulerTask: (task) =>
    request('/scheduler/tasks', {
      method: 'POST',
      body: JSON.stringify(task),
    }),

  updateSchedulerTask: (taskId, task) =>
    request(`/scheduler/tasks/${taskId}`, {
      method: 'PUT',
      body: JSON.stringify(task),
    }),

  deleteSchedulerTask: (taskId) =>
    request(`/scheduler/tasks/${taskId}`, { method: 'DELETE' }),

  resetSampleSchedulerTasks: () =>
    request('/scheduler/tasks/reset-samples', { method: 'POST' }),

  runSchedulerSimulation: ({ algorithm, horizon, tasks } = {}) =>
    request('/scheduler/simulate', {
      method: 'POST',
      body: JSON.stringify({ algorithm, horizon, tasks }),
    }),
};
