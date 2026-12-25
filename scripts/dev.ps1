<#
.SYNOPSIS
  Starts OrgRAG and waits until the demo company is ready.
.PARAMETER Gpu
  Use an NVIDIA graphics card.
.PARAMETER Dev
  Also publish the database, the accounts service and the API on 127.0.0.1.
#>
param([switch]$Gpu, [switch]$Dev)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
$files = @('-f', 'docker-compose.yml')
if ($Gpu) { $files += '-f', 'docker-compose.gpu.yml' }
if ($Dev) { $files += '-f', 'docker-compose.dev.yml' }
docker compose @files up --build --detach
if ($LASTEXITCODE) { throw 'The stack did not start. Is Docker Desktop running?' }
docker compose @files logs --follow --no-log-prefix seed
Write-Output 'Open http://localhost:3100'
