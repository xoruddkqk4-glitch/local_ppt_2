@echo off
setlocal
cd /d "%~dp0"

set "PORT_START=8765"
set "PORT_END=8785"
set "ACTIVE_PORT="
set "TARGET_PORT=8765"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Install Node.js and try again.
  pause
  exit /b 1
)

call :find_running_server
if not errorlevel 1 goto open_app

call :stop_legacy_server
call :find_free_port
set "PORT=%TARGET_PORT%"
start "Local PPT 2 Server" /min node server.js

for /l %%I in (1,1,20) do (
  timeout /t 1 /nobreak >nul
  call :find_running_server
  if not errorlevel 1 goto open_app
)

echo Local PPT 2 server did not start on ports %PORT_START%-%PORT_END%.
echo Check the minimized server window for details.
pause
exit /b 1

:open_app
if /i "%~1"=="--check" (
  echo Local PPT 2 server ready at http://127.0.0.1:%ACTIVE_PORT%/
  exit /b 0
)
start "" "http://127.0.0.1:%ACTIVE_PORT%/"
exit /b 0

:find_running_server
set "ACTIVE_PORT="
set "PROBE_FILE=%TEMP%\local-ppt-2-probe-%RANDOM%.tmp"
if exist "%PROBE_FILE%" del /q "%PROBE_FILE%" >nul 2>nul
powershell.exe -NoProfile -Command "$ports = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -ge %PORT_START% -and $_.LocalPort -le %PORT_END% } | Select-Object -ExpandProperty LocalPort -Unique | Sort-Object; foreach ($p in $ports) { try { $r = Invoke-WebRequest -UseBasicParsing -Uri ('http://127.0.0.1:' + $p + '/api/fs/status') -Headers @{'X-Local-Ppt-Client'='1'} -TimeoutSec 1; if ($r.StatusCode -eq 200 -and $r.Content -match '\"ok\"\s*:') { [IO.File]::WriteAllText($env:PROBE_FILE, [string]$p); exit 0 } } catch {} }; exit 1" >nul 2>nul
if errorlevel 1 (
  if exist "%PROBE_FILE%" del /q "%PROBE_FILE%" >nul 2>nul
  exit /b 1
)
if exist "%PROBE_FILE%" (
  set /p ACTIVE_PORT=<"%PROBE_FILE%"
  del /q "%PROBE_FILE%" >nul 2>nul
)
if not defined ACTIVE_PORT exit /b 1
exit /b 0

:find_free_port
set "TARGET_PORT=%PORT_START%"
set "PROBE_FILE=%TEMP%\local-ppt-2-free-%RANDOM%.tmp"
if exist "%PROBE_FILE%" del /q "%PROBE_FILE%" >nul 2>nul
powershell.exe -NoProfile -Command "$used = @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -ge %PORT_START% -and $_.LocalPort -le %PORT_END% } | Select-Object -ExpandProperty LocalPort -Unique); for ($p = %PORT_START%; $p -le %PORT_END%; $p++) { if ($used -notcontains $p) { [IO.File]::WriteAllText($env:PROBE_FILE, [string]$p); exit 0 } }; exit 1" >nul 2>nul
if exist "%PROBE_FILE%" (
  set /p TARGET_PORT=<"%PROBE_FILE%"
  del /q "%PROBE_FILE%" >nul 2>nul
)
exit /b 0

:stop_legacy_server
powershell.exe -NoProfile -Command "try { $conns = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -ge %PORT_START% -and $_.LocalPort -le %PORT_END% }; foreach ($conn in $conns) { $proc = Get-CimInstance Win32_Process -Filter ('ProcessId = ' + $conn.OwningProcess) -ErrorAction SilentlyContinue; if ($proc -and $proc.Name -match '^node' -and $proc.CommandLine -match 'server\.js') { Stop-Process -Id $proc.ProcessId -Force -ErrorAction SilentlyContinue } }; Start-Sleep -Milliseconds 300 } catch {}" >nul 2>nul
exit /b 0
