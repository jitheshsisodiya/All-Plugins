@echo off
title Tally Direct
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is needed and was not found on this PC.
  echo Install the LTS version from https://nodejs.org and start this again.
  pause
  exit /b 1
)
node "app\server.js"
echo.
echo Tally Direct has stopped.
pause
