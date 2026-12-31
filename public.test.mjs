import test from 'node:test';
import assert from 'node:assert/strict';
import { createLimiter } from './limits.mjs';
import { spawn } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import { once } from 'node:events';

test('anonymous limits apply per client and reset after a minute', () => {
  const limit = createLimiter();
  for (let i = 0; i < 12; i++) assert.equal(limit('one', false, 100000), true);
  assert.equal(limit('one', false, 100000), false);
  assert.equal(limit('two', false, 100000), true);
  assert.equal(limit('one', false, 160001), true);
});
test('public mode serves without credentials and limits API requests', { timeout: 15000 }, async () => {
  const probe = net.createServer();
  probe.listen(0, '127.0.0.1'); await once(probe, 'listening');
  const port = probe.address().port; await new Promise(r => probe.close(r));
  const child = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, PORT: String(port),
    RENDER_EXTERNAL_HOSTNAME: '', VELO_PUBLIC: '1', VELO_PUBLIC_HOST: 'example.test',
    VELO_ALLOW_ANONYMOUS: '1', VELO_ACCESS_PASSWORD: '' }, stdio: ['ignore','pipe','pipe'] });
  try {
    await Promise.race([once(child.stdout, 'data'), once(child, 'exit').then(() => { throw Error('Server exited'); })]);
    const request = (path, method = 'GET', data) => new Promise((resolve, reject) => {
      const req = http.request({ hostname: '127.0.0.1', port, path, method,
        headers: { Host: 'example.test', ...(data ? { 'Content-Type': 'application/json' } : {}) } },
      res => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
      req.on('error', reject); req.end(data);
    });
    assert.equal(await request('/'), 200);
    for (let i = 0; i < 12; i++) assert.equal(await request('/api/info', 'POST', '{"url":"invalid"}'), 400);
    assert.equal(await request('/api/info', 'POST', '{"url":"invalid"}'), 429);
  } finally { child.kill(); }
});
