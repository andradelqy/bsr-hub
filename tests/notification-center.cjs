'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const {
  NotificationCenter,
  DEFAULT_PREFERENCES,
  normalizePreferences,
  notificationCategoryEnabled
} = require('../launcher/notification-center');

class FakeNotification extends EventEmitter {
  static shown = [];
  static isSupported() { return true; }
  constructor(options) {
    super();
    this.options = options;
  }
  show() { FakeNotification.shown.push(this); }
}

function createApp(userData) {
  return { getPath(name) { assert.equal(name, 'userData'); return userData; } };
}

async function createCenter(userData) {
  const center = new NotificationCenter({ app:createApp(userData), Notification:FakeNotification });
  await center.initialize();
  return center;
}

async function main() {
  const temp = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'bsr-notifications-'));
  FakeNotification.shown = [];

  try {
    assert.deepEqual(normalizePreferences({ races:false, startWithWindows:false }), {
      ...DEFAULT_PREFERENCES, races:false, startWithWindows:false
    });
    assert.equal(notificationCategoryEnabled({ enabled:true, races:false }, 'races'), false);
    assert.equal(notificationCategoryEnabled({ enabled:false, races:true }, 'races'), false);

    let center = await createCenter(temp);
    assert.equal(center.getPreferences().enabled, true);
    assert.equal(center.getPreferences().startWithWindows, true);

    const first = await center.notifyLocal({
      id:'updater:downloaded:1.6.26',
      type:'updates',
      title:'Atualização pronta',
      body:'Reinicie para instalar.'
    });
    assert.ok(first);
    await center.notifyLocal({
      id:'updater:downloaded:1.6.26',
      type:'updates',
      title:'Atualização pronta',
      body:'Reinicie para instalar.'
    });
    assert.equal(FakeNotification.shown.length, 1, 'same local event must notify only once');
    assert.equal(center.getLocalNotifications().length, 1);

    center = await createCenter(temp);
    assert.equal(center.getLocalNotifications().length, 1, 'local inbox survives app restart');
    await center.notifyLocal({
      id:'updater:downloaded:1.6.26',
      type:'updates',
      title:'Atualização pronta',
      body:'Reinicie para instalar.'
    });
    assert.equal(FakeNotification.shown.length, 1, 'persisted ID suppresses duplicates after restart');

    await center.setPreferences({ ...center.getPreferences(), enabled:false });
    await center.notifyLocal({
      id:'content:update:track-foo:2.0',
      type:'content',
      title:'Conteúdo desatualizado',
      body:'Atualize a pista.'
    });
    assert.equal(FakeNotification.shown.length, 1, 'disabled native notifications must not display');
    assert.equal(center.getLocalNotifications().length, 2, 'disabled native alerts remain in the in-app inbox');

    await center.setPreferences({ ...center.getPreferences(), enabled:true, races:true, content:true });
    const now = Date.now();
    const initial = await center.syncRemote([{
      objectId:'remote-old',
      type:'races',
      title:'Aviso antigo',
      message:'Baseline',
      timestamp:new Date(now - 60000).toISOString()
    }], '76561198000000000');
    assert.equal(initial.baseline, true);
    assert.equal(FakeNotification.shown.length, 1, 'first sync must not show old notifications');

    const fresh = {
      objectId:'remote-new',
      type:'races',
      title:'Nova corrida',
      message:'Inscrições abertas',
      timestamp:new Date(Date.now() + 1000).toISOString()
    };
    const delivered = await center.syncRemote([fresh], '76561198000000000');
    assert.deepEqual(delivered.delivered, ['remote-new']);
    assert.equal(FakeNotification.shown.length, 2, 'new remote event is delivered');

    const duplicate = await center.syncRemote([fresh], '76561198000000000');
    assert.deepEqual(duplicate.delivered, []);
    assert.equal(FakeNotification.shown.length, 2, 'repeated remote sync does not redeliver');

    await center.setPreferences({ ...center.getPreferences(), races:false });
    const suppressed = await center.syncRemote([{
      objectId:'remote-suppressed',
      type:'races',
      title:'Outra corrida',
      message:'Preferência desativada',
      timestamp:new Date(Date.now() + 2000).toISOString()
    }], '76561198000000000');
    assert.deepEqual(suppressed.delivered, []);
    assert.equal(FakeNotification.shown.length, 2, 'category preference suppresses native delivery');

    const otherAccount = await center.syncRemote([fresh], '76561198000000001');
    assert.equal(otherAccount.baseline, true, 'each Steam account maintains its own remote cursor');

    await center.markLocalRead(['content:update:track-foo:2.0']);
    assert.equal(center.getLocalNotifications().find(item => item.id === 'content:update:track-foo:2.0').read, true);

    center = await createCenter(temp);
    assert.equal(center.getPreferences().enabled, true, 'notification preferences persist');
    assert.equal(center.getPreferences().races, false, 'category preferences persist');
    assert.equal(center.getLocalNotifications().find(item => item.id === 'content:update:track-foo:2.0').read, true, 'read state persists');

    console.log('Notification center checks passed.');
  } finally {
    await fs.promises.rm(temp, { recursive:true, force:true });
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
