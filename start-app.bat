@echo off
title QNX System Resource Monitoring & Alert Tool
cd /d "%~dp0"
echo Starting Flask backend on http://127.0.0.1:5000 ...
start "QNX Monitor Backend" cmd /k "backend\.venv\Scripts\python.exe -m backend.app"
timeout /t 2 /nobreak >nul
echo Starting React frontend on http://127.0.0.1:5173 ...
start "QNX Monitor Frontend" cmd /k "cd frontend && npm run dev"
echo Both servers started! Open http://127.0.0.1:5173 in your browser.
