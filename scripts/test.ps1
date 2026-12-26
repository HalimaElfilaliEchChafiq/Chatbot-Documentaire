<# .SYNOPSIS Runs every check that does not need a running stack. #>
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)
function Invoke-Step([string]$Name, [scriptblock]$Command) {
  Write-Output "== $Name"
  & $Command
  if ($LASTEXITCODE) { throw "$Name failed" }
}
Invoke-Step 'Guards' {
  foreach ($check in 'no_emoji', 'copy', 'private_files', 'tokens', 'contrast') {
    python "scripts/check_$check.py"
    if ($LASTEXITCODE) { break }
  }
}
Invoke-Step 'Database rules' { bash scripts/test_db.sh }
Invoke-Step 'Web lint' { pnpm -r lint }
Invoke-Step 'Web types' { pnpm -r typecheck }
Invoke-Step 'Web tests' { pnpm --filter web test }
Push-Location services/api
try {
  Invoke-Step 'Python lint' { uv run ruff check . }
  Invoke-Step 'Python types' { uv run mypy }
  Invoke-Step 'Python tests' { uv run pytest --cov }
} finally { Pop-Location }
