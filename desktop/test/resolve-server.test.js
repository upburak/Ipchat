import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveServer } from '../src/resolve-server.js';
import { loadConfig, saveConfig } from '../src/config.js';
import { fingerprintOf, shortFingerprint } from '../src/identity.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ipchat-rs-'));
const A = { url: 'https://10.0.0.1:3000', name: 'a' };
const B = { url: 'https://10.0.0.2:3000', name: 'b' };
const TLS = 'c9'.repeat(32);

// Sahte kimlikler: gerçek Ed25519 anahtarı gerekmez, getPinned yalnızca parmak izi eşleşmesine bakar.
function makeIdentity(seed) {
  const publicKey = Buffer.from(`anahtar-${seed}`).toString('base64');
  return { publicKey, fingerprint: fingerprintOf(publicKey) };
}
const ID1 = makeIdentity(1);
const ID2 = makeIdentity(2);
const ID3 = makeIdentity(3);

// table: adres -> VerifyResult. Tabloda olmayan adres ulaşılamaz sayılır.
// Bir değer Error ise o adres için verify reddedilir (rejecting verify).
function deps({ servers = [], table = {} } = {}) {
  const calls = { discover: 0, verified: [], pinnedSeen: [] };
  return {
    calls,
    discover: async () => {
      calls.discover++;
      return servers;
    },
    verify: async (url, pinned) => {
      calls.verified.push(url);
      calls.pinnedSeen.push(pinned);
      const r = table[url];
      if (r instanceof Error) throw r;
      return r ?? { state: 'unreachable' };
    },
  };
}

test('uses remembered server when it is known (and does not run discovery)', async () => {
  const configDir = tmp();
  saveConfig(configDir, { lastServer: A.url, serverIdentity: ID1 });
  const d = deps({ table: { [A.url]: { state: 'known', identity: ID1, tlsFingerprint: TLS } } });
  assert.deepEqual(await resolveServer({ configDir, ...d }), { status: 'ok', url: A.url, identity: ID1, tlsFingerprint: TLS });
  assert.equal(d.calls.discover, 0);
  // Sabitlenmiş kimlik verify'a iletilir.
  assert.deepEqual(d.calls.pinnedSeen[0], { publicKey: ID1.publicKey, fingerprint: ID1.fingerprint });
});

test('a single newly discovered server (no pin) connects without a chooser, and resolveServer itself saves nothing', async () => {
  const configDir = tmp();
  saveConfig(configDir, { lastServer: 'https://10.9.9.9:3000' });
  const d = deps({ servers: [B], table: { [B.url]: { state: 'new', identity: ID1, tlsFingerprint: TLS } } });
  assert.deepEqual(await resolveServer({ configDir, ...d }), { status: 'ok', url: B.url, identity: ID1, tlsFingerprint: TLS, name: 'b', autoPicked: true });
  assert.equal(loadConfig(configDir).lastServer, 'https://10.9.9.9:3000');
  assert.equal(loadConfig(configDir).serverIdentity, undefined);
});

test('a single new server on first launch (no remembered address, no pin) -> ok with identity, nothing written', async () => {
  const configDir = tmp();
  const d = deps({ servers: [B], table: { [B.url]: { state: 'new', identity: ID1, tlsFingerprint: TLS } } });
  assert.deepEqual(await resolveServer({ configDir, ...d }), { status: 'ok', url: B.url, identity: ID1, tlsFingerprint: TLS, name: 'b', autoPicked: true });
  assert.equal(fs.readdirSync(configDir).length, 0);
});

test('remembered address unreachable (e.g. DHCP change) and one new server discovered -> ok on the new address', async () => {
  const configDir = tmp();
  saveConfig(configDir, { lastServer: A.url });
  const d = deps({ servers: [B], table: { [A.url]: { state: 'unreachable' }, [B.url]: { state: 'new', identity: ID1, tlsFingerprint: TLS } } });
  assert.deepEqual(await resolveServer({ configDir, ...d }), { status: 'ok', url: B.url, identity: ID1, tlsFingerprint: TLS, name: 'b', autoPicked: true });
  assert.equal(loadConfig(configDir).lastServer, A.url);
});

test('single new candidate is flagged autoPicked and carries its name', async () => {
  const d = deps({ servers: [B], table: { [B.url]: { state: 'new', identity: ID1, tlsFingerprint: TLS } } });
  const r = await resolveServer({ configDir: tmp(), ...d });
  assert.equal(r.status, 'ok');
  assert.equal(r.autoPicked, true);
  assert.equal(r.name, 'b');
  assert.deepEqual(r.identity, ID1);
  assert.equal(r.tlsFingerprint, TLS);
});

test('name falls back to the hostname when discovery gave none', async () => {
  const noName = { url: 'https://10.0.0.7:3000' };
  const d = deps({ servers: [noName], table: { [noName.url]: { state: 'new', identity: ID1, tlsFingerprint: TLS } } });
  const r = await resolveServer({ configDir: tmp(), ...d });
  assert.equal(r.autoPicked, true);
  assert.equal(r.name, '10.0.0.7');
});

test('remembered address ok results carry neither name nor autoPicked', async () => {
  for (const [state, extra] of [['known', { identity: ID1, tlsFingerprint: TLS }], ['new', { identity: ID1, tlsFingerprint: TLS }]]) {
    const configDir = tmp();
    saveConfig(configDir, { lastServer: A.url, serverIdentity: ID1 });
    const d = deps({ servers: [A], table: { [A.url]: { state, ...extra } } });
    const r = await resolveServer({ configDir, ...d });
    assert.equal(r.status, 'ok', state);
    assert.equal('name' in r, false, state);
    assert.equal('autoPicked' in r, false, state);
  }
});

test('a discovered known server is not flagged autoPicked', async () => {
  const configDir = tmp();
  saveConfig(configDir, { lastServer: 'https://10.9.9.9:3000', serverIdentity: ID1 });
  const d = deps({ servers: [B], table: { [B.url]: { state: 'known', identity: ID1, tlsFingerprint: TLS } } });
  const r = await resolveServer({ configDir, ...d });
  assert.deepEqual(r, { status: 'ok', url: B.url, identity: ID1, tlsFingerprint: TLS });
  assert.equal('name' in r, false);
  assert.equal('autoPicked' in r, false);
});

test('autoPickSingle:false still gives choose (unchanged)', async () => {
  const d = deps({ servers: [B], table: { [B.url]: { state: 'new', identity: ID1, tlsFingerprint: TLS } } });
  const r = await resolveServer({ configDir: tmp(), autoPickSingle: false, ...d });
  assert.deepEqual(r, { status: 'choose', servers: [B] });
});

test('a single unreachable or invalid candidate and nothing else -> manual', async () => {
  for (const state of ['unreachable', 'invalid']) {
    const d = deps({ servers: [A], table: { [A.url]: { state } } });
    assert.deepEqual(await resolveServer({ configDir: tmp(), ...d }), { status: 'manual' }, state);
  }
});

test('one new server plus one invalid candidate -> ok for the new one (the dropped candidate does not force a chooser)', async () => {
  const d = deps({
    servers: [A, B],
    table: { [A.url]: { state: 'invalid' }, [B.url]: { state: 'new', identity: ID1, tlsFingerprint: TLS } },
  });
  assert.deepEqual(await resolveServer({ configDir: tmp(), ...d }), { status: 'ok', url: B.url, identity: ID1, tlsFingerprint: TLS, name: 'b', autoPicked: true });
});

test('drops discovered servers that are unreachable or invalid', async () => {
  const C = { url: 'https://10.0.0.3:3000', name: 'c' };
  const D = { url: 'https://10.0.0.4:3000', name: 'd' };
  const d = deps({
    servers: [A, B, C, D],
    table: {
      [A.url]: { state: 'unreachable' },
      [B.url]: { state: 'new', identity: ID1, tlsFingerprint: TLS },
      [C.url]: { state: 'invalid' },
      [D.url]: { state: 'new', identity: ID2, tlsFingerprint: TLS },
    },
  });
  assert.deepEqual(await resolveServer({ configDir: tmp(), ...d }), { status: 'choose', servers: [B, D] });
});

test('autoPickSingle:false and one new candidate -> choose with that server (tray "connect to another server")', async () => {
  const configDir = tmp();
  const d = deps({ servers: [B], table: { [B.url]: { state: 'new', identity: ID1, tlsFingerprint: TLS } } });
  assert.deepEqual(await resolveServer({ configDir, autoPickSingle: false, ...d }), { status: 'choose', servers: [B] });
  assert.equal(fs.readdirSync(configDir).length, 0);
});

test('autoPickSingle:false and one new plus one invalid candidate -> choose with only the new one', async () => {
  const d = deps({ servers: [A, B], table: { [A.url]: { state: 'invalid' }, [B.url]: { state: 'new', identity: ID1, tlsFingerprint: TLS } } });
  assert.deepEqual(await resolveServer({ configDir: tmp(), autoPickSingle: false, ...d }), { status: 'choose', servers: [B] });
});

test('two candidates -> choose whatever autoPickSingle is', async () => {
  for (const autoPickSingle of [true, false, undefined]) {
    const d = deps({
      servers: [A, B],
      table: { [A.url]: { state: 'new', identity: ID1, tlsFingerprint: TLS }, [B.url]: { state: 'new', identity: ID2, tlsFingerprint: TLS } },
    });
    assert.deepEqual(await resolveServer({ configDir: tmp(), autoPickSingle, ...d }), { status: 'choose', servers: [A, B] });
  }
});

test('autoPickSingle:true is the same as omitting it (single new -> ok)', async () => {
  const d = deps({ servers: [B], table: { [B.url]: { state: 'new', identity: ID1, tlsFingerprint: TLS } } });
  assert.deepEqual(await resolveServer({ configDir: tmp(), autoPickSingle: true, ...d }), { status: 'ok', url: B.url, identity: ID1, tlsFingerprint: TLS, name: 'b', autoPicked: true });
});

test('autoPickSingle:false does not change the remembered-address branches', async () => {
  const configDir = tmp();
  saveConfig(configDir, { lastServer: A.url });
  const d1 = deps({ table: { [A.url]: { state: 'new', identity: ID1, tlsFingerprint: TLS } } });
  assert.deepEqual(await resolveServer({ configDir, autoPickSingle: false, ...d1 }), { status: 'ok', url: A.url, identity: ID1, tlsFingerprint: TLS });
});

test('autoPickSingle:false does not change pin-present behaviour (known -> ok, single changed -> changed)', async () => {
  const configDir = tmp();
  saveConfig(configDir, { lastServer: 'https://10.9.9.9:3000', serverIdentity: ID1 });
  const dk = deps({ servers: [B], table: { [B.url]: { state: 'known', identity: ID1, tlsFingerprint: TLS } } });
  assert.deepEqual(await resolveServer({ configDir, autoPickSingle: false, ...dk }), { status: 'ok', url: B.url, identity: ID1, tlsFingerprint: TLS });
  const dc = deps({ servers: [B], table: { [B.url]: { state: 'changed', identity: ID2, tlsFingerprint: TLS } } });
  const r = await resolveServer({ configDir, autoPickSingle: false, ...dc });
  assert.equal(r.status, 'changed');
  assert.equal(r.url, B.url);
});

test('two new candidates -> choose (unchanged)', async () => {
  const d = deps({
    servers: [A, B],
    table: { [A.url]: { state: 'new', identity: ID1, tlsFingerprint: TLS }, [B.url]: { state: 'new', identity: ID2, tlsFingerprint: TLS } },
  });
  assert.deepEqual(await resolveServer({ configDir: tmp(), ...d }), { status: 'choose', servers: [A, B] });
});

test('returns choose for several unknown servers', async () => {
  const d = deps({
    servers: [A, B],
    table: { [A.url]: { state: 'new', identity: ID1, tlsFingerprint: TLS }, [B.url]: { state: 'new', identity: ID2, tlsFingerprint: TLS } },
  });
  assert.deepEqual(await resolveServer({ configDir: tmp(), ...d }), { status: 'choose', servers: [A, B] });
});

test('returns manual when nothing found', async () => {
  const d = deps();
  assert.deepEqual(await resolveServer({ configDir: tmp(), ...d }), { status: 'manual' });
});

test('does not loop: calls discover at most once per resolve', async () => {
  const configDir = tmp();
  saveConfig(configDir, { lastServer: 'https://10.9.9.9:3000' });
  const d = deps();
  await resolveServer({ configDir, ...d });
  assert.equal(d.calls.discover, 1);
});

test('address reused by a different server: remembered address changed but the pinned identity is found elsewhere -> ok on the new address, no warning', async () => {
  const configDir = tmp();
  saveConfig(configDir, { lastServer: A.url, serverIdentity: ID1 });
  const d = deps({
    servers: [A, B],
    table: {
      [A.url]: { state: 'changed', identity: ID2, tlsFingerprint: TLS },
      [B.url]: { state: 'known', identity: ID1, tlsFingerprint: TLS },
    },
  });
  assert.deepEqual(await resolveServer({ configDir, ...d }), { status: 'ok', url: B.url, identity: ID1, tlsFingerprint: TLS });
  assert.equal(d.calls.discover, 1);
});

test('remembered address changed and nothing else found -> changed with the discovered name', async () => {
  const configDir = tmp();
  saveConfig(configDir, { lastServer: A.url, serverIdentity: ID1 });
  const d = deps({ servers: [A], table: { [A.url]: { state: 'changed', identity: ID2, tlsFingerprint: TLS } } });
  assert.deepEqual(await resolveServer({ configDir, ...d }), {
    status: 'changed',
    url: A.url,
    name: 'a',
    fingerprint: shortFingerprint(ID2.fingerprint),
  });
});

test('changed result falls back to the hostname when the address is not in the discovery list', async () => {
  const configDir = tmp();
  saveConfig(configDir, { lastServer: A.url, serverIdentity: ID1 });
  const d = deps({ servers: [], table: { [A.url]: { state: 'changed', identity: ID2, tlsFingerprint: TLS } } });
  const r = await resolveServer({ configDir, ...d });
  assert.equal(r.status, 'changed');
  assert.equal(r.url, A.url);
  assert.equal(r.name, '10.0.0.1');
});

test('pinned, one unknown server discovered -> changed', async () => {
  const configDir = tmp();
  saveConfig(configDir, { lastServer: 'https://10.9.9.9:3000', serverIdentity: ID1 });
  const d = deps({ servers: [B], table: { [B.url]: { state: 'changed', identity: ID2, tlsFingerprint: TLS } } });
  assert.deepEqual(await resolveServer({ configDir, ...d }), {
    status: 'changed',
    url: B.url,
    name: 'b',
    fingerprint: shortFingerprint(ID2.fingerprint),
  });
});

test('pinned, two unknown -> choose with unfamiliar flags', async () => {
  const configDir = tmp();
  saveConfig(configDir, { lastServer: 'https://10.9.9.9:3000', serverIdentity: ID1 });
  const d = deps({
    servers: [A, B],
    table: { [A.url]: { state: 'changed', identity: ID2, tlsFingerprint: TLS }, [B.url]: { state: 'changed', identity: ID3, tlsFingerprint: TLS } },
  });
  assert.deepEqual(await resolveServer({ configDir, ...d }), {
    status: 'choose',
    servers: [
      { url: A.url, name: 'a', unfamiliar: true },
      { url: B.url, name: 'b', unfamiliar: true },
    ],
  });
});

test('pinned, remembered address changed plus a discovered unknown server -> choose including the remembered one', async () => {
  const configDir = tmp();
  saveConfig(configDir, { lastServer: A.url, serverIdentity: ID1 });
  const d = deps({
    servers: [A, B],
    table: { [A.url]: { state: 'changed', identity: ID2, tlsFingerprint: TLS }, [B.url]: { state: 'changed', identity: ID3, tlsFingerprint: TLS } },
  });
  const r = await resolveServer({ configDir, ...d });
  assert.equal(r.status, 'choose');
  assert.deepEqual(
    r.servers.map((s) => [s.url, s.unfamiliar]),
    [
      [A.url, true],
      [B.url, true],
    ],
  );
});

test('unpinned and a new server at the remembered address -> ok with identity', async () => {
  const configDir = tmp();
  saveConfig(configDir, { lastServer: A.url });
  const d = deps({ table: { [A.url]: { state: 'new', identity: ID1, tlsFingerprint: TLS } } });
  assert.deepEqual(await resolveServer({ configDir, ...d }), { status: 'ok', url: A.url, identity: ID1, tlsFingerprint: TLS });
});

test('invalid reply at the remembered address is never connected', async () => {
  const configDir = tmp();
  saveConfig(configDir, { lastServer: A.url, serverIdentity: ID1 });
  const d = deps({ servers: [A], table: { [A.url]: { state: 'invalid' } } });
  assert.deepEqual(await resolveServer({ configDir, ...d }), { status: 'manual' });
  assert.equal(d.calls.discover, 1);
});

test('the remembered address is verified once, not again as a discovery candidate', async () => {
  const configDir = tmp();
  saveConfig(configDir, { lastServer: A.url, serverIdentity: ID1 });
  const d = deps({ servers: [A, B], table: { [A.url]: { state: 'changed', identity: ID2, tlsFingerprint: TLS } } });
  await resolveServer({ configDir, ...d });
  assert.equal(d.calls.verified.filter((u) => u === A.url).length, 1);
});

test('a rejecting verify counts as unreachable and does not throw', async () => {
  const configDir = tmp();
  saveConfig(configDir, { lastServer: A.url });
  const d = deps({ servers: [B], table: { [A.url]: new Error('patladi'), [B.url]: new Error('patladi') } });
  assert.deepEqual(await resolveServer({ configDir, ...d }), { status: 'manual' });
});

test('a rejecting discover does not throw', async () => {
  const configDir = tmp();
  const d = deps();
  d.discover = async () => {
    throw new Error('ag yok');
  };
  assert.deepEqual(await resolveServer({ configDir, ...d }), { status: 'manual' });
});

test('resolveServer never writes the config', async () => {
  const configDir = tmp();
  saveConfig(configDir, { lastServer: A.url, serverIdentity: ID1 });
  const before = fs.readdirSync(configDir).map((f) => [f, fs.readFileSync(path.join(configDir, f), 'utf8')]);
  const d = deps({ servers: [B], table: { [A.url]: { state: 'changed', identity: ID2, tlsFingerprint: TLS }, [B.url]: { state: 'known', identity: ID1, tlsFingerprint: TLS } } });
  await resolveServer({ configDir, ...d });
  const after = fs.readdirSync(configDir).map((f) => [f, fs.readFileSync(path.join(configDir, f), 'utf8')]);
  assert.deepEqual(after, before);
});

// --- TLS: şifresiz eski sunucu ve kanal uyuşmazlığı ---

test('eski yapılandırmadaki http:// adresi https:// olarak doğrulanır ve ok sonucu https adresini verir', async () => {
  const configDir = tmp();
  saveConfig(configDir, { lastServer: 'http://10.0.0.1:3000', serverIdentity: ID1 });
  const d = deps({ table: { [A.url]: { state: 'known', identity: ID1, tlsFingerprint: TLS } } });
  const r = await resolveServer({ configDir, ...d });
  assert.deepEqual(r, { status: 'ok', url: A.url, identity: ID1, tlsFingerprint: TLS });
  assert.deepEqual(d.calls.verified, [A.url]);
});

test('tek aday şifresiz (insecure) ise bağlanılmaz: blocked/insecure', async () => {
  const d = deps({ servers: [{ url: 'http://10.0.0.2:3000', name: 'b' }], table: { 'http://10.0.0.2:3000': { state: 'insecure' } } });
  assert.deepEqual(await resolveServer({ configDir: tmp(), ...d }), {
    status: 'blocked',
    kind: 'insecure',
    url: 'http://10.0.0.2:3000',
    name: 'b',
  });
});

test('hatırlanan adres şifresizse blocked/insecure (başka aday yoksa)', async () => {
  const configDir = tmp();
  saveConfig(configDir, { lastServer: A.url, serverIdentity: ID1 });
  const d = deps({ servers: [], table: { [A.url]: { state: 'insecure' } } });
  const r = await resolveServer({ configDir, ...d });
  assert.equal(r.status, 'blocked');
  assert.equal(r.kind, 'insecure');
  assert.equal(r.url, A.url);
  assert.equal(r.name, '10.0.0.1');
});

test('kanal uyuşmazlığı (channel): sabitleme olsun olmasın blocked/channel, asla ok değil', async () => {
  for (const pinned of [false, true]) {
    const configDir = tmp();
    if (pinned) saveConfig(configDir, { lastServer: 'https://10.9.9.9:3000', serverIdentity: ID1 });
    const d = deps({ servers: [B], table: { [B.url]: { state: 'channel' } } });
    assert.deepEqual(await resolveServer({ configDir, ...d }), { status: 'blocked', kind: 'channel', url: B.url, name: 'b' }, `pinned=${pinned}`);
  }
});

test('channel, insecure\'ten önce bildirilir (araya giren olasılığı daha ciddi)', async () => {
  const OLD = { url: 'http://10.0.0.5:3000', name: 'eski' };
  const d = deps({ servers: [OLD, B], table: { [OLD.url]: { state: 'insecure' }, [B.url]: { state: 'channel' } } });
  const r = await resolveServer({ configDir: tmp(), ...d });
  assert.equal(r.kind, 'channel');
});

test('sağlam bir aday varsa blocked adaylar onu engellemez (ok, otomatik seçim)', async () => {
  const OLD = { url: 'http://10.0.0.5:3000', name: 'eski' };
  const d = deps({
    servers: [OLD, A, B],
    table: { [OLD.url]: { state: 'insecure' }, [A.url]: { state: 'channel' }, [B.url]: { state: 'new', identity: ID1, tlsFingerprint: TLS } },
  });
  assert.deepEqual(await resolveServer({ configDir: tmp(), ...d }), {
    status: 'ok',
    url: B.url,
    identity: ID1,
    tlsFingerprint: TLS,
    name: 'b',
    autoPicked: true,
  });
});

test('sabitlenmiş kimlik başka adreste known ise, hatırlanan adresteki channel onu engellemez', async () => {
  const configDir = tmp();
  saveConfig(configDir, { lastServer: A.url, serverIdentity: ID1 });
  const d = deps({ servers: [A, B], table: { [A.url]: { state: 'channel' }, [B.url]: { state: 'known', identity: ID1, tlsFingerprint: TLS } } });
  assert.deepEqual(await resolveServer({ configDir, ...d }), { status: 'ok', url: B.url, identity: ID1, tlsFingerprint: TLS });
});

test('eski unsupported durumu artık bağlantı üretmez', async () => {
  const d = deps({ servers: [B], table: { [B.url]: { state: 'unsupported' } } });
  assert.deepEqual(await resolveServer({ configDir: tmp(), ...d }), { status: 'manual' });
  const configDir = tmp();
  saveConfig(configDir, { lastServer: A.url });
  const d2 = deps({ table: { [A.url]: { state: 'unsupported' } } });
  assert.deepEqual(await resolveServer({ configDir, ...d2 }), { status: 'manual' });
});
