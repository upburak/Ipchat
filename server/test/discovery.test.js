import { test } from 'node:test';
import assert from 'node:assert/strict';
import dgram from 'node:dgram';

const { startDiscovery } = await import('../src/discovery.js');

function ask(port, message, waitMs = 1000) {
  return new Promise((resolve) => {
    const client = dgram.createSocket('udp4');
    const timer = setTimeout(() => {
      client.close();
      resolve(null);
    }, waitMs);
    client.on('message', (msg) => {
      clearTimeout(timer);
      client.close();
      resolve(msg.toString());
    });
    client.send(message, port, '127.0.0.1');
  });
}

test('answers IPCHAT_DISCOVER with app, port and name', async () => {
  const d = await startDiscovery(3000, { udpPort: 0, name: 'test-pc' });
  try {
    const reply = await ask(d.port, 'IPCHAT_DISCOVER');
    assert.deepEqual(JSON.parse(reply), { app: 'ipchat', port: 3000, name: 'test-pc' });
  } finally {
    d.close();
  }
});

test('includes the fingerprint in the reply when given', async () => {
  const fingerprint = 'ab'.repeat(32);
  const d = await startDiscovery(3000, { udpPort: 0, name: 'test-pc', fingerprint });
  try {
    const reply = await ask(d.port, 'IPCHAT_DISCOVER');
    assert.deepEqual(JSON.parse(reply), { app: 'ipchat', port: 3000, name: 'test-pc', fingerprint });
  } finally {
    d.close();
  }
});

test('ignores unrelated packets', async () => {
  const d = await startDiscovery(3000, { udpPort: 0, name: 'test-pc' });
  try {
    assert.equal(await ask(d.port, 'merhaba', 300), null);
  } finally {
    d.close();
  }
});

test('answerQuery never throws, even for source port 0 or a failing send', async () => {
  const { answerQuery } = await import('../src/discovery.js');
  let sent = 0;
  const okSocket = { send: () => { sent++; } };
  const badSocket = { send: () => { throw new Error('ERR_SOCKET_BAD_PORT'); } };
  const reply = Buffer.from('{}');
  assert.doesNotThrow(() => answerQuery(badSocket, reply, Buffer.from('IPCHAT_DISCOVER'), { port: 0, address: '1.2.3.4' }));
  assert.doesNotThrow(() => answerQuery(badSocket, reply, Buffer.from('IPCHAT_DISCOVER'), { port: 5, address: '1.2.3.4' }));
  answerQuery(okSocket, reply, Buffer.from('IPCHAT_DISCOVER'), { port: 0, address: '1.2.3.4' });
  assert.equal(sent, 0);
  answerQuery(okSocket, reply, Buffer.from('IPCHAT_DISCOVER'), { port: 5, address: '1.2.3.4' });
  assert.equal(sent, 1);
});

test('tls: true verilirse yanıtta tls alanı vardır; verilmezse yoktur', async () => {
  const withTls = await startDiscovery(3000, { udpPort: 0, name: 'test-pc', tls: true });
  const without = await startDiscovery(3000, { udpPort: 0, name: 'test-pc' });
  try {
    assert.equal(JSON.parse(await ask(withTls.port, 'IPCHAT_DISCOVER')).tls, true);
    assert.equal('tls' in JSON.parse(await ask(without.port, 'IPCHAT_DISCOVER')), false);
  } finally {
    withTls.close();
    without.close();
  }
});
