"""Flask REST API entrypoint for QNX System Resource Monitoring & Alert Tool."""

import csv
import io
import json
import os
import sys
from datetime import datetime, timezone

# Allow running directly (`python backend/app.py`) as well as module (`python -m backend.app`)
_REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
if _REPO_ROOT not in sys.path:
    sys.path.insert(0, _REPO_ROOT)

from flask import Flask, Response, jsonify, request, send_from_directory
from flask_cors import CORS

from backend.config import APP_NAME, APP_VERSION, DB_PATH
from backend.db.database import DatabaseManager
from backend.monitors import get_qnx_integration_blueprint
from backend.scheduler import SimulatedQNXSchedulerAdapter, get_qnx_scheduler_blueprint
from backend.services.monitor_service import MonitorService


def create_app(db_path: str | None = None, start_background: bool = True) -> Flask:
    """Create and configure the Flask application instance."""
    app = Flask(__name__)

    raw_origins = os.environ.get("CORS_ORIGINS", "*").strip()
    cors_origins = (
        "*"
        if raw_origins == "*"
        else [origin.strip() for origin in raw_origins.split(",") if origin.strip()]
    )
    CORS(
        app,
        resources={r"/api/*": {"origins": cors_origins}},
        methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "Authorization"],
    )

    db = DatabaseManager(db_path=db_path or DB_PATH)
    monitor_service = MonitorService(db=db, start_background=start_background)
    scheduler_adapter = SimulatedQNXSchedulerAdapter()

    app.config["DB"] = db
    app.config["MONITOR_SERVICE"] = monitor_service
    app.config["SCHEDULER_ADAPTER"] = scheduler_adapter

    @app.errorhandler(404)
    def handle_not_found(_err):
        return jsonify({"error": "Endpoint or resource not found"}), 404

    @app.errorhandler(ValueError)
    def handle_value_error(err):
        return jsonify({"error": str(err)}), 400

    @app.errorhandler(Exception)
    def handle_unexpected_error(err):
        return jsonify({"error": f"Internal server error: {err}"}), 500

    @app.get("/api/health")
    def health():
        status = monitor_service.get_status()
        return jsonify({"status": "ok", **status})

    @app.get("/api/telemetry")
    def get_telemetry():
        refresh = request.args.get("refresh", "false").lower() == "true"
        history_limit = min(300, max(10, int(request.args.get("history_limit", 60))))
        payload = monitor_service.get_latest_telemetry(refresh=refresh)
        mode = payload["meta"]["mode"]
        payload["history"] = db.get_metric_history(limit=history_limit, mode=mode)
        return jsonify(payload)

    @app.get("/api/history")
    def get_history():
        limit = min(500, max(1, int(request.args.get("limit", 60))))
        mode = request.args.get("mode") or monitor_service.get_settings().get("mode")
        return jsonify({"mode": mode, "history": db.get_metric_history(limit=limit, mode=mode)})

    @app.get("/api/processes")
    def get_processes():
        refresh = request.args.get("refresh", "false").lower() == "true"
        search = (request.args.get("search") or "").strip().lower()
        sort_by = request.args.get("sort_by", "cpu_percent")
        order = request.args.get("order", "desc").lower()
        status_filter = (request.args.get("status") or "").strip().lower()

        telemetry = monitor_service.get_latest_telemetry(refresh=refresh)
        processes = list(telemetry.get("processes", []))

        if search:
            processes = [
                p
                for p in processes
                if search in p["name"].lower() or search in str(p["pid"]) or search in (p.get("username") or "").lower()
            ]

        if status_filter and status_filter != "all":
            processes = [p for p in processes if (p.get("status") or "").lower() == status_filter]

        valid_sort_keys = {
            "cpu": "cpu_percent",
            "cpu_percent": "cpu_percent",
            "memory": "memory_percent",
            "memory_percent": "memory_percent",
            "pid": "pid",
            "name": "name",
        }
        sort_key = valid_sort_keys.get(sort_by, "cpu_percent")
        reverse = order != "asc"
        processes.sort(
            key=lambda p: (p[sort_key].lower() if isinstance(p[sort_key], str) else p[sort_key]),
            reverse=reverse,
        )

        return jsonify(
            {
                "mode": telemetry["meta"]["mode"],
                "total_count": len(processes),
                "processes": processes,
            }
        )

    @app.get("/api/alerts")
    def get_alerts():
        severity = request.args.get("severity")
        ack_param = request.args.get("acknowledged")
        acknowledged = None
        if ack_param is not None and ack_param != "":
            if ack_param.lower() == "true":
                acknowledged = True
            elif ack_param.lower() == "false":
                acknowledged = False
        limit = min(500, max(1, int(request.args.get("limit", 200))))
        alerts = db.get_alerts(severity=severity, acknowledged=acknowledged, limit=limit)
        unacknowledged_count = len(db.get_alerts(acknowledged=False, limit=500))
        return jsonify({"alerts": alerts, "unacknowledged_count": unacknowledged_count})

    @app.post("/api/alerts/<int:alert_id>/acknowledge")
    def acknowledge_alert(alert_id: int):
        updated = db.acknowledge_alert(alert_id)
        if not updated:
            return jsonify({"error": f"Alert {alert_id} not found"}), 404
        db.insert_log(
            severity="Normal",
            category="ALERT_ACKNOWLEDGED",
            source="Operator",
            message=f"Alert #{alert_id} ({updated['resource']} - {updated['severity']}) acknowledged",
            metadata={"alert_id": alert_id},
        )
        return jsonify({"alert": updated})

    @app.post("/api/alerts/acknowledge-all")
    def acknowledge_all_alerts():
        count = db.acknowledge_all_alerts()
        db.insert_log(
            severity="Normal",
            category="ALERT_ACKNOWLEDGED",
            source="Operator",
            message=f"Acknowledged {count} active alert(s)",
            metadata={"acknowledged_count": count},
        )
        return jsonify({"acknowledged_count": count})

    @app.get("/api/logs")
    def get_logs():
        severity = request.args.get("severity")
        start_date = request.args.get("start_date")
        end_date = request.args.get("end_date")
        search = request.args.get("search")
        limit = min(1000, max(1, int(request.args.get("limit", 500))))
        logs = db.get_logs(
            severity=severity,
            start_date=start_date,
            end_date=end_date,
            search=search,
            limit=limit,
        )
        return jsonify({"logs": logs, "count": len(logs)})

    @app.get("/api/logs/export")
    def export_logs_csv():
        severity = request.args.get("severity")
        start_date = request.args.get("start_date")
        end_date = request.args.get("end_date")
        search = request.args.get("search")
        logs = db.get_logs(
            severity=severity,
            start_date=start_date,
            end_date=end_date,
            search=search,
            limit=5000,
        )

        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(["ID", "Timestamp (UTC)", "Severity", "Category", "Source", "Message", "Metadata"])
        for row in logs:
            writer.writerow(
                [
                    row["id"],
                    row["timestamp"],
                    row["severity"],
                    row["category"],
                    row["source"],
                    row["message"],
                    json.dumps(row.get("metadata") or {}),
                ]
            )

        csv_data = buf.getvalue()
        return Response(
            csv_data,
            mimetype="text/csv",
            headers={"Content-Disposition": "attachment; filename=qnx_system_logs.csv"},
        )

    @app.get("/api/settings")
    def get_settings():
        status = monitor_service.get_status()
        return jsonify(
            {
                **status,
                "qnx_blueprint": get_qnx_integration_blueprint(),
            }
        )

    @app.put("/api/settings")
    def update_settings():
        body = request.get_json(silent=True) or {}
        updated = monitor_service.update_settings(body)
        return jsonify({"settings": updated, "status": monitor_service.get_status()})

    @app.post("/api/monitoring/start")
    def start_monitoring():
        return jsonify(monitor_service.set_monitoring_active(True))

    @app.post("/api/monitoring/stop")
    def stop_monitoring():
        return jsonify(monitor_service.set_monitoring_active(False))

    @app.post("/api/simulate/spike")
    def simulate_spike():
        body = request.get_json(silent=True) or {}
        resource = body.get("resource", "cpu")
        level = float(body.get("level", 93.0))
        duration = float(body.get("duration_seconds", 12.0))
        result = monitor_service.trigger_simulated_spike(
            resource=resource,
            level=level,
            duration_seconds=duration,
        )
        return jsonify({"status": "ok", "spike": result})

    @app.get("/api/qnx/blueprint")
    def qnx_blueprint():
        return jsonify(get_qnx_integration_blueprint())

    @app.get("/api/report")
    def download_report():
        fmt = request.args.get("format", "json").lower()
        report = monitor_service.build_report()
        ts_slug = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")

        if fmt == "csv":
            buf = io.StringIO()
            writer = csv.writer(buf)
            writer.writerow(["Section", "Metric", "Value"])
            writer.writerow(["Application", "Name", APP_NAME])
            writer.writerow(["Application", "Version", APP_VERSION])
            writer.writerow(["Source", "Label", report["telemetry_source"]["source_label"]])
            writer.writerow(["Source", "IsRealQNX", report["telemetry_source"]["is_real_qnx"]])
            writer.writerow(["Health", "Status", report["health_status"]])
            writer.writerow(["CPU", "Percent", report["current_metrics"]["cpu"]["percent"]])
            writer.writerow(["Memory", "Percent", report["current_metrics"]["memory"]["percent"]])
            writer.writerow(["Disk", "Percent", report["current_metrics"]["disk"]["percent"]])
            writer.writerow(["Processes", "Count", report["current_metrics"]["process_count"]])
            writer.writerow([])
            writer.writerow(["Recent Alerts"])
            writer.writerow(["ID", "Timestamp", "Resource", "Severity", "Value", "Threshold", "Acknowledged", "Message"])
            for alert in report["recent_alerts"]:
                writer.writerow(
                    [
                        alert["id"],
                        alert["timestamp"],
                        alert["resource"],
                        alert["severity"],
                        alert["metric_value"],
                        alert["threshold_value"],
                        alert["acknowledged"],
                        alert["message"],
                    ]
                )
            return Response(
                buf.getvalue(),
                mimetype="text/csv",
                headers={"Content-Disposition": f"attachment; filename=qnx_monitor_report_{ts_slug}.csv"},
            )

        return Response(
            json.dumps(report, indent=2),
            mimetype="application/json",
            headers={"Content-Disposition": f"attachment; filename=qnx_monitor_report_{ts_slug}.json"},
        )

    # ------------------------------------------------------------------
    # Real-Time Task Scheduler Simulator Endpoints
    # ------------------------------------------------------------------
    def _parse_task_payload(body: dict, existing: dict | None = None) -> dict:
        name = str(body.get("name", existing["name"] if existing else "")).strip()
        if not name:
            raise ValueError("Task name is required.")

        priority = int(body.get("priority", existing["priority"] if existing else 50))
        if priority < 1 or priority > 255:
            raise ValueError("Task priority must be between 1 and 255.")

        execution_time = int(body.get("execution_time", existing["execution_time"] if existing else 1))
        period = int(body.get("period", existing["period"] if existing else execution_time))
        deadline = int(body.get("deadline", existing["deadline"] if existing else period))

        if execution_time < 1:
            raise ValueError("Execution time must be at least 1 tick.")
        if period < execution_time:
            raise ValueError("Task period must be greater than or equal to execution time.")
        if deadline < execution_time:
            raise ValueError("Task deadline must be greater than or equal to execution time.")

        return {
            "name": name,
            "priority": priority,
            "execution_time": execution_time,
            "period": period,
            "deadline": deadline,
            "color": body.get("color", existing["color"] if existing else None),
        }

    @app.get("/api/scheduler/tasks")
    def list_scheduler_tasks():
        return jsonify(
            {
                "tasks": db.get_scheduler_tasks(),
                "meta": scheduler_adapter.get_adapter_metadata(),
                "qnx_blueprint": get_qnx_scheduler_blueprint(),
            }
        )

    @app.post("/api/scheduler/tasks")
    def create_scheduler_task():
        body = request.get_json(silent=True) or {}
        parsed = _parse_task_payload(body)
        task = db.create_scheduler_task(**parsed)
        db.insert_log(
            severity="Normal",
            category="SCHEDULER_TASK_CREATED",
            source="RealTimeScheduler",
            message=f"Created simulated RTOS task '{task['name']}' (P={task['priority']}, C={task['execution_time']}, T={task['period']}, D={task['deadline']})",
            metadata={"task_id": task["id"]},
        )
        return jsonify({"task": task}), 201

    @app.put("/api/scheduler/tasks/<int:task_id>")
    def update_scheduler_task(task_id: int):
        existing_list = [t for t in db.get_scheduler_tasks() if t["id"] == task_id]
        if not existing_list:
            return jsonify({"error": f"Scheduler task {task_id} not found"}), 404
        body = request.get_json(silent=True) or {}
        parsed = _parse_task_payload(body, existing=existing_list[0])
        updated = db.update_scheduler_task(task_id, parsed)
        db.insert_log(
            severity="Normal",
            category="SCHEDULER_TASK_UPDATED",
            source="RealTimeScheduler",
            message=f"Updated simulated RTOS task '{updated['name']}' (#{task_id})",
            metadata={"task_id": task_id},
        )
        return jsonify({"task": updated})

    @app.delete("/api/scheduler/tasks/<int:task_id>")
    def delete_scheduler_task(task_id: int):
        deleted = db.delete_scheduler_task(task_id)
        if not deleted:
            return jsonify({"error": f"Scheduler task {task_id} not found"}), 404
        db.insert_log(
            severity="Normal",
            category="SCHEDULER_TASK_DELETED",
            source="RealTimeScheduler",
            message=f"Deleted simulated RTOS task #{task_id}",
            metadata={"task_id": task_id},
        )
        return jsonify({"deleted": True, "id": task_id})

    @app.post("/api/scheduler/tasks/reset-samples")
    def reset_scheduler_sample_tasks():
        tasks = db.reset_sample_scheduler_tasks()
        db.insert_log(
            severity="Normal",
            category="SCHEDULER_RESET_SAMPLES",
            source="RealTimeScheduler",
            message="Restored default 3-task RTOS simulation workload",
        )
        return jsonify({"tasks": tasks})

    @app.post("/api/scheduler/simulate")
    def run_scheduler_simulation():
        body = request.get_json(silent=True) or {}
        algorithm = body.get("algorithm", "RMS")
        horizon = int(body.get("horizon", 40))
        tasks = body.get("tasks")
        if tasks is None:
            tasks = db.get_scheduler_tasks()

        result = scheduler_adapter.run_simulation(tasks=tasks, algorithm=algorithm, horizon=horizon)
        metrics = result["metrics"]
        severity = "Warning" if metrics["missed_deadlines"] > 0 else "Normal"
        db.insert_log(
            severity=severity,
            category="SCHEDULER_SIMULATION",
            source="RealTimeScheduler (Simulated)",
            message=(
                f"Executed {result['algorithm']} schedule ({horizon} ticks, {metrics['total_tasks']} tasks): "
                f"CPU={metrics['cpu_utilization_percent']}%, Misses={metrics['missed_deadlines']}, "
                f"Success={metrics['scheduling_success_rate']}%"
            ),
            metadata={"algorithm": result["algorithm"], "horizon": horizon, "metrics": metrics},
        )
        return jsonify(result)

    @app.get("/api/scheduler/blueprint")
    def scheduler_blueprint():
        return jsonify(get_qnx_scheduler_blueprint())

    frontend_dist = os.path.abspath(
        os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "frontend", "dist")
    )

    @app.get("/")
    @app.get("/<path:path>")
    def serve_frontend(path: str = ""):
        if path.startswith("api/"):
            return jsonify({"error": "Endpoint or resource not found"}), 404
        if os.path.isdir(frontend_dist):
            target = os.path.join(frontend_dist, path)
            if path and os.path.isfile(target):
                return send_from_directory(frontend_dist, path)
            index_file = os.path.join(frontend_dist, "index.html")
            if os.path.isfile(index_file):
                return send_from_directory(frontend_dist, "index.html")
        return jsonify(
            {
                "message": f"{APP_NAME} API is running.",
                "hint": "Run the React frontend dev server (`cd frontend && npm run dev`) or build it (`npm run build`).",
            }
        )

    return app


if __name__ == "__main__":
    application = create_app(start_background=True)
    port = int(os.environ.get("PORT", 5000))
    host = os.environ.get("HOST", "0.0.0.0" if "PORT" in os.environ else "127.0.0.1")
    application.run(host=host, port=port, debug=False)
