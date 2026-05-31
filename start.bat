@echo off
echo ============================================
echo   DeckToMemo - Investment Memo Generator
echo ============================================
echo.
echo Starting server on http://localhost:8080 ...
echo.
start http://localhost:8080
powershell -ExecutionPolicy Bypass -File "%~dp0serve.ps1"
