'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const projectRoot = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(projectRoot, 'site', 'app', 'live-map.js'), 'utf8');
const htmlPolicy = fs.readFileSync(path.join(projectRoot, 'site', 'index.html'), 'utf8');
const netlifyPolicy = fs.readFileSync(path.join(projectRoot, 'site', '_headers'), 'utf8');
assert.match(htmlPolicy, /connect-src[^;]*wss:\/\/br\.assettohosting\.com:10847/);
assert.match(netlifyPolicy, /connect-src[^;]*wss:\/\/br\.assettohosting\.com:10847/);
const context = { window: {} };
vm.runInNewContext(source, context, { filename: 'live-map.js' });
const helpers = context.window.BSRLiveMap.__test;

assert.equal(typeof context.window.BSRLiveMap.start, 'function');
assert.equal(typeof context.window.BSRLiveMap.stop, 'function');

const mapData = {
  width: 1680,
  height: 2598,
  scale_factor: 0.40797416687011717,
  offset_x: 472.9519348144531,
  offset_y: 550.4876708984375,
  padding: 40
};
const worldPosition = { X: -419.79837, Y: 13.587474, Z: 176.94606 };
const projected = helpers.projectPosition(worldPosition, mapData);
const expectedX = ((worldPosition.X + mapData.offset_x) / mapData.scale_factor) + mapData.padding;
const expectedY = ((worldPosition.Z + mapData.offset_y) / mapData.scale_factor) + mapData.padding;
assert.ok(Math.abs(projected.x - expectedX) < 0.000001, 'map X must use the server track offset and scale');
assert.ok(Math.abs(projected.y - expectedY) < 0.000001, 'map Y must use the server track offset and scale');
assert.equal(helpers.projectPosition(null, mapData), null);
assert.equal(helpers.projectPosition(worldPosition, { scale_factor: 0 }), null);

const geometry = helpers.getMapGeometry(mapData);
assert.equal(geometry.rotated, true, 'portrait server maps must be rotated to landscape');
assert.equal(geometry.viewWidth, mapData.height);
assert.equal(geometry.viewHeight, mapData.width);
assert.equal(geometry.transform, 'translate(2598 0) rotate(90)');

const landscape = helpers.getMapGeometry({ width: 1800, height: 900 });
assert.equal(landscape.rotated, false);
assert.equal(landscape.viewWidth, 1800);
assert.equal(landscape.viewHeight, 900);
assert.equal(helpers.getMapGeometry(null), null);

assert.equal(
  helpers.getMapUrl({ Track: 'vhe_interlagos', TrackConfig: 'acf_gp_lfm' }),
  'https://br.assettohosting.com:10847/content/tracks/vhe_interlagos/acf_gp_lfm/map.png'
);
assert.equal(
  helpers.getMapUrl({ Track: 'test track', TrackConfig: '' }),
  'https://br.assettohosting.com:10847/content/tracks/test%20track/map.png'
);
assert.equal(helpers.getMapUrl({}), '');

const driver = helpers.driverFromSnapshot('76561198183698913', {
  CarInfo: {
    CarID: 6,
    DriverGUID: '76561198183698913',
    DriverName: 'Pipoca',
    DriverInitials: 'PIP',
    RaceNumber: 50,
    IsSpectator: false
  },
  LoadedTime: '2026-12-04T23:50:13.3687877-03:00',
  LastPos: worldPosition,
  Position: 2,
  IsInPits: false
});
assert.equal(driver.guid, '76561198183698913');
assert.equal(driver.carId, 6);
assert.equal(driver.name, 'Pipoca');
assert.equal(driver.initials, 'PIP');
assert.equal(driver.raceNumber, 50);
assert.equal(driver.positionNumber, 2);
assert.equal(driver.loaded, true);
assert.equal(driver.position.X, worldPosition.X);
assert.equal(driver.position.Z, worldPosition.Z);
assert.equal(driver.spectator, false);

const notLoaded = helpers.driverFromSnapshot('driver-2', {
  CarInfo: { CarID: 7, DriverGUID: 'driver-2', DriverInitials: 'SKN' },
  LoadedTime: '0001-01-01T00:00:00Z',
  LastPos: worldPosition,
  Position: 4
});
assert.equal(notLoaded.loaded, false, 'drivers not loaded in the server must not be shown as on track');

console.log('Live map checks passed: AssettoHosting endpoints, transparent track geometry, rotated maps, world-to-map projection and driver snapshots.');
