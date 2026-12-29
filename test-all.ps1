# Run the complete PRAVAHA NEXUS automated quality gate from the repository root.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$python = Join-Path $root ".venv\Scripts\python.exe"
if (-not (Test-Path $python)) { throw "Python environment not found. Create it with: py -3.13 -m venv .venv" }
$npm = Get-Command npm.cmd -ErrorAction SilentlyContinue
if (-not $npm) { throw "npm.cmd was not found. Install Node.js and reopen PowerShell." }

Write-Host "`n[1/2] Running backend test suite..." -ForegroundColor Cyan
Push-Location (Join-Path $root "backend")
try { & $python -m pytest -q; if ($LASTEXITCODE -ne 0) { throw "Backend tests failed." } }
finally { Pop-Location }

Write-Host "`n[2/2] Building frontend (TypeScript + Vite)..." -ForegroundColor Cyan
Push-Location (Join-Path $root "frontend")
try { & npm.cmd run build; if ($LASTEXITCODE -ne 0) { throw "Frontend build failed." } }
finally { Pop-Location }

Write-Host "`nALL PRAVAHA NEXUS CHECKS PASSED." -ForegroundColor Green
