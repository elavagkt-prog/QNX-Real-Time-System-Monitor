"""SQLite database initialization and data access helpers."""

import json
import os
import sqlite3
import threading
from contextlib import contextmanager
from datetime import datetime, timezone

from backend.config import DB_PATH, DEFAULT_SETTINGS, MAX_LOG_ROWS, MAX_METRIC_HISTORY_ROWS


class DatabaseManager:
    """Thread-safe SQLite database manager for metrics, alerts, system logs, and settings."""

    def __init__(self, db_path: str = DB_PATH):
        self.db_path = db_path
        self._lock = threading.RLock()
        db_dir = os.path.dirname(os.path.abspath(self.db_path))
        if db_dir and not os.path.exists(db_dir):
            os.makedirs(db_dir, exist_ok=True)
        self.init_db()

    @contextmanager
    def _get_conn(self):
        with self._lock:
            conn = sqlite3.connect(self.db_path, check_same_thread=False)
            conn.row_factory = sqlite3.Row
            try:
                yield conn
                conn.commit()
            except Exception:
                conn.rollback()
                raise
            finally:
                conn.close()

    def init_db(self) -> None:
        """Create tables and seed default settings if absent."""
        with self._get_conn() as conn:
            cursor = conn.cursor()
            cursor.execute(
                """
                CREATE TABLE IF NOT EXISTS metric_history (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    timestamp TEXT NOT NULL,
                    mode TEXT NOT NULL,
                    cpu_percent REAL NOT NULL,
                    memory_percent REAL NOT NULL,
                    memory_used_bytes INTEGER NOT NULL,
                    memory_available_bytes INTEGER NOT NULL,
                    memory_total_bytes INTEGER NOT NULL,
                    disk_percent REAL NOT NULL,
                    disk_used_bytes INTEGER NOT NULL,
                    disk_free_bytes INTEGER NOT NULL,
                    disk_total_bytes INTEGER NOT NULL,
                    process_count INTEGER NOT NULL,
                    health_status TEXT NOT NULL
                )
                """
            )
            cursor.execute(
                """
                CREATE INDEX IF NOT EXISTS idx_metric_history_ts
                ON metric_history(timestamp DESC)
                """
            )

            cursor.execute(
                """
                CREATE TABLE IF NOT EXISTS alerts (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    timestamp TEXT NOT NULL,
                    resource TEXT NOT NULL,
                    severity TEXT NOT NULL,
                    metric_value REAL NOT NULL,
                    threshold_value REAL NOT NULL,
                    message TEXT NOT NULL,
                    mode TEXT NOT NULL,
                    acknowledged INTEGER NOT NULL DEFAULT 0,
                    acknowledged_at TEXT
                )
                """
            )
            cursor.execute(
                """
                CREATE INDEX IF NOT EXISTS idx_alerts_ts
                ON alerts(timestamp DESC)
                """
            )

            cursor.execute(
                """
                CREATE TABLE IF NOT EXISTS system_logs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    timestamp TEXT NOT NULL,
                    severity TEXT NOT NULL,
                    category TEXT NOT NULL,
                    source TEXT NOT NULL,
                    message TEXT NOT NULL,
                    metadata TEXT
                )
                """
            )
            cursor.execute(
                """
                CREATE INDEX IF NOT EXISTS idx_logs_ts
                ON system_logs(timestamp DESC)
                """
            )

            cursor.execute(
                """
                CREATE TABLE IF NOT EXISTS settings (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                )
                """
            )

            for key, value in DEFAULT_SETTINGS.items():
                cursor.execute(
                    "INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)",
                    (key, json.dumps(value)),
                )

            cursor.execute(
                """
                CREATE TABLE IF NOT EXISTS scheduler_tasks (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL,
                    priority INTEGER NOT NULL,
                    execution_time INTEGER NOT NULL,
                    period INTEGER NOT NULL,
                    deadline INTEGER NOT NULL,
                    color TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )

            seeded_row = cursor.execute(
                "SELECT value FROM settings WHERE key = 'scheduler_tasks_seeded'"
            ).fetchone()
            if not seeded_row:
                now = self.utc_now_iso()
                default_tasks = [
                    ("Sensor_Acquire", 60, 2, 8, 8, "#06B6D4"),
                    ("Control_Loop", 45, 3, 12, 12, "#818CF8"),
                    ("Telemetry_Sync", 20, 4, 20, 20, "#10B981"),
                ]
                for name, prio, exec_t, period, deadline, color in default_tasks:
                    cursor.execute(
                        """
                        INSERT INTO scheduler_tasks (
                            name, priority, execution_time, period, deadline, color, created_at, updated_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (name, prio, exec_t, period, deadline, color, now, now),
                    )
                cursor.execute(
                    "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
                    ("scheduler_tasks_seeded", json.dumps(True)),
                )

    @staticmethod
    def utc_now_iso() -> str:
        """Return current UTC timestamp in ISO-8601 format."""
        return datetime.now(timezone.utc).isoformat()

    # ------------------------------------------------------------------
    # Settings
    # ------------------------------------------------------------------
    def get_settings(self) -> dict:
        """Load persisted settings merged with defaults."""
        result = dict(DEFAULT_SETTINGS)
        with self._get_conn() as conn:
            rows = conn.execute("SELECT key, value FROM settings").fetchall()
            for row in rows:
                try:
                    result[row["key"]] = json.loads(row["value"])
                except (json.JSONDecodeError, TypeError):
                    result[row["key"]] = row["value"]
        return result

    # ------------------------------------------------------------------
    # Real-Time Task Scheduler Tasks
    # ------------------------------------------------------------------
    _TASK_COLORS = [
        "#06B6D4",
        "#818CF8",
        "#10B981",
        "#F59E0B",
        "#EC4899",
        "#38BDF8",
        "#A78BFA",
        "#34D399",
    ]

    def get_scheduler_tasks(self) -> list[dict]:
        """Return all configured real-time tasks ordered by ID."""
        with self._get_conn() as conn:
            rows = conn.execute("SELECT * FROM scheduler_tasks ORDER BY id ASC").fetchall()
        return [dict(r) for r in rows]

    def create_scheduler_task(
        self,
        name: str,
        priority: int,
        execution_time: int,
        period: int,
        deadline: int,
        color: str | None = None,
    ) -> dict:
        """Validate and insert a new real-time task."""
        now = self.utc_now_iso()
        with self._get_conn() as conn:
            count = conn.execute("SELECT COUNT(*) FROM scheduler_tasks").fetchone()[0]
            assigned_color = color or self._TASK_COLORS[count % len(self._TASK_COLORS)]
            cursor = conn.execute(
                """
                INSERT INTO scheduler_tasks (
                    name, priority, execution_time, period, deadline, color, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (name, priority, execution_time, period, deadline, assigned_color, now, now),
            )
            row = conn.execute(
                "SELECT * FROM scheduler_tasks WHERE id = ?", (cursor.lastrowid,)
            ).fetchone()
        return dict(row)

    def update_scheduler_task(self, task_id: int, updates: dict) -> dict | None:
        """Update an existing real-time task by ID."""
        now = self.utc_now_iso()
        with self._get_conn() as conn:
            existing = conn.execute(
                "SELECT * FROM scheduler_tasks WHERE id = ?", (task_id,)
            ).fetchone()
            if not existing:
                return None
            merged = dict(existing)
            for field in ("name", "priority", "execution_time", "period", "deadline", "color"):
                if field in updates and updates[field] is not None:
                    merged[field] = updates[field]

            conn.execute(
                """
                UPDATE scheduler_tasks
                SET name = ?, priority = ?, execution_time = ?, period = ?, deadline = ?, color = ?, updated_at = ?
                WHERE id = ?
                """,
                (
                    merged["name"],
                    merged["priority"],
                    merged["execution_time"],
                    merged["period"],
                    merged["deadline"],
                    merged["color"],
                    now,
                    task_id,
                ),
            )
            row = conn.execute(
                "SELECT * FROM scheduler_tasks WHERE id = ?", (task_id,)
            ).fetchone()
        return dict(row)

    def delete_scheduler_task(self, task_id: int) -> bool:
        """Delete a real-time task by ID."""
        with self._get_conn() as conn:
            cursor = conn.execute("DELETE FROM scheduler_tasks WHERE id = ?", (task_id,))
            return cursor.rowcount > 0

    def reset_sample_scheduler_tasks(self) -> list[dict]:
        """Restore the default 3-task RTOS workload."""
        now = self.utc_now_iso()
        default_tasks = [
            ("Sensor_Acquire", 60, 2, 8, 8, "#06B6D4"),
            ("Control_Loop", 45, 3, 12, 12, "#818CF8"),
            ("Telemetry_Sync", 20, 4, 20, 20, "#10B981"),
        ]
        with self._get_conn() as conn:
            conn.execute("DELETE FROM scheduler_tasks")
            for name, prio, exec_t, period, deadline, color in default_tasks:
                conn.execute(
                    """
                    INSERT INTO scheduler_tasks (
                        name, priority, execution_time, period, deadline, color, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (name, prio, exec_t, period, deadline, color, now, now),
                )
        return self.get_scheduler_tasks()

    def update_settings(self, updates: dict) -> dict:
        """Persist validated setting updates."""
        with self._get_conn() as conn:
            for key, value in updates.items():
                conn.execute(
                    """
                    INSERT INTO settings (key, value) VALUES (?, ?)
                    ON CONFLICT(key) DO UPDATE SET value = excluded.value
                    """,
                    (key, json.dumps(value)),
                )
        return self.get_settings()

    # ------------------------------------------------------------------
    # Metric History
    # ------------------------------------------------------------------
    def insert_metric_snapshot(self, snapshot: dict) -> int:
        """Store a sampled telemetry snapshot and prune old history."""
        with self._get_conn() as conn:
            cursor = conn.execute(
                """
                INSERT INTO metric_history (
                    timestamp, mode, cpu_percent, memory_percent,
                    memory_used_bytes, memory_available_bytes, memory_total_bytes,
                    disk_percent, disk_used_bytes, disk_free_bytes, disk_total_bytes,
                    process_count, health_status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    snapshot["timestamp"],
                    snapshot["mode"],
                    snapshot["cpu_percent"],
                    snapshot["memory_percent"],
                    snapshot["memory_used_bytes"],
                    snapshot["memory_available_bytes"],
                    snapshot["memory_total_bytes"],
                    snapshot["disk_percent"],
                    snapshot["disk_used_bytes"],
                    snapshot["disk_free_bytes"],
                    snapshot["disk_total_bytes"],
                    snapshot["process_count"],
                    snapshot["health_status"],
                ),
            )
            conn.execute(
                """
                DELETE FROM metric_history
                WHERE id NOT IN (
                    SELECT id FROM metric_history ORDER BY id DESC LIMIT ?
                )
                """,
                (MAX_METRIC_HISTORY_ROWS,),
            )
            return cursor.lastrowid

    def get_metric_history(self, limit: int = 60, mode: str | None = None) -> list[dict]:
        """Return recent metric history ordered chronologically (oldest to newest)."""
        with self._get_conn() as conn:
            if mode:
                rows = conn.execute(
                    """
                    SELECT * FROM metric_history
                    WHERE mode = ?
                    ORDER BY id DESC LIMIT ?
                    """,
                    (mode, limit),
                ).fetchall()
            else:
                rows = conn.execute(
                    """
                    SELECT * FROM metric_history
                    ORDER BY id DESC LIMIT ?
                    """,
                    (limit,),
                ).fetchall()
        return [dict(r) for r in reversed(rows)]

    # ------------------------------------------------------------------
    # Alerts
    # ------------------------------------------------------------------
    def insert_alert(
        self,
        resource: str,
        severity: str,
        metric_value: float,
        threshold_value: float,
        message: str,
        mode: str,
        timestamp: str | None = None,
    ) -> dict:
        """Insert a new alert record and return it."""
        ts = timestamp or self.utc_now_iso()
        with self._get_conn() as conn:
            cursor = conn.execute(
                """
                INSERT INTO alerts (
                    timestamp, resource, severity, metric_value,
                    threshold_value, message, mode, acknowledged
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 0)
                """,
                (ts, resource, severity, metric_value, threshold_value, message, mode),
            )
            row = conn.execute(
                "SELECT * FROM alerts WHERE id = ?", (cursor.lastrowid,)
            ).fetchone()
        return dict(row)

    def get_alerts(
        self,
        severity: str | None = None,
        acknowledged: bool | None = None,
        limit: int = 200,
    ) -> list[dict]:
        """Query alerts with optional severity and acknowledgment filters."""
        clauses = []
        params = []
        if severity and severity != "All":
            clauses.append("severity = ?")
            params.append(severity)
        if acknowledged is not None:
            clauses.append("acknowledged = ?")
            params.append(1 if acknowledged else 0)

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        params.append(limit)

        with self._get_conn() as conn:
            rows = conn.execute(
                f"SELECT * FROM alerts {where_sql} ORDER BY id DESC LIMIT ?",
                params,
            ).fetchall()
        result = []
        for r in rows:
            item = dict(r)
            item["acknowledged"] = bool(item["acknowledged"])
            result.append(item)
        return result

    # ------------------------------------------------------------------
    # Real-Time Task Scheduler Tasks
    # ------------------------------------------------------------------
    _TASK_COLORS = [
        "#06B6D4",
        "#818CF8",
        "#10B981",
        "#F59E0B",
        "#EC4899",
        "#38BDF8",
        "#A78BFA",
        "#34D399",
    ]

    def get_scheduler_tasks(self) -> list[dict]:
        """Return all configured real-time tasks ordered by ID."""
        with self._get_conn() as conn:
            rows = conn.execute("SELECT * FROM scheduler_tasks ORDER BY id ASC").fetchall()
        return [dict(r) for r in rows]

    def create_scheduler_task(
        self,
        name: str,
        priority: int,
        execution_time: int,
        period: int,
        deadline: int,
        color: str | None = None,
    ) -> dict:
        """Validate and insert a new real-time task."""
        now = self.utc_now_iso()
        with self._get_conn() as conn:
            count = conn.execute("SELECT COUNT(*) FROM scheduler_tasks").fetchone()[0]
            assigned_color = color or self._TASK_COLORS[count % len(self._TASK_COLORS)]
            cursor = conn.execute(
                """
                INSERT INTO scheduler_tasks (
                    name, priority, execution_time, period, deadline, color, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (name, priority, execution_time, period, deadline, assigned_color, now, now),
            )
            row = conn.execute(
                "SELECT * FROM scheduler_tasks WHERE id = ?", (cursor.lastrowid,)
            ).fetchone()
        return dict(row)

    def update_scheduler_task(self, task_id: int, updates: dict) -> dict | None:
        """Update an existing real-time task by ID."""
        now = self.utc_now_iso()
        with self._get_conn() as conn:
            existing = conn.execute(
                "SELECT * FROM scheduler_tasks WHERE id = ?", (task_id,)
            ).fetchone()
            if not existing:
                return None
            merged = dict(existing)
            for field in ("name", "priority", "execution_time", "period", "deadline", "color"):
                if field in updates and updates[field] is not None:
                    merged[field] = updates[field]

            conn.execute(
                """
                UPDATE scheduler_tasks
                SET name = ?, priority = ?, execution_time = ?, period = ?, deadline = ?, color = ?, updated_at = ?
                WHERE id = ?
                """,
                (
                    merged["name"],
                    merged["priority"],
                    merged["execution_time"],
                    merged["period"],
                    merged["deadline"],
                    merged["color"],
                    now,
                    task_id,
                ),
            )
            row = conn.execute(
                "SELECT * FROM scheduler_tasks WHERE id = ?", (task_id,)
            ).fetchone()
        return dict(row)

    def delete_scheduler_task(self, task_id: int) -> bool:
        """Delete a real-time task by ID."""
        with self._get_conn() as conn:
            cursor = conn.execute("DELETE FROM scheduler_tasks WHERE id = ?", (task_id,))
            return cursor.rowcount > 0

    def reset_sample_scheduler_tasks(self) -> list[dict]:
        """Restore the default 3-task RTOS workload."""
        now = self.utc_now_iso()
        default_tasks = [
            ("Sensor_Acquire", 60, 2, 8, 8, "#06B6D4"),
            ("Control_Loop", 45, 3, 12, 12, "#818CF8"),
            ("Telemetry_Sync", 20, 4, 20, 20, "#10B981"),
        ]
        with self._get_conn() as conn:
            conn.execute("DELETE FROM scheduler_tasks")
            for name, prio, exec_t, period, deadline, color in default_tasks:
                conn.execute(
                    """
                    INSERT INTO scheduler_tasks (
                        name, priority, execution_time, period, deadline, color, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (name, prio, exec_t, period, deadline, color, now, now),
                )
        return self.get_scheduler_tasks()

    def acknowledge_alert(self, alert_id: int) -> dict | None:
        """Mark a single alert as acknowledged."""
        now = self.utc_now_iso()
        with self._get_conn() as conn:
            conn.execute(
                """
                UPDATE alerts
                SET acknowledged = 1, acknowledged_at = ?
                WHERE id = ?
                """,
                (now, alert_id),
            )
            row = conn.execute(
                "SELECT * FROM alerts WHERE id = ?", (alert_id,)
            ).fetchone()
        if not row:
            return None
        item = dict(row)
        item["acknowledged"] = bool(item["acknowledged"])
        return item

    def acknowledge_all_alerts(self) -> int:
        """Mark all unacknowledged alerts as acknowledged."""
        now = self.utc_now_iso()
        with self._get_conn() as conn:
            cursor = conn.execute(
                """
                UPDATE alerts
                SET acknowledged = 1, acknowledged_at = ?
                WHERE acknowledged = 0
                """,
                (now,),
            )
            return cursor.rowcount

    def clear_alerts(self) -> int:
        """Delete all alerts (used for reset/testing)."""
        with self._get_conn() as conn:
            cursor = conn.execute("DELETE FROM alerts")
            return cursor.rowcount

    # ------------------------------------------------------------------
    # System Logs
    # ------------------------------------------------------------------
    def insert_log(
        self,
        severity: str,
        category: str,
        source: str,
        message: str,
        metadata: dict | None = None,
        timestamp: str | None = None,
    ) -> dict:
        """Insert a system log event and prune oldest logs if over limit."""
        ts = timestamp or self.utc_now_iso()
        meta_json = json.dumps(metadata or {})
        with self._get_conn() as conn:
            cursor = conn.execute(
                """
                INSERT INTO system_logs (timestamp, severity, category, source, message, metadata)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (ts, severity, category, source, message, meta_json),
            )
            conn.execute(
                """
                DELETE FROM system_logs
                WHERE id NOT IN (
                    SELECT id FROM system_logs ORDER BY id DESC LIMIT ?
                )
                """,
                (MAX_LOG_ROWS,),
            )
            row = conn.execute(
                "SELECT * FROM system_logs WHERE id = ?", (cursor.lastrowid,)
            ).fetchone()
        item = dict(row)
        try:
            item["metadata"] = json.loads(item["metadata"] or "{}")
        except json.JSONDecodeError:
            item["metadata"] = {}
        return item

    def get_logs(
        self,
        severity: str | None = None,
        start_date: str | None = None,
        end_date: str | None = None,
        search: str | None = None,
        limit: int = 500,
    ) -> list[dict]:
        """Query system logs filtered by severity, date range, and text search."""
        clauses = []
        params = []
        if severity and severity != "All":
            clauses.append("severity = ?")
            params.append(severity)
        if start_date:
            clauses.append("substr(timestamp, 1, 10) >= ?")
            params.append(start_date[:10])
        if end_date:
            clauses.append("substr(timestamp, 1, 10) <= ?")
            params.append(end_date[:10])
        if search:
            clauses.append("(LOWER(message) LIKE ? OR LOWER(category) LIKE ? OR LOWER(source) LIKE ?)")
            term = f"%{search.lower()}%"
            params.extend([term, term, term])

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        params.append(limit)

        with self._get_conn() as conn:
            rows = conn.execute(
                f"SELECT * FROM system_logs {where_sql} ORDER BY id DESC LIMIT ?",
                params,
            ).fetchall()

        result = []
        for r in rows:
            item = dict(r)
            try:
                item["metadata"] = json.loads(item["metadata"] or "{}")
            except json.JSONDecodeError:
                item["metadata"] = {}
            result.append(item)
        return result

    # ------------------------------------------------------------------
    # Real-Time Task Scheduler Tasks
    # ------------------------------------------------------------------
    _TASK_COLORS = [
        "#06B6D4",
        "#818CF8",
        "#10B981",
        "#F59E0B",
        "#EC4899",
        "#38BDF8",
        "#A78BFA",
        "#34D399",
    ]

    def get_scheduler_tasks(self) -> list[dict]:
        """Return all configured real-time tasks ordered by ID."""
        with self._get_conn() as conn:
            rows = conn.execute("SELECT * FROM scheduler_tasks ORDER BY id ASC").fetchall()
        return [dict(r) for r in rows]

    def create_scheduler_task(
        self,
        name: str,
        priority: int,
        execution_time: int,
        period: int,
        deadline: int,
        color: str | None = None,
    ) -> dict:
        """Validate and insert a new real-time task."""
        now = self.utc_now_iso()
        with self._get_conn() as conn:
            count = conn.execute("SELECT COUNT(*) FROM scheduler_tasks").fetchone()[0]
            assigned_color = color or self._TASK_COLORS[count % len(self._TASK_COLORS)]
            cursor = conn.execute(
                """
                INSERT INTO scheduler_tasks (
                    name, priority, execution_time, period, deadline, color, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (name, priority, execution_time, period, deadline, assigned_color, now, now),
            )
            row = conn.execute(
                "SELECT * FROM scheduler_tasks WHERE id = ?", (cursor.lastrowid,)
            ).fetchone()
        return dict(row)

    def update_scheduler_task(self, task_id: int, updates: dict) -> dict | None:
        """Update an existing real-time task by ID."""
        now = self.utc_now_iso()
        with self._get_conn() as conn:
            existing = conn.execute(
                "SELECT * FROM scheduler_tasks WHERE id = ?", (task_id,)
            ).fetchone()
            if not existing:
                return None
            merged = dict(existing)
            for field in ("name", "priority", "execution_time", "period", "deadline", "color"):
                if field in updates and updates[field] is not None:
                    merged[field] = updates[field]

            conn.execute(
                """
                UPDATE scheduler_tasks
                SET name = ?, priority = ?, execution_time = ?, period = ?, deadline = ?, color = ?, updated_at = ?
                WHERE id = ?
                """,
                (
                    merged["name"],
                    merged["priority"],
                    merged["execution_time"],
                    merged["period"],
                    merged["deadline"],
                    merged["color"],
                    now,
                    task_id,
                ),
            )
            row = conn.execute(
                "SELECT * FROM scheduler_tasks WHERE id = ?", (task_id,)
            ).fetchone()
        return dict(row)

    def delete_scheduler_task(self, task_id: int) -> bool:
        """Delete a real-time task by ID."""
        with self._get_conn() as conn:
            cursor = conn.execute("DELETE FROM scheduler_tasks WHERE id = ?", (task_id,))
            return cursor.rowcount > 0

    def reset_sample_scheduler_tasks(self) -> list[dict]:
        """Restore the default 3-task RTOS workload."""
        now = self.utc_now_iso()
        default_tasks = [
            ("Sensor_Acquire", 60, 2, 8, 8, "#06B6D4"),
            ("Control_Loop", 45, 3, 12, 12, "#818CF8"),
            ("Telemetry_Sync", 20, 4, 20, 20, "#10B981"),
        ]
        with self._get_conn() as conn:
            conn.execute("DELETE FROM scheduler_tasks")
            for name, prio, exec_t, period, deadline, color in default_tasks:
                conn.execute(
                    """
                    INSERT INTO scheduler_tasks (
                        name, priority, execution_time, period, deadline, color, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (name, prio, exec_t, period, deadline, color, now, now),
                )
        return self.get_scheduler_tasks()
