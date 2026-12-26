<#
.SYNOPSIS
  Compares the candidate models, times every stage on the processor and the graphics card, and runs the load test.
  Needs an NVIDIA card, the stack started with scripts/dev.ps1 -Gpu -Dev, Ollama on this computer, and a finished
  scripts/evaluate.ps1, which fills the evaluation database.
.PARAMETER LlamaServer
  Path of the llama-server program. When it is given, Ollama is also compared with the llama.cpp server.
#>
param([string]$LlamaServer = '')
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)
. "$PSScriptRoot/environment.ps1"
function Invoke-Program {
  uv run --project services/api --no-sync @args
  if ($LASTEXITCODE) { throw "Failed: $args" }
}
uv sync --project services/api --locked --extra gpu --group corpus --quiet
Invoke-Program orgrag-calibrate
foreach ($part in 'embeddings', 'rerankers', 'language', 'speech', 'documents') { Invoke-Program orgrag-compare $part }
Invoke-Program orgrag-speed
if ($LlamaServer) { Invoke-Program orgrag-serving $LlamaServer }
Invoke-Program orgrag-load
Invoke-Program orgrag-publish
