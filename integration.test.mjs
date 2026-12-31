import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import { once } from 'node:events';
import { tools } from './catalog.mjs';

test('server serves tool pages and converts a WAV file', { timeout: 45000 }, async () => {
  const probe = net.createServer();
  probe.listen(0, '127.0.0.1'); await once(probe, 'listening');
  const port = probe.address().port; await new Promise(resolve => probe.close(resolve));
  const child = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, PORT: String(port),
    VELO_PUBLIC: '', RENDER_EXTERNAL_HOSTNAME: '' }, stdio: ['ignore','pipe','pipe'] });
  let errors = ''; child.stderr.on('data', b => errors += b);
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Server did not start: ' + errors)), 10000);
      child.stdout.on('data', () => { clearTimeout(timer); resolve(); });
      child.on('exit', code => { clearTimeout(timer); reject(Error('Server exited ' + code + ': ' + errors)); });
    });
    const base = 'http://127.0.0.1:' + port;
    for (const path of ['/', '/tools', ...tools.map(t => t.path), '/tools.js', '/catalog.mjs', '/text-tools.mjs']) {
      const r = await fetch(base + path); assert.equal(r.status, 200, path);
    }
    const bad = await fetch(base + '/api/photos', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'http://127.0.0.1/' }) });
    assert.equal(bad.status, 400);
    // A short silent PCM WAV fixture.
    const wav = Buffer.alloc(44 + 16000);
    wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
    wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28);
    wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
    wav.write('data', 36); wav.writeUInt32LE(16000, 40);
    const r = await fetch(base + '/api/convert?target=mp3', { method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' }, body: wav });
    assert.equal(r.status, 200, await (r.ok ? Promise.resolve('') : r.text()));
    assert.ok((await r.arrayBuffer()).byteLength > 100);
  } finally { child.kill(); }
});
