import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Cpu,
  Edit3,
  FastForward,
  Info,
  Pause,
  Play,
  Plus,
  RotateCcw,
  RefreshCw,
  Server,
  Trash2,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../api/client';
import StatCard from '../components/StatCard';

const ALGORITHMS = [
  {
    id: 'RMS',
    label: 'Rate Monotonic Scheduling (RMS)',
    desc: 'Preemptive static-priority policy: shorter period gets higher priority.',
  },
  {
    id: 'EDF',
    label: 'Earliest Deadline First (EDF)',
    desc: 'Preemptive dynamic-priority policy: earliest absolute deadline runs first.',
  },
  {
    id: 'PRIORITY',
    label: 'Priority-Based Scheduling',
    desc: 'Preemptive QNX-style priority policy (1-255, higher number = higher priority).',
  },
];

const EMPTY_FORM = {
  name: '',
  priority: 50,
  execution_time: 2,
  period: 10,
  deadline: 10,
};

function getJobLiveStatus(job, cursorTick, horizon) {
  if (job.missed && cursorTick >= (job.miss_time ?? job.abs_deadline)) {
    return 'missed';
  }
  if (job.completion_time !== null && cursorTick >= job.completion_time) {
    return 'completed';
  }
  if (
    job.start_time !== null &&
    cursorTick > job.start_time &&
    (job.completion_time === null || cursorTick < job.completion_time)
  ) {
    return 'running';
  }
  if (cursorTick >= job.release_time && cursorTick < horizon) {
    return 'pending';
  }
  return 'scheduled';
}

function JobStatusBadge({ status }) {
  switch (status) {
    case 'completed':
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          Completed
        </span>
      );
    case 'running':
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-0.5 text-[11px] font-medium text-cyan-300">
          <span className="h-1.5 w-1.5 animate-ping rounded-full bg-cyan-400" />
          Running
        </span>
      );
    case 'missed':
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-medium text-rose-300">
          <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
          Missed Deadline
        </span>
      );
    case 'pending':
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-medium text-amber-300">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
          Pending
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-800/70 px-2.5 py-0.5 text-[11px] font-medium text-slate-400">
          Queued
        </span>
      );
  }
}

export default function SchedulerView() {
  const [tasks, setTasks] = useState([]);
  const [meta, setMeta] = useState(null);
  const [blueprint, setBlueprint] = useState(null);
  const [loadingTasks, setLoadingTasks] = useState(true);

  const [algorithm, setAlgorithm] = useState('RMS');
  const [horizon, setHorizon] = useState(40);
  const [speedMs, setSpeedMs] = useState(300);

  const [simulation, setSimulation] = useState(null);
  const [simState, setSimState] = useState('idle'); // 'idle' | 'running' | 'paused' | 'completed'
  const [cursorTick, setCursorTick] = useState(0);

  const [form, setForm] = useState(EMPTY_FORM);
  const [editingTaskId, setEditingTaskId] = useState(null);
  const [error, setError] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [selectedBlock, setSelectedBlock] = useState(null);

  const timerRef = useRef(null);

  const loadTasks = useCallback(async () => {
    setLoadingTasks(true);
    try {
      const res = await api.getSchedulerTasks();
      setTasks(res.tasks || []);
      setMeta(res.meta || null);
      setBlueprint(res.qnx_blueprint || null);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingTasks(false);
    }
  }, []);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  // Execute simulation cleanly via backend engine
  const executeSimulation = useCallback(
    async ({ autoPlay = true, jumpToEnd = false } = {}) => {
      if (tasks.length === 0) {
        setError('Add at least one real-time task before running a simulation.');
        return;
      }
      setError(null);
      try {
        const result = await api.runSchedulerSimulation({
          algorithm,
          horizon: Number(horizon),
          tasks,
        });
        setSimulation(result);
        setSelectedBlock(null);
        if (jumpToEnd) {
          setCursorTick(result.horizon);
          setSimState('completed');
        } else if (autoPlay) {
          setCursorTick(0);
          setSimState('running');
        } else {
          setCursorTick(0);
          setSimState('idle');
        }
      } catch (err) {
        setError(err.message);
      }
    },
    [algorithm, horizon, tasks]
  );

  // Run an initial preview simulation once tasks load so timeline is ready immediately
  useEffect(() => {
    if (!loadingTasks && tasks.length > 0 && !simulation) {
      executeSimulation({ autoPlay: false, jumpToEnd: true });
    }
  }, [loadingTasks, tasks.length, simulation, executeSimulation]);

  // Real-time tick playback loop
  useEffect(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (simState !== 'running' || !simulation) return;

    timerRef.current = setInterval(() => {
      setCursorTick((prev) => {
        if (prev + 1 >= simulation.horizon) {
          setSimState('completed');
          return simulation.horizon;
        }
        return prev + 1;
      });
    }, speedMs);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [simState, simulation, speedMs]);

  const handleStartSimulation = () => executeSimulation({ autoPlay: true });
  const handlePauseSimulation = () => setSimState('paused');
  const handleResumeSimulation = () => {
    if (simulation && cursorTick >= simulation.horizon) {
      setCursorTick(0);
    }
    setSimState('running');
  };
  const handleResetSimulation = () => {
    setSimState('idle');
    setCursorTick(0);
    setSelectedBlock(null);
  };
  const handleRunAgain = () => executeSimulation({ autoPlay: true });

  // Task CRUD handlers
  const handleFormSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    const payload = {
      name: form.name.trim(),
      priority: Number(form.priority),
      execution_time: Number(form.execution_time),
      period: Number(form.period),
      deadline: Number(form.deadline),
    };

    try {
      if (editingTaskId !== null) {
        await api.updateSchedulerTask(editingTaskId, payload);
        setFeedback(`Updated task "${payload.name}".`);
      } else {
        await api.createSchedulerTask(payload);
        setFeedback(`Created task "${payload.name}".`);
      }
      setForm(EMPTY_FORM);
      setEditingTaskId(null);
      await loadTasks();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleEditTask = (task) => {
    setEditingTaskId(task.id);
    setForm({
      name: task.name,
      priority: task.priority,
      execution_time: task.execution_time,
      period: task.period,
      deadline: task.deadline,
    });
    setFeedback(null);
    setError(null);
  };

  const handleDeleteTask = async (task) => {
    setError(null);
    setFeedback(null);
    try {
      await api.deleteSchedulerTask(task.id);
      if (editingTaskId === task.id) {
        setEditingTaskId(null);
        setForm(EMPTY_FORM);
      }
      setFeedback(`Deleted task "${task.name}".`);
      await loadTasks();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRestoreSamples = async () => {
    setError(null);
    try {
      await api.resetSampleSchedulerTasks();
      setEditingTaskId(null);
      setForm(EMPTY_FORM);
      setFeedback('Restored default 3-task RTOS sample workload.');
      await loadTasks();
    } catch (err) {
      setError(err.message);
    }
  };

  // Compute live statistics up to cursorTick
  const liveStats = useMemo(() => {
    if (!simulation) {
      return {
        completedCount: 0,
        missedCount: 0,
        cpuUtil: 0,
        idleTicks: 0,
        currentJobName: 'Idle',
        liveTaskStatus: {},
        liveJobs: [],
      };
    }

    const activeTimeline = simulation.timeline.slice(0, cursorTick);
    const busy = activeTimeline.filter((t) => !t.is_idle).length;
    const cpuUtil = cursorTick > 0 ? (busy / cursorTick) * 100 : 0;
    const idleTicks = cursorTick - busy;

    const currentEntry =
      cursorTick > 0 && cursorTick <= simulation.timeline.length
        ? simulation.timeline[cursorTick - 1]
        : null;

    const liveJobs = simulation.jobs
      .filter((j) => j.release_time <= cursorTick)
      .map((j) => ({
        ...j,
        liveStatus: getJobLiveStatus(j, cursorTick, simulation.horizon),
      }));

    const completedCount = liveJobs.filter((j) => j.liveStatus === 'completed').length;
    const missedCount = liveJobs.filter((j) => j.liveStatus === 'missed').length;

    const liveTaskStatus = {};
    for (const t of simulation.tasks) {
      const tJobs = liveJobs.filter((j) => j.task_id === t.id);
      if (tJobs.some((j) => j.liveStatus === 'running')) {
        liveTaskStatus[t.id] = 'running';
      } else if (tJobs.some((j) => j.liveStatus === 'missed')) {
        liveTaskStatus[t.id] = 'missed';
      } else if (tJobs.some((j) => j.liveStatus === 'pending')) {
        liveTaskStatus[t.id] = 'pending';
      } else if (tJobs.some((j) => j.liveStatus === 'completed')) {
        liveTaskStatus[t.id] = 'completed';
      } else {
        liveTaskStatus[t.id] = 'scheduled';
      }
    }

    return {
      completedCount,
      missedCount,
      cpuUtil,
      idleTicks,
      currentJobName: currentEntry ? currentEntry.task_name : 'Ready',
      liveTaskStatus,
      liveJobs,
    };
  }, [simulation, cursorTick]);

  const activeHorizon = simulation?.horizon ?? Number(horizon);
  const overallMetrics = simulation?.metrics;
  const visibleTicks = useMemo(() => {
    const arr = [];
    const step = activeHorizon > 60 ? 5 : activeHorizon > 30 ? 2 : 1;
    for (let i = 0; i <= activeHorizon; i += step) {
      arr.push(i);
    }
    if (arr[arr.length - 1] !== activeHorizon) arr.push(activeHorizon);
    return arr;
  }, [activeHorizon]);

  const perfChartData = useMemo(() => {
    if (!simulation?.task_summaries) return [];
    return simulation.task_summaries.map((ts) => ({
      name: ts.name,
      responseTime: ts.avg_response_time ?? 0,
      waitingTime: ts.avg_waiting_time ?? 0,
      turnaroundTime: ts.avg_turnaround_time ?? 0,
    }));
  }, [simulation]);

  return (
    <div className="space-y-6">
      {/* Truthfulness Banner */}
      <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
        <div>
          <span className="font-semibold">Simulated RTOS Task Scheduler:</span>{' '}
          {meta?.notice ||
            'Computes theoretical RMS, EDF, and Priority schedules from your task parameters. Separate from live host OS telemetry and not executing real QNX kernel scheduling.'}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      )}
      {feedback && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
          {feedback}
        </div>
      )}

      {/* 5 Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard
          title="Total Tasks"
          value={String(tasks.length)}
          icon={Cpu}
          subtitle="Configured periodic RTOS tasks"
        />
        <StatCard
          title="Completed Jobs"
          value={String(liveStats.completedCount)}
          icon={CheckCircle2}
          accentColor="text-emerald-400"
          severity="Normal"
          subtitle={
            simulation
              ? `Success rate: ${overallMetrics.scheduling_success_rate}%`
              : 'Run simulation to compute'
          }
        />
        <StatCard
          title="Missed Deadlines"
          value={String(liveStats.missedCount)}
          icon={AlertTriangle}
          accentColor={liveStats.missedCount > 0 ? 'text-rose-400' : 'text-emerald-400'}
          severity={liveStats.missedCount > 0 ? 'Critical' : 'Normal'}
          subtitle={
            overallMetrics
              ? `Total misses in horizon: ${overallMetrics.missed_deadlines}`
              : 'No missed deadlines'
          }
        />
        <StatCard
          title="CPU Utilization"
          value={`${(cursorTick > 0 ? liveStats.cpuUtil : overallMetrics?.cpu_utilization_percent ?? 0).toFixed(1)}%`}
          percent={cursorTick > 0 ? liveStats.cpuUtil : overallMetrics?.cpu_utilization_percent ?? 0}
          icon={Activity}
          accentColor="text-cyan-400"
          subtitle={`Theoretical ΣC/T: ${overallMetrics?.theoretical_utilization_percent ?? 0}%`}
        />
        <StatCard
          title="Active Algorithm"
          value={simulation?.algorithm || algorithm}
          icon={Clock}
          accentColor="text-indigo-400"
          subtitle={`State: ${simState.toUpperCase()} (t=${cursorTick}/${activeHorizon})`}
        />
      </div>

      {/* Simulation Controls & Algorithm Selector */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0F1623] p-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="grid flex-1 grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-300">
                Scheduling Algorithm
              </label>
              <select
                value={algorithm}
                onChange={(e) => setAlgorithm(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-800 bg-[#0B101B] px-3 py-2 text-xs font-medium text-slate-100 focus:border-cyan-500/60 focus:outline-none"
              >
                {ALGORITHMS.map((alg) => (
                  <option key={alg.id} value={alg.id}>
                    {alg.label}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-slate-400">
                {ALGORITHMS.find((a) => a.id === algorithm)?.desc}
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                Simulation Horizon (Ticks)
              </label>
              <input
                type="number"
                min={5}
                max={120}
                value={horizon}
                onChange={(e) => setHorizon(Math.max(5, Math.min(120, Number(e.target.value) || 40)))}
                className="mt-1.5 w-full rounded-lg border border-slate-800 bg-[#0B101B] px-3 py-2 font-mono text-xs text-slate-100 focus:border-cyan-500/60 focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-400">Discrete RTOS tick window (5–120)</p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">Playback Speed</label>
              <select
                value={speedMs}
                onChange={(e) => setSpeedMs(Number(e.target.value))}
                className="mt-1.5 w-full rounded-lg border border-slate-800 bg-[#0B101B] px-3 py-2 text-xs text-slate-100 focus:border-cyan-500/60 focus:outline-none"
              >
                <option value={150}>Fast (150ms / tick)</option>
                <option value={300}>Normal (300ms / tick)</option>
                <option value={600}>Slow Step (600ms / tick)</option>
              </select>
              <p className="mt-1 text-[11px] text-slate-400">
                Current CPU Slot: <span className="font-mono text-cyan-300">{liveStats.currentJobName}</span>
              </p>
            </div>
          </div>

          {/* Required Simulation Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleStartSimulation}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400"
            >
              <Play className="h-3.5 w-3.5" />
              Start Simulation
            </button>

            {simState === 'running' ? (
              <button
                type="button"
                onClick={handlePauseSimulation}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-medium text-amber-200 hover:bg-amber-500/25"
              >
                <Pause className="h-3.5 w-3.5" />
                Pause
              </button>
            ) : (
              <button
                type="button"
                onClick={handleResumeSimulation}
                disabled={!simulation || simState === 'idle'}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Play className="h-3.5 w-3.5" />
                Resume
              </button>
            )}

            <button
              type="button"
              onClick={handleResetSimulation}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#151F30] px-3 py-2 text-xs font-medium text-slate-200 hover:border-slate-600"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>

            <button
              type="button"
              onClick={handleRunAgain}
              className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-xs font-medium text-cyan-300 hover:bg-cyan-500/20"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Run Again
            </button>

            <button
              type="button"
              onClick={() => executeSimulation({ autoPlay: false, jumpToEnd: true })}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0B101B] px-3 py-2 text-xs font-medium text-slate-300 hover:border-slate-600"
              title="Jump directly to end of schedule"
            >
              <FastForward className="h-3.5 w-3.5" />
              Instant Result
            </button>
          </div>
        </div>

        {/* Scrubber */}
        {simulation && (
          <div className="mt-4 flex items-center gap-3 border-t border-slate-800/80 pt-3">
            <span className="font-mono text-xs text-slate-400">Tick {cursorTick}</span>
            <input
              type="range"
              min={0}
              max={simulation.horizon}
              value={cursorTick}
              onChange={(e) => {
                setSimState('paused');
                setCursorTick(Number(e.target.value));
              }}
              className="flex-1 accent-cyan-400"
              aria-label="Simulation timeline tick scrubber"
            />
            <span className="font-mono text-xs text-slate-400">/ {simulation.horizon}</span>
          </div>
        )}
      </div>

      {/* Interactive Gantt Chart & Timeline */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0F1623] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Interactive Real-Time Gantt Timeline ({simulation?.algorithm || algorithm})
            </h2>
            <p className="text-xs text-slate-400">
              Displays task execution order, start/completion bounds, IDLE CPU time, deadline lines, and missed deadlines
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <JobStatusBadge status="completed" />
            <JobStatusBadge status="running" />
            <JobStatusBadge status="pending" />
            <JobStatusBadge status="missed" />
          </div>
        </div>

        {!simulation ? (
          <div className="py-12 text-center text-xs text-slate-500">
            Configure tasks below and click Start Simulation to render the Gantt chart.
          </div>
        ) : (
          <div className="space-y-3 overflow-x-auto pb-2">
            <div className="min-w-[720px]">
              {/* Tick Axis Header */}
              <div className="mb-2 flex items-center">
                <div className="w-40 shrink-0 pr-3 text-[11px] font-medium text-slate-400">
                  Swimlane / Tick
                </div>
                <div className="relative h-6 flex-1 border-b border-slate-800">
                  {visibleTicks.map((t) => (
                    <span
                      key={t}
                      className="absolute -translate-x-1/2 font-mono text-[10px] text-slate-500"
                      style={{ left: `${(t / activeHorizon) * 100}%` }}
                    >
                      {t}
                    </span>
                  ))}
                  {/* Playhead indicator on axis */}
                  <div
                    className="absolute bottom-0 top-0 w-0.5 bg-cyan-400 shadow-[0_0_8px_#06B6D4]"
                    style={{ left: `${(cursorTick / activeHorizon) * 100}%` }}
                  />
                </div>
              </div>

              {/* Unified CPU Dispatch Lane */}
              <div className="mb-3 flex items-center">
                <div className="w-40 shrink-0 pr-3">
                  <div className="text-xs font-semibold text-cyan-300">CPU Dispatch Lane</div>
                  <div className="text-[10px] text-slate-500">Execution order + IDLE</div>
                </div>
                <div className="relative h-10 flex-1 overflow-hidden rounded-lg border border-slate-800 bg-[#0B101B]">
                  {simulation.gantt_blocks.map((block, idx) => {
                    const visibleEnd = Math.min(block.end_time, cursorTick);
                    if (visibleEnd <= block.start_time) return null;
                    const leftPct = (block.start_time / activeHorizon) * 100;
                    const widthPct = ((visibleEnd - block.start_time) / activeHorizon) * 100;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setSelectedBlock(block)}
                        title={
                          block.is_idle
                            ? `IDLE CPU [${block.start_time}..${block.end_time})`
                            : `${block.task_name} #${block.instance} [${block.start_time}..${block.end_time})`
                        }
                        style={{
                          left: `${leftPct}%`,
                          width: `${widthPct}%`,
                          backgroundColor: block.is_idle ? '#1E293B' : block.color,
                        }}
                        className={`absolute bottom-1 top-1 flex items-center justify-center overflow-hidden rounded text-[10px] font-semibold transition-all hover:brightness-110 ${
                          block.is_idle
                            ? 'border border-dashed border-slate-600 text-slate-400'
                            : 'text-slate-950 shadow-sm'
                        }`}
                      >
                        <span className="truncate px-1">
                          {block.is_idle ? 'IDLE' : `${block.task_name} (${block.duration})`}
                        </span>
                      </button>
                    );
                  })}
                  {/* Playhead */}
                  <div
                    className="pointer-events-none absolute bottom-0 top-0 z-10 w-0.5 bg-cyan-400"
                    style={{ left: `${(cursorTick / activeHorizon) * 100}%` }}
                  />
                </div>
              </div>

              {/* Per-Task Swimlanes with Deadline Boundaries & Missed Markers */}
              {simulation.tasks.map((task) => {
                const taskJobs = simulation.jobs.filter((j) => j.task_id === task.id);
                const taskBlocks = simulation.gantt_blocks.filter((b) => b.task_id === task.id);
                const liveSt = liveStats.liveTaskStatus[task.id] || 'scheduled';

                return (
                  <div key={task.id} className="mb-2 flex items-center">
                    <div className="w-40 shrink-0 pr-3">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-sm"
                          style={{ backgroundColor: task.color }}
                        />
                        <span className="truncate text-xs font-medium text-slate-200">
                          {task.name}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5">
                        <span className="font-mono text-[10px] text-slate-500">
                          C={task.execution_time} T={task.period} D={task.deadline}
                        </span>
                      </div>
                    </div>

                    <div className="relative h-9 flex-1 overflow-hidden rounded-lg border border-slate-800/80 bg-[#0B101B]">
                      {/* Deadline boundary vertical dashed markers */}
                      {taskJobs
                        .filter((j) => j.abs_deadline <= activeHorizon)
                        .map((j) => (
                          <div
                            key={`dl-${j.job_id}`}
                            title={`${task.name} #${j.instance} deadline at tick ${j.abs_deadline}`}
                            className={`pointer-events-none absolute bottom-0 top-0 z-10 border-l border-dashed ${
                              j.missed && cursorTick >= j.abs_deadline
                                ? 'border-rose-500'
                                : 'border-amber-400/50'
                            }`}
                            style={{ left: `${(j.abs_deadline / activeHorizon) * 100}%` }}
                          />
                        ))}

                      {/* Execution blocks */}
                      {taskBlocks.map((block, idx) => {
                        const visibleEnd = Math.min(block.end_time, cursorTick);
                        if (visibleEnd <= block.start_time) return null;
                        const leftPct = (block.start_time / activeHorizon) * 100;
                        const widthPct = ((visibleEnd - block.start_time) / activeHorizon) * 100;
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => setSelectedBlock(block)}
                            style={{
                              left: `${leftPct}%`,
                              width: `${widthPct}%`,
                              backgroundColor: task.color,
                            }}
                            title={`${task.name} #${block.instance}: [${block.start_time}, ${block.end_time})`}
                            className="absolute bottom-1.5 top-1.5 flex items-center justify-center overflow-hidden rounded text-[10px] font-semibold text-slate-950 hover:brightness-110"
                          >
                            <span className="truncate px-1">#{block.instance}</span>
                          </button>
                        );
                      })}

                      {/* Missed deadline red badge markers */}
                      {taskJobs
                        .filter((j) => j.missed && cursorTick >= (j.miss_time ?? j.abs_deadline))
                        .map((j) => (
                          <div
                            key={`miss-${j.job_id}`}
                            title={`MISSED DEADLINE: ${task.name} #${j.instance} at tick ${j.abs_deadline}`}
                            style={{
                              left: `${Math.min(97, (j.abs_deadline / activeHorizon) * 100)}%`,
                            }}
                            className="absolute top-0.5 z-20 -translate-x-1/2 rounded bg-rose-600 px-1 py-0.5 font-mono text-[9px] font-bold text-white shadow"
                          >
                            MISS
                          </div>
                        ))}

                      {/* Playhead */}
                      <div
                        className="pointer-events-none absolute bottom-0 top-0 z-10 w-0.5 bg-cyan-400/80"
                        style={{ left: `${(cursorTick / activeHorizon) * 100}%` }}
                      />
                    </div>

                    <div className="ml-3 w-28 shrink-0 text-right">
                      <JobStatusBadge status={liveSt} />
                    </div>
                  </div>
                );
              })}
            </div>

            {selectedBlock && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-4 py-2 text-xs text-cyan-100">
                <span>
                  <span className="font-semibold">Selected Execution Slice:</span>{' '}
                  {selectedBlock.is_idle
                    ? 'IDLE CPU'
                    : `${selectedBlock.task_name} (Job #${selectedBlock.instance})`}
                  {' — '}
                  Start: <span className="font-mono">{selectedBlock.start_time}</span>, End:{' '}
                  <span className="font-mono">{selectedBlock.end_time}</span>, Duration:{' '}
                  <span className="font-mono">{selectedBlock.duration} tick(s)</span>
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedBlock(null)}
                  className="text-cyan-300 hover:underline"
                >
                  Dismiss
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Task Management (Form + Table) */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {/* Create / Edit Task Form */}
        <form
          onSubmit={handleFormSubmit}
          className="rounded-xl border border-slate-800/90 bg-[#0F1623] p-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">
              {editingTaskId !== null ? 'Edit Real-Time Task' : 'Create Real-Time Task'}
            </h2>
            {editingTaskId !== null && (
              <button
                type="button"
                onClick={() => {
                  setEditingTaskId(null);
                  setForm(EMPTY_FORM);
                }}
                className="text-xs text-slate-400 hover:text-slate-200"
              >
                Cancel edit
              </button>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            Higher priority number = higher QNX scheduling priority (1–255).
          </p>

          <div className="mt-4 space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-300">Task Name</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g., LIDAR_Fusion"
                className="mt-1 w-full rounded-lg border border-slate-800 bg-[#0B101B] px-3 py-2 text-xs text-slate-100 focus:border-cyan-500/60 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300">
                  Priority (1–255)
                </label>
                <input
                  type="number"
                  min={1}
                  max={255}
                  required
                  value={form.priority}
                  onChange={(e) => setForm({ ...form, priority: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-800 bg-[#0B101B] px-3 py-2 font-mono text-xs text-slate-100 focus:border-cyan-500/60 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">
                  Execution Time (C)
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  required
                  value={form.execution_time}
                  onChange={(e) => setForm({ ...form, execution_time: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-800 bg-[#0B101B] px-3 py-2 font-mono text-xs text-slate-100 focus:border-cyan-500/60 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300">Period (T)</label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  required
                  value={form.period}
                  onChange={(e) => setForm({ ...form, period: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-800 bg-[#0B101B] px-3 py-2 font-mono text-xs text-slate-100 focus:border-cyan-500/60 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">Deadline (D)</label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  required
                  value={form.deadline}
                  onChange={(e) => setForm({ ...form, deadline: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-800 bg-[#0B101B] px-3 py-2 font-mono text-xs text-slate-100 focus:border-cyan-500/60 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2">
            <button
              type="submit"
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400"
            >
              <Plus className="h-3.5 w-3.5" />
              {editingTaskId !== null ? 'Save Task Changes' : 'Add Real-Time Task'}
            </button>
            <button
              type="button"
              onClick={handleRestoreSamples}
              className="rounded-lg border border-slate-700 bg-[#151F30] px-3 py-2 text-xs font-medium text-slate-300 hover:border-slate-600"
            >
              Load Sample Set
            </button>
          </div>
        </form>

        {/* Configured Tasks Table */}
        <div className="overflow-hidden rounded-xl border border-slate-800/90 bg-[#0F1623] xl:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">Configured Real-Time Tasks</h2>
              <p className="text-xs text-slate-400">
                Persisted in SQLite (`scheduler_tasks`); edit or delete tasks anytime
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-[#0B101B] text-slate-400">
                  <th className="px-5 py-3 font-medium">Task</th>
                  <th className="px-4 py-3 text-right font-medium">Priority</th>
                  <th className="px-4 py-3 text-right font-medium">Exec (C)</th>
                  <th className="px-4 py-3 text-right font-medium">Period (T)</th>
                  <th className="px-4 py-3 text-right font-medium">Deadline (D)</th>
                  <th className="px-4 py-3 text-right font-medium">Util (C/T)</th>
                  <th className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {tasks.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-10 text-center text-slate-500">
                      No real-time tasks configured. Add one or click Load Sample Set.
                    </td>
                  </tr>
                ) : (
                  tasks.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-800/30">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 rounded-sm"
                            style={{ backgroundColor: t.color }}
                          />
                          <span className="font-medium text-slate-100">{t.name}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-cyan-300 tabular-nums">
                        {t.priority}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-200 tabular-nums">
                        {t.execution_time}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-200 tabular-nums">
                        {t.period}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-200 tabular-nums">
                        {t.deadline}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-indigo-300 tabular-nums">
                        {((t.execution_time / t.period) * 100).toFixed(1)}%
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleEditTask(t)}
                            className="rounded border border-slate-700 bg-[#0B101B] p-1.5 text-slate-300 hover:border-cyan-500/40 hover:text-cyan-300"
                            title="Edit task"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteTask(t)}
                            className="rounded border border-slate-700 bg-[#0B101B] p-1.5 text-slate-300 hover:border-rose-500/40 hover:text-rose-300"
                            title="Delete task"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Performance Analysis & Chart */}
      {simulation && overallMetrics && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          <div className="rounded-xl border border-slate-800/90 bg-[#0F1623] p-5">
            <h2 className="text-sm font-semibold text-slate-100">Performance Analysis Summary</h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Calculated over {simulation.horizon} ticks using {simulation.algorithm}
            </p>

            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-800 bg-[#0B101B] p-3">
                <div className="text-[11px] text-slate-400">CPU Utilization</div>
                <div className="mt-1 font-mono text-lg font-semibold text-cyan-300">
                  {overallMetrics.cpu_utilization_percent}%
                </div>
                <div className="text-[10px] text-slate-500">
                  Idle: {overallMetrics.idle_ticks} ticks
                </div>
              </div>

              <div className="rounded-lg border border-slate-800 bg-[#0B101B] p-3">
                <div className="text-[11px] text-slate-400">Avg Response Time</div>
                <div className="mt-1 font-mono text-lg font-semibold text-slate-100">
                  {overallMetrics.avg_response_time} ticks
                </div>
                <div className="text-[10px] text-slate-500">Completion - Release</div>
              </div>

              <div className="rounded-lg border border-slate-800 bg-[#0B101B] p-3">
                <div className="text-[11px] text-slate-400">Avg Waiting Time</div>
                <div className="mt-1 font-mono text-lg font-semibold text-amber-300">
                  {overallMetrics.avg_waiting_time} ticks
                </div>
                <div className="text-[10px] text-slate-500">Ready queue delay</div>
              </div>

              <div className="rounded-lg border border-slate-800 bg-[#0B101B] p-3">
                <div className="text-[11px] text-slate-400">Avg Turnaround</div>
                <div className="mt-1 font-mono text-lg font-semibold text-indigo-300">
                  {overallMetrics.avg_turnaround_time} ticks
                </div>
                <div className="text-[10px] text-slate-500">Total job span</div>
              </div>

              <div className="rounded-lg border border-slate-800 bg-[#0B101B] p-3">
                <div className="text-[11px] text-slate-400">Deadline Misses</div>
                <div
                  className={`mt-1 font-mono text-lg font-semibold ${
                    overallMetrics.missed_deadlines > 0 ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  {overallMetrics.missed_deadlines}
                </div>
                <div className="text-[10px] text-slate-500">
                  Of {overallMetrics.total_jobs} released jobs
                </div>
              </div>

              <div className="rounded-lg border border-slate-800 bg-[#0B101B] p-3">
                <div className="text-[11px] text-slate-400">Success Rate</div>
                <div className="mt-1 font-mono text-lg font-semibold text-emerald-400">
                  {overallMetrics.scheduling_success_rate}%
                </div>
                <div className="text-[10px] text-slate-500">
                  RMS Bound: {overallMetrics.rms_bound_percent}%
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800/90 bg-[#0F1623] p-5">
            <h2 className="text-sm font-semibold text-slate-100">
              Per-Task Timing Breakdown (Ticks)
            </h2>
            <p className="mb-3 text-xs text-slate-400">
              Average response, waiting, and turnaround time per periodic task
            </p>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={perfChartData} margin={{ top: 5, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                  <XAxis dataKey="name" stroke="#64748B" tick={{ fontSize: 11 }} />
                  <YAxis stroke="#64748B" tick={{ fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0B101B',
                      borderColor: '#1E293B',
                      borderRadius: '0.5rem',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="responseTime" name="Response Time" fill="#06B6D4" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="waitingTime" name="Waiting Time" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="turnaroundTime" name="Turnaround" fill="#818CF8" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* Job Execution & Deadline Log */}
      {simulation && (
        <div className="overflow-hidden rounded-xl border border-slate-800/90 bg-[#0F1623]">
          <div className="border-b border-slate-800 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-100">
              Released Job Instances (Up to Tick {cursorTick})
            </h2>
            <p className="text-xs text-slate-400">
              Live status updates during playback: Completed, Running, Pending, and Missed Deadline
            </p>
          </div>
          <div className="max-h-80 overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-[#0B101B]">
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="px-5 py-2.5 font-medium">Job</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 text-right font-medium">Release</th>
                  <th className="px-4 py-2.5 text-right font-medium">Start</th>
                  <th className="px-4 py-2.5 text-right font-medium">Completion</th>
                  <th className="px-4 py-2.5 text-right font-medium">Deadline</th>
                  <th className="px-4 py-2.5 text-right font-medium">Response</th>
                  <th className="px-5 py-2.5 text-right font-medium">Waiting</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {liveStats.liveJobs.map((job) => (
                  <tr key={job.job_id} className="hover:bg-slate-800/30">
                    <td className="px-5 py-2.5 font-medium text-slate-200">
                      <span className="inline-flex items-center gap-2">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: job.color }}
                        />
                        {job.task_name} #{job.instance}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      <JobStatusBadge status={job.liveStatus} />
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-slate-400">
                      {job.release_time}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-slate-300">
                      {job.start_time !== null ? job.start_time : '--'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-slate-300">
                      {job.completion_time !== null && cursorTick >= job.completion_time
                        ? job.completion_time
                        : '--'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-amber-300">
                      {job.abs_deadline}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-cyan-300">
                      {job.response_time !== null && cursorTick >= job.completion_time
                        ? job.response_time
                        : '--'}
                    </td>
                    <td className="px-5 py-2.5 text-right font-mono text-slate-300">
                      {job.waiting_time !== null && cursorTick >= job.completion_time
                        ? job.waiting_time
                        : '--'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* QNX Integration Blueprint */}
      {blueprint && (
        <div className="rounded-xl border border-slate-800/90 bg-[#0F1623] p-5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Server className="h-4 w-4 text-cyan-400" />
            QNX Neutrino RTOS Scheduler Integration Architecture
          </h2>
          <p className="mt-2 rounded-lg border border-slate-800 bg-[#0B101B] p-3 text-xs text-slate-300">
            {blueprint.architecture_note}
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-[#0B101B] text-slate-400">
                  <th className="px-4 py-2.5 font-medium">Concept</th>
                  <th className="px-4 py-2.5 font-medium">QNX Neutrino Kernel API</th>
                  <th className="px-4 py-2.5 font-medium">Simulator Counterpart</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {blueprint.mappings.map((m) => (
                  <tr key={m.concept}>
                    <td className="px-4 py-2.5 font-semibold text-slate-200">{m.concept}</td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-cyan-300">{m.qnx_api}</td>
                    <td className="px-4 py-2.5 text-slate-300">{m.simulator_model}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
