@echo off
title RoomCurve - creazione del programma
cd /d "%~dp0"
del build-ok.txt 2>nul
echo RoomCurve - creazione del programma > build-log.txt
where node >nul 2>nul
if errorlevel 1 (
  echo Installo Node.js LTS, se Windows chiede conferma rispondi Si...
  winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements >> build-log.txt 2>&1
)
where node >nul 2>nul || set "PATH=%PATH%;%ProgramFiles%\nodejs"
where node >nul 2>nul
if errorlevel 1 ( echo Node.js non trovato. >> build-log.txt & echo Node.js non trovato. & pause & exit /b 1 )
dotnet --list-sdks 2>nul | findstr /b "8." >nul
if errorlevel 1 (
  echo Installo .NET 8 SDK per il motore audio, se Windows chiede conferma rispondi Si...
  winget install -e --id Microsoft.DotNet.SDK.8 --accept-package-agreements --accept-source-agreements >> build-log.txt 2>&1
  set "PATH=%PATH%;%ProgramFiles%\dotnet"
)
echo Creo il motore audio...
dotnet publish engine\RoomCurveEngine.csproj -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -o engine\bin\publish >> build-log.txt 2>&1
if errorlevel 1 ( echo ERRORE motore >> build-log.txt & echo Errore nel motore: vedi build-log.txt & pause & exit /b 1 )
set CSC_IDENTITY_AUTO_DISCOVERY=false
echo Scarico i componenti e creo il programma: ci vogliono alcuni minuti...
call npm install >> build-log.txt 2>&1
if errorlevel 1 ( echo ERRORE npm install >> build-log.txt & echo Errore: vedi build-log.txt & pause & exit /b 1 )
call npm run build >> build-log.txt 2>&1
if errorlevel 1 ( echo ERRORE build >> build-log.txt & echo Errore: vedi build-log.txt & pause & exit /b 1 )
echo OK > build-ok.txt
echo Fatto!
explorer installer
timeout /t 5
