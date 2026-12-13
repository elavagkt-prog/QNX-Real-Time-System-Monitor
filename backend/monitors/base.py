"""Abstract base interface for modular system monitoring adapters."""

from abc import ABC, abstractmethod


class SystemMonitorAdapter(ABC):
    """Contract implemented by all telemetry backends (Host OS, QNX, Demo)."""

    mode_id: str = "base"

    @abstractmethod
    def get_mode_metadata(self) -> dict:
        """Describe the telemetry source and distinguish live host vs simulated QNX."""

    @abstractmethod
    def get_system_info(self) -> dict:
        """Return static/slow-changing system information and uptime."""

    @abstractmethod
    def get_cpu_metrics(self) -> dict:
        """Return overall and per-core CPU utilization metrics."""

    @abstractmethod
    def get_memory_metrics(self) -> dict:
        """Return physical and swap memory utilization metrics."""

    @abstractmethod
    def get_disk_metrics(self) -> dict:
        """Return aggregate and per-partition disk usage metrics."""

    @abstractmethod
    def get_processes(self, limit: int = 150) -> list[dict]:
        """Return a snapshot list of running processes."""

    def collect_all(self, process_limit: int = 150) -> dict:
        """Collect a complete telemetry snapshot in one consistent structure."""
        return {
            "meta": self.get_mode_metadata(),
            "system": self.get_system_info(),
            "cpu": self.get_cpu_metrics(),
            "memory": self.get_memory_metrics(),
            "disk": self.get_disk_metrics(),
            "processes": self.get_processes(limit=process_limit),
        }
