@echo off
setlocal
cd /d "%~dp0precedent"

echo ============================================================
echo  Precedent - Forge register + deploy
echo ============================================================
echo.

echo [1/4] Who am I
call forge whoami
echo.

echo [2/4] Registering the app
echo.
echo   If it asks for a Developer Space name, type:  precedent
echo.
call forge register precedent --personal --accept-terms
if errorlevel 1 goto fail
echo.

echo [3/4] App id now in manifest
findstr /C:"ari:cloud:ecosystem" manifest.yml
echo.

echo [4/4] Deploying
call forge deploy --non-interactive
if errorlevel 1 goto fail
echo.

echo ============================================================
echo  SUCCESS. Paste this whole window back.
echo ============================================================
pause
exit /b 0

:fail
echo.
echo ============================================================
echo  FAILED at the step above. Paste this whole window back.
echo ============================================================
pause
exit /b 1
