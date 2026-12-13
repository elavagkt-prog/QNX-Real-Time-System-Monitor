/**
 * Formatting and severity styling helpers.
 */

export function formatBytes(bytes) {
  if (bytes === null || bytes === undefined || Number.isNaN(bytes)) return '0 B';
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const k = 1024;
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
  const val = bytes / Math.pow(k, i);
  return `${val.toFixed(i >= 2 ? 2 : 1)} ${units[i]}`;
}

export function formatUptime(totalSeconds) {
  if (!totalSeconds && totalSeconds !== 0) return '--';
  const secs = Math.max(0, Math.floor(totalSeconds));
  const days = Math.floor(secs / 86400);
  const hours = Math.floor((secs % 86400) / 3600);
  const mins = Math.floor((secs % 3600) / 60);
  const rem = secs % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (days > 0) {
    return `${days}d ${pad(hours)}h ${pad(mins)}m ${pad(rem)}s`;
  }
  return `${pad(hours)}h ${pad(mins)}m ${pad(rem)}s`;
}

export function formatShortTime(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return isoString;
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function formatDateTime(isoString) {
  if (!isoString) return '--';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return isoString;
  return d.toLocaleString([], {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function classifyMetricSeverity(value, threshold) {
  if (value <= threshold) return 'Normal';
  const criticalCutoff = threshold >= 92 ? threshold : Math.min(98, threshold + 10);
  return value >= criticalCutoff ? 'Critical' : 'Warning';
}

export function getSeverityStyle(severity) {
  switch (severity) {
    case 'Critical':
      return {
        badge: 'bg-rose-500/15 text-rose-400 border border-rose-500/30',
        dot: 'bg-rose-500',
        text: 'text-rose-400',
        bar: 'bg-rose-500',
        stroke: '#F43F5E',
        glow: 'shadow-[0_0_20px_-6px_rgba(244,63,94,0.45)]',
      };
    case 'Warning':
      return {
        badge: 'bg-amber-500/15 text-amber-300 border border-amber-500/30',
        dot: 'bg-amber-400',
        text: 'text-amber-300',
        bar: 'bg-amber-400',
        stroke: '#F59E0B',
        glow: 'shadow-[0_0_20px_-6px_rgba(245,158,11,0.35)]',
      };
    default:
      return {
        badge: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30',
        dot: 'bg-emerald-400',
        text: 'text-emerald-400',
        bar: 'bg-emerald-400',
        stroke: '#10B981',
        glow: '',
      };
  }
}
