'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const theme = read('site/app/christmas-theme.css');
const backup = path.join(root, 'backups', 'design-original-pre-natal-2026-11-28.zip');

assert.ok(fs.existsSync(backup), 'original design backup must exist');
assert.ok(fs.statSync(backup).size > 1_000_000, 'original design backup must be non-empty and complete');

for (const file of ['site/index.html', 'site/login.html', 'site/steam_callback.html', 'site/privacidade.html', 'site/suporte.html', 'site/admin.html']) {
  const html = read(file);
  assert.ok(html.includes('christmas-theme.css?v=4'), `${file} must load the shared Christmas theme`);
  assert.ok(html.includes('holiday-theme'), `${file} must activate the holiday skin`);
}

const index = read('site/index.html');
assert.ok(index.includes('holiday-launcher'), 'the primary launcher must use the full-bleed seasonal layout');
for (const token of [
  '--accent:#c33340','--green:#43a765',
  'bsr-snow-fall-front','bsr-snow-fall-back',
  'bsr-garland-twinkle','bsr-widget-lights','bsr-status-sparkle',
  'bsr-cockpit-led-breathe','bsr-led-color-dance','bsr-footer-leds',
  'bsr-button-led-sheen','bsr-nav-halo','bsr-holiday-badge-glow','bsr-star-spark',
  'prefers-reduced-motion:reduce'
]) assert.ok(theme.includes(token), `missing Christmas effect: ${token}`);
assert.ok(theme.includes('.launcher-header::before'), 'the shared launcher header must get the garland');
assert.ok(theme.includes('.launcher-footer::before'), 'the footer must get its second LED string');
assert.ok(theme.includes('.widget-body::before'), 'dashboard widgets must get festive lights');
assert.ok(theme.includes('FESTAS DE FIM DE ANO'), 'dashboard must show the Christmas cup label');

for (const required of ['site/app/christmas-theme.css', 'site/app/app.css', 'site/index.html']) {
  assert.ok(fs.existsSync(path.join(root, required)), `required design file missing: ${required}`);
}

console.log('Christmas theme checks passed: snowfall, RGB LEDs, cockpit glow, animated controls, festive panels, page coverage, reduced-motion support and original design backup.');
