import React, { useEffect, useState } from 'react';
import { Cpu, Download, Flame, HardDrive, MemoryStick, Save, Server } from 'lucide-react';
import { api } from '../api/client';

const MODES = [
  {
    id: 'host',
    title: 'Live Host OS (psutil)',
    badge: 'Genuine Hardware Metrics',
    desc: 'Reads real CPU, RAM, disk, and processes from your local Windows/Linux machine. Explicitly labeled as Host OS (not QNX).',
  },
  {
    id: 'qnx_sim',
    title: 'QNX Neutrino Simulation',
    badge: 'Simulated Target',
    desc: 'Demonstrates QNX Neutrino RTOS concepts (procnto, slogger2, qconn, APS partitions, qnx6 filesystems) using clearly flagged simulated telemetry.',
  },
  {
    id: 'demo',
    title: 'Sample / Demo Mode',
    badge: 'Offline Sandbox',
    desc: 'Synthetic sample workload for UI/alert testing without relying on live host load.',
  },
];

export default function SettingsView({
  settings,
  meta,
  monitoringActive,
  onSaveSettings,
  onToggleMonitoring,
  onTriggerSpike,
}) {
  const [form, setForm] = useState({
    cpu_threshold: settings?.cpu_threshold ?? 80,
    memory_threshold: settings?.memory_threshold ?? 85,
    disk_threshold: settings?.disk_threshold ?? 90,
    poll_interval: settings?.poll_interval ?? 1.5,
    mode: settings?.mode ?? 'host',
  });
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [blueprint, setBlueprint] = useState(null);

  useEffect(() => {
    if (settings) {
      setForm({
        cpu_threshold: settings.cpu_threshold ?? 80,
        memory_threshold: settings.memory_threshold ?? 85,
        disk_threshold: settings.disk_threshold ?? 90,
        poll_interval: settings.poll_interval ?? 1.5,
        mode: settings.mode ?? 'host',
      });
    }
  }, [settings]);

  useEffect(() => {
    api
      .getSettings()
      .then((res) => setBlueprint(res.qnx_blueprint || null))
      .catch(() => {});
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await onSaveSettings({
        cpu_threshold: Number(form.cpu_threshold),
        memory_threshold: Number(form.memory_threshold),
        disk_threshold: Number(form.disk_threshold),
        poll_interval: Number(form.poll_interval),
        mode: form.mode,
      });
      setFeedback({ type: 'success', text: 'Configuration saved to SQLite.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleSpike = async (resource) => {
    setFeedback(null);
    try {
      const res = await onTriggerSpike(resource, 94, 12);
      setFeedback({
        type: 'success',
        text: `Injected ${res.spike.resource.toUpperCase()} test spike (${res.spike.level}%) for 12s.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const canSimulateSpike = form.mode === 'qnx_sim' || form.mode === 'demo';

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-medium ${
            feedback.type === 'success'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {/* Alert Thresholds & Sampling */}
        <div className="rounded-xl border border-slate-800/90 bg-[#0F1623] p-5">
          <h2 className="text-sm font-semibold text-slate-100">Alert Thresholds &amp; Polling</h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Configure when Warning and Critical alerts trigger automatically.
          </p>

          <div className="mt-5 space-y-4">
            <div>
              <label className="flex items-center justify-between text-xs font-medium text-slate-300">
                <span className="flex items-center gap-1.5">
                  <Cpu className="h-3.5 w-3.5 text-cyan-400" />
                  CPU Alert Threshold (%)
                </span>
                <span className="font-mono text-cyan-300">{form.cpu_threshold}%</span>
              </label>
              <input
                type="number"
                min={10}
                max={99}
                step={1}
                value={form.cpu_threshold}
                onChange={(e) => setForm({ ...form, cpu_threshold: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-800 bg-[#0B101B] px-3 py-2 font-mono text-sm text-slate-100 focus:border-cyan-500/60 focus:outline-none"
              />
            </div>

            <div>
              <label className="flex items-center justify-between text-xs font-medium text-slate-300">
                <span className="flex items-center gap-1.5">
                  <MemoryStick className="h-3.5 w-3.5 text-indigo-400" />
                  Memory Alert Threshold (%)
                </span>
                <span className="font-mono text-indigo-300">{form.memory_threshold}%</span>
              </label>
              <input
                type="number"
                min={10}
                max={99}
                step={1}
                value={form.memory_threshold}
                onChange={(e) => setForm({ ...form, memory_threshold: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-800 bg-[#0B101B] px-3 py-2 font-mono text-sm text-slate-100 focus:border-cyan-500/60 focus:outline-none"
              />
            </div>

            <div>
              <label className="flex items-center justify-between text-xs font-medium text-slate-300">
                <span className="flex items-center gap-1.5">
                  <HardDrive className="h-3.5 w-3.5 text-sky-400" />
                  Disk Alert Threshold (%)
                </span>
                <span className="font-mono text-sky-300">{form.disk_threshold}%</span>
              </label>
              <input
                type="number"
                min={10}
                max={99}
                step={1}
                value={form.disk_threshold}
                onChange={(e) => setForm({ ...form, disk_threshold: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-800 bg-[#0B101B] px-3 py-2 font-mono text-sm text-slate-100 focus:border-cyan-500/60 focus:outline-none"
              />
            </div>

            <div>
              <label className="flex items-center justify-between text-xs font-medium text-slate-300">
                <span>Real-Time Refresh Interval (seconds)</span>
                <span className="font-mono text-slate-200">{form.poll_interval}s</span>
              </label>
              <select
                value={form.poll_interval}
                onChange={(e) => setForm({ ...form, poll_interval: Number(e.target.value) })}
                className="mt-1.5 w-full rounded-lg border border-slate-800 bg-[#0B101B] px-3 py-2 text-sm text-slate-100 focus:border-cyan-500/60 focus:outline-none"
              >
                <option value={1}>1.0 second (High Frequency)</option>
                <option value={1.5}>1.5 seconds (Recommended)</option>
                <option value={2}>2.0 seconds</option>
                <option value={5}>5.0 seconds</option>
              </select>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Saving...' : 'Save Configuration'}
            </button>

            <button
              type="button"
              onClick={onToggleMonitoring}
              className="rounded-lg border border-slate-700 bg-[#151F30] px-4 py-2 text-xs font-medium text-slate-200 hover:border-slate-600"
            >
              {monitoringActive ? 'Pause Monitoring' : 'Resume Monitoring'}
            </button>

            <a
              href={api.getReportDownloadUrl('json')}
              download
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#151F30] px-3 py-2 text-xs font-medium text-slate-200 hover:border-cyan-500/40"
            >
              <Download className="h-3.5 w-3.5 text-cyan-400" />
              Export Report
            </a>
          </div>
        </div>

        {/* Telemetry Source Mode + Spike Tester */}
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-800/90 bg-[#0F1623] p-5">
            <h2 className="text-sm font-semibold text-slate-100">Telemetry Adapter Mode</h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Switch cleanly between live host metrics and simulated QNX / demo modes.
            </p>

            <div className="mt-4 space-y-3">
              {MODES.map((m) => {
                const selected = form.mode === m.id;
                return (
                  <label
                    key={m.id}
                    className={`block cursor-pointer rounded-xl border p-3.5 transition ${
                      selected
                        ? 'border-cyan-500/50 bg-cyan-500/10'
                        : 'border-slate-800 bg-[#0B101B] hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <input
                          type="radio"
                          name="telemetry-mode"
                          value={m.id}
                          checked={selected}
                          onChange={() => setForm({ ...form, mode: m.id })}
                          className="accent-cyan-400"
                        />
                        <span className="text-xs font-semibold text-slate-100">{m.title}</span>
                      </div>
                      <span className="rounded border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[10px] font-medium text-slate-300">
                        {m.badge}
                      </span>
                    </div>
                    <p className="mt-1.5 pl-6 text-[11px] text-slate-400">{m.desc}</p>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Alert Spike Test Controls */}
          <div className="rounded-xl border border-slate-800/90 bg-[#0F1623] p-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                  <Flame className="h-4 w-4 text-amber-400" />
                  Alert Threshold Verification
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  Inject a temporary 94% spike in QNX Simulation or Demo mode to test alerting.
                </p>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-2.5">
              {['cpu', 'memory', 'disk'].map((res) => (
                <button
                  key={res}
                  type="button"
                  disabled={!canSimulateSpike}
                  onClick={() => handleSpike(res)}
                  className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-200 transition hover:bg-amber-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Trigger {res.toUpperCase()} Spike
                </button>
              ))}
            </div>
            {!canSimulateSpike && (
              <p className="mt-2.5 text-[11px] text-slate-500">
                Switch to &quot;QNX Neutrino Simulation&quot; or &quot;Sample / Demo Mode&quot; and save to run synthetic spike tests without affecting live host reporting.
              </p>
            )}
          </div>
        </div>
      </form>

      {/* QNX Neutrino Architecture & API Blueprint */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0F1623] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <Server className="h-4 w-4 text-cyan-400" />
              QNX Neutrino Compatibility &amp; Native Integration Blueprint
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Active target: <span className="font-mono text-slate-200">{meta?.source_label}</span> (is_real_qnx:{' '}
              <span className="font-mono text-cyan-300">{String(Boolean(meta?.is_real_qnx))}</span>)
            </p>
          </div>
        </div>

        {blueprint && (
          <>
            <p className="mt-3 rounded-lg border border-slate-800 bg-[#0B101B] p-3 text-xs text-slate-300">
              {blueprint.architecture_note}
            </p>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 bg-[#0B101B] text-slate-400">
                    <th className="px-4 py-2.5 font-medium">Subsystem</th>
                    <th className="px-4 py-2.5 font-medium">QNX Neutrino API / Mechanism</th>
                    <th className="px-4 py-2.5 font-medium">Host Prototype Equivalent</th>
                    <th className="px-4 py-2.5 font-medium">Permissions Required</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {blueprint.components.map((comp) => (
                    <tr key={comp.subsystem}>
                      <td className="px-4 py-3 font-semibold text-slate-200">{comp.subsystem}</td>
                      <td className="px-4 py-3 font-mono text-[11px] text-cyan-300">{comp.qnx_api}</td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-400">
                        {comp.host_equivalent}
                      </td>
                      <td className="px-4 py-3 text-slate-300">{comp.permissions_required}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
