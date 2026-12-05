const { app, BrowserWindow, Menu, Tray, Notification, shell, ipcMain, nativeTheme, protocol, net, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const crypto = require('crypto');
const { registerContentManager, APP_ID } = require('./content-manager');
const { registerSetupSharing } = require('./setup-sharing');
const { registerAcToolsBridge } = require('./actools-bridge');
const { BsrTelemetryUploader } = require('./telemetry/uploader');
const { NotificationCenter } = require('./notification-center');

let mainWindow;
let tray = null;
let activeSteamLogin = null;
let acToolsBridge = null;
let telemetryUploader = null;
let contentManager = null;
let setupSharing = null;
let autoUpdater = null;
let notificationCenter = null;
let isQuitting = false;

function getAppIconPath() {
  const candidates = app.isPackaged
    ? [path.join(process.resourcesPath, 'bsr-assets', 'favicon.png'), path.join(__dirname, '..', 'site', 'assets', 'foto', 'favicon.png')]
    : [path.join(__dirname, '..', 'site', 'assets', 'foto', 'favicon.png')];
  return candidates.find(candidate => fs.existsSync(candidate)) || candidates[0];
}
const launchedHidden = process.argv.includes('--hidden');

function redactDiagnosticText(value) {
  return String(value || '')
    .replace(/(session[-_ ]?token|client[-_ ]?key|rest[-_ ]?api[-_ ]?key|master[-_ ]?key|steam[-_ ]?api[-_ ]?key|password|senha)["']?\s*[:=]\s*["']?[^,\s"'&}]+["']?/gi, '$1=[redacted]')
    .replace(/\br:[a-z0-9:_-]{10,}\b/gi, 'r:[redacted]')
    .slice(0, 12000);
}

async function appendLocalDiagnostic(type, detail) {
  try {
    const logPath = path.join(app.getPath('userData'), 'logs', 'launcher.log');
    await fs.promises.mkdir(path.dirname(logPath), { recursive:true });
    const message = typeof detail === 'string' ? detail : (detail?.stack || detail?.message || JSON.stringify(detail || {}));
    const record = { timestamp:new Date().toISOString(), type:String(type || 'diagnostic').slice(0, 80), message:redactDiagnosticText(message) };
    await fs.promises.appendFile(logPath, JSON.stringify(record) + '\n', 'utf8');
  } catch (error) {
    console.error('[BSR Diagnostics] N?o foi poss?vel gravar o log local:', error?.message || error);
  }
}

process.on('unhandledRejection', reason => {
  void appendLocalDiagnostic('unhandled-rejection', reason);
});

process.on('uncaughtException', error => {
  void appendLocalDiagnostic('uncaught-exception', error).finally(() => app.quit());
});

function loadBack4AppClientKey() {
  const configPath = path.join(__dirname, '..', 'site', 'config.js');
  const source = fs.readFileSync(configPath, 'utf8');
  const match = source.match(/window\.CLIENT_KEY\s*=\s*['"]([^'"]+)['"]/);
  if (!match || !match[1] || /^YOUR_|^PREENCHER/i.test(match[1])) {
    throw new Error('A Client Key do Back4App não foi configurada em config.js. Gere/ative uma Client Key em App Settings > Security & Keys.');
  }
  return match[1];
}

function steamOpenIdUrl(returnUrl) {
  const realm = new URL(returnUrl).origin;
  const params = new URLSearchParams({
    'openid.ns': 'http://specs.openid.net/auth/2.0',
    'openid.mode': 'checkid_setup',
    'openid.return_to': returnUrl,
    'openid.realm': realm,
    'openid.identity': 'http://specs.openid.net/auth/2.0/identifier_select',
    'openid.claimed_id': 'http://specs.openid.net/auth/2.0/identifier_select'
  });
  return `https://steamcommunity.com/openid/login?${params}`;
}

function beginDesktopSteamLogin(state) {
  if (!/^[A-Za-z0-9_-]{40,128}$/.test(String(state || ''))) throw new Error('Desafio de autenticação inválido.');
  activeSteamLogin?.cancel();
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error, callbackUrl) => {
      if (settled) return;
      settled = true; clearTimeout(timer); if (server.listening) server.close(); activeSteamLogin = null;
      error ? reject(error) : resolve(callbackUrl);
    };
    const server = http.createServer((request, response) => {
      const callback = new URL(request.url, `http://127.0.0.1:${server.address().port}`);
      if (request.method !== 'GET' || callback.pathname !== '/steam/callback' || callback.searchParams.get('state') !== state) {
        response.writeHead(400, { 'Content-Type':'text/plain; charset=utf-8', 'Cache-Control':'no-store' });
        response.end('Retorno de autenticação inválido.');
        return;
      }
      response.writeHead(200, {
        'Content-Type':'text/html; charset=utf-8', 'Cache-Control':'no-store',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'"
      });
      response.end('<!doctype html><meta charset="utf-8"><title>BSR Hub</title><style>body{font:16px Segoe UI;background:#080c11;color:#eef5f0;display:grid;place-items:center;height:100vh;margin:0}main{text-align:center}b{color:#4bb957}</style><main><h1><b>BSR Hub</b></h1><p>Identidade recebida. Você já pode fechar esta janela.</p></main>');
      finish(null, callback.href);
    });
    const timer = setTimeout(() => finish(new Error('A autenticação Steam expirou. Tente novamente.')), 3 * 60 * 1000);
    activeSteamLogin = { cancel: () => finish(new Error('Uma nova autenticação foi iniciada.')) };
    server.on('error', error => finish(error));
    server.listen(0, '127.0.0.1', async () => {
      const returnUrl = `http://127.0.0.1:${server.address().port}/steam/callback?state=${encodeURIComponent(state)}`;
      try { await shell.openExternal(steamOpenIdUrl(returnUrl)); }
      catch (error) { finish(error); }
    });
  });
}

// Registra protocolo personalizado
protocol.registerSchemesAsPrivileged([
  { scheme: 'bsr', privileges: { standard: true, secure: true, supportFetchAPI: true } }
]);

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    frame: false, // Uso a janela sem a moldura padrao do Windows.
    transparent: false,
    backgroundColor: '#080808',
    titleBarStyle: 'hidden',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'), // Deixo aqui as funcoes que a interface pode chamar.
      nodeIntegration: false,
      contextIsolation: true,
      backgroundThrottling: false,
      webSecurity: true,
    },
    icon: getAppIconPath(),
    show: false,
  });

  mainWindow.loadFile(path.join(__dirname, '..', 'site', 'index.html'));

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    void appendLocalDiagnostic('renderer-process-gone', details);
    dialog.showMessageBox(mainWindow, {
      type:'warning',
      title:'Interface reiniciada',
      message:'A interface do BSR Hub foi encerrada inesperadamente. Feche e abra o aplicativo novamente se o problema persistir.',
      detail:'Os dados de diagnóstico foram guardados localmente em logs/launcher.log.',
      buttons:['OK']
    }).catch(() => {});
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file:')) event.preventDefault();
  });

  mainWindow.once('ready-to-show', () => {
    if (!launchedHidden) {
      mainWindow.show();
      mainWindow.focus();
    }
  });

  // Minimizar/fechar mantém o processo ativo na bandeja para receber avisos.
  mainWindow.on('minimize', event => {
    event.preventDefault();
    mainWindow.hide();
  });
  mainWindow.on('close', event => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  // Abre links externos no navegador
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'deny' };
  });

  // DevTools com Ctrl+Shift+I
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.control && input.shift && input.key === 'I') {
      mainWindow.webContents.toggleDevTools();
      event.preventDefault();
    }
  });

  // Menu personalizado
  const menuTemplate = [
    {
      label: 'BSR',
      submenu: [
        { label: 'Sobre', click: () => shell.openExternal('https://brasilsimracing.com/') },
        { label: 'Política de privacidade', click: () => shell.openExternal('https://brasilsimracing.com/privacidade.html') },
        { label: 'Privacidade e telemetria…', click: () => manageTelemetryConsent() },
        { label: 'Abrir logs locais', click: async () => {
          const logDirectory = path.join(app.getPath('userData'), 'logs');
          await fs.promises.mkdir(logDirectory, { recursive:true });
          await shell.openPath(logDirectory);
        } },
        { type: 'separator' },
        { label: 'Verificar atualizações', click: () => checkForUpdates(true) },
        { label: 'Central de notificações', click: () => openNotificationCenter() },
        { type: 'separator' },
        { role: 'quit', label: 'Sair' }
      ]
    },
    {
      label: 'Exibir',
      submenu: [
        { role: 'reload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' }
      ]
    },
    {
      label: 'Janela',
      submenu: [
        { role: 'minimize' },
        { role: 'close' }
      ]
    },
    {
      label: 'Ajuda',
      submenu: [
        { label: 'Site oficial', click: () => shell.openExternal('https://brasilsimracing.com/') },
        { label: 'Discord e suporte', click: () => shell.openExternal('https://discord.gg/v9B8RKAj4Y') },
        { label: 'Política de privacidade', click: () => shell.openExternal('https://brasilsimracing.com/privacidade.html') }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(menuTemplate));

  createTray();
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) createWindow();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function openNotificationCenter() {
  showMainWindow();
  const open = () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('notifications:open');
  };
  if (mainWindow.webContents.isLoading()) mainWindow.webContents.once('did-finish-load', open);
  else open();
}

function applyWindowsStartupPreference() {
  if (process.platform !== 'win32' || !app.isPackaged || typeof app.setLoginItemSettings !== 'function' || !notificationCenter) return;
  try {
    app.setLoginItemSettings({
      openAtLogin:notificationCenter.getPreferences().startWithWindows,
      path:app.getPath('exe'),
      args:['--hidden']
    });
  } catch (error) {
    void appendLocalDiagnostic('notifications-startup-setting', error);
  }
}

function syncTrayTooltip() {
  if (!tray || !notificationCenter) return;
  const unread = notificationCenter.getLocalNotifications().filter(item => !item.read).length;
  tray.setToolTip(unread ? `BSR Racing Hub · ${unread} aviso(s) local(is)` : 'BSR Racing Hub');
}

function createTray() {
  const trayIconCandidates = [
    getAppIconPath(),
    path.join(__dirname, '..', 'site', 'assets', 'foto', 'bsr.png')
  ];
  const trayIcon = trayIconCandidates.find(candidate => fs.existsSync(candidate));
  if (!trayIcon) throw new Error('Ícone da bandeja não encontrado nos recursos do BSR Hub.');
  tray = new Tray(trayIcon);
  const contextMenu = Menu.buildFromTemplate([
    { label: 'Mostrar BSR', click: () => showMainWindow() },
    { label: 'Notificações', click: () => openNotificationCenter() },
    { type:'separator' },
    { label: 'Sair', click: () => { isQuitting = true; app.quit(); } }
  ]);
  tray.setContextMenu(contextMenu);
  tray.setToolTip('BSR Racing Hub');
  syncTrayTooltip();
  tray.on('click', () => {
    if (mainWindow && mainWindow.isVisible()) mainWindow.hide();
    else showMainWindow();
  });
}

// Recebo os comandos de controle da janela enviados pelo preload.
ipcMain.on('window-control', (event, action) => {
  switch (action) {
    case 'minimize':
      mainWindow.minimize();
      break;
    case 'maximize':
      if (mainWindow.isMaximized()) {
        mainWindow.unmaximize();
      } else {
        mainWindow.maximize();
      }
      break;
    case 'close':
      mainWindow.hide();
      break;
  }
});

// A interface consulta o tema atual do Windows por aqui.
ipcMain.handle('get-theme', () => {
  return nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
});

ipcMain.handle('get-app-version', () => app.getVersion());

ipcMain.handle('notifications:get-local', event => {
  assertTrustedMainWindow(event);
  return notificationCenter ? notificationCenter.getLocalNotifications() : [];
});

ipcMain.handle('notifications:get-preferences', event => {
  assertTrustedMainWindow(event);
  return notificationCenter ? notificationCenter.getPreferences() : {};
});

ipcMain.handle('notifications:add-local', async (event, payload) => {
  assertTrustedMainWindow(event);
  if (!notificationCenter) return null;
  return notificationCenter.notifyLocal(payload || {});
});

ipcMain.handle('notifications:set-preferences', async (event, preferences) => {
  assertTrustedMainWindow(event);
  if (!notificationCenter) throw new Error('Central de notificações ainda não foi inicializada.');
  const saved = await notificationCenter.setPreferences(preferences);
  applyWindowsStartupPreference();
  return saved;
});

ipcMain.handle('notifications:sync-remote', async (event, items, accountKey) => {
  assertTrustedMainWindow(event);
  return notificationCenter ? notificationCenter.syncRemote(items, accountKey) : { baseline:true, delivered:[] };
});

ipcMain.handle('notifications:mark-local-read', async (event, ids) => {
  assertTrustedMainWindow(event);
  return notificationCenter ? notificationCenter.markLocalRead(ids) : [];
});

ipcMain.handle('start-steam-login', (event, state) => {
  if (!mainWindow || event.sender !== mainWindow.webContents) throw new Error('Origem de autenticação inválida.');
  return beginDesktopSteamLogin(state);
});

// Compatibilidade com notificações legadas enviadas pela interface.
ipcMain.on('notify', (event, title, body) => {
  if (!mainWindow || event.sender !== mainWindow.webContents) return;
  void notificationCenter?.notifyLocal({ id:`legacy:${crypto.randomUUID()}`, type:'races', title, body });
});

const TELEMETRY_CONSENT_VERSION = 2;

async function saveTelemetryConsent(enabled) {
  const consentPath = path.join(app.getPath('userData'), 'bsr-telemetry-consent.json');
  await fs.promises.mkdir(path.dirname(consentPath), { recursive:true });
  const payload = {
    enabled:Boolean(enabled),
    accepted:Boolean(enabled),
    policyVersion:TELEMETRY_CONSENT_VERSION,
    decision:enabled ? 'opt-in' : 'opt-out',
    updatedAt:new Date().toISOString()
  };
  const temporary = consentPath + '.tmp';
  await fs.promises.writeFile(temporary, JSON.stringify(payload, null, 2), 'utf8');
  await fs.promises.rename(temporary, consentPath);
}

async function ensureTelemetryConsent() {
  const consentPath = path.join(app.getPath('userData'), 'bsr-telemetry-consent.json');
  try {
    const saved = JSON.parse(await fs.promises.readFile(consentPath, 'utf8'));
    if (saved.policyVersion === TELEMETRY_CONSENT_VERSION && typeof saved.enabled === 'boolean') return saved.enabled;
  } catch (_) {}

  const result = await dialog.showMessageBox({
    type:'info',
    title:'Privacidade — BSR Race Telemetry',
    message:'Deseja ativar a coleta automática de telemetria e replays?',
    detail:[
      'Você pode utilizar o BSR Hub sem autorizar a telemetria.',
      '',
      'Ao ativar: o BSR instala sua app Python no Assetto Corsa, ativa o autosave de até quatro replays, preserva backups dos INIs e envia telemetria/replays por HTTPS associados à sessão Steam.',
      'Os dados incluem velocidade, aceleração, comandos, rotações, danos, sinais de incidentes e arquivos de replay. São utilizados para evidências e análise esportiva; os sinais locais não determinam culpa automaticamente.',
      '',
      'Você pode alterar sua escolha depois em BSR → Privacidade e telemetria. Consulte a Política de Privacidade no site oficial. Os links de arquivos armazenados no Back4App são não listados e podem ser acessados por quem os obtiver.',
      '',
      'A instalação da app Python pode solicitar autorização UAC se o Assetto Corsa estiver em uma pasta protegida.'
    ].join('\n'),
    buttons:['Ativar telemetria','Continuar sem telemetria','Sair do BSR Hub'],
    defaultId:0,
    cancelId:1,
    noLink:true
  });
  if (result.response === 2) return null;
  const enabled = result.response === 0;
  await saveTelemetryConsent(enabled);
  return enabled;
}

async function manageTelemetryConsent() {
  const result = await dialog.showMessageBox(mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined, {
    type:'info',
    title:'Privacidade e telemetria',
    message:'Alterar a preferência de telemetria do BSR Hub?',
    detail:'A alteração será aplicada após reiniciar o aplicativo. Desativar impede novas coletas e uploads automáticos; não remove automaticamente dados já enviados.',
    buttons:['Ativar e reiniciar','Desativar e reiniciar','Cancelar'],
    defaultId:0,
    cancelId:2,
    noLink:true
  });
  if (result.response === 2) return;
  const enabled = result.response === 0;
  await saveTelemetryConsent(enabled);
  if (!enabled) {
    telemetryUploader?.setSessionToken('');
    telemetryUploader?.close();
    telemetryUploader = null;
    if (contentManager) await contentManager.disableTelemetry().catch(error => {
      console.warn('[BSR Telemetry] Falha ao restaurar configurações do Assetto Corsa:', error.message);
    });
  }
  const confirmation = await dialog.showMessageBox(mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined, {
    type:'info',
    title:'Preferência salva',
    message:'A preferência foi salva. O BSR Hub será reiniciado para aplicar a alteração.',
    buttons:['Reiniciar agora'],
    defaultId:0,
    noLink:true
  });
  if (confirmation.response === 0) {
    app.relaunch();
    app.exit(0);
  }
}

function assertTrustedMainWindow(event) {
  if (!mainWindow || event.sender !== mainWindow.webContents) throw new Error('Origem não autorizada.');
}

function sendUpdaterStatus(status) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('updater:status', status);
}

async function checkForUpdates(showFeedback = false) {
  if (!app.isPackaged || !autoUpdater || process.platform !== 'win32') {
    if (showFeedback) await dialog.showMessageBox({ type:'info', title:'Atualizações do BSR Hub', message:'A verificação automática de atualizações está disponível na versão instalada do Windows.', buttons:['OK'] });
    return { supported:false };
  }
  try {
    return await autoUpdater.checkForUpdates();
  } catch (error) {
    sendUpdaterStatus({ type:'error', message:String(error?.message || error).slice(0, 240) });
    if (showFeedback) await dialog.showMessageBox(mainWindow, { type:'warning', title:'Não foi possível verificar atualizações', message:'O BSR Hub não conseguiu consultar o canal de releases. Verifique a conexão e tente novamente.', buttons:['OK'] }).catch(() => {});
    return { error:true };
  }
}

function setupAutoUpdater() {
  if (!app.isPackaged || process.platform !== 'win32') return;
  try {
    autoUpdater = require('electron-updater').autoUpdater;
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.allowDowngrade = false;
    autoUpdater.on('checking-for-update', () => sendUpdaterStatus({ type:'checking' }));
    autoUpdater.on('update-available', info => {
      const version = info?.version || '';
      sendUpdaterStatus({ type:'available', version });
      void notificationCenter?.notifyLocal({ id:`updater:available:${version || 'new'}`, type:'updates', title:'Atualização disponível', body:version ? `A versão ${version} está sendo baixada.` : 'Uma nova versão do BSR Hub está sendo baixada.' });
    });
    autoUpdater.on('update-not-available', info => sendUpdaterStatus({ type:'current', version:info?.version || app.getVersion() }));
    autoUpdater.on('download-progress', progress => sendUpdaterStatus({
      type:'progress', percent:Math.max(0, Math.min(100, Number(progress?.percent || 0))),
      bytesPerSecond:Number(progress?.bytesPerSecond || 0)
    }));
    autoUpdater.on('update-downloaded', info => {
      const version = info?.version || '';
      sendUpdaterStatus({ type:'downloaded', version });
      void notificationCenter?.notifyLocal({
        id:`updater:downloaded:${version || 'new'}`,
        type:'updates',
        title:'Atualização pronta para instalar',
        body:'O BSR Hub baixou a atualização. Use Sair no menu da bandeja para fechar o launcher e concluir a instalação.'
      });
    });
    autoUpdater.on('error', error => {
      console.error('[BSR Updater]', String(error?.message || error));
      sendUpdaterStatus({ type:'error', message:String(error?.message || error).slice(0, 240) });
    });
    setTimeout(() => checkForUpdates(false), 12000);
  } catch (error) {
    autoUpdater = null;
    console.error('[BSR Updater] Não foi possível inicializar o atualizador:', error);
  }
}

ipcMain.handle('updater:check', event => {
  assertTrustedMainWindow(event);
  return checkForUpdates(false);
});

async function showFatalStartupError(error) {
  const message = 'Não foi possível iniciar o BSR Racing Hub: ' + String((error && error.message) || error);
  await dialog.showMessageBox({ type:'error', title:'Falha ao iniciar o BSR Hub', message, buttons:['Sair'] }).catch(() => {});
  app.quit();
}

app.whenReady().then(async () => {
  app.setAppUserModelId('com.bsr.racing');
  notificationCenter = new NotificationCenter({
    app,
    Notification,
    getMainWindow:() => mainWindow,
    onChange:snapshot => {
      syncTrayTooltip();
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('notifications:changed', snapshot.local);
    },
    onOpen:() => openNotificationCenter()
  });
  await notificationCenter.initialize();
  applyWindowsStartupPreference();
  let telemetryEnabled = await ensureTelemetryConsent();
  if (telemetryEnabled === null) {
    app.quit();
    return;
  }

  protocol.handle('bsr', (request) => {
    const url = new URL(request.url);
    const relativePath = decodeURIComponent(url.pathname).replace(/^[/\\\\]+/, '');
    const siteRoot = path.resolve(__dirname, '..', 'site');
    const filePath = path.resolve(siteRoot, relativePath);
    const appRoot = siteRoot + path.sep;
    if (!filePath.startsWith(appRoot)) return new Response('Caminho inválido', { status:403 });
    if (!fs.existsSync(filePath)) {
      console.warn('[main] Arquivo não encontrado:', filePath);
      return new Response('Arquivo não encontrado', { status:404 });
    }
    return net.fetch('file://' + filePath);
  });

  acToolsBridge = registerAcToolsBridge({ app });
  const clientKey = loadBack4AppClientKey();
  let telemetryNotBefore = 0;
  try {
    const consent = JSON.parse(await fs.promises.readFile(path.join(app.getPath('userData'), 'bsr-telemetry-consent.json'), 'utf8'));
    telemetryNotBefore = Date.parse(consent.updatedAt || '') || 0;
  } catch (_) {}
  if (telemetryEnabled) {
    telemetryUploader = new BsrTelemetryUploader({
      appId:APP_ID,
      clientKey,
      documentsDir:app.getPath('documents'),
      userData:app.getPath('userData'),
      notBeforeMs:telemetryNotBefore,
      onStatus:status => {
        console.log('[BSR Telemetry]', status.type, status.kind || '', status.file || status.message || '');
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('telemetry:status', status);
      }
    });
    try {
      await telemetryUploader.initialize();
    } catch (error) {
      telemetryUploader?.close();
      telemetryUploader = null;
      telemetryEnabled = false;
      await saveTelemetryConsent(false);
      await dialog.showMessageBox({
        type:'warning',
        title:'Telemetria desativada',
        message:'Não foi possível iniciar a sincronização de telemetria. O BSR Hub continuará disponível sem coleta automática.',
        detail:String(error?.message || error).slice(0, 240),
        buttons:['Continuar']
      });
    }
  }
  ipcMain.handle('telemetry:set-session', (event, token) => {
    assertTrustedMainWindow(event);
    return telemetryUploader
      ? telemetryUploader.setSessionToken(typeof token === 'string' ? token : '')
      : false;
  });

  ipcMain.handle('telemetry:download-report-replay', async (event, manifest, originalName) => {
    assertTrustedMainWindow(event);
    if (!Array.isArray(manifest) || manifest.length < 1 || manifest.length > 1000) {
      throw new Error('Manifesto de replay inválido.');
    }
    const ordered = [...manifest].sort((a,b) => Number(a.index) - Number(b.index));
    let totalBytes = 0;
    for (let index = 0; index < ordered.length; index += 1) {
      const chunk = ordered[index];
      const url = new URL(String(chunk.url || ''));
      if (url.protocol !== 'https:' || url.hostname !== 'parsefiles.back4app.com') {
        throw new Error('O manifesto contém um endereço de evidência não autorizado.');
      }
      if (Number(chunk.index) !== index || !/^[a-f0-9]{64}$/i.test(String(chunk.sha256 || ''))) {
        throw new Error('O manifesto possui blocos fora de ordem ou hash inválido.');
      }
      const bytes = Number(chunk.bytes);
      if (!Number.isSafeInteger(bytes) || bytes < 1 || bytes > 8 * 1024 * 1024) throw new Error('Tamanho de bloco inválido.');
      totalBytes += bytes;
    }
    if (totalBytes > 2 * 1024 * 1024 * 1024) throw new Error('O replay excede o limite de 2 GB.');

    const safeBase = path.basename(String(originalName || 'BSR-Replay.acreplay'))
      .replace(/[<>:"/\\\\|?*\\x00-\\x1F]/g, '_').slice(0, 120);
    const replayName = safeBase.toLowerCase().endsWith('.acreplay') ? safeBase : safeBase + '.acreplay';
    const outputDir = path.join(app.getPath('downloads'), 'BSR Evidence');
    await fs.promises.mkdir(outputDir, { recursive:true });
    const outputPath = path.join(outputDir, Date.now() + '_' + replayName);
    const handle = await fs.promises.open(outputPath, 'wx');
    try {
      let position = 0;
      for (const chunk of ordered) {
        const response = await net.fetch(chunk.url);
        if (!response.ok) throw new Error('Falha ao descarregar um bloco do replay (HTTP ' + response.status + ').');
        const buffer = Buffer.from(await response.arrayBuffer());
        if (buffer.length !== Number(chunk.bytes)) throw new Error('O tamanho de um bloco não corresponde ao manifesto.');
        const digest = crypto.createHash('sha256').update(buffer).digest('hex');
        if (digest !== String(chunk.sha256).toLowerCase()) throw new Error('A verificação SHA-256 de um bloco falhou.');
        await handle.write(buffer, 0, buffer.length, position);
        position += buffer.length;
      }
      if (position !== totalBytes) throw new Error('O replay reconstruído possui tamanho inesperado.');
    } catch (error) {
      await handle.close().catch(() => {});
      await fs.promises.unlink(outputPath).catch(() => {});
      throw error;
    }
    await handle.close();
    shell.showItemInFolder(outputPath);
    return { path:outputPath, bytes:totalBytes };
  });

  contentManager = registerContentManager({
    app, dialog, net, BrowserWindow, ipcMain,
    getMainWindow:() => mainWindow,
    actools:acToolsBridge,
    telemetryConsent:telemetryEnabled,
    clientKey,
    onTelemetryDisabled:async () => {
      telemetryEnabled = false;
      telemetryUploader?.setSessionToken('');
      telemetryUploader?.close();
      telemetryUploader = null;
      await saveTelemetryConsent(false);
    }
  });
  try {
    await contentManager.initialize();
  } catch (error) {
    if (telemetryEnabled && ['BSR_ELEVATION_DENIED','BSR_TELEMETRY_SETUP_FAILED'].includes(error.code)) {
      telemetryUploader?.close();
      telemetryUploader = null;
      telemetryEnabled = false;
      contentManager.telemetryConsent = false;
      await saveTelemetryConsent(false);
      await dialog.showMessageBox({
        type:'warning',
        title:'Telemetria desativada',
        message:'O BSR Hub não conseguiu configurar a telemetria no Assetto Corsa. O aplicativo continuará funcionando sem coleta automática.',
        detail:'Você pode tentar ativá-la novamente pelo menu BSR → Privacidade e telemetria.',
        buttons:['Continuar']
      });
      await contentManager.initialize();
    } else {
      throw error;
    }
  }

  if (!telemetryEnabled) {
    await contentManager.disableTelemetry().catch(error => {
      console.warn('[BSR Telemetry] Não foi possível restaurar as configurações locais:', error.message);
    });
  }
  setupSharing = registerSetupSharing({
    app, net, ipcMain,
    getGamePath:() => contentManager?.state.gamePath || '',
    getMainWindow:() => mainWindow,
    clientKey
  });
  createWindow();
  setupAutoUpdater();
}).catch(showFatalStartupError);
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

app.on('before-quit', () => {
  isQuitting = true;
  tray?.destroy();
  tray = null;
  acToolsBridge?.close().catch(() => {});
  telemetryUploader?.close();
});
