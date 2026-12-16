@echo off
rem Double-cliquez ici pour installer Cadence (aucun droit administrateur necessaire).
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0installer.ps1"
