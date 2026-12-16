# Lance Cadence : démarre le serveur (Node.js fourni) sans fenêtre noire, puis ouvre l'interface dans une fenêtre.
# À la fermeture de la fenêtre, le serveur lancé par ce script s'arrête. « -Arreter » l'arrête à la main.
param([switch]$Arreter)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
$here = $PSScriptRoot
$node = Join-Path $here 'node\node.exe'
$data = Join-Path $env:LOCALAPPDATA 'Cadence\data'
$port = 8443
$url  = "http://127.0.0.1:$port"
function Vivant { try { (Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 "$url/api/health").StatusCode -eq 200 } catch { $false } }
function Erreur($m) { [void][System.Windows.Forms.MessageBox]::Show($m, 'Cadence', 'OK', 'Error'); exit 1 }

if ($Arreter) {
  Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.ExecutablePath -eq $node } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
  exit 0
}
if (-not (Test-Path $node)) { Erreur "Node.js est introuvable dans le dossier de Cadence ($node). Réinstallez Cadence." }

$mien = $null
if (-not (Vivant)) {
  New-Item -ItemType Directory -Force $data | Out-Null
  $env:CADENCE_DATA = $data; $env:CADENCE_PORT = "$port"; $env:CADENCE_HOST = '127.0.0.1'; $env:CADENCE_INSECURE = '1'
  $mien = Start-Process -FilePath $node -WindowStyle Hidden -PassThru -WorkingDirectory $data `
    -ArgumentList '--disable-warning=ExperimentalWarning', "`"$(Join-Path $here 'server\src\index.js')`"" `
    -RedirectStandardOutput (Join-Path $data 'cadence.log') -RedirectStandardError (Join-Path $data 'cadence-erreurs.log')
  $limite = (Get-Date).AddSeconds(30)
  while (-not (Vivant)) {
    if ($mien.HasExited -or (Get-Date) -gt $limite) { Erreur "Le serveur Cadence n'a pas démarré.`nJournal : $data\cadence-erreurs.log" }
    Start-Sleep -Milliseconds 300
  }
}

$navigateurs = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
                 "$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
                 "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe")
$nav = $navigateurs | Where-Object { Test-Path $_ } | Select-Object -First 1
if ($nav) {
  # profil dédié : la fenêtre est « à part », et ce script sait quand elle est fermée
  $profil = Join-Path $env:LOCALAPPDATA 'Cadence\fenetre'
  Start-Process -FilePath $nav -Wait -ArgumentList "--app=$url", "--user-data-dir=`"$profil`"", '--no-first-run', '--disable-background-mode', '--window-size=1280,860'
  if ($mien -and -not $mien.HasExited) { Stop-Process -Id $mien.Id -Force }
} else {
  Start-Process $url   # navigateur par défaut ; le serveur reste actif, « Arrêter Cadence » l'arrête
}
