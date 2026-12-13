"""QNX Neutrino RTOS adapter interface, QNX simulation adapter, and standalone demo adapter."""

import math
import random
import time
from abc import abstractmethod

from backend.monitors.base import SystemMonitorAdapter


def get_qnx_integration_blueprint() -> dict:
    """Document the QNX Neutrino APIs, commands, and permissions required on a real QNX target."""
    return {
        "architecture_note": (
            "On a real QNX Neutrino RTOS target (ARM64/x86_64), host-only psutil metrics cannot read "
            "QNX microkernel internals. A native QNX collector or remote qconn host bridge implements "
            "QNXAdapterInterface using the following QNX subsystems."
        ),
        "components": [
            {
                "subsystem": "Microkernel & CPU Telemetry",
                "qnx_api": "procnto / /proc/<pid>/as + devctl(DCMD_PROC_SYSINFO) / ClockCycles()",
                "host_equivalent": "psutil.cpu_percent() / psutil.cpu_times()",
                "permissions_required": "PROCMGR_AID_MEM_PHYS or root / procnto read access on /proc",
                "notes": "Supports SMP core masks and Adaptive Partitioning Scheduler (APS) budget tracking.",
            },
            {
                "subsystem": "Memory & Shared Memory",
                "qnx_api": "devctl(DCMD_PROC_MAPINFO) / /dev/shmem / struct _mem_info",
                "host_equivalent": "psutil.virtual_memory()",
                "permissions_required": "Read access to /proc and /dev/shmem",
                "notes": "Tracks physical RAM, typed memory pools, and POSIX shared memory regions.",
            },
            {
                "subsystem": "Process & Thread Inspection",
                "qnx_api": "/proc/<pid>/as with devctl(DCMD_PROC_INFO, DCMD_PROC_TIDSTATUS)",
                "host_equivalent": "psutil.process_iter()",
                "permissions_required": "Effective UID 0 or PROCMGR_AID_PUBLIC_CHANNEL / proc debug ability",
                "notes": "Exposes QNX priority (1-255), scheduling policy (FIFO/RR/Sporadic), and thread states.",
            },
            {
                "subsystem": "Filesystem & Flash Storage",
                "qnx_api": "statvfs() / df on QNX6 (fs-qnx6), Power-Safe, and NOR/eMMC devb-* drivers",
                "host_equivalent": "psutil.disk_partitions() / psutil.disk_usage()",
                "permissions_required": "Filesystem stat access for mounted QNX6/DOS/NFS partitions",
                "notes": "Monitors /dev/hd0t177, /var/log, and RAM-backed /dev/shmem partitions.",
            },
            {
                "subsystem": "Target-to-Host Transport & Logging",
                "qnx_api": "qconn daemon (TCP port 8000) + slog2info / slogger2",
                "host_equivalent": "Local REST polling + SQLite system_logs",
                "permissions_required": "qconn running on QNX target + network reachability from host",
                "notes": "Mirrors QNX Momentics IDE System Profiler host-target architecture.",
            },
        ],
    }


class QNXAdapterInterface(SystemMonitorAdapter):
    """
    Formal interface for a future live QNX Neutrino RTOS target collector.

    A production QNX backend would subclass QNXAdapterInterface and communicate with
    either local QNX `/proc` + `devctl()` bindings (running on-target) or a `qconn`
    host-to-target bridge (running on the developer workstation).
    """

    @abstractmethod
    def get_qnx_scheduler_summary(self) -> dict:
        """Return QNX Neutrino microkernel scheduler / APS partition summary."""


class _SyntheticBaseAdapter(SystemMonitorAdapter):
    """Shared synthetic telemetry generator with deterministic waveforms and spike injection."""

    def __init__(self):
        self._start_time = time.time()
        self._tick = 0
        self._spike_until = {"cpu": 0.0, "memory": 0.0, "disk": 0.0}
        self._spike_level = {"cpu": 0.0, "memory": 0.0, "disk": 0.0}
        self._rng = random.Random(42)

    def trigger_spike(self, resource: str, level: float = 93.0, duration_seconds: float = 12.0) -> dict:
        """Inject a temporary synthetic resource spike to verify threshold alerting."""
        if resource not in self._spike_until:
            raise ValueError(f"Unsupported resource '{resource}'")
        self._spike_until[resource] = time.time() + duration_seconds
        self._spike_level[resource] = max(0.0, min(99.5, float(level)))
        return {
            "resource": resource,
            "level": self._spike_level[resource],
            "duration_seconds": duration_seconds,
        }

    def clear_spikes(self) -> None:
        for key in self._spike_until:
            self._spike_until[key] = 0.0
            self._spike_level[key] = 0.0

    def _active_spike(self, resource: str) -> float | None:
        if time.time() < self._spike_until[resource]:
            return self._spike_level[resource]
        return None


class QNXSimulatedAdapter(_SyntheticBaseAdapter, QNXAdapterInterface):
    """
    Simulated QNX Neutrino RTOS adapter for host-machine demonstrations.

    IMPORTANT: This adapter generates simulated QNX Neutrino telemetry on a non-QNX
    development workstation and explicitly flags `is_real_qnx = False`, `is_simulated = True`.
    """

    mode_id = "qnx_sim"

    _QNX_PROCS = [
        (1, "procnto-smp-instr", 3.4, 2.8, "running", "root", 14),
        (4102, "slogger2", 1.1, 1.4, "running", "root", 4),
        (4118, "devb-ahci", 2.6, 3.1, "running", "root", 8),
        (4150, "io-pkt-v6-hc", 4.8, 4.2, "running", "root", 10),
        (4201, "qconn", 1.9, 1.8, "running", "qnx", 5),
        (4230, "devc-ser8250", 0.5, 0.7, "sleeping", "root", 2),
        (4288, "io-hid", 0.9, 1.2, "sleeping", "root", 3),
        (4315, "aps-watchdog", 2.1, 1.5, "running", "root", 3),
        (4402, "adas-sensor-fusion", 14.2, 16.4, "running", "adas", 12),
        (4455, "can-bus-gateway", 6.4, 5.1, "running", "adas", 6),
        (4510, "screen-compositor", 8.5, 12.8, "running", "hmi", 9),
        (4590, "dumper", 0.3, 0.9, "sleeping", "root", 2),
    ]

    def get_mode_metadata(self) -> dict:
        return {
            "mode": self.mode_id,
            "source_type": "SIMULATED_QNX_NEUTRINO",
            "source_label": "QNX Neutrino 7.1/8.0 RTOS (Simulated Target)",
            "is_real_qnx": False,
            "is_simulated": True,
            "target_platform": "Simulated QNX Neutrino 7.1 SMP (aarch64le)",
            "notice": (
                "SIMULATED QNX TELEMETRY: Modeling QNX Neutrino microkernel processes, "
                "QNX6 partitions, and APS workloads. Not connected to live QNX hardware."
            ),
        }

    def get_qnx_scheduler_summary(self) -> dict:
        return {
            "kernel": "procnto-smp-instr",
            "scheduler": "Adaptive Partitioning (APS) + Priority FIFO/RR",
            "partitions": [
                {"name": "System", "budget_percent": 30, "used_percent": 18.4},
                {"name": "ADAS_Realtime", "budget_percent": 45, "used_percent": 38.2},
                {"name": "HMI_Display", "budget_percent": 25, "used_percent": 14.9},
            ],
        }

    def get_system_info(self) -> dict:
        uptime_seconds = 14820 + int(time.time() - self._start_time)
        return {
            "hostname": "qnx-target-sim-01",
            "os_name": "QNX Neutrino (Simulated)",
            "os_release": "7.1.0",
            "os_version": "QNX Neutrino 7.1 SMP (Simulated Reference)",
            "architecture": "aarch64le",
            "processor": "Simulated ARM Cortex-A78AE (4 Cores)",
            "boot_time": self._start_time - 14820,
            "uptime_seconds": uptime_seconds,
            "qnx_scheduler": self.get_qnx_scheduler_summary(),
        }

    def get_cpu_metrics(self) -> dict:
        self._tick += 1
        t = time.time()
        spike = self._active_spike("cpu")
        if spike is not None:
            overall = round(min(99.5, max(0.0, spike + self._rng.uniform(-1.5, 1.5))), 1)
        else:
            wave = 42.0 + 18.0 * math.sin(t * 0.45) + 8.0 * math.cos(t * 0.9)
            overall = round(max(8.0, min(88.0, wave + self._rng.uniform(-3.0, 3.0))), 1)

        per_core = [
            round(max(2.0, min(99.5, overall + self._rng.uniform(-9.0, 9.0))), 1)
            for _ in range(4)
        ]
        return {
            "percent": overall,
            "per_core": per_core,
            "logical_cores": 4,
            "physical_cores": 4,
            "freq_mhz": 2100.0,
            "max_freq_mhz": 2200.0,
            "load_avg": [round(overall / 25.0, 2), round(overall / 27.0, 2), round(overall / 30.0, 2)],
        }

    def get_memory_metrics(self) -> dict:
        total_bytes = 8 * 1024**3
        spike = self._active_spike("memory")
        if spike is not None:
            percent = round(min(99.0, spike + self._rng.uniform(-0.8, 0.8)), 1)
        else:
            t = time.time()
            percent = round(max(35.0, min(89.0, 62.0 + 9.0 * math.sin(t * 0.25) + self._rng.uniform(-1.2, 1.2))), 1)

        used_bytes = int(total_bytes * (percent / 100.0))
        available_bytes = total_bytes - used_bytes
        return {
            "total_bytes": total_bytes,
            "available_bytes": available_bytes,
            "used_bytes": used_bytes,
            "free_bytes": available_bytes,
            "percent": percent,
            "swap_total_bytes": 0,
            "swap_used_bytes": 0,
            "swap_percent": 0.0,
        }

    def get_disk_metrics(self) -> dict:
        spike = self._active_spike("disk")
        root_pct = round(spike, 1) if spike is not None else 68.4
        partitions = [
            {
                "device": "/dev/hd0t177",
                "mountpoint": "/",
                "fstype": "qnx6",
                "total_bytes": 64 * 1024**3,
                "used_bytes": int(64 * 1024**3 * (root_pct / 100.0)),
                "free_bytes": int(64 * 1024**3 * ((100.0 - root_pct) / 100.0)),
                "percent": root_pct,
            },
            {
                "device": "/dev/hd0t178",
                "mountpoint": "/var/log",
                "fstype": "qnx6",
                "total_bytes": 16 * 1024**3,
                "used_bytes": int(16 * 1024**3 * 0.542),
                "free_bytes": int(16 * 1024**3 * 0.458),
                "percent": 54.2,
            },
            {
                "device": "/dev/shmem",
                "mountpoint": "/dev/shmem",
                "fstype": "shmem",
                "total_bytes": 2 * 1024**3,
                "used_bytes": int(2 * 1024**3 * 0.375),
                "free_bytes": int(2 * 1024**3 * 0.625),
                "percent": 37.5,
            },
        ]
        total_bytes = sum(p["total_bytes"] for p in partitions)
        used_bytes = sum(p["used_bytes"] for p in partitions)
        free_bytes = sum(p["free_bytes"] for p in partitions)
        overall_pct = round((used_bytes / total_bytes) * 100.0, 1)
        return {
            "total_bytes": total_bytes,
            "used_bytes": used_bytes,
            "free_bytes": free_bytes,
            "percent": overall_pct,
            "partitions": partitions,
        }

    def get_processes(self, limit: int = 150) -> list[dict]:
        cpu_spike = self._active_spike("cpu")
        mem_spike = self._active_spike("memory")
        total_mem = 8 * 1024**3
        items = []

        for pid, name, base_cpu, base_mem, status, user, threads in self._QNX_PROCS:
            cpu_val = base_cpu + self._rng.uniform(-0.8, 1.4)
            if cpu_spike is not None and name == "adas-sensor-fusion":
                cpu_val = min(88.0, cpu_spike * 0.65)
            mem_val = base_mem + self._rng.uniform(-0.3, 0.5)
            if mem_spike is not None and name == "screen-compositor":
                mem_val = min(55.0, mem_spike * 0.45)

            cpu_val = round(max(0.1, cpu_val), 1)
            mem_val = round(max(0.2, mem_val), 2)
            items.append(
                {
                    "pid": pid,
                    "name": name,
                    "cpu_percent": cpu_val,
                    "raw_cpu_percent": cpu_val,
                    "memory_percent": mem_val,
                    "memory_rss_bytes": int(total_mem * (mem_val / 100.0)),
                    "status": status,
                    "username": user,
                    "threads": threads,
                }
            )

        items.sort(key=lambda p: (p["cpu_percent"], p["memory_percent"]), reverse=True)
        return items[:limit]


class DemoMonitorAdapter(_SyntheticBaseAdapter):
    """Standalone sample/demo mode for testing dashboard features without live host metrics."""

    mode_id = "demo"

    _DEMO_PROCS = [
        (1012, "telemetry-collector", 12.4, 7.2, "running", "demo", 6),
        (1088, "stream-encoder", 18.9, 14.5, "running", "demo", 8),
        (1140, "sqlite-wal-worker", 3.2, 4.1, "running", "demo", 3),
        (1204, "alert-evaluator", 1.8, 2.3, "running", "demo", 2),
        (1290, "api-gateway", 5.7, 6.8, "running", "demo", 5),
        (1345, "ui-websocket-hub", 2.4, 3.6, "sleeping", "demo", 4),
        (1402, "disk-compactor", 4.5, 5.2, "running", "demo", 3),
        (1499, "health-probe", 0.9, 1.1, "sleeping", "demo", 2),
    ]

    def get_mode_metadata(self) -> dict:
        return {
            "mode": self.mode_id,
            "source_type": "DEMO_SYNTHETIC",
            "source_label": "Sample / Demo Mode (Synthetic Workload)",
            "is_real_qnx": False,
            "is_simulated": True,
            "target_platform": "Demo Sandbox Environment",
            "notice": (
                "DEMO MODE ACTIVE: Displaying deterministic synthetic telemetry and sample processes "
                "for offline testing and alert verification."
            ),
        }

    def get_system_info(self) -> dict:
        return {
            "hostname": "demo-workstation-01",
            "os_name": "Demo Sandbox",
            "os_release": "1.0",
            "os_version": "Synthetic Demo Environment",
            "architecture": "x86_64",
            "processor": "Virtual 8-Core Telemetry CPU",
            "boot_time": self._start_time - 7200,
            "uptime_seconds": 7200 + int(time.time() - self._start_time),
        }

    def get_cpu_metrics(self) -> dict:
        t = time.time()
        spike = self._active_spike("cpu")
        if spike is not None:
            overall = round(min(99.0, spike + self._rng.uniform(-1.0, 1.0)), 1)
        else:
            overall = round(max(12.0, min(86.0, 48.0 + 22.0 * math.sin(t * 0.5) + self._rng.uniform(-2.5, 2.5))), 1)
        per_core = [
            round(max(4.0, min(99.0, overall + self._rng.uniform(-11.0, 11.0))), 1)
            for _ in range(8)
        ]
        return {
            "percent": overall,
            "per_core": per_core,
            "logical_cores": 8,
            "physical_cores": 4,
            "freq_mhz": 3200.0,
            "max_freq_mhz": 3800.0,
            "load_avg": [round(overall / 20.0, 2), round(overall / 22.0, 2), round(overall / 25.0, 2)],
        }

    def get_memory_metrics(self) -> dict:
        total_bytes = 16 * 1024**3
        spike = self._active_spike("memory")
        if spike is not None:
            percent = round(min(99.0, spike + self._rng.uniform(-0.5, 0.5)), 1)
        else:
            t = time.time()
            percent = round(max(30.0, min(88.0, 58.0 + 12.0 * math.cos(t * 0.3) + self._rng.uniform(-1.0, 1.0))), 1)
        used_bytes = int(total_bytes * (percent / 100.0))
        available_bytes = total_bytes - used_bytes
        return {
            "total_bytes": total_bytes,
            "available_bytes": available_bytes,
            "used_bytes": used_bytes,
            "free_bytes": available_bytes,
            "percent": percent,
            "swap_total_bytes": 4 * 1024**3,
            "swap_used_bytes": 512 * 1024**2,
            "swap_percent": 12.5,
        }

    def get_disk_metrics(self) -> dict:
        spike = self._active_spike("disk")
        primary_pct = round(spike, 1) if spike is not None else 74.2
        partitions = [
            {
                "device": "/dev/nvme0n1p1",
                "mountpoint": "/",
                "fstype": "ext4",
                "total_bytes": 256 * 1024**3,
                "used_bytes": int(256 * 1024**3 * (primary_pct / 100.0)),
                "free_bytes": int(256 * 1024**3 * ((100.0 - primary_pct) / 100.0)),
                "percent": primary_pct,
            },
            {
                "device": "/dev/nvme0n1p2",
                "mountpoint": "/data",
                "fstype": "ext4",
                "total_bytes": 512 * 1024**3,
                "used_bytes": int(512 * 1024**3 * 0.618),
                "free_bytes": int(512 * 1024**3 * 0.382),
                "percent": 61.8,
            },
        ]
        total_bytes = sum(p["total_bytes"] for p in partitions)
        used_bytes = sum(p["used_bytes"] for p in partitions)
        free_bytes = sum(p["free_bytes"] for p in partitions)
        overall_pct = round((used_bytes / total_bytes) * 100.0, 1)
        return {
            "total_bytes": total_bytes,
            "used_bytes": used_bytes,
            "free_bytes": free_bytes,
            "percent": overall_pct,
            "partitions": partitions,
        }

    def get_processes(self, limit: int = 150) -> list[dict]:
        cpu_spike = self._active_spike("cpu")
        mem_spike = self._active_spike("memory")
        total_mem = 16 * 1024**3
        items = []
        for pid, name, base_cpu, base_mem, status, user, threads in self._DEMO_PROCS:
            cpu_val = base_cpu + self._rng.uniform(-1.0, 1.5)
            if cpu_spike is not None and name == "stream-encoder":
                cpu_val = min(92.0, cpu_spike * 0.72)
            mem_val = base_mem + self._rng.uniform(-0.4, 0.6)
            if mem_spike is not None and name == "stream-encoder":
                mem_val = min(60.0, mem_spike * 0.5)

            cpu_val = round(max(0.1, cpu_val), 1)
            mem_val = round(max(0.2, mem_val), 2)
            items.append(
                {
                    "pid": pid,
                    "name": name,
                    "cpu_percent": cpu_val,
                    "raw_cpu_percent": cpu_val,
                    "memory_percent": mem_val,
                    "memory_rss_bytes": int(total_mem * (mem_val / 100.0)),
                    "status": status,
                    "username": user,
                    "threads": threads,
                }
            )
        items.sort(key=lambda p: (p["cpu_percent"], p["memory_percent"]), reverse=True)
        return items[:limit]
