"""Application configuration and default constants for QNX System Resource Monitoring & Alert Tool."""

import os

APP_NAME = "QNX System Resource Monitoring & Alert Tool"
APP_VERSION = "1.0.0"

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.environ.get("QNX_MONITOR_DB", os.path.join(BASE_DIR, "qnx_monitor.db"))

DEFAULT_SETTINGS = {
    "cpu_threshold": 80.0,
    "memory_threshold": 85.0,
    "disk_threshold": 90.0,
    "poll_interval": 1.5,
    "mode": "host",  # 'host' | 'qnx_sim' | 'demo'
}

VALID_MODES = ("host", "qnx_sim", "demo")
VALID_SEVERITIES = ("Normal", "Warning", "Critical")

# Maximum history points kept in SQLite before trimming oldest rows
MAX_METRIC_HISTORY_ROWS = 5000
MAX_LOG_ROWS = 10000
