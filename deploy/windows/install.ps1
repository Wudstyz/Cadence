# Installe Cadence comme tâche planifiée Windows : démarre avec la machine (compte SYSTEM), relancé s'il s'arrête.
# À lancer dans PowerShell « en administrateur » :  .\deploy\windows\install.ps1
$ErrorActionPreference = 'Stop'
$root = Resolve-Path "$PSScriptRoot\..\.."
$dest = 'C:\Program Files\Cadence'; $data = 'C:\ProgramData\Cadence'
$node = (Get-Command node -ErrorAction Stop).Source
New-Item -ItemType Directory -Force $dest, $data | Out-Null
Copy-Item -Recurse -Force "$root\src", "$root\public", "$root\package.json", "$root\LICENSE" $dest
$action = New-ScheduledTaskAction -Execute $node -Argument "--disable-warning=ExperimentalWarning `"$dest\src\index.js`"" -WorkingDirectory $dest
$trigger = New-ScheduledTaskTrigger -AtStartup
$settings = New-ScheduledTaskSettingsSet -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero) -StartWhenAvailable
[Environment]::SetEnvironmentVariable('CADENCE_DATA', $data, 'Machine')
[Environment]::SetEnvironmentVariable('CADENCE_PORT', '8443', 'Machine')
Register-ScheduledTask -TaskName 'Cadence' -Action $action -Trigger $trigger -Settings $settings -User 'SYSTEM' -RunLevel Highest -Force | Out-Null
Start-ScheduledTask -TaskName 'Cadence'
Write-Host "Cadence démarré. Ouvrez l'application : la première personne choisit son code à 6 chiffres et devient l'administrateur."
Write-Host "Windows : pas de commande openssl par défaut — installez-la (Git for Windows l'inclut) ou déposez key.pem / cert.pem dans $data\tls."
