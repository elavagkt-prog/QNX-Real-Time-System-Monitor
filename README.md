# QNX System Resource Monitoring & Alert Tool

A full-stack, real-time system resource monitoring and alerting dashboard inspired by **QNX Neutrino RTOS** host-target tooling (similar to QNX Momentics System Profiler). Built with **React.js**, **Tailwind CSS**, **Recharts**, **Python Flask**, **psutil**, and **SQLite**.

---

## Key Features

1. **Overview Dashboard**
   - Live KPI cards for CPU usage %, RAM usage %, available memory, disk utilization %, system uptime, running processes count, and overall system health status (`Normal`, `Warning`, `Critical`).
   - Real-time rolling CPU & Memory telemetry area chart with configurable threshold reference line.
   - Quick-glance top resource consumers and recent alert events with one-click acknowledgment.

2. **CPU Monitor**
   - Real-time aggregate CPU percentage, logical/physical core counts, processor clock frequency, and load average (on POSIX hosts).
   - Real-time CPU utilization history line chart with threshold overlay.
   - Automatic alert banner and SQLite alert recording when CPU exceeds the configured threshold (default `80%`).
   - Per-core utilization grid.

3. **Memory Monitor**
   - Total, used, available, and swap memory metrics.
   - Utilization progress bar and real-time memory history chart.
   - Automatic alert generation when memory usage exceeds the configured threshold (default `85%`).

4. **Process Monitor**
   - Live table of running processes showing PID, process name, user, status, threads, CPU %, Memory %, and RSS memory.
   - Instant search by process name, PID, or user; status filter; and column sorting by CPU, Memory, PID, or Name.

5. **Disk Monitor**
   - Aggregate disk capacity summary and per-partition progress bars (including mountpoint, device, and filesystem type).
   - Automatic alert generation when disk usage exceeds the configured threshold (default `90%`).

6. **Alert Management**
   - Automatic threshold evaluation with **Normal**, **Warning**, and **Critical** severity states and timestamps.
   - Filterable alert history (by severity and acknowledgment status) with individual and bulk **Acknowledge** actions persisted to SQLite.

7. **System Logs**
   - SQLite-backed monitoring event log (`SYSTEM_INIT`, `ALERT_TRIGGERED`, `ALERT_RECOVERED`, `ALERT_ACKNOWLEDGED`, `SETTINGS_UPDATED`, `MONITORING_STATE`).
   - Filter by severity, start/end date, and keyword search.
   - Export filtered logs directly as **CSV**.

8. **Settings, Modes & Reports**
   - Start / Stop active background monitoring.
   - Configure CPU, Memory, and Disk thresholds and polling interval (`1.0s` – `5.0s`).
   - Download full diagnostic reports in **JSON** or **CSV** format.
   - Switch between **Live Host OS (`psutil`)**, **QNX Neutrino Simulation**, and **Sample / Demo Mode**, plus safe synthetic spike triggers for verifying alerts.

9. **Real-Time Task Scheduler Simulator**
   - Manage periodic real-time tasks (create, edit, delete, restore defaults) with name, QNX-style priority (`1–255`), execution time, period, and deadline persisted in SQLite (`scheduler_tasks`).
   - Simulate preemptive **Rate Monotonic Scheduling (RMS)**, **Earliest Deadline First (EDF)**, and **Priority-Based Scheduling**.
   - Interactive real-time Gantt timeline showing execution order, start/completion times, `IDLE` CPU intervals, deadline boundaries, and missed-deadline markers, with `Completed`, `Running`, `Pending`, and `Missed Deadline` status badges.
   - Real-time playback controls: **Start**, **Pause**, **Resume**, **Reset**, **Run Again**, and interactive tick scrubbing.
   - Performance metrics: CPU utilization %, theoretical utilization, RMS Liu & Layland bound, average response time, waiting time, turnaround time, deadline misses, and scheduling success rate.
   - Separate `QNXSchedulerAdapterInterface` architecture (`backend/scheduler/`) clearly distinguishing simulated RTOS schedules from live host OS measurements.

---

## Project Structure

```text
QNX-hackathon/
├── backend/
│   ├── app.py                   # Flask REST API & static UI fallback
│   ├── config.py                # Application constants & default thresholds
│   ├── requirements.txt         # Python dependencies
│   ├── db/
│   │   └── database.py          # Thread-safe SQLite manager & schema
│   ├── monitors/
│   │   ├── base.py              # Abstract SystemMonitorAdapter interface
│   │   ├── host_adapter.py      # Genuine Windows/Linux/macOS collector via psutil
│   │   └── qnx_adapter.py       # QNXAdapterInterface, QNXSimulatedAdapter & DemoMonitorAdapter
│   ├── scheduler/
│   │   ├── engine.py            # Preemptive RMS, EDF & Priority discrete-tick simulator
│   │   └── qnx_adapter.py       # QNXSchedulerAdapterInterface & simulated RTOS adapter
│   ├── services/
│   │   ├── alert_engine.py      # Severity classification & alert lifecycle
│   │   └── monitor_service.py   # Background polling loop & report builder
│   └── tests/
│       ├── test_backend.py      # Pytest suite covering API, alerts, SQLite & modes
│       └── test_scheduler.py    # Pytest suite covering RMS, EDF, Priority & deadlines
└── frontend/
    ├── index.html
    ├── package.json
    ├── vite.config.js
    ├── tailwind.config.js
    └── src/
        ├── App.jsx
        ├── api/client.js
        ├── utils/formatters.js
        ├── components/          # Sidebar, HeaderBar, StatCard, StatusBadge
        └── views/               # 8 modular views matching sidebar sections
```

---

## QNX Compatibility & Truthful Telemetry

This project is explicitly architected to separate the frontend UI, alert engine, and SQLite persistence from the underlying OS telemetry collector (`SystemMonitorAdapter`):

- **Live Host Mode (`host`)**: Uses `psutil` to collect **genuine hardware and OS metrics** from your Windows, Linux, or macOS development machine. The UI explicitly labels this mode as `Live Host OS via psutil` and `is_real_qnx: false` — it never claims local host metrics come from a QNX kernel.
- **QNX Neutrino Simulation Mode (`qnx_sim`)**: Implements `QNXAdapterInterface` to model QNX Neutrino 7.1/8.0 concepts (`procnto-smp-instr`, `slogger2`, `qconn`, `io-pkt-v6-hc`, `qnx6` / `/dev/shmem` partitions, and Adaptive Partitioning Scheduler budgets). Explicitly flagged as `is_simulated: true` and `is_real_qnx: false`.
- **Demo Mode (`demo`)**: Deterministic synthetic workload for offline UI testing and threshold alert verification without stressing the host machine.

### What is required for a live QNX Neutrino target?
To connect to real QNX Neutrino hardware, subclass `QNXAdapterInterface` (`backend/monitors/qnx_adapter.py`) using:
- **CPU & Microkernel**: `/proc/<pid>/as` + `devctl(DCMD_PROC_SYSINFO)` / `ClockCycles()` (requires `PROCMGR_AID_MEM_PHYS` or root privileges on `/proc`).
- **Memory & Shared Memory**: `devctl(DCMD_PROC_MAPINFO)` and `/dev/shmem` inspection.
- **Processes & Threads**: `devctl(DCMD_PROC_INFO)` and `DCMD_PROC_TIDSTATUS` for QNX priorities (`1–255`) and scheduling policies (`FIFO`/`RR`/Sporadic).
- **Filesystems**: `statvfs()` on `fs-qnx6`, Power-Safe, and `devb-*` block drivers.
- **Host-Target Transport & Logging**: `qconn` daemon (TCP port `8000`) and `slog2info` / `slogger2`.

---

## Local Setup & Execution

### Prerequisites
- **Python 3.10+**
- **Node.js 18+** and **npm**

### 1. Backend Setup (Flask + psutil + SQLite)
From the repository root:

```powershell
# Create & activate virtual environment
python -m venv backend\.venv
backend\.venv\Scripts\Activate.ps1

# Install Python dependencies
pip install -r backend\requirements.txt

# Run the Flask backend (runs on http://127.0.0.1:5000)
python -m backend.app
```

*(On Linux/macOS, use `source backend/.venv/bin/activate`.)*

### 2. Frontend Setup (React + Vite + Tailwind + Recharts)
In a second terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open **http://127.0.0.1:5173** in your browser. Vite automatically proxies `/api/*` requests to `http://127.0.0.1:5000`.

### 3. Production Build (Optional Single-Server Mode)
```powershell
cd frontend
npm run build
```
Then run `python -m backend.app` from the root directory and open **http://127.0.0.1:5000**.

---

## Running Tests

Run the backend unit and API integration tests:

```powershell
backend\.venv\Scripts\python.exe -m pytest backend\tests\test_backend.py -v
```

---

## REST API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/health` | Backend health, version, active mode, and monitoring status |
| `GET` | `/api/telemetry` | Latest snapshot + SQLite metric history |
| `GET` | `/api/processes` | Searchable & sortable running process list |
| `GET` | `/api/alerts` | Alert history with severity & acknowledgment filters |
| `POST` | `/api/alerts/<id>/acknowledge` | Acknowledge a specific alert |
| `POST` | `/api/alerts/acknowledge-all` | Acknowledge all active alerts |
| `GET` | `/api/logs` | System logs with date, severity, and keyword filters |
| `GET` | `/api/logs/export` | Download filtered logs as CSV |
| `GET` / `PUT` | `/api/settings` | Read or update thresholds, poll interval, and telemetry mode |
| `POST` | `/api/monitoring/start` | Start background telemetry collection |
| `POST` | `/api/monitoring/stop` | Pause background telemetry collection |
| `POST` | `/api/simulate/spike` | Inject a temporary spike in `qnx_sim` or `demo` mode |
| `GET` | `/api/report?format=json\|csv` | Download comprehensive diagnostic monitoring report |
| `GET` / `POST` | `/api/scheduler/tasks` | List or create simulated real-time tasks |
| `PUT` / `DELETE` | `/api/scheduler/tasks/<id>` | Update or delete a simulated real-time task |
| `POST` | `/api/scheduler/tasks/reset-samples` | Restore default 3-task RTOS simulation workload |
| `POST` | `/api/scheduler/simulate` | Run RMS, EDF, or Priority-Based scheduling simulation |
| `GET` | `/api/scheduler/blueprint` | QNX Neutrino RTOS scheduler integration blueprint |

---

## Using the Real-Time Task Scheduler Simulator

1. Click **Real-Time Scheduler** in the left sidebar.
2. Review or customize your periodic tasks (`Sensor_Acquire`, `Control_Loop`, `Telemetry_Sync` are pre-seeded on first launch) using the **Create / Edit Real-Time Task** form (`Name`, `Priority 1–255`, `Execution Time C`, `Period T`, `Deadline D`).
3. Choose a **Scheduling Algorithm** (`RMS`, `EDF`, or `PRIORITY`), set the **Simulation Horizon** (ticks) and **Playback Speed**, then click **Start Simulation**.
4. Use **Pause**, **Resume**, **Reset**, **Run Again**, or the tick scrubber slider to inspect execution order, `IDLE` CPU intervals, deadline boundaries, missed deadlines, and live job states (`Completed`, `Running`, `Pending`, `Missed Deadline`).
5. Inspect the **Performance Analysis Summary**, per-task timing bar chart, and **Released Job Instances** table for response time, waiting time, turnaround time, CPU utilization, and scheduling success rate.
