@echo off
title Plainboard - Stop
cd /d "%~dp0"
echo.
echo ============================================
echo   Plainboard - Stoppe Container
echo ============================================
echo.
docker-compose down
if %errorlevel% neq 0 (
    echo.
    echo ERROR: Konnte Container nicht stoppen!
    echo.
    pause
    exit /b 1
)
echo.
echo ============================================
echo   Container gestoppt. Deine Boards bleiben erhalten.
echo ============================================
echo.
pause
