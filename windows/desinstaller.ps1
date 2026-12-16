# Désinstalle Cadence (programme et raccourcis). Les données (appareils, scènes, journal) sont gardées sauf demande contraire.
Add-Type -AssemblyName System.Windows.Forms
$dest = Join-Path $env:LOCALAPPDATA 'Programs\Cadence'
$data = Join-Path $env:LOCALAPPDATA 'Cadence'
if ([System.Windows.Forms.MessageBox]::Show('Désinstaller Cadence ?', 'Cadence', 'YesNo', 'Question') -ne 'Yes') { exit 0 }
$node = Join-Path $dest 'node\node.exe'
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.ExecutablePath -eq $node } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
Start-Sleep -Milliseconds 500
Remove-Item -Force ([IO.Path]::Combine([Environment]::GetFolderPath('Desktop'), 'Cadence.lnk')) -ErrorAction SilentlyContinue
Remove-Item -Recurse -Force (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Cadence') -ErrorAction SilentlyContinue
$aussi = [System.Windows.Forms.MessageBox]::Show("Supprimer aussi les données (appareils, scènes, comptes, journal) ?`n$data`n`nCette suppression est définitive.", 'Cadence', 'YesNo', 'Warning')
if ($aussi -eq 'Yes') { Remove-Item -Recurse -Force $data -ErrorAction SilentlyContinue }
# le dossier du programme contient ce script : suppression différée
Start-Process cmd.exe -WindowStyle Hidden -ArgumentList '/c', "ping -n 3 127.0.0.1 >nul & rmdir /s /q `"$dest`""
