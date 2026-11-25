# Starts PostgreSQL and Redis inside WSL (Ubuntu) for local development and keeps WSL
# running in the background (WSL stops services when no process is running in it).
#
#   Start:  powershell -ExecutionPolicy Bypass -File scripts/dev-services.ps1
#   Stop:   wsl --terminate Ubuntu

$running = Get-CimInstance Win32_Process -Filter "Name = 'wsl.exe'" |
  Where-Object { $_.CommandLine -like '*wtflo-dev-services*' }

if ($running) {
  Write-Host "Dev services are already running."
} else {
  Start-Process -WindowStyle Hidden -FilePath "wsl.exe" -ArgumentList @(
    '-d', 'Ubuntu', '-u', 'root', '-e', 'sh', '-c',
    # The trailing word becomes $0 and tags the process so the check above can find it.
    '"service postgresql start; service redis-server start; exec sleep infinity"', 'wtflo-dev-services'
  )
  Write-Host "Starting PostgreSQL and Redis in WSL..."
}

foreach ($port in 5432, 6379) {
  $ok = $false
  for ($i = 0; $i -lt 20 -and -not $ok; $i++) {
    $ok = (Test-NetConnection -ComputerName 127.0.0.1 -Port $port -WarningAction SilentlyContinue).TcpTestSucceeded
    if (-not $ok) { Start-Sleep -Milliseconds 500 }
  }
  if ($ok) { Write-Host "  port $port ready" } else { Write-Warning "  port $port not reachable" }
}
