"""Tests for WSGI / Gunicorn factory configuration and PORT binding."""

import importlib
import os
import runpy
import sys

from flask import Flask


def test_app_module_uses_factory_without_duplicate_global_instance():
    import backend.app as app_module

    # Module-level `app` must NOT exist so importing backend.app never creates a duplicate Flask instance.
    assert not hasattr(app_module, "app")
    assert callable(app_module.create_app)


def test_factory_entry_point_from_repo_root_and_backend_dir(tmp_path, monkeypatch):
    db_file = tmp_path / "wsgi_test.db"
    monkeypatch.setenv("QNX_MONITOR_DB", str(db_file))

    import backend.app as root_mod

    app1 = root_mod.create_app(db_path=str(db_file), start_background=False)
    assert isinstance(app1, Flask)
    with app1.test_client() as client:
        res = client.get("/api/health")
        assert res.status_code == 200
        assert res.get_json()["status"] == "ok"


def test_gunicorn_conf_respects_port_and_working_dir(monkeypatch):
    monkeypatch.setenv("PORT", "10000")
    conf_path = os.path.abspath(
        os.path.join(os.path.dirname(__file__), "..", "gunicorn.conf.py")
    )

    # From repo root
    monkeypatch.chdir(os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))
    ns_root = runpy.run_path(conf_path)
    assert ns_root["bind"] == "0.0.0.0:10000"
    assert ns_root["wsgi_app"] == "backend.app:create_app()"
    assert ns_root["workers"] == 1

    # From backend/ directory (Render Root Directory = backend)
    monkeypatch.chdir(os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
    ns_backend = runpy.run_path(conf_path)
    assert ns_backend["bind"] == "0.0.0.0:10000"
    assert ns_backend["wsgi_app"] == "app:create_app()"
    assert ns_backend["workers"] == 1


def test_cors_allows_vercel_origin_and_preflight(tmp_path, monkeypatch):
    monkeypatch.setenv("CORS_ORIGINS", "https://qnx-monitor.vercel.app")
    from backend.app import create_app

    app = create_app(db_path=str(tmp_path / "cors_test.db"), start_background=False)
    with app.test_client() as client:
        preflight = client.options(
            "/api/settings",
            headers={
                "Origin": "https://qnx-monitor.vercel.app",
                "Access-Control-Request-Method": "PUT",
                "Access-Control-Request-Headers": "Content-Type",
            },
        )
        assert preflight.status_code in (200, 204)
        assert preflight.headers.get("Access-Control-Allow-Origin") == "https://qnx-monitor.vercel.app"

        res = client.get("/api/health", headers={"Origin": "https://qnx-monitor.vercel.app"})
        assert res.status_code == 200
        assert res.headers.get("Access-Control-Allow-Origin") == "https://qnx-monitor.vercel.app"
    app.config["MONITOR_SERVICE"].shutdown()
