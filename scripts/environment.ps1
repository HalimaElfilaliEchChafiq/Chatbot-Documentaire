# Dot-source this file to point programs on the host at the running stack.
param([ValidateSet('gpu', 'cpu')][string]$Accelerator = 'gpu')
$root = Split-Path $PSScriptRoot
New-Item -ItemType Directory -Force "$root/.secrets" | Out-Null
docker run --rm -v orgrag_secrets:/from:ro -v "${root}/.secrets:/to" alpine:3.22 cp -r /from/. /to/
$env:ORGRAG_SECRETS_DIR = "$root/.secrets"
$env:ORGRAG_DB_HOST = '127.0.0.1'
$env:ORGRAG_DB_PORT = if ($env:ORGRAG_DB_PORT) { $env:ORGRAG_DB_PORT } else { '55432' }
$env:ORGRAG_AUTH_URL = 'http://127.0.0.1:59999'
$env:ORGRAG_OLLAMA_URL = 'http://127.0.0.1:11434'
# The models of the matching profile, whatever .env selects for the stack itself.
$env:ORGRAG_LLM_MODEL = if ($Accelerator -eq 'gpu') { 'qwen3.5:4b' } else { 'qwen3.5:2b' }
$env:ORGRAG_RERANK_CANDIDATES = if ($Accelerator -eq 'gpu') { '30' } else { '12' }
