const { contextBridge, ipcRenderer } = require('electron');

// So deixo a interface acessar as funcoes que ela realmente precisa.
contextBridge.exposeInMainWorld('electronAPI', {
  controlWindow: action => {
    if (['minimize', 'maximize', 'close'].includes(action)) {
      ipcRenderer.send('window-control', action);
    }
  },
  sendNotification: (title, body) => ipcRenderer.send('notify', title, body),
  notifications: Object.freeze({
    getLocal: () => ipcRenderer.invoke('notifications:get-local'),
    getPreferences: () => ipcRenderer.invoke('notifications:get-preferences'),
    setPreferences: preferences => ipcRenderer.invoke('notifications:set-preferences', preferences),
    notifyLocal: payload => ipcRenderer.invoke('notifications:add-local', payload),
    syncRemote: (items, accountKey) => ipcRenderer.invoke('notifications:sync-remote', items, accountKey),
    markLocalRead: ids => ipcRenderer.invoke('notifications:mark-local-read', ids),
    onChanged: callback => {
      const listener = (_event, items) => callback(items);
      ipcRenderer.on('notifications:changed', listener);
      return () => ipcRenderer.removeListener('notifications:changed', listener);
    },
    onOpen: callback => {
      const listener = () => callback();
      ipcRenderer.on('notifications:open', listener);
      return () => ipcRenderer.removeListener('notifications:open', listener);
    }
  }),
  getTheme: () => ipcRenderer.invoke('get-theme'),
  onThemeUpdate: callback => {
    const listener = (_event, theme) => callback(theme);
    ipcRenderer.on('theme-updated', listener);
    return () => ipcRenderer.removeListener('theme-updated', listener);
  },
  startSteamLogin: state => ipcRenderer.invoke('start-steam-login', state),
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),
  updater: Object.freeze({
    check: () => ipcRenderer.invoke('updater:check'),
    onStatus: callback => {
      const listener = (_event, status) => callback(status);
      ipcRenderer.on('updater:status', listener);
      return () => ipcRenderer.removeListener('updater:status', listener);
    }
  }),
  telemetry: Object.freeze({
    setSession: token => ipcRenderer.invoke('telemetry:set-session', token),
    downloadReportReplay: (chunks, originalName) => ipcRenderer.invoke('telemetry:download-report-replay', chunks, originalName),
    onStatus: callback => {
      const listener = (_event, status) => callback(status);
      ipcRenderer.on('telemetry:status', listener);
      return () => ipcRenderer.removeListener('telemetry:status', listener);
    }
  }),
  setups: Object.freeze({
    scanLocal: () => ipcRenderer.invoke('setups:scan-local'),
    publish: (payload, sessionToken) => ipcRenderer.invoke('setups:publish', payload, sessionToken),
    install: (setup, sessionToken) => ipcRenderer.invoke('setups:install', setup, sessionToken),
    onProgress: callback => {
      const listener = (_event, progress) => callback(progress);
      ipcRenderer.on('setups:progress', listener);
      return () => ipcRenderer.removeListener('setups:progress', listener);
    }
  }),
  content: Object.freeze({
    initialize: () => ipcRenderer.invoke('content:initialize'),
    status: packages => ipcRenderer.invoke('content:status', packages),
    chooseGame: () => ipcRenderer.invoke('content:choose-game'),
    carMetadata: () => ipcRenderer.invoke('content:car-metadata'),
    inspectPackage: () => ipcRenderer.invoke('content:inspect-package'),
    download: (pkg, sessionToken) => ipcRenderer.invoke('content:download', { objectId:pkg?.objectId }, sessionToken),
    cancelDownload: slug => ipcRenderer.invoke('content:cancel-download', slug),
    cancelInstall: slug => ipcRenderer.invoke('content:cancel-install', slug),
    install: (pkg, sessionToken) => ipcRenderer.invoke('content:install', { objectId:pkg?.objectId }, sessionToken),
    uninstall: slug => ipcRenderer.invoke('content:uninstall', slug),
    verify: slug => ipcRenderer.invoke('content:verify', slug),
    audit: packages => ipcRenderer.invoke('content:audit', packages),
    repair: (pkg, sessionToken) => ipcRenderer.invoke('content:repair', { objectId:pkg?.objectId }, sessionToken),
    clearDownload: slug => ipcRenderer.invoke('content:clear-download', slug),
    joinServer: config => ipcRenderer.invoke('content:join', config),
    onProgress: callback => {
      const listener = (_event, progress) => callback(progress);
      ipcRenderer.on('content:progress', listener);
      return () => ipcRenderer.removeListener('content:progress', listener);
    }
  })
});
