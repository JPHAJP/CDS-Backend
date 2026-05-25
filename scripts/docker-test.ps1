param(
  [switch]$Down,
  [switch]$Logs,
  [switch]$NoReset
)

$ErrorActionPreference = "Stop"

$composeFile = "docker-compose.test.yml"
$project = "cds-backend-test"

function Run-DockerCompose {
  param([string[]]$ArgsList)
  docker compose -p $project -f $composeFile @ArgsList
}

if ($Down) {
  Run-DockerCompose @("down", "--remove-orphans", "-v")
  exit 0
}

if ($Logs) {
  Run-DockerCompose @("logs", "-f", "backend-test")
  exit 0
}

if (-not $NoReset) {
  Run-DockerCompose @("down", "--remove-orphans", "-v")
}

Run-DockerCompose @("up", "--build", "-d")

Write-Host ""
Write-Host "CDS backend test environment is starting."
Write-Host "API:          http://localhost:8000"
Write-Host "Swagger:      http://localhost:8000/docs"
Write-Host "Health:       http://localhost:8000/health"
Write-Host "PostgreSQL:   localhost:5433"
Write-Host "Admin email:  admin@test.local"
Write-Host "Admin pass:   AdminTestPassword123!"
Write-Host ""
Write-Host "Logs:         npm run docker:test -- -Logs"
Write-Host "Stop/reset:   npm run docker:test:down"

