"""QNX Neutrino RTOS scheduler adapter interface and simulated RTOS metadata."""

from abc import ABC, abstractmethod


def get_qnx_scheduler_blueprint() -> dict:
    """Document how a live QNX Neutrino RTOS target exposes real-time scheduling telemetry."""
    return {
        "architecture_note": (
            "This Real-Time Task Scheduler Simulator executes an isolated discrete-tick RTOS simulation "
            "model in memory and does NOT modify or schedule real host OS or QNX kernel threads. "
            "On a live QNX Neutrino target, QNXSchedulerAdapterInterface would read real kernel "
            "scheduling telemetry via the APIs below."
        ),
        "mappings": [
            {
                "concept": "Thread Priority & Policy",
                "qnx_api": "SchedGet() / devctl(DCMD_PROC_TIDSTATUS) (Priorities 1-255, SCHED_FIFO/RR/SPORADIC)",
                "simulator_model": "Priority field (1-255, higher = higher priority) + RMS/EDF/Priority policies",
            },
            {
                "concept": "Execution & Context Switch Trace",
                "qnx_api": "tracelogger / TraceEvent() + ClockCycles() nanosecond timestamps",
                "simulator_model": "Discrete tick Gantt timeline with start, completion, and preemption spans",
            },
            {
                "concept": "CPU Budget & Partitioning",
                "qnx_api": "Adaptive Partitioning Scheduler (APS) /proc/sys/aps & SCHED_APS_QUERY_PARMS",
                "simulator_model": "CPU utilization %, idle ticks, and Liu & Layland schedulability bound",
            },
        ],
    }


class QNXSchedulerAdapterInterface(ABC):
    """Contract for future live QNX Neutrino scheduling trace integration."""

    @abstractmethod
    def get_adapter_metadata(self) -> dict:
        """Identify whether scheduling data comes from a live QNX target or simulation."""

    @abstractmethod
    def run_simulation(self, tasks: list[dict], algorithm: str, horizon: int) -> dict:
        """Produce a schedule timeline and performance metrics."""


class SimulatedQNXSchedulerAdapter(QNXSchedulerAdapterInterface):
    """Simulated RTOS task scheduler adapter (distinct from live host OS psutil metrics)."""

    def get_adapter_metadata(self) -> dict:
        return {
            "source_type": "SIMULATED_RTOS_SCHEDULER",
            "source_label": "Simulated RTOS Task Scheduler (Isolated Discrete-Tick Engine)",
            "is_real_qnx": False,
            "is_simulated": True,
            "notice": (
                "SIMULATED SCHEDULING ENGINE: Computes theoretical RMS, EDF, and Priority schedules "
                "from your task definitions. Separate from live host OS telemetry and not executing real QNX kernel threads."
            ),
        }

    def run_simulation(self, tasks: list[dict], algorithm: str, horizon: int) -> dict:
        from backend.scheduler.engine import simulate_schedule

        result = simulate_schedule(tasks=tasks, algorithm=algorithm, horizon=horizon)
        result["meta"] = self.get_adapter_metadata()
        result["qnx_blueprint"] = get_qnx_scheduler_blueprint()
        return result
