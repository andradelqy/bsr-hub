'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = fs.promises;
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const {
  BSRSetupSharing, validateSetupBuffer, cleanTrackId, setupFileBaseName, MAX_SETUP_BYTES
} = require('../launcher/setup-sharing');
const cloudMain = fs.readFileSync(path.join(__dirname, '..', 'cloud', 'main.js'), 'utf8');
for (const name of ['findSharedSetupDuplicate','registerSharedSetup','getSharedSetups','recordSharedSetupDownload']) {
  assert.ok(cloudMain.includes("Parse.Cloud.define('" + name + "'"));
}
assert.match(cloudMain, /readSharedSetupFileBytes/);
assert.match(cloudMain, /SharedSetup/);

function response(payload, status = 200) {
  return { ok:status >= 200 && status < 300, status, text:async () => JSON.stringify(payload) };
}

function binaryResponse(buffer) {
  return {
    ok:true, status:200,
    arrayBuffer:async () => buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength)
  };
}

async function main() {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'bsr-setup-sharing-'));
  try {
    const documents = path.join(root, 'Documents');
    const game = path.join(root, 'Assetto Corsa Game');
    const setupRoot = path.join(documents, 'Assetto Corsa', 'setups');
    const carRoot = path.join(game, 'content', 'cars', 'sample_car');
    const trackRoot = path.join(game, 'content', 'tracks', 'sample_track');
    const secondTrackRoot = path.join(game, 'content', 'tracks', 'sample_track2');
    await fsp.mkdir(path.join(carRoot, 'ui'), { recursive:true });
    await fsp.mkdir(path.join(trackRoot, 'ui'), { recursive:true });
    await fsp.mkdir(path.join(secondTrackRoot, 'ui'), { recursive:true });
    await fsp.mkdir(path.join(setupRoot, 'sample_car', 'sample_track'), { recursive:true });
    await fsp.writeFile(path.join(game, 'AssettoCorsa.exe'), '');
    await fsp.writeFile(path.join(carRoot, 'ui', 'ui_car.json'), JSON.stringify({ name:'Carro de Teste' }));
    await fsp.writeFile(path.join(trackRoot, 'ui', 'ui_track.json'), JSON.stringify({ name:'Pista de Teste' }));
    await fsp.writeFile(path.join(secondTrackRoot, 'ui', 'ui_track.json'), JSON.stringify({ name:'Segunda Pista' }));

    const validSetup = Buffer.from('[ARB]\nFRONT=3\nREAR=2\n\n[CAMBER]\nFRONT=-3.2\nREAR=-2.0\n\n[TYRES]\nPRESSURE_LF=26\n', 'utf8');
    const localFile = path.join(setupRoot, 'sample_car', 'sample_track', 'qualy.ini');
    await fsp.writeFile(localFile, validSetup);
    await fsp.writeFile(path.join(setupRoot, 'sample_car', 'sample_track', 'not-a-setup.ini'), 'not an ini setup');

    assert.equal(validateSetupBuffer(validSetup).sectionCount, 3);
    assert.throws(() => validateSetupBuffer(Buffer.from('plain text')), /estrutura de setup/i);
    assert.equal(cleanTrackId('track_a/layout_b'), 'track_a/layout_b');
    assert.throws(() => cleanTrackId('../outside'), /pista inválido/i);
    assert.equal(setupFileBaseName('../setup:unsafe?.ini'), 'setup unsafe .ini');

    let uploaded = false;
    let registered = false;
    let downloadBytes = validSetup;
    const fetchCalls = [];
    const net = {
      fetch:async (url, options = {}) => {
        fetchCalls.push({ url:String(url), method:options.method || 'GET', body:options.body });
        if (String(url).includes('/functions/findSharedSetupDuplicate')) return response({ result:{ duplicate:false } });
        if (String(url).includes('/files/')) {
          uploaded = true;
          assert.equal(Buffer.compare(Buffer.from(options.body), validSetup), 0);
          return response({ name:'bsr-setup-test.ini', url:'https://parsefiles.back4app.com/test/bsr-setup-test.ini' }, 201);
        }
        if (String(url).includes('/functions/registerSharedSetup')) {
          registered = true;
          const payload = JSON.parse(options.body);
          assert.equal(payload.carId, 'sample_car');
          assert.equal(payload.trackId, 'sample_track');
          assert.equal(payload.sizeBytes, validSetup.length);
          return response({ result:{ objectId:'setup123', ...payload, duplicate:false } });
        }
        if (String(url).includes('/functions/recordSharedSetupDownload')) return response({ result:{ downloadCount:1 } });
        if (options.method === 'GET') return binaryResponse(downloadBytes);
        throw new Error('Unexpected mocked request: ' + url);
      }
    };
    const manager = new BSRSetupSharing({
      app:{ getPath:key => key === 'documents' ? documents : root },
      net, ipcMain:{ handle(){} },
      getGamePath:() => game,
      getMainWindow:() => null,
      clientKey:'test-client-key'
    });

    const local = await manager.scanLocalSetups();
    assert.equal(local.available, true);
    assert.equal(local.cars[0].name, 'Carro de Teste');
    assert.equal(local.tracks[0].name, 'Pista de Teste');
    assert.equal(local.count, 1);
    assert.equal(local.setups[0].fileName, 'qualy.ini');

    const publishResult = await manager.publishSetup({
      setupId:local.setups[0].id,
      carId:'sample_car',
      trackId:'sample_track',
      title:'Setup de Qualificação',
      description:'Asfalto seco'
    }, { send(){} }, 'r:12345678901234567890');
    assert.equal(uploaded, true);
    assert.equal(registered, true);
    assert.equal(publishResult.duplicate, false);
    assert.equal(fetchCalls.filter(item => item.url.includes('/files/')).length, 1);

    const shared = {
      objectId:'setup123',
      title:'Setup de Qualificação',
      carId:'sample_car',
      trackId:'sample_track2',
      fileUrl:'https://parsefiles.back4app.com/test/bsr-setup-test.ini',
      sha256:crypto.createHash('sha256').update(validSetup).digest('hex'),
      sizeBytes:validSetup.length
    };
    const install = await manager.installSharedSetup(shared, { send(){} }, 'r:12345678901234567890');
    assert.equal(install.installed, true);
    assert.equal(install.alreadyInstalled, false);
    assert.equal(fs.readFileSync(install.path).compare(validSetup), 0);

    const duplicate = await manager.installSharedSetup(shared, { send(){} }, 'r:12345678901234567890');
    assert.equal(duplicate.alreadyInstalled, true);
    assert.equal(duplicate.path, install.path);

    const secondSetup = Buffer.from('[ARB]\nFRONT=4\nREAR=3\n\n[CAMBER]\nFRONT=-2.8\nREAR=-1.8\n', 'utf8');
    downloadBytes = secondSetup;
    const noOverwrite = await manager.installSharedSetup({
      ...shared,
      objectId:'setup124',
      sha256:crypto.createHash('sha256').update(secondSetup).digest('hex'),
      sizeBytes:secondSetup.length
    }, { send(){} }, 'r:12345678901234567890');
    assert.notEqual(noOverwrite.path, install.path);
    assert.match(noOverwrite.name, /\(2\)\.ini$/);
    assert.equal(fs.readFileSync(install.path).compare(validSetup), 0);

    await assert.rejects(() => manager.installSharedSetup({
      ...shared, fileUrl:'https://evil.example/setup.ini'
    }, { send(){} }, 'r:12345678901234567890'), /não é confiável/i);
    downloadBytes = validSetup;
    await assert.rejects(() => manager.installSharedSetup({
      ...shared, sha256:'0'.repeat(64)
    }, { send(){} }, 'r:12345678901234567890'), /SHA-256/i);
    downloadBytes = Buffer.alloc(MAX_SETUP_BYTES + 1);
    await assert.rejects(() => manager.installSharedSetup(shared, { send(){} }, 'r:12345678901234567890'), /limite de 2 MB/i);

    console.log('Setup sharing checks passed: discovery, inventory, INI validation, cloud endpoints, duplicate publication, SHA-256, download size limits and no-overwrite installation.');
  } finally {
    await fsp.rm(root, { recursive:true, force:true });
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
