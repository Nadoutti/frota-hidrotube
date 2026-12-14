@echo off
rem Abre o app Frota Hidrotube (duplo clique neste arquivo).
rem O servidor roda escondido, sem janela preta; se ja estiver no ar, so abre a janela do app.
title Frota Hidrotube
cd /d "%~dp0"

if exist "python\pythonw.exe" (
  start "" "python\pythonw.exe" server.py --open
  exit /b 0
)
where pyw >nul 2>nul
if %errorlevel%==0 (
  start "" pyw -3 server.py --open
  exit /b 0
)
where pythonw >nul 2>nul
if %errorlevel%==0 (
  start "" pythonw server.py --open
  exit /b 0
)

echo.
echo  Nao encontrei o Python do app (pasta "python").
echo  Baixe de novo o arquivo FrotaHidrotube.zip e extraia a pasta inteira.
echo.
pause
exit /b 1
