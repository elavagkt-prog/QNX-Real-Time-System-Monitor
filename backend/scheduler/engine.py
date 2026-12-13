"""Discrete-tick preemptive real-time CPU scheduling engine (RMS, EDF, Priority)."""

import math

SUPPORTED_ALGORITHMS = ("RMS", "EDF", "PRIORITY")


def _validate_inputs(tasks: list[dict], algorithm: str, horizon: int) -> tuple[str, int]:
    algo = (algorithm or "RMS").upper()
    if algo not in SUPPORTED_ALGORITHMS:
        raise ValueError(f"Unsupported scheduling algorithm '{algorithm}'. Choose from {SUPPORTED_ALGORITHMS}.")
    horizon_int = int(horizon)
    if horizon_int < 5 or horizon_int > 200:
        raise ValueError("Simulation horizon must be between 5 and 200 ticks.")
    if not tasks:
        raise ValueError("At least one real-time task is required to run a simulation.")
    return algo, horizon_int


def _pick_job(ready_jobs: list[dict], algorithm: str) -> dict:
    """Select highest-priority ready job according to the selected scheduling policy."""
    if algorithm == "RMS":
        # Shorter period => higher priority; tie-break by higher static priority, earlier release, lower task id
        return min(
            ready_jobs,
            key=lambda j: (j["period"], -j["priority"], j["release_time"], j["task_id"]),
        )
    if algorithm == "EDF":
        # Earlier absolute deadline => higher priority; tie-break by higher static priority, earlier release, lower task id
        return min(
            ready_jobs,
            key=lambda j: (j["abs_deadline"], -j["priority"], j["release_time"], j["task_id"]),
        )
    # PRIORITY: higher integer priority => higher priority (QNX 1-255 convention)
    return min(
        ready_jobs,
        key=lambda j: (-j["priority"], j["release_time"], j["task_id"]),
    )


def simulate_schedule(tasks: list[dict], algorithm: str = "RMS", horizon: int = 40) -> dict:
    """
    Simulate preemptive real-time task scheduling over [0, horizon) discrete ticks.

    Each task dictionary must specify:
      - id: int
      - name: str
      - priority: int (1-255, higher = higher priority)
      - execution_time: int (>= 1)
      - period: int (>= execution_time)
      - deadline: int (>= execution_time)
      - color: str (optional hex color)
    """
    algo, horizon_int = _validate_inputs(tasks, algorithm, horizon)

    normalized_tasks = []
    for idx, t in enumerate(tasks):
        exec_time = int(t["execution_time"])
        period = int(t["period"])
        deadline = int(t.get("deadline") or period)
        priority = int(t.get("priority") or 10)
        if exec_time < 1:
            raise ValueError(f"Task '{t.get('name', idx)}' execution_time must be >= 1.")
        if period < exec_time:
            raise ValueError(f"Task '{t.get('name', idx)}' period must be >= execution_time.")
        if deadline < exec_time:
            raise ValueError(f"Task '{t.get('name', idx)}' deadline must be >= execution_time.")

        normalized_tasks.append(
            {
                "id": int(t.get("id", idx + 1)),
                "name": str(t["name"]),
                "priority": priority,
                "execution_time": exec_time,
                "period": period,
                "deadline": deadline,
                "color": t.get("color") or "#06B6D4",
            }
        )

    all_jobs: list[dict] = []
    ready_jobs: list[dict] = []
    instance_counter: dict[int, int] = {t["id"]: 0 for t in normalized_tasks}
    timeline: list[dict] = []

    for tick in range(horizon_int):
        # 1. Mark any ready job whose absolute deadline has arrived (abs_deadline <= tick) as missed
        still_ready = []
        for job in ready_jobs:
            if tick >= job["abs_deadline"] and job["remaining_time"] > 0:
                job["missed"] = True
                job["status"] = "missed"
                job["miss_time"] = tick
            else:
                still_ready.append(job)
        ready_jobs = still_ready

        # 2. Release periodic jobs at t % period == 0
        for task in normalized_tasks:
            if tick % task["period"] == 0:
                instance_counter[task["id"]] += 1
                inst = instance_counter[task["id"]]
                job = {
                    "job_id": f"{task['id']}-{inst}",
                    "task_id": task["id"],
                    "task_name": task["name"],
                    "instance": inst,
                    "color": task["color"],
                    "priority": task["priority"],
                    "period": task["period"],
                    "execution_time": task["execution_time"],
                    "executed_time": 0,
                    "remaining_time": task["execution_time"],
                    "release_time": tick,
                    "abs_deadline": tick + task["deadline"],
                    "start_time": None,
                    "completion_time": None,
                    "response_time": None,
                    "waiting_time": None,
                    "turnaround_time": None,
                    "missed": False,
                    "miss_time": None,
                    "status": "pending",
                }
                all_jobs.append(job)
                ready_jobs.append(job)

        # 3. Dispatch highest-priority ready job for tick [tick, tick + 1)
        if not ready_jobs:
            timeline.append(
                {
                    "tick": tick,
                    "task_id": None,
                    "task_name": "IDLE",
                    "job_id": None,
                    "instance": None,
                    "color": "#1E293B",
                    "is_idle": True,
                }
            )
            continue

        chosen = _pick_job(ready_jobs, algo)
        if chosen["start_time"] is None:
            chosen["start_time"] = tick
        chosen["executed_time"] += 1
        chosen["remaining_time"] -= 1

        timeline.append(
            {
                "tick": tick,
                "task_id": chosen["task_id"],
                "task_name": chosen["task_name"],
                "job_id": chosen["job_id"],
                "instance": chosen["instance"],
                "color": chosen["color"],
                "is_idle": False,
            }
        )

        # 4. Complete job if remaining_time hits 0
        if chosen["remaining_time"] == 0:
            chosen["completion_time"] = tick + 1
            resp = chosen["completion_time"] - chosen["release_time"]
            chosen["response_time"] = resp
            chosen["turnaround_time"] = resp
            chosen["waiting_time"] = resp - chosen["execution_time"]
            chosen["status"] = "completed"
            ready_jobs.remove(chosen)

    # Check if any unfinished job missed its deadline exactly at tick == horizon_int
    for job in ready_jobs:
        if horizon_int >= job["abs_deadline"] and job["remaining_time"] > 0:
            job["missed"] = True
            job["status"] = "missed"
            job["miss_time"] = horizon_int

    # Merge contiguous ticks into Gantt blocks
    gantt_blocks: list[dict] = []
    for entry in timeline:
        if (
            gantt_blocks
            and gantt_blocks[-1]["task_id"] == entry["task_id"]
            and gantt_blocks[-1]["job_id"] == entry["job_id"]
        ):
            gantt_blocks[-1]["end_time"] = entry["tick"] + 1
            gantt_blocks[-1]["duration"] += 1
        else:
            gantt_blocks.append(
                {
                    "task_id": entry["task_id"],
                    "task_name": entry["task_name"],
                    "job_id": entry["job_id"],
                    "instance": entry["instance"],
                    "color": entry["color"],
                    "start_time": entry["tick"],
                    "end_time": entry["tick"] + 1,
                    "duration": 1,
                    "is_idle": entry["is_idle"],
                }
            )

    # Compute overall & per-task performance metrics
    busy_ticks = sum(1 for e in timeline if not e["is_idle"])
    idle_ticks = horizon_int - busy_ticks
    cpu_utilization = round((busy_ticks / horizon_int) * 100.0, 2)
    theoretical_util = round(sum(t["execution_time"] / t["period"] for t in normalized_tasks) * 100.0, 2)

    n_tasks = len(normalized_tasks)
    rms_bound = round(n_tasks * (2 ** (1.0 / n_tasks) - 1.0) * 100.0, 2)

    completed_jobs = [j for j in all_jobs if j["status"] == "completed"]
    missed_jobs = [j for j in all_jobs if j["missed"]]
    evaluated_jobs = len(completed_jobs) + len(missed_jobs)
    success_rate = (
        round((len(completed_jobs) / evaluated_jobs) * 100.0, 2) if evaluated_jobs > 0 else 100.0
    )

    avg_response = (
        round(sum(j["response_time"] for j in completed_jobs) / len(completed_jobs), 2)
        if completed_jobs
        else 0.0
    )
    avg_waiting = (
        round(sum(j["waiting_time"] for j in completed_jobs) / len(completed_jobs), 2)
        if completed_jobs
        else 0.0
    )
    avg_turnaround = (
        round(sum(j["turnaround_time"] for j in completed_jobs) / len(completed_jobs), 2)
        if completed_jobs
        else 0.0
    )

    task_summaries = []
    for t in normalized_tasks:
        t_jobs = [j for j in all_jobs if j["task_id"] == t["id"]]
        t_done = [j for j in t_jobs if j["status"] == "completed"]
        t_missed = [j for j in t_jobs if j["missed"]]
        task_summaries.append(
            {
                "task_id": t["id"],
                "name": t["name"],
                "color": t["color"],
                "priority": t["priority"],
                "execution_time": t["execution_time"],
                "period": t["period"],
                "deadline": t["deadline"],
                "utilization_percent": round((t["execution_time"] / t["period"]) * 100.0, 2),
                "total_jobs": len(t_jobs),
                "completed_jobs": len(t_done),
                "missed_jobs": len(t_missed),
                "avg_response_time": (
                    round(sum(j["response_time"] for j in t_done) / len(t_done), 2) if t_done else None
                ),
                "max_response_time": (
                    max(j["response_time"] for j in t_done) if t_done else None
                ),
                "avg_waiting_time": (
                    round(sum(j["waiting_time"] for j in t_done) / len(t_done), 2) if t_done else None
                ),
                "avg_turnaround_time": (
                    round(sum(j["turnaround_time"] for j in t_done) / len(t_done), 2) if t_done else None
                ),
            }
        )

    deadline_boundaries = sorted(
        {
            j["abs_deadline"]
            for j in all_jobs
            if j["abs_deadline"] <= horizon_int
        }
    )

    return {
        "algorithm": algo,
        "horizon": horizon_int,
        "tasks": normalized_tasks,
        "timeline": timeline,
        "gantt_blocks": gantt_blocks,
        "jobs": all_jobs,
        "deadline_boundaries": deadline_boundaries,
        "task_summaries": task_summaries,
        "metrics": {
            "total_tasks": n_tasks,
            "total_jobs": len(all_jobs),
            "completed_tasks": len(completed_jobs),
            "missed_deadlines": len(missed_jobs),
            "busy_ticks": busy_ticks,
            "idle_ticks": idle_ticks,
            "cpu_utilization_percent": cpu_utilization,
            "theoretical_utilization_percent": theoretical_util,
            "rms_bound_percent": rms_bound,
            "avg_response_time": avg_response,
            "avg_waiting_time": avg_waiting,
            "avg_turnaround_time": avg_turnaround,
            "scheduling_success_rate": success_rate,
        },
    }
