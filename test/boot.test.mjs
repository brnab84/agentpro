import './setup.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

// Smoke: the Express app assembles without import/wiring errors. Catches broken
// imports, bad route mounts, etc. No DB connection is opened by createApp().
test('app boots (createApp returns an app)', async () => {
  const mod = await import('../src/app.js');
  assert.equal(typeof mod.createApp, 'function', 'createApp is exported');
  const app = mod.createApp();
  assert.ok(app, 'createApp() returns an app');
  assert.equal(typeof app.use, 'function', 'looks like an Express app');
});

test('APP_VERSION is a valid semver', async () => {
  const { APP_VERSION } = await import('../src/config/env.js');
  assert.match(APP_VERSION, /^\d+\.\d+\.\d+$/, `APP_VERSION "${APP_VERSION}" is x.y.z`);
});
