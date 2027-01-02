param([switch]$Startup)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$launcher = Join-Path $root 'Abrir Astra.vbs'
$icon = Join-Path $root 'assets/astra-icon.ico'
if (!(Test-Path -LiteralPath $launcher) -or !(Test-Path -LiteralPath $icon)) {
    throw 'O inicializador ou o icone da Astra está ausente.'
}
$folder = if ($Startup) { [Environment]::GetFolderPath('Startup') } else { [Environment]::GetFolderPath('DesktopDirectory') }
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut((Join-Path $folder 'Astra.lnk'))
$shortcut.TargetPath = Join-Path $env:WINDIR 'System32/wscript.exe'
$shortcut.Arguments = '"' + $launcher + '"'
if ($Startup) { $shortcut.Arguments += ' --background' }
$shortcut.WorkingDirectory = $root
$shortcut.IconLocation = $icon + ',0'
$shortcut.Description = 'Abrir a central pessoal Astra'
$shortcut.Save()
if ($Startup) { Write-Output 'A Astra iniciara em segundo plano ao entrar no Windows.' }
else { Write-Output 'Atalho Astra atualizado na area de trabalho.' }
