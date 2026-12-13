"""Gunicorn configuration for Render and Linux production deployments."""

import os

# Support running either from repository root or with Root Directory set to `backend`.
if os.path.isfile("backend/app.py"):
    wsgi_app = "backend.app:create_app()"
else:
    wsgi_app = "app:create_app()"

# Bind to all interfaces on Render's injected PORT environment variable.
bind = f"0.0.0.0:{os.environ.get('PORT', '5000')}"

# Keep a single worker process with gthread concurrency so MonitorService's
# background telemetry poller and SQLite writes remain single-instance.
workers = int(os.environ.get("WEB_CONCURRENCY", "1"))
worker_class = "gthread"
threads = int(os.environ.get("GUNICORN_THREADS", "4"))
timeout = 120
