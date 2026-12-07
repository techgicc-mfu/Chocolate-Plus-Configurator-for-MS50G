@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install it from https://nodejs.org then run this again.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Installing the first-time requirements, please wait...
  call npm install
  if errorlevel 1 (
    echo Install failed. Check your internet connection and try again.
    pause
    exit /b 1
  )
)
echo Starting... the browser opens in a few seconds. Keep this window open while you use the app.
start "" cmd /c "timeout /t 6 >nul & start http://127.0.0.1:5174"
call npm run dev
echo.
echo The server stopped. If you saw an error above, send it to me.
pause
