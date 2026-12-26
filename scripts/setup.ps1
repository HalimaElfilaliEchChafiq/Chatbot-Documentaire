<# .SYNOPSIS Installs everything needed to develop: Python and Node packages, the browser for the tests and the Git checks. #>
param([ValidateSet('gpu', 'cpu')][string]$Accelerator = 'cpu')
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)
function Invoke-Checked([scriptblock]$Command) {
  & $Command
  if ($LASTEXITCODE) { throw "Failed: $Command" }
}
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
Invoke-Checked { pnpm install --frozen-lockfile }
Invoke-Checked { uv sync --project services/api --locked --extra $Accelerator --group corpus }
Invoke-Checked { pnpm --filter e2e exec playwright install chromium }
Invoke-Checked { uvx pre-commit install }
