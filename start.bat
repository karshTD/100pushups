@echo off
setlocal enabledelayedexpansion

set "ROOT=%~dp0"
if not exist "%ROOT%data" (
    echo Creating data directory...
    mkdir "%ROOT%data"
)

if not exist "%ROOT%100pushups.lnk" (
    if exist "%ROOT%create-shortcut.ps1" (
        powershell -NoProfile -ExecutionPolicy Bypass -File "%ROOT%create-shortcut.ps1" >nul 2>nul
    )
)

where uv >nul 2>nul
if %ERRORLEVEL%==0 (
    set "BACKEND_CMD=uv run uvicorn app.main:app --host 127.0.0.1 --port 8000"
) else (
    if exist "%ROOT%.venv\Scripts\uvicorn.exe" (
        set "BACKEND_CMD="%ROOT%.venv\Scripts\uvicorn.exe" app.main:app --host 127.0.0.1 --port 8000"
    ) else (
        echo [ERROR] Neither uv nor .venv\Scripts\uvicorn.exe was found.
        exit /b 1
    )
)

echo Starting Fitness Telemetry Backend (127.0.0.1:8000)...
start "FitnessTelemetry-Backend" /D "%ROOT%backend" cmd /k "%BACKEND_CMD%"

echo Starting Fitness Telemetry Frontend (port 3000)...
start "FitnessTelemetry-Frontend" /D "%ROOT%frontend" cmd /k "npm run dev -- --host"

echo Waiting for http://127.0.0.1:3000 to respond...
powershell -NoProfile -Command "$deadline = (Get-Date).AddSeconds(30); while ((Get-Date) -lt $deadline) { try { $r = Invoke-WebRequest -Uri 'http://127.0.0.1:3000' -UseBasicParsing -TimeoutSec 2; if ($r.StatusCode -eq 200) { exit 0 } } catch {}; Start-Sleep -Milliseconds 500 }; exit 1"

if %ERRORLEVEL%==0 (
    echo Opening http://localhost:3000 in your default browser...
    start "" "http://localhost:3000"
) else (
    echo [WARN] Frontend did not respond within 30s. Check FitnessTelemetry-Frontend window.
)

endlocal
