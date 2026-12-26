<#
.SYNOPSIS
  Measures leaks, retrieval and answers and writes reports/rag_eval.md.
  Needs the stack started with scripts/dev.ps1 -Dev and Ollama on this computer.
.PARAMETER Accelerator
  gpu or cpu
#>
param([ValidateSet('gpu', 'cpu')][string]$Accelerator = 'gpu')
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)
. "$PSScriptRoot/environment.ps1" -Accelerator $Accelerator
uv sync --project services/api --locked --extra $Accelerator --quiet
uv run --project services/api --no-sync orgrag-evaluate
