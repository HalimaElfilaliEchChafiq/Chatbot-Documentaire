@echo off
echo ========================================
echo    API Python - Mode Stable Windows
echo    Serveur: Hypercorn (ASGI)
echo ========================================
echo.

cd /d "%~dp0"

REM Désactiver les signaux problématiques
set PYTHONUNBUFFERED=1

echo Demarrage de l'API sur http://0.0.0.0:8000
echo.
echo Attendez 1-2 minutes pour le chargement des modeles...
echo.

python -m hypercorn api:app --bind 0.0.0.0:8000 --workers 1

pause
