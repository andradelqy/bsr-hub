'use strict';

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const APP_ID = '1CJSJppMYYgI6hEPLag7diConyKxOirJ3UPFB7QP';
const API_URL = 'https://parseapi.back4app.com';
const MAX_SETUP_BYTES = 2 * 1024 * 1024;

function cleanText(value, max = 160) {
  return String(value || '').replace(/[\0\r\n]/g, ' ').trim().slice(0, max);
}

function cleanId(value, label) {
  const id = String(value || '').trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9_.-]{0,119}$/i.test(id)) throw new Error((label || 'Identificador') + ' inválido.');
  return id;
}

function cleanTrackId(value) {
  const id = String(value || '').trim().toLowerCase().replaceAll('\\', '/').replace(/^\/+|\/+$/g, '');
  if (!/^[a-z0-9][a-z0-9_.-]{0,119}(?:\/[a-z0-9][a-z0-9_.-]{0,119})?$/i.test(id)) {
    throw new Error('Identificador de pista inválido.');
  }
  return id;
}

function isInside(root, candidate) {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function validateSetupBuffer(value) {
  const buffer = Buffer.isBuffer(value) ? value : Buffer.from(value || []);
  if (!buffer.length || buffer.length > MAX_SETUP_BYTES) throw new Error('O setup está vazio ou excede o limite de 2 MB.');
  const text = buffer.toString('utf8');
  if (text.includes('\0') || text.includes('\uFFFD')) throw new Error('O arquivo não é um INI de texto UTF-8 válido.');
  const sections = [...text.matchAll(/^\s*\[([a-z0-9_. -]{1,80})\]\s*$/gim)];
  const assignments = text.split(/\r?\n/).filter(line => /^\s*[a-z0-9_.-]+\s*=/i.test(line)).length;
  if (!sections.length || assignments < 3) throw new Error('O arquivo não apresenta uma estrutura de setup do Assetto Corsa.');
  return { buffer, text, sectionCount:sections.length, assignmentCount:assignments };
}

async function readSetupResponseBytes(response) {
  const contentLength = Number(response.headers?.get?.('content-length') || 0);
  if (contentLength > MAX_SETUP_BYTES) throw new Error('O download excede o limite de 2 MB.');
  if (response.body?.getReader) {
    const reader = response.body.getReader();
    const chunks = [];
    let length = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_SETUP_BYTES) {
        await reader.cancel().catch(() => {});
        throw new Error('O download excede o limite de 2 MB.');
      }
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks, length);
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > MAX_SETUP_BYTES) throw new Error('O download excede o limite de 2 MB.');
  return buffer;
}

function setupFileBaseName(value) {
  const result = String(value || 'BSR Setup')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ')
    .replace(/^[. ]+/g, '').replace(/\s+/g, ' ').replace(/[. ]+$/g, '').trim().slice(0, 80);
  return result || 'BSR Setup';
}

function cleanSessionToken(value) {
  const token = String(value || '').trim();
  if (!/^[a-z0-9:_-]{10,255}$/i.test(token)) throw new Error('Entre com a Steam para compartilhar ou baixar setups.');
  return token;
}

class BSRSetupSharing {
  constructor({ app, net, ipcMain, getGamePath, getMainWindow, clientKey }) {
    this.app = app;
    this.net = net;
    this.ipcMain = ipcMain;
    this.getGamePath = getGamePath;
    this.getMainWindow = getMainWindow;
    this.clientKey = String(clientKey || '').trim();
    this.localSetups = new Map();
    this.fetchImpl = typeof net?.fetch === 'function' ? net.fetch.bind(net) : globalThis.fetch;
  }

  setupRootCandidates() {
    const candidates = [];
    const documents = this.app.getPath('documents');
    if (documents) candidates.push(path.join(documents, 'Assetto Corsa', 'setups'));
    candidates.push(path.join(os.homedir(), 'Documents', 'Assetto Corsa', 'setups'));
    if (process.env.OneDrive) candidates.push(path.join(process.env.OneDrive, 'Documents', 'Assetto Corsa', 'setups'));
    const gamePath = this.getGamePath?.();
    if (gamePath) candidates.push(path.join(gamePath, 'setups'));
    return [...new Set(candidates.map(item => path.resolve(item)))];
  }

  async resolveSetupRoot(create = false) {
    const candidates = this.setupRootCandidates();
    for (const candidate of candidates) {
      try {
        const stat = await fsp.lstat(candidate);
        if (stat.isDirectory() && !stat.isSymbolicLink()) return candidate;
      } catch (_) {}
    }
    const fallback = candidates[0];
    if (!fallback) throw new Error('Não foi possível localizar a pasta de Documentos do Windows.');
    if (create) {
      await fsp.mkdir(fallback, { recursive:true });
      return fallback;
    }
    return fallback;
  }

  async ensureSafeDirectory(root, segments) {
    const base = path.resolve(root);
    let current = base;
    const rootStat = await fsp.lstat(base);
    if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) throw new Error('A pasta de setups não é um diretório seguro.');
    for (const segment of segments) {
      if (!/^[a-z0-9][a-z0-9_.-]{0,119}$/i.test(segment)) throw new Error('O destino do setup contém um segmento inválido.');
      current = path.resolve(current, segment);
      if (!isInside(base, current)) throw new Error('O destino do setup está fora da pasta autorizada.');
      await fsp.mkdir(current).catch(error => { if (error.code !== 'EEXIST') throw error; });
      const stat = await fsp.lstat(current);
      if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('A pasta de destino contém um link simbólico ou não é segura.');
    }
    return current;
  }

  async getInventory() {
    const gamePath = this.getGamePath?.() || '';
    const cars = [];
    const tracks = [];
    if (!gamePath || !path.isAbsolute(gamePath)) return { available:false, cars, tracks };
    const carsRoot = path.join(gamePath, 'content', 'cars');
    const tracksRoot = path.join(gamePath, 'content', 'tracks');
    try {
      for (const entry of await fsp.readdir(carsRoot, { withFileTypes:true })) {
        if (!entry.isDirectory() || !/^[a-z0-9][a-z0-9_.-]{0,119}$/i.test(entry.name)) continue;
        let name = entry.name.replace(/[_-]+/g, ' ');
        try {
          const metadata = JSON.parse((await fsp.readFile(path.join(carsRoot, entry.name, 'ui', 'ui_car.json'), 'utf8')).replace(/^\uFEFF/, ''));
          name = cleanText(metadata.name || metadata.carName || name, 120);
        } catch (_) {}
        cars.push({ id:entry.name, name });
      }
      for (const entry of await fsp.readdir(tracksRoot, { withFileTypes:true })) {
        if (!entry.isDirectory() || !/^[a-z0-9][a-z0-9_.-]{0,119}$/i.test(entry.name)) continue;
        let name = entry.name.replace(/[_-]+/g, ' ');
        try {
          const metadata = JSON.parse((await fsp.readFile(path.join(tracksRoot, entry.name, 'ui', 'ui_track.json'), 'utf8')).replace(/^\uFEFF/, ''));
          name = cleanText(metadata.name || metadata.trackName || name, 120);
        } catch (_) {}
        tracks.push({ id:entry.name, name });
        const layoutRoot = path.join(tracksRoot, entry.name);
        for (const layout of await fsp.readdir(layoutRoot, { withFileTypes:true }).catch(() => [])) {
          if (!layout.isDirectory() || !/^[a-z0-9][a-z0-9_.-]{0,119}$/i.test(layout.name)) continue;
          const hasLayoutMetadata = await fsp.stat(path.join(layoutRoot, layout.name, 'ui', 'ui_track.json')).then(() => true, () => false);
          if (hasLayoutMetadata) tracks.push({ id:entry.name + '/' + layout.name, name:name + ' · ' + layout.name.replace(/[_-]+/g, ' ') });
        }
      }
    } catch (_) {
      return { available:false, cars, tracks };
    }
    cars.sort((a,b) => a.name.localeCompare(b.name, 'pt-BR'));
    tracks.sort((a,b) => a.name.localeCompare(b.name, 'pt-BR'));
    return { available:true, cars, tracks };
  }

  async scanLocalSetups() {
    const root = await this.resolveSetupRoot(false);
    const inventory = await this.getInventory();
    const setups = [];
    this.localSetups.clear();
    let scanned = 0;
    const scanTrackDirectory = async (carDir, carId, trackDir, trackId) => {
      const trackStat = await fsp.lstat(trackDir).catch(() => null);
      if (!trackStat?.isDirectory() || trackStat.isSymbolicLink()) return;
      for (const file of await fsp.readdir(trackDir, { withFileTypes:true }).catch(() => [])) {
        if (++scanned > 5000) return;
        if (!file.isFile() || !/\.ini$/i.test(file.name)) continue;
        const fullPath = path.join(trackDir, file.name);
        try {
          const stat = await fsp.lstat(fullPath);
          if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_SETUP_BYTES) continue;
          const buffer = await fsp.readFile(fullPath);
          const valid = validateSetupBuffer(buffer);
          const id = crypto.randomUUID();
          const record = {
            id, path:fullPath, root, carId, trackId,
            fileName:file.name, sizeBytes:stat.size,
            modifiedAt:stat.mtime.toISOString(),
            sha256:crypto.createHash('sha256').update(valid.buffer).digest('hex')
          };
          this.localSetups.set(id, record);
          setups.push({
            id, fileName:file.name, name:path.basename(file.name, path.extname(file.name)),
            carId, trackId, sizeBytes:stat.size, modifiedAt:record.modifiedAt,
            sha256:record.sha256
          });
        } catch (_) {}
      }
    };
    try {
      const rootStat = await fsp.lstat(root);
      if (rootStat.isDirectory() && !rootStat.isSymbolicLink()) {
        for (const car of await fsp.readdir(root, { withFileTypes:true })) {
          if (!car.isDirectory() || !/^[a-z0-9][a-z0-9_.-]{0,119}$/i.test(car.name)) continue;
          const carDir = path.join(root, car.name);
          const carStat = await fsp.lstat(carDir);
          if (carStat.isSymbolicLink()) continue;
          for (const track of await fsp.readdir(carDir, { withFileTypes:true })) {
            if (!track.isDirectory() || !/^[a-z0-9][a-z0-9_.-]{0,119}$/i.test(track.name)) continue;
            const trackDir = path.join(carDir, track.name);
            await scanTrackDirectory(carDir, car.name, trackDir, track.name);
            for (const layout of await fsp.readdir(trackDir, { withFileTypes:true }).catch(() => [])) {
              if (!layout.isDirectory() || !/^[a-z0-9][a-z0-9_.-]{0,119}$/i.test(layout.name)) continue;
              await scanTrackDirectory(carDir, car.name, path.join(trackDir, layout.name), track.name + '/' + layout.name);
            }
          }
          if (scanned > 5000) break;
        }
      }
    } catch (_) {}
    setups.sort((a,b) => a.name.localeCompare(b.name, 'pt-BR'));
    return { available:inventory.available, rootPath:root, count:setups.length, setups, cars:inventory.cars, tracks:inventory.tracks };
  }

  async requestParse(url, options) {
    if (typeof this.fetchImpl !== 'function') throw new Error('O serviço de rede do launcher não está disponível.');
    const response = await this.fetchImpl(url, options);
    const text = await response.text();
    let payload = {};
    if (text) {
      try { payload = JSON.parse(text); } catch (_) { payload = { error:text }; }
    }
    if (!response.ok) throw new Error(cleanText(payload.error || payload.message || ('Erro HTTP ' + response.status), 240));
    return payload;
  }

  async callCloud(functionName, params, sessionToken) {
    cleanSessionToken(sessionToken);
    return this.requestParse(API_URL + '/functions/' + encodeURIComponent(functionName), {
      method:'POST',
      headers:{
        'X-Parse-Application-Id':APP_ID,
        'X-Parse-Client-Key':this.clientKey,
        'X-Parse-Session-Token':sessionToken,
        'Content-Type':'application/json'
      },
      body:JSON.stringify(params || {})
    }).then(result => result.result);
  }

  sendProgress(sender, operation, phase, message) {
    try { sender.send('setups:progress', { operation, phase, message:cleanText(message, 180) }); } catch (_) {}
  }

  async publishSetup(raw, sender, sessionToken) {
    cleanSessionToken(sessionToken);
    const setupId = String(raw?.setupId || '').trim();
    const local = this.localSetups.get(setupId);
    if (!local) throw new Error('A lista local mudou. Atualize os setups e selecione o arquivo novamente.');
    const carId = cleanId(raw.carId, 'Carro');
    const trackId = cleanTrackId(raw.trackId);
    const title = cleanText(raw.title || path.basename(local.fileName, '.ini'), 100);
    const description = cleanText(raw.description, 1200);
    const inventory = await this.getInventory();
    const carItem = inventory.cars.find(item => item.id === carId);
    const trackItem = inventory.tracks.find(item => item.id === trackId);
    if (!carItem) throw new Error('Selecione um carro instalado no Assetto Corsa.');
    if (!trackItem) throw new Error('Selecione uma pista instalada no Assetto Corsa.');
    if (!title) throw new Error('Informe o nome do setup.');
    const fileStat = await fsp.lstat(local.path);
    if (!fileStat.isFile() || fileStat.isSymbolicLink() || !isInside(local.root, local.path)) throw new Error('O arquivo selecionado não é seguro.');
    const buffer = await fsp.readFile(local.path);
    const validated = validateSetupBuffer(buffer);
    const sha256 = crypto.createHash('sha256').update(validated.buffer).digest('hex');
    if (sha256 !== local.sha256) throw new Error('O arquivo foi alterado desde a leitura. Atualize a lista local.');
    this.sendProgress(sender, 'publish', 'checking', 'Verificando se o setup já foi publicado.');
    const duplicate = await this.callCloud('findSharedSetupDuplicate', { carId, trackId, sha256 }, sessionToken);
    if (duplicate?.duplicate) return { duplicate:true, setup:duplicate.setup };
    this.sendProgress(sender, 'publish', 'uploading', 'Enviando arquivo com segurança.');
    const fileName = 'bsr-setup-' + sha256.slice(0, 24) + '.ini';
    const uploaded = await this.requestParse(API_URL + '/files/' + encodeURIComponent(fileName), {
      method:'POST',
      headers:{
        'X-Parse-Application-Id':APP_ID,
        'X-Parse-Client-Key':this.clientKey,
        'X-Parse-Session-Token':sessionToken,
        'Content-Type':'application/octet-stream'
      },
      body:buffer
    });
    const fileUrl = new URL(String(uploaded.url || ''));
    if (fileUrl.protocol !== 'https:' || fileUrl.hostname.toLowerCase() !== 'parsefiles.back4app.com') {
      throw new Error('O armazenamento retornou um endereço de arquivo inválido.');
    }
    this.sendProgress(sender, 'publish', 'registering', 'Registrando o setup na biblioteca da comunidade.');
    const result = await this.callCloud('registerSharedSetup', {
      title, description, carId, trackId, carName:carItem.name, trackName:trackItem.name,
      fileName:cleanText(uploaded.name || fileName, 180),
      fileUrl:fileUrl.href, sha256, sizeBytes:buffer.length
    }, sessionToken);
    return { duplicate:Boolean(result?.duplicate), setup:result };
  }

  async installSharedSetup(raw, sender, sessionToken) {
    cleanSessionToken(sessionToken);
    const setup = raw || {};
    const objectId = cleanId(setup.objectId, 'Setup');
    const carId = cleanId(setup.carId, 'Carro');
    const trackId = cleanTrackId(setup.trackId);
    const expectedHash = String(setup.sha256 || '').trim().toLowerCase();
    const inventory = await this.getInventory();
    if (!inventory.available || !inventory.cars.some(item => item.id === carId)) throw new Error('O carro deste setup não está instalado neste Assetto Corsa.');
    if (!inventory.tracks.some(item => item.id === trackId)) throw new Error('A pista deste setup não está instalada neste Assetto Corsa.');
    const sizeBytes = Number(setup.sizeBytes);
    if (!/^[a-f0-9]{64}$/.test(expectedHash) || !Number.isSafeInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > MAX_SETUP_BYTES) {
      throw new Error('Os metadados do setup são inválidos.');
    }
    const fileUrl = new URL(String(setup.fileUrl || ''));
    if (fileUrl.protocol !== 'https:' || fileUrl.hostname.toLowerCase() !== 'parsefiles.back4app.com') {
      throw new Error('O endereço de download do setup não é confiável.');
    }
    this.sendProgress(sender, 'install', 'downloading', 'Baixando setup compartilhado.');
    if (typeof this.fetchImpl !== 'function') throw new Error('O serviço de rede do launcher não está disponível.');
    const response = await this.fetchImpl(fileUrl.href, { method:'GET', redirect:'error' });
    if (!response.ok) throw new Error('Não foi possível baixar o setup compartilhado (HTTP ' + response.status + ').');
    const bytes = await readSetupResponseBytes(response);
    if (bytes.length !== sizeBytes) throw new Error('O tamanho do arquivo baixado não corresponde ao publicado.');
    if (crypto.createHash('sha256').update(bytes).digest('hex') !== expectedHash) throw new Error('A verificação SHA-256 do setup falhou.');
    validateSetupBuffer(bytes);
    const root = await this.resolveSetupRoot(true);
    const trackSegments = trackId.split('/');
    const destinationDir = await this.ensureSafeDirectory(root, [carId, ...trackSegments]);
    for (const entry of await fsp.readdir(destinationDir, { withFileTypes:true })) {
      if (!entry.isFile() || !/\.ini$/i.test(entry.name)) continue;
      const currentPath = path.join(destinationDir, entry.name);
      const currentStat = await fsp.lstat(currentPath).catch(() => null);
      if (!currentStat?.isFile() || currentStat.isSymbolicLink() || currentStat.size > MAX_SETUP_BYTES) continue;
      const currentHash = crypto.createHash('sha256').update(await fsp.readFile(currentPath)).digest('hex');
      if (currentHash === expectedHash) {
        return { installed:true, alreadyInstalled:true, name:entry.name, path:currentPath, objectId };
      }
    }
    this.sendProgress(sender, 'install', 'validating', 'Arquivo validado. Preparando uma cópia sem sobrescrever setups existentes.');
    const baseName = setupFileBaseName(setup.title || setup.name || 'BSR Setup');
    let destination = '';
    for (let suffix = 1; suffix <= 99; suffix += 1) {
      const name = baseName + (suffix === 1 ? '' : ' (' + suffix + ')') + '.ini';
      const candidate = path.resolve(destinationDir, name);
      if (!isInside(root, candidate)) throw new Error('O nome do setup gerou um destino inválido.');
      if (!(await fsp.stat(candidate).then(() => true, () => false))) { destination = candidate; break; }
    }
    if (!destination) throw new Error('Já existem muitos arquivos com este nome nesta pasta.');
    const temporary = path.join(destinationDir, '.bsr-setup-' + crypto.randomUUID() + '.tmp');
    try {
      await fsp.writeFile(temporary, bytes, { flag:'wx' });
      await fsp.copyFile(temporary, destination, fs.constants.COPYFILE_EXCL);
    } finally {
      await fsp.unlink(temporary).catch(() => {});
    }
    this.sendProgress(sender, 'install', 'complete', 'Setup instalado sem alterar os arquivos existentes.');
    await this.callCloud('recordSharedSetupDownload', { objectId }, sessionToken).catch(error => {
      console.warn('[BSR Setups] Não foi possível registrar o download:', error.message);
    });
    return { installed:true, alreadyInstalled:false, name:path.basename(destination), path:destination, objectId };
  }
}

function registerSetupSharing({ app, net, ipcMain, getGamePath, getMainWindow, clientKey }) {
  const manager = new BSRSetupSharing({ app, net, ipcMain, getGamePath, getMainWindow, clientKey });
  const trusted = event => {
    const window = getMainWindow();
    if (!window || event.sender !== window.webContents) throw new Error('Origem não autorizada.');
    return window;
  };
  ipcMain.handle('setups:scan-local', event => { trusted(event); return manager.scanLocalSetups(); });
  ipcMain.handle('setups:publish', (event, payload, sessionToken) => {
    trusted(event);
    return manager.publishSetup(payload, event.sender, sessionToken);
  });
  ipcMain.handle('setups:install', (event, setup, sessionToken) => {
    trusted(event);
    return manager.installSharedSetup(setup, event.sender, sessionToken);
  });
  return manager;
}

module.exports = {
  APP_ID, API_URL, MAX_SETUP_BYTES, BSRSetupSharing, registerSetupSharing,
  validateSetupBuffer, cleanTrackId, setupFileBaseName, isInside
};
