const fs = require('fs');
const path = require('path');

const DEFAULT_PREFERENCES = Object.freeze({
  enabled:true,
  races:true,
  championships:true,
  registrations:true,
  updates:true,
  content:true,
  startWithWindows:true
});

const MAX_LOCAL_NOTIFICATIONS = 150;
const MAX_REMOTE_IDS = 600;
const REMOTE_CURSOR_OVERLAP_MS = 10 * 60 * 1000;

function normalizePreferences(value = {}) {
  const source = value && typeof value === 'object' ? value : {};
  return Object.fromEntries(Object.entries(DEFAULT_PREFERENCES).map(([key, fallback]) => [
    key, typeof source[key] === 'boolean' ? source[key] : fallback
  ]));
}

function notificationCategoryEnabled(preferences, category) {
  return Boolean(preferences.enabled && preferences[category] !== false);
}

class NotificationCenter {
  constructor(options = {}) {
    if (!options.app || typeof options.app.getPath !== 'function') throw new TypeError('NotificationCenter requires an Electron app instance.');
    this.app = options.app;
    this.Notification = options.Notification || null;
    this.getMainWindow = options.getMainWindow || (() => null);
    this.onChange = options.onChange || (() => {});
    this.onOpen = options.onOpen || (() => {});
    this.filePath = path.join(this.app.getPath('userData'), 'notifications-state.json');
    this.state = {
      version:1,
      preferences:{ ...DEFAULT_PREFERENCES },
      local:[],
      localIds:[],
      remoteStateByAccount:{}
    };
    this.saveQueue = Promise.resolve();
  }

  async initialize() {
    try {
      const saved = JSON.parse(await fs.promises.readFile(this.filePath, 'utf8'));
      this.state = {
        version:1,
        preferences:normalizePreferences(saved.preferences),
        local:Array.isArray(saved.local) ? saved.local.slice(0, MAX_LOCAL_NOTIFICATIONS) : [],
        localIds:Array.isArray(saved.localIds) ? saved.localIds.slice(-MAX_LOCAL_NOTIFICATIONS * 2) : [],
        remoteStateByAccount:saved.remoteStateByAccount && typeof saved.remoteStateByAccount === 'object'
          ? saved.remoteStateByAccount
          : saved.remoteBaseline === true
            ? { legacy:{ ids:Array.isArray(saved.remoteIds) ? saved.remoteIds.slice(-MAX_REMOTE_IDS) : [], cursor:saved.remoteCursor || null, baseline:true } }
            : {}
      };
    } catch (_) {
      await this.persist();
    }
    return this.snapshot();
  }

  snapshot() {
    return {
      preferences:{ ...this.state.preferences },
      local:this.getLocalNotifications(),
      remoteCursor:this.state.remoteCursor
    };
  }

  getPreferences() {
    return { ...this.state.preferences };
  }

  getLocalNotifications() {
    return [...this.state.local].sort((a,b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }

  async setPreferences(value) {
    this.state.preferences = normalizePreferences(value);
    await this.persist();
    this.emitChange();
    return this.getPreferences();
  }

  async markLocalRead(ids = []) {
    const selected = new Set((Array.isArray(ids) ? ids : [ids]).map(value => String(value || '')).filter(Boolean));
    for (const item of this.state.local) {
      if (selected.has(item.id)) item.read = true;
    }
    await this.persist();
    this.emitChange();
    return this.getLocalNotifications();
  }

  async notifyLocal(input = {}) {
    const id = String(input.id || '').trim().slice(0, 180);
    const type = String(input.type || 'updates').trim().toLowerCase();
    const title = String(input.title || 'BSR Hub').trim().slice(0, 120);
    const body = String(input.body || '').trim().slice(0, 500);
    if (!id || !title || !body) return null;
    if (this.state.localIds.includes(id)) return this.state.local.find(item => item.id === id) || null;

    const item = {
      id, type, title, message:body,
      actionUrl:String(input.actionUrl || '#/notifications').slice(0, 300),
      createdAt:new Date().toISOString(),
      read:false,
      source:'local'
    };
    this.state.local.unshift(item);
    this.state.local = this.state.local.slice(0, MAX_LOCAL_NOTIFICATIONS);
    this.state.localIds = [...this.state.localIds.filter(value => value !== id), id].slice(-MAX_LOCAL_NOTIFICATIONS * 2);
    await this.persist();
    this.emitChange();
    this.showNative(item);
    return item;
  }

  async syncRemote(items = [], accountKey = 'anonymous') {
    const list = Array.isArray(items) ? items.slice(0, 100) : [];
    const pollStartedAt = Date.now();
    const key = String(accountKey || 'anonymous').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || 'anonymous';
    const previous = this.state.remoteStateByAccount[key] || { ids:[], cursor:null, baseline:false };
    const known = new Set(Array.isArray(previous.ids) ? previous.ids : []);
    const firstSync = previous.baseline !== true;
    const delivered = [];

    for (const item of list) {
      const id = String(item?.objectId || item?.id || '').trim();
      if (!id || known.has(id)) continue;
      known.add(id);
      if (!firstSync) {
        const rawDate = item.timestamp?.iso || item.timestamp || item.createdAt;
        const createdAt = Date.parse(rawDate || '');
        const cursor = Date.parse(previous.cursor || '');
        const recentEnough = Number.isFinite(createdAt) && (!Number.isFinite(cursor) || createdAt >= cursor - REMOTE_CURSOR_OVERLAP_MS);
        if (recentEnough && item.seen !== true && notificationCategoryEnabled(this.state.preferences, String(item.type || 'races'))) {
          this.showNative({
            id,
            type:String(item.type || 'races'),
            title:String(item.title || 'BSR Hub').slice(0, 120),
            message:String(item.message || '').slice(0, 500),
            actionUrl:String(item.actionUrl || '#/notifications').slice(0, 300)
          });
          delivered.push(id);
        }
      }
    }

    const entries = Object.entries(this.state.remoteStateByAccount);
    const nextCursor = list.length || firstSync ? new Date(pollStartedAt).toISOString() : previous.cursor;
    entries.push([key, { ids:[...known].slice(-MAX_REMOTE_IDS), cursor:nextCursor, baseline:true }]);
    this.state.remoteStateByAccount = Object.fromEntries(entries.slice(-12));
    await this.persist();
    return { baseline:firstSync, delivered };
  }

  showNative(item) {
    if (!notificationCategoryEnabled(this.state.preferences, item.type)) return false;
    if (!this.Notification || typeof this.Notification.isSupported !== 'function' || !this.Notification.isSupported()) return false;
    try {
      const notification = new this.Notification({
        title:String(item.title || 'BSR Hub'),
        body:String(item.message || '').slice(0, 500),
        silent:false
      });
      notification.on('click', () => this.onOpen(item));
      notification.show();
      return true;
    } catch (_) {
      return false;
    }
  }

  emitChange() {
    try { this.onChange(this.snapshot()); } catch (_) {}
  }

  persist() {
    const payload = JSON.stringify(this.state, null, 2);
    this.saveQueue = this.saveQueue.then(async () => {
      await fs.promises.mkdir(path.dirname(this.filePath), { recursive:true });
      const temporary = this.filePath + '.tmp';
      await fs.promises.writeFile(temporary, payload, 'utf8');
      await fs.promises.rename(temporary, this.filePath);
    });
    return this.saveQueue;
  }
}

module.exports = { NotificationCenter, DEFAULT_PREFERENCES, normalizePreferences, notificationCategoryEnabled };
