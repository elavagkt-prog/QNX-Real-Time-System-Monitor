"""Live host operating system monitor adapter powered by psutil."""

import os
import platform
import time

import psutil

from backend.monitors.base import SystemMonitorAdapter


class HostSystemAdapter(SystemMonitorAdapter):
    """Collects genuine telemetry from the local Windows/Linux/macOS host via psutil."""

    mode_id = "host"

    def __init__(self):
        # Prime psutil CPU counters so the first real sample is meaningful.
        psutil.cpu_percent(interval=None)
        psutil.cpu_percent(interval=None, percpu=True)
        self._prime_processes()
        time.sleep(0.1)

    def _prime_processes(self) -> None:
        for proc in psutil.process_iter(["pid"]):
            try:
                proc.cpu_percent(interval=None)
            except (psutil.NoSuchProcess, psutil.AccessDenied, psutil.ZombieProcess):
                continue

    def get_mode_metadata(self) -> dict:
        os_name = platform.system()
        os_release = platform.release()
        return {
            "mode": self.mode_id,
            "source_type": "LIVE_HOST_OS",
            "source_label": f"Live Host OS ({os_name} {os_release}) via psutil",
            "is_real_qnx": False,
            "is_simulated": False,
            "target_platform": f"{os_name} {os_release}",
            "notice": (
                f"Collecting real hardware and OS metrics from your local {os_name} host. "
                "This is NOT a live QNX Neutrino target."
            ),
        }

    def get_system_info(self) -> dict:
        boot_ts = psutil.boot_time()
        uptime_seconds = max(0, int(time.time() - boot_ts))
        return {
            "hostname": platform.node() or "local-host",
            "os_name": platform.system(),
            "os_release": platform.release(),
            "os_version": platform.version(),
            "architecture": platform.machine(),
            "processor": platform.processor() or platform.machine(),
            "boot_time": boot_ts,
            "uptime_seconds": uptime_seconds,
        }

    def get_cpu_metrics(self) -> dict:
        overall = round(float(psutil.cpu_percent(interval=None)), 1)
        per_core = [round(float(v), 1) for v in psutil.cpu_percent(interval=None, percpu=True)]
        try:
            freq = psutil.cpu_freq()
            freq_mhz = round(float(freq.current), 1) if freq and freq.current else None
            max_freq_mhz = round(float(freq.max), 1) if freq and freq.max else None
        except Exception:
            freq_mhz = None
            max_freq_mhz = None

        load_avg = None
        if hasattr(os, "getloadavg"):
            try:
                load_avg = [round(x, 2) for x in os.getloadavg()]
            except OSError:
                load_avg = None

        return {
            "percent": overall,
            "per_core": per_core,
            "logical_cores": psutil.cpu_count(logical=True) or len(per_core) or 1,
            "physical_cores": psutil.cpu_count(logical=False) or len(per_core) or 1,
            "freq_mhz": freq_mhz,
            "max_freq_mhz": max_freq_mhz,
            "load_avg": load_avg,
        }

    def get_memory_metrics(self) -> dict:
        vm = psutil.virtual_memory()
        try:
            swap = psutil.swap_memory()
            swap_total = int(swap.total)
            swap_used = int(swap.used)
            swap_percent = round(float(swap.percent), 1)
        except Exception:
            swap_total = 0
            swap_used = 0
            swap_percent = 0.0

        return {
            "total_bytes": int(vm.total),
            "available_bytes": int(vm.available),
            "used_bytes": int(vm.used),
            "free_bytes": int(vm.free),
            "percent": round(float(vm.percent), 1),
            "swap_total_bytes": swap_total,
            "swap_used_bytes": swap_used,
            "swap_percent": swap_percent,
        }

    def get_disk_metrics(self) -> dict:
        partitions = []
        total_bytes = 0
        used_bytes = 0
        free_bytes = 0
        seen_devices = set()

        for part in psutil.disk_partitions(all=False):
            if "cdrom" in (part.opts or "").lower() or not part.fstype:
                continue
            try:
                usage = psutil.disk_usage(part.mountpoint)
            except (PermissionError, OSError):
                continue

            partitions.append(
                {
                    "device": part.device,
                    "mountpoint": part.mountpoint,
                    "fstype": part.fstype,
                    "total_bytes": int(usage.total),
                    "used_bytes": int(usage.used),
                    "free_bytes": int(usage.free),
                    "percent": round(float(usage.percent), 1),
                }
            )

            # Avoid double-counting bind mounts or duplicate devices
            dev_key = part.device or part.mountpoint
            if dev_key not in seen_devices:
                seen_devices.add(dev_key)
                total_bytes += int(usage.total)
                used_bytes += int(usage.used)
                free_bytes += int(usage.free)

        # Fallback to root path if no standard partitions were readable
        if not partitions:
            root_path = os.path.abspath(os.sep)
            usage = psutil.disk_usage(root_path)
            total_bytes = int(usage.total)
            used_bytes = int(usage.used)
            free_bytes = int(usage.free)
            partitions.append(
                {
                    "device": root_path,
                    "mountpoint": root_path,
                    "fstype": "unknown",
                    "total_bytes": total_bytes,
                    "used_bytes": used_bytes,
                    "free_bytes": free_bytes,
                    "percent": round(float(usage.percent), 1),
                }
            )

        overall_percent = round((used_bytes / total_bytes) * 100.0, 1) if total_bytes > 0 else 0.0
        return {
            "total_bytes": total_bytes,
            "used_bytes": used_bytes,
            "free_bytes": free_bytes,
            "percent": overall_percent,
            "partitions": partitions,
        }

    def get_processes(self, limit: int = 150) -> list[dict]:
        cpu_count = psutil.cpu_count(logical=True) or 1
        processes = []

        for proc in psutil.process_iter(
            ["pid", "name", "cpu_percent", "memory_percent", "memory_info", "status", "username", "num_threads"]
        ):
            try:
                info = proc.info
                raw_cpu = info.get("cpu_percent")
                if raw_cpu is None:
                    raw_cpu = proc.cpu_percent(interval=None)
                # Normalize across logical cores so per-process CPU aligns cleanly with 0-100% view
                normalized_cpu = round(min(100.0, float(raw_cpu or 0.0) / cpu_count), 1)
                mem_pct = round(float(info.get("memory_percent") or 0.0), 2)
                mem_info = info.get("memory_info")
                rss_bytes = int(mem_info.rss) if mem_info else 0

                processes.append(
                    {
                        "pid": int(info["pid"]),
                        "name": info.get("name") or f"pid-{info['pid']}",
                        "cpu_percent": normalized_cpu,
                        "raw_cpu_percent": round(float(raw_cpu or 0.0), 1),
                        "memory_percent": mem_pct,
                        "memory_rss_bytes": rss_bytes,
                        "status": info.get("status") or "unknown",
                        "username": info.get("username") or "system",
                        "threads": int(info.get("num_threads") or 1),
                    }
                )
            except (psutil.NoSuchProcess, psutil.AccessDenied, psutil.ZombieProcess):
                continue

        processes.sort(key=lambda p: (p["cpu_percent"], p["memory_percent"]), reverse=True)
        return processes[:limit]
