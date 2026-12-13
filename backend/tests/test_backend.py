"""Pytest integration and unit test suite for backend API, adapters, alerts, and SQLite."""

import csv
import io
import json

import pytest

from backend.app import create_app


@pytest.fixture()
def client(tmp_path):
    db_file = tmp_path / "test_monitor.db"
    app = create_app(db_path=str(db_file), start_background=False)
    app.config["TESTING"] = True
    with app.test_client() as test_client:
        yield test_client
    app.config["MONITOR_SERVICE"].shutdown()


def test_health_and_host_telemetry_truthfulness(client):
    res = client.get("/api/health")
    assert res.status_code == 200
    data = res.get_json()
    assert data["status"] == "ok"
    assert data["mode"] == "host"
    assert data["meta"]["is_real_qnx"] is False
    assert data["meta"]["is_simulated"] is False

    tel = client.get("/api/telemetry?refresh=true")
    assert tel.status_code == 200
    tjson = tel.get_json()
    assert 0.0 <= tjson["cpu"]["percent"] <= 100.0
    assert tjson["memory"]["total_bytes"] > 0
    assert tjson["disk"]["total_bytes"] > 0
    assert isinstance(tjson["processes"], list)
    assert len(tjson["history"]) >= 1


def test_mode_switching_and_qnx_simulation_flags(client):
    res = client.put("/api/settings", json={"mode": "qnx_sim", "cpu_threshold": 80, "memory_threshold": 85, "disk_threshold": 90})
    assert res.status_code == 200
    body = res.get_json()
    assert body["settings"]["mode"] == "qnx_sim"
    assert body["status"]["meta"]["is_real_qnx"] is False
    assert body["status"]["meta"]["is_simulated"] is True

    tel = client.get("/api/telemetry?refresh=true").get_json()
    assert tel["meta"]["source_type"] == "SIMULATED_QNX_NEUTRINO"
    assert "qnx_scheduler" in tel["system"]
    assert any(p["name"] == "procnto-smp-instr" for p in tel["processes"])


def test_threshold_alert_generation_and_acknowledgment(client):
    client.put("/api/settings", json={"mode": "demo", "cpu_threshold": 80, "memory_threshold": 85, "disk_threshold": 90})

    # Trigger CPU spike above 90 -> Critical alert
    spike_res = client.post("/api/simulate/spike", json={"resource": "cpu", "level": 94.0, "duration_seconds": 10})
    assert spike_res.status_code == 200

    alerts_res = client.get("/api/alerts").get_json()
    cpu_alerts = [a for a in alerts_res["alerts"] if a["resource"] == "CPU"]
    assert len(cpu_alerts) >= 1
    latest_cpu_alert = cpu_alerts[0]
    assert latest_cpu_alert["severity"] == "Critical"
    assert latest_cpu_alert["acknowledged"] is False

    # Acknowledge single alert
    ack_res = client.post(f"/api/alerts/{latest_cpu_alert['id']}/acknowledge")
    assert ack_res.status_code == 200
    assert ack_res.get_json()["alert"]["acknowledged"] is True


def test_process_search_and_sorting(client):
    client.put("/api/settings", json={"mode": "qnx_sim"})
    res = client.get("/api/processes?search=adas&sort_by=cpu_percent&order=desc")
    assert res.status_code == 200
    procs = res.get_json()["processes"]
    assert len(procs) == 2
    assert procs[0]["cpu_percent"] >= procs[1]["cpu_percent"]
    assert any(p["name"] == "adas-sensor-fusion" for p in procs)


def test_monitoring_start_stop_and_csv_export(client):
    stop_res = client.post("/api/monitoring/stop")
    assert stop_res.status_code == 200
    assert stop_res.get_json()["monitoring_active"] is False

    start_res = client.post("/api/monitoring/start")
    assert start_res.status_code == 200
    assert start_res.get_json()["monitoring_active"] is True

    csv_res = client.get("/api/logs/export")
    assert csv_res.status_code == 200
    assert "text/csv" in csv_res.content_type
    rows = list(csv.reader(io.StringIO(csv_res.get_data(as_text=True))))
    assert rows[0][0] == "ID"
    assert len(rows) >= 2


def test_download_report_json_and_csv(client):
    json_res = client.get("/api/report?format=json")
    assert json_res.status_code == 200
    report = json.loads(json_res.get_data(as_text=True))
    assert "qnx_integration_blueprint" in report
    assert "current_metrics" in report

    csv_res = client.get("/api/report?format=csv")
    assert csv_res.status_code == 200
    assert "text/csv" in csv_res.content_type
