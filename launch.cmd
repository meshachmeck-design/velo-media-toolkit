@echo off
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  powershell -NoProfile -ExecutionPolicy Bypass -File ".\setup.ps1"
  if errorlevel 1 (
    echo Setup failed. Check the messages above.
    pause
    exit /b 1
  )
)
echo Starting Velo. Press Ctrl+C to stop.
start "" "http://127.0.0.1:8765"
node ".\server.mjs"
if errorlevel 1 pause
