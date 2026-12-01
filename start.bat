@echo off
cd /d "%~dp0"
echo Mouse Man 2: http://127.0.0.1:5173/?mode=stage
echo OSC in: UDP 9020    Signal WebSocket: TCP 9021
where node >nul 2>&1 || goto missing
if not exist "node_modules\vite\bin\vite.js" (
  echo Installing dependencies...
  call npm install
  if errorlevel 1 (
    echo npm install failed.
    pause
    exit /b 1
  )
)
powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'node.exe' -and ($_.CommandLine -like '*2627-20A-AC-MultiStation*vite*' -or $_.CommandLine -like '*2627-20A-AC-MultiStation*stage-osc*' -or $_.CommandLine -like '*mouse-man-2*vite*' -or $_.CommandLine -like '*mouse-man-2*stage-osc*') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"
echo Building production site...
call npm run build
if errorlevel 1 (
  echo Build failed.
  pause
  exit /b 1
)
start "OSC+WS" /D "%~dp0" cmd /k "set NODE_ENV=production&& node scripts/stage-osc.mjs"
start "Multistation" /D "%~dp0" cmd /k "set NODE_ENV=production&& npm run preview -- --strictPort"
goto :eof
:missing
echo Node.js was not found. Install it from https://nodejs.org and run this file again.
pause
