# Records where the API spends its time while ten people ask questions. Needs the running stack.
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
New-Item -ItemType Directory -Force reports | Out-Null
$password = 'northwind-demo'
if (Test-Path .env) {
  $line = Select-String -Path .env -Pattern '^ORGRAG_DEMO_PASSWORD=(.+)$'
  if ($line) { $password = $line.Matches[0].Groups[1].Value }
}
$load = Start-Job -ArgumentList (Get-Location).Path, $password {
  param($root, $password)
  docker run --rm --network orgrag_default -v "${root}:/repo:ro" -w /repo/tests/perf grafana/k6:2.4.0 `
    run --quiet -e DURATION=45s -e "DEMO_PASSWORD=$password" -e OUTPUT=/tmp/chat.json chat.js
  if ($LASTEXITCODE) { throw 'The load failed.' }
}
Start-Sleep -Seconds 6
# The profile replaces the published one only after the load has succeeded.
docker run --rm --pid=container:orgrag-api-1 --cap-add SYS_PTRACE -v "${PWD}/reports:/out" python:3.12-slim sh -c `
  'pip install -q --root-user-action=ignore py-spy==0.4.4 && py-spy record -p 1 -d 25 -r 100 -o /out/api-flame.tmp.svg'
if ($LASTEXITCODE) { throw 'The profiler failed.' }
Receive-Job $load -Wait -AutoRemoveJob
Move-Item -Force reports/api-flame.tmp.svg reports/api-flame.svg
