# Records where the API spends its time while ten people ask questions. Needs the running stack.
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$load = Start-Job -ArgumentList (Get-Location).Path {
    param($root)
    docker run --rm --network orgrag_default -v "${root}:/repo:ro" -w /repo/tests/perf grafana/k6:2.4.0 run --quiet -e DURATION=45s chat.js
}
Start-Sleep -Seconds 6
docker run --rm --pid=container:orgrag-api-1 --cap-add SYS_PTRACE -v "${PWD}/reports:/out" python:3.12-slim sh -c `
    'pip install -q --root-user-action=ignore py-spy==0.4.4 && py-spy record -p 1 -d 30 -r 100 -o /out/api-flame.svg'
Wait-Job $load | Remove-Job
