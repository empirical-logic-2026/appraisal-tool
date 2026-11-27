# Run the backend (FastAPI, auto-reload) and the frontend (Vite, hot reload) together for development.
#
#   .\dev.ps1          start both, open http://localhost:5173
#   .\dev.ps1 -Seed    reset the database to the client's sample data first
#   .\dev.ps1 -Stop    stop this project's servers (including leftover background workers)
#
# Each server opens in its own window; close a window (or press Ctrl+C in it) to stop that server.
param([switch]$Seed, [switch]$Stop)

$root = $PSScriptRoot

function Stop-ProjectServers {
    $all = Get-CimInstance Win32_Process
    $servers = $all | Where-Object {
        ($_.Name -eq 'python.exe' -and $_.CommandLine -like '*uvicorn app.main:app*') -or
        ($_.Name -eq 'node.exe' -and $_.CommandLine -like "*$root\frontend*")
    }
    $ids = @($servers.ProcessId)
    # uvicorn --reload runs the real server in a child process; include children of the servers found
    $ids += @($all | Where-Object { $ids -contains $_.ParentProcessId } | ForEach-Object { $_.ProcessId })
    foreach ($id in ($ids | Sort-Object -Unique)) {
        Stop-Process -Id $id -Force -ErrorAction SilentlyContinue
        Write-Host "stopped process $id"
    }
    if (-not $ids) { Write-Host "No project servers were running." }
}

if ($Stop) { Stop-ProjectServers; exit 0 }
$python = Join-Path $root "backend\.venv\Scripts\python.exe"

if (-not (Test-Path $python)) {
    Write-Host "Backend not set up. Run once:  cd backend; python -m venv .venv; .\.venv\Scripts\python -m pip install -r requirements.txt" -ForegroundColor Red
    exit 1
}
if (-not (Test-Path (Join-Path $root "frontend\node_modules"))) {
    Write-Host "Frontend not set up. Run once:  cd frontend; npm install" -ForegroundColor Red
    exit 1
}
foreach ($port in 8765, 5173) {
    if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) {
        Write-Host "Port $port is already in use (an earlier server may still be running). Run  .\dev.ps1 -Stop  and try again." -ForegroundColor Yellow
        exit 1
    }
}

if ($Seed) {
    Write-Host "Loading the client's sample data..." -ForegroundColor Cyan
    Push-Location (Join-Path $root "backend")
    & $python -W ignore seed.py
    Pop-Location
}

$backend = "`$Host.UI.RawUI.WindowTitle = 'PMS backend :8765'; Set-Location '$root\backend'; " +
           "& '$python' -m uvicorn app.main:app --host 127.0.0.1 --port 8765 --reload --reload-dir app"
$frontend = "`$Host.UI.RawUI.WindowTitle = 'PMS frontend :5173'; Set-Location '$root\frontend'; npm run dev"

Start-Process powershell -ArgumentList "-NoExit", "-Command", $backend
Start-Process powershell -ArgumentList "-NoExit", "-Command", $frontend

Write-Host "Starting backend on http://localhost:8765 and frontend on http://localhost:5173 ..." -ForegroundColor Green
Start-Sleep -Seconds 5
Start-Process "http://localhost:5173"
