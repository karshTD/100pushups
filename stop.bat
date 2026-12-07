@echo off
setlocal

echo Stopping FitnessTelemetry-Backend and FitnessTelemetry-Frontend...
taskkill /FI "WINDOWTITLE eq FitnessTelemetry-Backend*" /T /F >nul 2>nul
taskkill /FI "WINDOWTITLE eq FitnessTelemetry-Frontend*" /T /F >nul 2>nul

echo Done.
endlocal
