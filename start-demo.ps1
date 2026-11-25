# Reset to the client sample data and start the app on http://localhost:8765
Set-Location (Join-Path $PSScriptRoot "backend")
.\.venv\Scripts\python.exe -W ignore seed.py
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8765
