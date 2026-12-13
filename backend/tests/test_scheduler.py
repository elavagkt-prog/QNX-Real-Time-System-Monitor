"""Unit and API tests for the Real-Time Task Scheduler Simulator module."""

import pytest

from backend.app import create_app
from backend.scheduler import simulate_schedule


@pytest.fixture()
def client(tmp_path):
    db_file = tmp_path / "test_scheduler.db"
    app = create_app(db_path=str(db_file), start_background=False)
    app.config["TESTING"] = True
    with app.test_client() as test_client:
        yield test_client
    app.config["MONITOR_SERVICE"].shutdown()


def test_rms_execution_order_and_cpu_utilization():
    tasks = [
        {"id": 1, "name": "FastTask", "priority": 10, "execution_time": 1, "period": 4, "deadline": 4},
        {"id": 2, "name": "SlowTask", "priority": 99, "execution_time": 2, "period": 6, "deadline": 6},
    ]
    # Under RMS, FastTask (period=4) preempts/runs before SlowTask (period=6) even though SlowTask has higher static priority
    result = simulate_schedule(tasks, algorithm="RMS", horizon=12)

    assert result["algorithm"] == "RMS"
    assert result["timeline"][0]["task_name"] == "FastTask"
    assert result["timeline"][1]["task_name"] == "SlowTask"
    assert result["timeline"][2]["task_name"] == "SlowTask"
    assert result["timeline"][3]["is_idle"] is True
    # FastTask runs 3 times (3 ticks) + SlowTask runs 2 times (4 ticks) = 7 busy ticks out of 12
    assert result["metrics"]["busy_ticks"] == 7
    assert result["metrics"]["idle_ticks"] == 5
    assert result["metrics"]["cpu_utilization_percent"] == pytest.approx(58.33, abs=0.05)
    assert result["metrics"]["missed_deadlines"] == 0
    assert result["metrics"]["scheduling_success_rate"] == 100.0


def test_edf_dynamic_deadline_preemption_and_metrics():
    tasks = [
        {"id": 1, "name": "T1", "priority": 10, "execution_time": 2, "period": 5, "deadline": 5},
        {"id": 2, "name": "T2", "priority": 80, "execution_time": 3, "period": 7, "deadline": 7},
    ]
    result = simulate_schedule(tasks, algorithm="EDF", horizon=14)

    # At t=0: T1 deadline=5, T2 deadline=7 => T1 runs [0,2), T2 runs [2,5)
    assert result["timeline"][0]["task_name"] == "T1"
    assert result["timeline"][1]["task_name"] == "T1"
    assert result["timeline"][2]["task_name"] == "T2"
    assert result["metrics"]["missed_deadlines"] == 0
    assert result["metrics"]["avg_response_time"] > 0
    assert result["metrics"]["avg_waiting_time"] >= 0
    assert result["metrics"]["avg_turnaround_time"] == result["metrics"]["avg_response_time"]


def test_priority_scheduling_respects_user_priority():
    tasks = [
        {"id": 1, "name": "LowPrioShortPeriod", "priority": 20, "execution_time": 2, "period": 5, "deadline": 5},
        {"id": 2, "name": "HighPrioLongPeriod", "priority": 90, "execution_time": 2, "period": 10, "deadline": 10},
    ]
    result = simulate_schedule(tasks, algorithm="PRIORITY", horizon=10)

    # Under PRIORITY, HighPrioLongPeriod (priority 90) runs first at t=0..2
    assert result["timeline"][0]["task_name"] == "HighPrioLongPeriod"
    assert result["timeline"][1]["task_name"] == "HighPrioLongPeriod"
    assert result["timeline"][2]["task_name"] == "LowPrioShortPeriod"


def test_missed_deadline_detection():
    # Overloaded task set: 3/4 + 3/6 = 1.25 > 1.0 => guaranteed deadline miss
    tasks = [
        {"id": 1, "name": "HeavyA", "priority": 60, "execution_time": 3, "period": 4, "deadline": 4},
        {"id": 2, "name": "HeavyB", "priority": 40, "execution_time": 3, "period": 6, "deadline": 6},
    ]
    result = simulate_schedule(tasks, algorithm="RMS", horizon=12)

    assert result["metrics"]["missed_deadlines"] >= 1
    assert result["metrics"]["scheduling_success_rate"] < 100.0
    missed_jobs = [j for j in result["jobs"] if j["missed"]]
    assert len(missed_jobs) >= 1
    assert missed_jobs[0]["status"] == "missed"


def test_scheduler_crud_and_simulation_api(client):
    # Initial seeded tasks exist and truthfulness flags indicate simulated scheduler
    list_res = client.get("/api/scheduler/tasks")
    assert list_res.status_code == 200
    data = list_res.get_json()
    assert len(data["tasks"]) == 3
    assert data["meta"]["is_real_qnx"] is False
    assert data["meta"]["is_simulated"] is True

    # Create a new task
    create_res = client.post(
        "/api/scheduler/tasks",
        json={"name": "CAN_Heartbeat", "priority": 75, "execution_time": 1, "period": 6, "deadline": 5},
    )
    assert create_res.status_code == 201
    new_task = create_res.get_json()["task"]
    assert new_task["name"] == "CAN_Heartbeat"

    # Update the task
    upd_res = client.put(
        f"/api/scheduler/tasks/{new_task['id']}",
        json={"priority": 85, "execution_time": 2, "period": 8, "deadline": 8},
    )
    assert upd_res.status_code == 200
    assert upd_res.get_json()["task"]["priority"] == 85

    # Run simulation for all 3 algorithms
    for algo in ("RMS", "EDF", "PRIORITY"):
        sim_res = client.post("/api/scheduler/simulate", json={"algorithm": algo, "horizon": 24})
        assert sim_res.status_code == 200
        sim_json = sim_res.get_json()
        assert sim_json["algorithm"] == algo
        assert len(sim_json["timeline"]) == 24
        assert sim_json["meta"]["is_real_qnx"] is False

    # Delete the task
    del_res = client.delete(f"/api/scheduler/tasks/{new_task['id']}")
    assert del_res.status_code == 200
    assert del_res.get_json()["deleted"] is True

    # Validation error check (period < execution_time)
    bad_res = client.post(
        "/api/scheduler/tasks",
        json={"name": "InvalidTask", "priority": 50, "execution_time": 5, "period": 3, "deadline": 5},
    )
    assert bad_res.status_code == 400
