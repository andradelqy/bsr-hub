'use strict';

const { execFileSync } = require('node:child_process');

function fail(message) {
  console.error('[BSR Release] ' + message);
  process.exit(1);
}

const cscLink = String(process.env.CSC_LINK || process.env.WIN_CSC_LINK || '').trim();
const cscName = String(process.env.CSC_NAME || '').trim();

if (!cscLink && !cscName) {
  fail('Assinatura Authenticode obrigatória para release. Configure CSC_LINK (PFX/base64) ou CSC_NAME (certificado instalado).');
}

if (cscName) {
  const script = [
    "$names = @('Cert:\\CurrentUser\\My','Cert:\\LocalMachine\\My')",
    "$certs = foreach ($store in $names) { Get-ChildItem $store -ErrorAction SilentlyContinue }",
    "$match = $certs | Where-Object { $_.HasPrivateKey -and $_.Subject -like ('*' + $env:CSC_NAME + '*') -and $_.NotBefore -le (Get-Date) -and $_.NotAfter -gt (Get-Date) -and (($_.EnhancedKeyUsageList | ForEach-Object {$_.ObjectId.Value}) -contains '1.3.6.1.5.5.7.3.3') }",
    "if (-not $match) { exit 2 }"
  ].join('; ');
  try {
    execFileSync('powershell.exe', ['-NoProfile','-NonInteractive','-Command',script], { stdio:'ignore', env:process.env });
  } catch {
    fail('CSC_NAME não corresponde a um certificado de Code Signing válido, vigente e com chave privada.');
  }
}

console.log('[BSR Release] Credencial de assinatura encontrada; o Electron Builder fará a assinatura Authenticode.');
