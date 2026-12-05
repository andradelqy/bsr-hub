'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const packageJson = JSON.parse(read('package.json'));
const main = read('launcher/main.js');
const contentManager = read('launcher/content-manager.js');
const setupSharing = read('launcher/setup-sharing.js');
const preload = read('launcher/preload.js');
const updater = read('launcher/telemetry/uploader.js');
const privacy = read('site/privacidade.html');
const releaseWorkflow = read('.github/workflows/release.yml');
const releaseConfig = read('electron-builder.release.yml');

assert.equal(packageJson.version, '1.6.30');
assert.equal(packageJson.dependencies['electron-updater'], '6.8.11');
assert.equal(packageJson.build.publish[0].provider, 'github');
assert.equal(packageJson.build.publish[0].owner, 'andradelqy');
assert.equal(packageJson.build.publish[0].repo, 'bsr-hub');
assert.ok(packageJson.build.files.includes('launcher/notification-center.js'), 'notification center must be packaged with the Electron main process');

assert.match(main, /Continuar sem telemetria/);
assert.match(main, /async function manageTelemetryConsent\(\)/);
assert.match(main, /await contentManager\.disableTelemetry\(\)/);
assert.match(main, /setupAutoUpdater\(\)/);
assert.match(main, /Abrir logs locais/);
assert.match(main, /appendLocalDiagnostic/);
const diagnosticBlock = main.match(/function redactDiagnosticText\(value\) \{[\s\S]*?\n\}/);
assert.ok(diagnosticBlock, 'local diagnostic redaction helper must exist');
const redactDiagnostic = vm.runInNewContext('(' + diagnosticBlock[0] + ')');
const safeDiagnostic = redactDiagnostic('X-Parse-Client-Key":"hidden-client" sessionToken=r:12345678901234567890 password=hidden-password');
assert.doesNotMatch(safeDiagnostic, /hidden-client|12345678901234567890|hidden-password/);
assert.match(safeDiagnostic, /\[redacted\]/);
assert.match(main, /autoUpdater\.autoDownload = true/);
assert.match(main, /autoUpdater\.autoInstallOnAppQuit = true/);
assert.match(preload, /updater:\s*Object\.freeze/);
assert.match(main, /registerSetupSharing/);
assert.match(preload, /setups:\s*Object\.freeze/);
assert.match(setupSharing, /validateSetupBuffer/);
assert.match(setupSharing, /COPYFILE_EXCL/);
assert.match(setupSharing, /sha256/);
assert.match(contentManager, /async disableTelemetry\(\)/);
assert.match(contentManager, /if \(this\.telemetryConsent\) await this\.ensureTelemetryReady\(\)/);
assert.doesNotMatch(contentManager, /O consentimento obrigatório do BSR Race Telemetry ainda não foi concedido/);
assert.match(updater, /this\.notBeforeMs/);
assert.match(updater, /stat\.mtimeMs < this\.notBeforeMs/);

assert.match(privacy, /Telemetria é opcional/);
assert.match(privacy, /identificação jurídica completa/);
assert.match(privacy, /prazos máximos de retenção/);
assert.match(releaseConfig, /forceCodeSigning:\s*true/);
assert.match(releaseWorkflow, /Get-AuthenticodeSignature/);
assert.match(releaseWorkflow, /latest\.yml/);
assert.match(releaseWorkflow, /gh release create/);
assert.match(releaseWorkflow, /-RequireSignature/);

console.log('Release readiness checks passed: opt-in telemetry, consent withdrawal, update channel, privacy disclosure and signed-release gate.');
