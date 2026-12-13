"""Threshold-based alert evaluation engine with severity classification and cooldowns."""

import time

from backend.db.database import DatabaseManager


class AlertEngine:
    """Evaluates resource metrics against configurable thresholds and records alerts/logs."""

    COOLDOWN_SECONDS = 30.0

    def __init__(self, db: DatabaseManager):
        self.db = db
        self._last_state: dict[str, str] = {}
        self._last_alert_ts: dict[str, float] = {}

    @staticmethod
    def classify_severity(value: float, threshold: float) -> str:
        """Classify a metric value into Normal, Warning, or Critical."""
        if value <= threshold:
            return "Normal"
        critical_cutoff = threshold if threshold >= 92.0 else min(98.0, threshold + 10.0)
        if value >= critical_cutoff:
            return "Critical"
        return "Warning"

    def evaluate_snapshot(self, snapshot: dict, settings: dict) -> tuple[str, list[dict]]:
        """
        Evaluate CPU, Memory, and Disk metrics in a snapshot.

        Returns `(overall_health, newly_created_alerts)`.
        """
        mode = snapshot["mode"]
        checks = [
            ("CPU", snapshot["cpu_percent"], float(settings["cpu_threshold"])),
            ("Memory", snapshot["memory_percent"], float(settings["memory_threshold"])),
            ("Disk", snapshot["disk_percent"], float(settings["disk_threshold"])),
        ]

        now = time.time()
        created_alerts = []
        severities = []

        for resource, value, threshold in checks:
            severity = self.classify_severity(value, threshold)
            severities.append(severity)
            state_key = f"{mode}:{resource}"
            prev_severity = self._last_state.get(state_key, "Normal")
            last_emitted = self._last_alert_ts.get(state_key, 0.0)

            if severity in ("Warning", "Critical"):
                should_emit = (
                    prev_severity == "Normal"
                    or (prev_severity == "Warning" and severity == "Critical")
                    or (now - last_emitted >= self.COOLDOWN_SECONDS)
                )
                if should_emit:
                    msg = (
                        f"{resource} utilization reached {value:.1f}% "
                        f"(exceeds configured {threshold:.1f}% threshold)"
                    )
                    alert = self.db.insert_alert(
                        resource=resource,
                        severity=severity,
                        metric_value=round(value, 1),
                        threshold_value=round(threshold, 1),
                        message=msg,
                        mode=mode,
                        timestamp=snapshot["timestamp"],
                    )
                    self.db.insert_log(
                        severity=severity,
                        category="ALERT_TRIGGERED",
                        source=f"AlertEngine ({mode})",
                        message=msg,
                        metadata={
                            "resource": resource,
                            "value": round(value, 1),
                            "threshold": round(threshold, 1),
                            "alert_id": alert["id"],
                        },
                        timestamp=snapshot["timestamp"],
                    )
                    created_alerts.append(alert)
                    self._last_alert_ts[state_key] = now
            elif prev_severity in ("Warning", "Critical"):
                recovery_msg = (
                    f"{resource} utilization returned to normal ({value:.1f}%, "
                    f"below {threshold:.1f}% threshold)"
                )
                recovery_alert = self.db.insert_alert(
                    resource=resource,
                    severity="Normal",
                    metric_value=round(value, 1),
                    threshold_value=round(threshold, 1),
                    message=recovery_msg,
                    mode=mode,
                    timestamp=snapshot["timestamp"],
                )
                self.db.insert_log(
                    severity="Normal",
                    category="ALERT_RECOVERED",
                    source=f"AlertEngine ({mode})",
                    message=recovery_msg,
                    metadata={
                        "resource": resource,
                        "value": round(value, 1),
                        "threshold": round(threshold, 1),
                        "alert_id": recovery_alert["id"],
                    },
                    timestamp=snapshot["timestamp"],
                )
                created_alerts.append(recovery_alert)

            self._last_state[state_key] = severity

        if "Critical" in severities:
            overall_health = "Critical"
        elif "Warning" in severities:
            overall_health = "Warning"
        else:
            overall_health = "Normal"

        return overall_health, created_alerts
