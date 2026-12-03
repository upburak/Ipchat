import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AUTOSTART_NAME, loginItemSettings, loginItemQuery } from '../src/autostart.js';

test('autostart uses one explicit registry name', () => {
  assert.equal(AUTOSTART_NAME, 'Ipchat');
  assert.deepEqual(loginItemSettings(true), { openAtLogin: true, name: 'Ipchat' });
  assert.deepEqual(loginItemSettings(false), { openAtLogin: false, name: 'Ipchat' });
  assert.deepEqual(loginItemQuery(), { name: 'Ipchat' });
});

import { autostartStartupAction } from '../src/autostart.js';

test('startup never registers auto-start; clears an old registration once', () => {
  assert.equal(autostartStartupAction({}, true), 'clear');
  assert.equal(autostartStartupAction({ autostartInitialized: true }, true), 'clear');
  assert.equal(autostartStartupAction({ autostartInitialized: true, autostartDefaultOff: true }, true), 'none');
  assert.equal(autostartStartupAction({}, false), 'none');
});
