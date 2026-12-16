# Installe Cadence pour l'utilisateur courant (sans droits administrateur) et crée les raccourcis.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
$source = Join-Path $PSScriptRoot 'app'
$dest   = Join-Path $env:LOCALAPPDATA 'Programs\Cadence'
try {
  if (-not (Test-Path (Join-Path $source 'node\node.exe'))) { throw "Le dossier « app » est incomplet : extrayez tout le contenu du fichier zip avant d'installer." }
  # arrête une version déjà en marche
  $ancien = Join-Path $dest 'node\node.exe'
  Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.ExecutablePath -eq $ancien } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
  Start-Sleep -Milliseconds 500
  if (Test-Path $dest) { Remove-Item -Recurse -Force $dest }
  New-Item -ItemType Directory -Force $dest | Out-Null
  Copy-Item -Recurse -Force "$source\*" $dest
  Copy-Item -Force (Join-Path $PSScriptRoot 'desinstaller.ps1') $dest
  Get-ChildItem -Recurse -File $dest | Unblock-File   # retire la marque « téléchargé depuis internet »

  $sh = New-Object -ComObject WScript.Shell
  function Raccourci($chemin, $nom, $args2, $desc) {
    $l = $sh.CreateShortcut($chemin)
    $l.TargetPath = Join-Path $env:WINDIR 'System32\wscript.exe'
    $l.Arguments = "`"$dest\Cadence.vbs`"$args2"
    $l.WorkingDirectory = $dest; $l.IconLocation = "$dest\Cadence.ico"; $l.Description = $desc
    $l.Save()
  }
  $menu = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Cadence'
  New-Item -ItemType Directory -Force $menu | Out-Null
  Raccourci (Join-Path $menu 'Cadence.lnk') 'Cadence' '' 'Régie d''exposition'
  Raccourci (Join-Path $menu 'Arrêter Cadence.lnk') 'Arrêter' ' -Arreter' 'Arrête le serveur Cadence'
  $u = $sh.CreateShortcut((Join-Path $menu 'Désinstaller Cadence.lnk'))
  $u.TargetPath = 'powershell.exe'; $u.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$dest\desinstaller.ps1`""; $u.IconLocation = "$dest\Cadence.ico"; $u.Save()
  Raccourci ([IO.Path]::Combine([Environment]::GetFolderPath('Desktop'), 'Cadence.lnk')) 'Cadence' '' 'Régie d''exposition'

  [void][System.Windows.Forms.MessageBox]::Show("Cadence est installé.`n`nUn raccourci « Cadence » a été placé sur le Bureau.`nAu premier lancement, choisissez votre code à 6 chiffres : vous serez l'administrateur.", 'Cadence', 'OK', 'Information')
  Start-Process (Join-Path $env:WINDIR 'System32\wscript.exe') -ArgumentList "`"$dest\Cadence.vbs`""
} catch {
  [void][System.Windows.Forms.MessageBox]::Show("L'installation a échoué :`n$($_.Exception.Message)", 'Cadence', 'OK', 'Error'); exit 1
}
