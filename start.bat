@echo off
title Plainboard - Lokal
cd /d "%~dp0"
echo.
echo ============================================
echo   Plainboard - Lokale Entwicklung
echo ============================================
echo.
echo Baue und starte die Container (App, Datenbank)...
echo Der erste Build dauert einige Minuten, danach geht es dank Cache schnell.
echo.
docker-compose up -d --build --remove-orphans --wait
if %errorlevel% neq 0 (
    echo.
    echo ERROR: Plainboard konnte nicht gestartet werden!
    echo Ist Docker Desktop gestartet? Details:  docker-compose logs
    echo.
    pause
    exit /b 1
)
echo.
echo ============================================
echo   Plainboard:   http://localhost:8090
echo   Passwort:     siehe 1Password (Plainboard lokal), ohne Datei .env: lokal
echo   MCP-Adresse:  http://localhost:8090/mcp  (Schluessel: lokal)
echo.
echo   Nach Aenderungen am Code: start.bat erneut ausfuehren.
echo   Anhalten: stop.bat  (Boards bleiben erhalten)
echo ============================================
echo.
start "" http://localhost:8090
echo Zeige Logs (Strg+C zum Beenden der Logs):
echo.
docker-compose logs -f
