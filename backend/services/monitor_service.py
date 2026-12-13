"""Background telemetry collector and monitoring lifecycle service."""

import threading
import time
from datetime import datetime, timezone

from backend.config import APP_NAME, APP_VERSION, VALID_MODES
from backend.db.database import DatabaseManager
from backend.monitors import (
    DemoMonitorAdapter,
    HostSystemAdapter,
    QNXSimulatedAdapter,
    get_qnx_integration_blueprint,
)
from backend.services.alert_engine import AlertEngine


class MonitorService:
    """Coordinates telemetry adapters, SQLite persistence, alert evaluation, and start/stop control."""

    def __init__(self, db: DatabaseManager, start_background: bool = True):
        self.db = db
        self.alert_engine = AlertEngine(db)
        self.adapters = {
            "host": HostSystemAdapter(),
            "qnx_sim": QNXSimulatedAdapter(),
            "demo": DemoMonitorAdapter(),
        }
        self._lock = threading.RLock()
        self._monitoring_active = True
        self._latest_payload: dict | None = None
        self._stop_event = threading.Event()
        self._thread: threading.Thread | None = None

        # Record startup event once and collect an initial sample immediately
        self.db.insert_log(
            severity="Normal",
            category="SYSTEM_INIT",
            source="MonitorService",
            message=f"{APP_NAME} v{APP_VERSION} initialized",
            metadata={"mode": self.get_settings()["mode"]},
        )
        self.collect_sample()

        if start_background:
            self._start_worker()

    def _start_worker(self) -> None:
        if self._thread and self._thread.is_alive():
            return
        self._thread = threading.Thread(target=self._poll_loop, daemon=True, name="telemetry-poller")
        self._thread.start()

    def _poll_loop(self) -> None:
        while not self._stop_event.is_set():
            settings = self.get_settings()
            interval = max(1.0, min(10.0, float(settings.get("poll_interval", 1.5))))
            if self._monitoring_active:
                try:
                    self.collect_sample()
                except Exception as exc:
                    self.db.insert_log(
                        severity="Critical",
                        category="COLLECTOR_ERROR",
                        source="MonitorService",
                        message=f"Telemetry collection failed: {exc}",
                    )
            self._stop_event.wait(interval)

    def shutdown(self) -> None:
        """Stop the background polling thread cleanly."""
        self._stop_event.set()
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=2.0)

    def get_settings(self) -> dict:
        return self.db.get_settings()

    def update_settings(self, updates: dict) -> dict:
        """Validate and persist threshold, interval, or mode changes."""
        clean = {}
        if "cpu_threshold" in updates:
            clean["cpu_threshold"] = round(max(10.0, min(99.0, float(updates["cpu_threshold"]))), 1)
        if "memory_threshold" in updates:
            clean["memory_threshold"] = round(max(10.0, min(99.0, float(updates["memory_threshold"]))), 1)
        if "disk_threshold" in updates:
            clean["disk_threshold"] = round(max(10.0, min(99.0, float(updates["disk_threshold"]))), 1)
        if "poll_interval" in updates:
            clean["poll_interval"] = round(max(1.0, min(10.0, float(updates["poll_interval"]))), 1)
        if "mode" in updates:
            mode = str(updates["mode"])
            if mode not in VALID_MODES:
                raise ValueError(f"Invalid mode '{mode}'. Expected one of {VALID_MODES}.")
            clean["mode"] = mode

        prev = self.get_settings()
        updated = self.db.update_settings(clean)

        if clean:
            self.db.insert_log(
                severity="Normal",
                category="SETTINGS_UPDATED",
                source="MonitorService",
                message="Monitoring configuration updated",
                metadata={"previous": prev, "updated": updated},
            )
            if "mode" in clean and clean["mode"] != prev.get("mode"):
                self.collect_sample()

        return updated

    def set_monitoring_active(self, active: bool) -> dict:
        """Start or stop active background monitoring."""
        with self._lock:
            self._monitoring_active = bool(active)
        status_label = "started" if self._monitoring_active else "paused"
        self.db.insert_log(
            severity="Normal",
            category="MONITORING_STATE",
            source="MonitorService",
            message=f"Real-time monitoring {status_label} by operator",
            metadata={"monitoring_active": self._monitoring_active},
        )
        if self._monitoring_active:
            self.collect_sample()
        return self.get_status()

    def get_status(self) -> dict:
        settings = self.get_settings()
        mode = settings.get("mode", "host")
        adapter = self.adapters.get(mode, self.adapters["host"])
        return {
            "app_name": APP_NAME,
            "version": APP_VERSION,
            "monitoring_active": self._monitoring_active,
            "mode": mode,
            "meta": adapter.get_mode_metadata(),
            "settings": settings,
        }

    def trigger_simulated_spike(self, resource: str, level: float = 93.0, duration_seconds: float = 12.0) -> dict:
        """Inject a spike in qnx_sim or demo mode so alerts can be verified safely."""
        settings = self.get_settings()
        mode = settings.get("mode", "host")
        adapter = self.adapters.get(mode)
        if not hasattr(adapter, "trigger_spike"):
            raise ValueError(
                "Simulated spikes are only available in 'qnx_sim' or 'demo' mode to avoid misreporting host metrics."
            )
        result = adapter.trigger_spike(resource=resource, level=level, duration_seconds=duration_seconds)
        self.db.insert_log(
            severity="Warning",
            category="SIMULATED_SPIKE",
            source=f"MonitorService ({mode})",
            message=f"Injected {resource.upper()} test spike to {result['level']}% for {duration_seconds}s",
            metadata=result,
        )
        self.collect_sample()
        return result

    def collect_sample(self) -> dict:
        """Collect a telemetry snapshot from the active adapter, evaluate alerts, and persist to SQLite."""
        with self._lock:
            settings = self.get_settings()
            mode = settings.get("mode", "host")
            adapter = self.adapters.get(mode, self.adapters["host"])
            raw = adapter.collect_all(process_limit=150)
            timestamp = datetime.now(timezone.utc).isoformat()

            flat_snapshot = {
                "timestamp": timestamp,
                "mode": mode,
                "cpu_percent": raw["cpu"]["percent"],
                "memory_percent": raw["memory"]["percent"],
                "memory_used_bytes": raw["memory"]["used_bytes"],
                "memory_available_bytes": raw["memory"]["available_bytes"],
                "memory_total_bytes": raw["memory"]["total_bytes"],
                "disk_percent": raw["disk"]["percent"],
                "disk_used_bytes": raw["disk"]["used_bytes"],
                "disk_free_bytes": raw["disk"]["free_bytes"],
                "disk_total_bytes": raw["disk"]["total_bytes"],
                "process_count": len(raw["processes"]),
                "health_status": "Normal",
            }

            health_status, new_alerts = self.alert_engine.evaluate_snapshot(flat_snapshot, settings)
            flat_snapshot["health_status"] = health_status
            self.db.insert_metric_snapshot(flat_snapshot)

            unack_alerts = self.db.get_alerts(acknowledged=False, limit=100)
            payload = {
                "timestamp": timestamp,
                "app_name": APP_NAME,
                "version": APP_VERSION,
                "monitoring_active": self._monitoring_active,
                "health_status": health_status,
                "meta": raw["meta"],
                "system": raw["system"],
                "cpu": raw["cpu"],
                "memory": raw["memory"],
                "disk": raw["disk"],
                "processes": raw["processes"],
                "process_count": len(raw["processes"]),
                "settings": settings,
                "unacknowledged_alerts_count": len(unack_alerts),
                "new_alerts": new_alerts,
            }
            self._latest_payload = payload
            return payload

    def get_latest_telemetry(self, refresh: bool = False) -> dict:
        """Return latest cached telemetry or collect fresh sample when requested."""
        if refresh or self._latest_payload is None:
            return self.collect_sample()
        with self._lock:
            payload = dict(self._latest_payload)
            payload["monitoring_active"] = self._monitoring_active
            payload["settings"] = self.get_settings()
            payload["unacknowledged_alerts_count"] = len(
                self.db.get_alerts(acknowledged=False, limit=100)
            )
            return payload

    def build_report(self) -> dict:
        """Compile a downloadable comprehensive diagnostic report."""
        telemetry = self.get_latest_telemetry(refresh=False)
        settings = self.get_settings()
        mode = settings.get("mode", "host")
        history = self.db.get_metric_history(limit=60, mode=mode)
        alerts = self.db.get_alerts(limit=100)
        logs = self.db.get_logs(limit=100)

        return {
            "report_generated_at": datetime.now(timezone.utc).isoformat(),
            "application": {"name": APP_NAME, "version": APP_VERSION},
            "monitoring_active": self._monitoring_active,
            "telemetry_source": telemetry["meta"],
            "system_info": telemetry["system"],
            "health_status": telemetry["health_status"],
            "current_metrics": {
                "cpu": telemetry["cpu"],
                "memory": telemetry["memory"],
                "disk": telemetry["disk"],
                "process_count": telemetry["process_count"],
                "top_processes": telemetry["processes"][:15],
            },
            "configured_thresholds": {
                "cpu_threshold": settings["cpu_threshold"],
                "memory_threshold": settings["memory_threshold"],
                "disk_threshold": settings["disk_threshold"],
            },
            "recent_alerts": alerts,
            "recent_logs": logs,
            "metric_history_samples": len(history),
            "metric_history": history,
            "qnx_integration_blueprint": get_qnx_integration_blueprint(),
        }
