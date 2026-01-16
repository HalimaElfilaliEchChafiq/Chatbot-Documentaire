# Script de démarrage de l'API Python
Write-Host "🚀 Démarrage de l'API Python FastAPI..." -ForegroundColor Cyan

# Aller dans le dossier de l'API
Set-Location $PSScriptRoot

# Vérifier que uvicorn est installé
$uvicorn = Get-Command uvicorn -ErrorAction SilentlyContinue
if (-not $uvicorn) {
    Write-Host "❌ uvicorn n'est pas installé. Installation..." -ForegroundColor Red
    pip install uvicorn
}

# Démarrer l'API
Write-Host "Lancement sur http://localhost:8000" -ForegroundColor Green
Write-Host "Documentation API : http://localhost:8000/docs" -ForegroundColor Yellow
Write-Host "" 
Write-Host "Appuyez sur Ctrl+C pour arreter" -ForegroundColor Gray

uvicorn api:app --reload --host 0.0.0.0 --port 8000
