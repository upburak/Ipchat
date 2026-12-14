import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, symlinkSync, chmodSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)));
const script = (name) => readFileSync(new URL(`../build/${name}`, import.meta.url), 'utf8');

// Betiğin yalnızca ufw bölümünü sahte bir ufw ile çalıştırır (geri kalanı /usr/bin'e dokunur, burada çalıştırılmaz).
function runUfwBlock(name, arg, { ufw = 'active', failAllow = false } = {}) {
  const text = script(name);
  const block = text.slice(text.indexOf('# --- ipchat ufw başla ---'), text.indexOf('# --- ipchat ufw bitti ---'));
  const bin = mkdtempSync(join(tmpdir(), 'ipchat-ufw-'));
  symlinkSync(execFileSync('bash', ['-c', 'command -v grep']).toString().trim(), join(bin, 'grep'));
  const log = join(bin, 'calls.log');
  writeFileSync(log, '');
  if (ufw) {
    const fake = `#!/bin/bash\necho "$*" >> '${log}'\nif [ "$1" = status ]; then echo "Status: ${ufw}"; exit 0; fi\n${failAllow ? 'exit 1' : 'exit 0'}\n`;
    writeFileSync(join(bin, 'ufw'), fake);
    chmodSync(join(bin, 'ufw'), 0o755);
  }
  const r = spawnSync('/bin/bash', ['-c', block, 'betik', arg], { env: { PATH: bin } });
  return { status: r.status, calls: readFileSync(log, 'utf8').trim().split('\n').filter((l) => l && l !== 'status') };
}

test('deb paketi: adı ipchat, kurulum/kaldırma betikleri ve Pardus kategorisi tanımlı', () => {
  assert.deepEqual(pkg.build.linux.target, [{ target: 'deb', arch: ['x64'] }]);
  assert.match(pkg.build.linux.category, /^Network;InstantMessaging/);
  assert.equal(pkg.build.deb.packageName, 'ipchat');
  assert.equal(pkg.build.deb.afterInstall, 'build/linux-after-install.sh');
  assert.equal(pkg.build.deb.afterRemove, 'build/linux-after-remove.sh');
  assert.match(pkg.scripts['dist:linux'], /electron-builder --linux/);
});

test('betikler her zaman 0 ile biter ve bash sözdizimi geçerlidir', () => {
  for (const name of ['linux-after-install.sh', 'linux-after-remove.sh']) {
    assert.match(script(name).trimEnd(), /\nexit 0$/, name);
    execFileSync('bash', ['-n', new URL(`../build/${name}`, import.meta.url).pathname]);
  }
});

test('postinst: ufw etkinse iki kural eklenir, yoksa ya da kapalıysa dokunulmaz', () => {
  assert.deepEqual(runUfwBlock('linux-after-install.sh', 'configure').calls, [
    "allow 3000/tcp comment Ipchat",
    "allow 41234/udp comment Ipchat",
  ]);
  assert.deepEqual(runUfwBlock('linux-after-install.sh', 'configure', { ufw: 'inactive' }).calls, []);
  const none = runUfwBlock('linux-after-install.sh', 'configure', { ufw: null });
  assert.equal(none.status, 0);
  assert.deepEqual(runUfwBlock('linux-after-install.sh', 'abort-upgrade').calls, []);
  assert.equal(runUfwBlock('linux-after-install.sh', 'configure', { failAllow: true }).status, 0);
});

test('postrm: yalnızca kaldırmada ve ufw etkinse kurallar silinir; güncellemede dokunulmaz', () => {
  assert.deepEqual(runUfwBlock('linux-after-remove.sh', 'remove').calls, ['delete allow 3000/tcp', 'delete allow 41234/udp']);
  assert.equal(runUfwBlock('linux-after-remove.sh', 'purge').calls.length, 2);
  assert.deepEqual(runUfwBlock('linux-after-remove.sh', 'upgrade').calls, []);
  assert.deepEqual(runUfwBlock('linux-after-remove.sh', 'remove', { ufw: 'inactive' }).calls, []);
  assert.equal(runUfwBlock('linux-after-remove.sh', 'remove', { failAllow: true }).status, 0);
});

test('masaüstü girdisi pencere sınıfıyla eşleşir (xvfb\'de ölçülen WM_CLASS = paket adı ipchat-desktop)', () => {
  assert.equal(pkg.build.linux.desktop.entry.StartupWMClass, pkg.name);
});
