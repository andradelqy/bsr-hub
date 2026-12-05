param(
  [Parameter(Mandatory=$true)][string]$InstallerPath,
  [switch]$RequireSignature
)

$ErrorActionPreference = 'Stop'
$installer = (Resolve-Path -LiteralPath $InstallerPath).Path
$signature = Get-AuthenticodeSignature -LiteralPath $installer
if ($RequireSignature -and $signature.Status -ne 'Valid') {
  throw "Instalador sem assinatura Authenticode válida: $($signature.Status)"
}

$root = Join-Path $env:TEMP ("BSR-Installer-Smoke-" + [guid]::NewGuid().ToString('N'))
$installDir = Join-Path $root 'app'
New-Item -ItemType Directory -Path $root -Force | Out-Null

try {
  $process = Start-Process -FilePath $installer -ArgumentList @('/S', ("/D=" + $installDir)) -Wait -PassThru
  if ($process.ExitCode -ne 0) { throw "Instalador terminou com código $($process.ExitCode)" }

  $appExe = Join-Path $installDir 'BSR Racing Hub.exe'
  $resources = Join-Path $installDir 'resources'
  $asar = Join-Path $resources 'app.asar'
  $bridge = Join-Path $resources 'app.asar.unpacked\launcher\native\bsr-actools-bridge\dist\bsr-actools-bridge.exe'
  $favicon = Join-Path $resources 'bsr-assets\favicon.png'
  foreach ($required in @($appExe,$asar,$bridge,$favicon)) {
    if (-not (Test-Path -LiteralPath $required -PathType Leaf)) { throw "Arquivo obrigatório ausente após instalação: $required" }
  }

  $version = (Get-Item -LiteralPath $appExe).VersionInfo.ProductVersion
  if (-not $version) { throw 'Versão do executável não foi gravada nos metadados do Windows.' }
  Write-Output "Instalação limpa OK: versão $version"
  Write-Output "Assinatura do instalador: $($signature.Status)"
  Write-Output "Pasta de teste: $installDir"
}
finally {
  $uninstaller = Join-Path $installDir 'Uninstall BSR Racing Hub.exe'
  if (Test-Path -LiteralPath $uninstaller) {
    Start-Process -FilePath $uninstaller -ArgumentList '/S' -Wait -ErrorAction SilentlyContinue
  }
  Remove-Item -LiteralPath $root -Recurse -Force -ErrorAction SilentlyContinue
}
