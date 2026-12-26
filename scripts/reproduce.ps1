<#
.SYNOPSIS
  Regenerates every published number: leaks, retrieval, answers, model comparisons, speed and load.
  Needs an NVIDIA card with 8 GB, the stack started with scripts/dev.ps1 -Gpu -Dev, and Ollama on this computer.
#>
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)
foreach ($model in 'qwen3-embedding:0.6b', 'bge-m3', 'embeddinggemma:300m', 'qwen3.5:4b', 'qwen3.5:9b', 'gemma4:e4b') {
  ollama pull $model
  if ($LASTEXITCODE) { throw "Could not download $model" }
}
& "$PSScriptRoot/evaluate.ps1" -Accelerator gpu
if ($LASTEXITCODE) { throw 'The evaluation failed.' }
& "$PSScriptRoot/bench.ps1"
