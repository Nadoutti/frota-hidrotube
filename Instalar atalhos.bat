@echo off
rem Cria os atalhos do Frota Hidrotube: Area de Trabalho, menu Iniciar e inicializacao do Windows.
title Frota Hidrotube - instalar atalhos
cd /d "%~dp0"

set PY=
if exist "python\python.exe" set PY=python\python.exe
if not defined PY (
  where py >nul 2>nul && set PY=py -3
)
if not defined PY (
  where python >nul 2>nul && set PY=python
)
if not defined PY (
  echo Nao encontrei o Python do app. Extraia a pasta inteira do FrotaHidrotube.zip.
  pause
  exit /b 1
)

%PY% server.py --instalar
if errorlevel 1 (
  echo.
  echo Nao consegui criar os atalhos.
  pause
  exit /b 1
)
echo.
echo Pronto! Use o atalho "Frota Hidrotube" na Area de Trabalho.
echo Nao mude esta pasta de lugar: os atalhos apontam para ela.
echo.
start "" "Frota Hidrotube.bat"
pause
