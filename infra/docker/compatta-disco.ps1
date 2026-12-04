# Compatta il disco virtuale di Docker Desktop (docker_data.vhdx): il file si allarga
# ma non si restringe da solo. Immagini, volumi (database compreso) e container restano.
#
# Uso, da un PowerShell normale nella cartella del progetto:
#   powershell -ExecutionPolicy Bypass -File infra\docker\compatta-disco.ps1
#
# 1) se Docker e' aperto: toglie la cache di build e segna come liberi i blocchi vuoti (fstrim)
# 2) chiude Docker Desktop e WSL
# 3) compatta il disco con diskpart (Windows chiede il permesso di amministratore)
# 4) riapre Docker Desktop
param(
    [switch]$CompactOnly, # interno: la parte da amministratore
    [string]$Disk = (Join-Path $env:LOCALAPPDATA 'Docker\wsl\disk\docker_data.vhdx')
)
# 'Continue': docker e wsl scrivono su stderr anche quando va tutto bene
$ErrorActionPreference = 'Continue'

function Invoke-Compact([string]$Path) {
    $script = Join-Path $env:TEMP 'widgety-compact.txt'
    "select vdisk file=`"$Path`"`r`nattach vdisk readonly`r`ncompact vdisk`r`ndetach vdisk" | Set-Content -Encoding ascii $script
    diskpart /s $script | Out-Host
    $code = $LASTEXITCODE
    # se si e' fermato a meta', il disco non deve restare collegato
    "select vdisk file=`"$Path`"`r`ndetach vdisk noerr" | Set-Content -Encoding ascii $script
    diskpart /s $script | Out-Null
    Remove-Item $script
    return $code
}

if ($CompactOnly) {
    exit (Invoke-Compact $Disk)
}

if (-not (Test-Path $Disk)) { throw "Disco di Docker non trovato: $Disk" }
$sizeGb = { '{0:N1} GB' -f ((Get-Item $Disk).Length / 1GB) }
Write-Host "Disco di Docker: $(& $sizeGb)"

# 1) pulizia con Docker acceso (se non lo e', si salta)
docker info *> $null
if ($LASTEXITCODE -eq 0) {
    Write-Host '-> cache di build (non tocca immagini e volumi)'
    docker builder prune -f
    Write-Host '-> fstrim'
    wsl -d docker-desktop -u root -e fstrim -av
}

# 2) chiusura di Docker Desktop e di WSL
Write-Host '-> chiudo Docker Desktop'
docker desktop stop *> $null
Get-Process -Name 'Docker Desktop', 'com.docker.backend' -ErrorAction SilentlyContinue | Stop-Process -Force
wsl --shutdown
Start-Sleep -Seconds 3

# 3) compattazione (serve l'amministratore)
Write-Host '-> compatto il disco (Windows chiede il permesso)'
$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator)
if ($admin) {
    $code = Invoke-Compact $Disk
} else {
    $child = Start-Process powershell -Verb RunAs -Wait -PassThru -ArgumentList @(
        '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$PSCommandPath`"", '-CompactOnly', '-Disk', "`"$Disk`"")
    $code = $child.ExitCode
}
if ($code -ne 0) { Write-Warning "diskpart non e' riuscito (codice $code): il disco non e' stato compattato" }
else { Write-Host "Fatto. Disco di Docker ora: $(& $sizeGb)" }

# 4) riapre Docker Desktop (tramite explorer: cosi' non parte come amministratore)
Write-Host '-> riapro Docker Desktop'
Start-Process explorer.exe -ArgumentList "`"$(Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe')`""

