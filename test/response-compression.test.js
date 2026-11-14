// فشرده‌سازی پاسخ‌ها.
//
// خانواده: فایل ثابت بزرگ (بستهٔ برنامه)، پاسخ JSON بزرگ، با brotli و با gzip. منفی: مرورگری که
// فشرده‌سازی نمی‌خواهد خام می‌گیرد؛ پاسخ کوچک و قلم woff2 (خودش فشرده) دست نمی‌خورند؛ سرآیند کش
// فایل‌های هش‌دار همان می‌ماند.

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { once } from 'node:events';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { tempDatabase } from './helpers/tempPath.js';

const databasePath = tempDatabase('compression');
const root = dirname(databasePath);
const dist = resolve(root, 'dist');
mkdirSync(resolve(dist, 'assets'), { recursive: true });
mkdirSync(resolve(dist, 'fonts'), { recursive: true });
const bundle = `console.log(${JSON.stringify('حساب‌یار '.repeat(4000))});`;
writeFileSync(resolve(dist, 'index.html'), '<!doctype html><title>حساب‌یار</title>');
writeFileSync(resolve(dist, 'assets', 'index-abc123.js'), bundle);
writeFileSync(resolve(dist, 'fonts', 'Vazirmatn-33.0.3.woff2'), Buffer.concat([Buffer.from('wOF2'), Buffer.alloc(5000, 7)]));

process.chdir(root);
process.env.DATABASE_PATH = databasePath;
process.env.ADMIN_USERNAME = 'compress-owner';
process.env.ADMIN_PASSWORD = 'Feshorde-Sazi-Strong-9931';
process.env.PORT = '0';
process.env.MIGRATION_SNAPSHOTS = 'off';
const { server } = await import(`../server/index.js?compression=${process.pid}`);
if (!server.listening) await once(server, 'listening');
const port = server.address().port;
test.after(() => { server.close(); try { rmSync(root, { recursive: true, force: true }); } catch { /* قفل فایل در ویندوز */ } });

// fetch خودش پاسخ را باز می‌کند و سرآیند را پنهان؛ برای دیدن بایت‌های واقعی از http خام استفاده می‌شود.
function raw(path, { encoding = '', method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolvePromise, reject) => {
    const request = http.request({ host: '127.0.0.1', port, path, method, headers: { ...(encoding ? { 'accept-encoding': encoding } : {}), ...headers } }, (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('end', () => resolvePromise({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks) }));
    });
    request.on('error', reject);
    if (body) request.write(body);
    request.end();
  });
}

test('بستهٔ برنامه با brotli و gzip فشرده می‌رود و همان محتواست؛ کش هش‌دار همان می‌ماند', async () => {
  const br = await raw('/assets/index-abc123.js', { encoding: 'br, gzip' });
  assert.equal(br.headers['content-encoding'], 'br');
  assert.equal(brotliDecompressSync(br.body).toString(), bundle);
  assert.ok(br.body.length < Buffer.byteLength(bundle) / 5, `${br.body.length} از ${Buffer.byteLength(bundle)}`);
  assert.match(br.headers['cache-control'], /max-age=31536000/);
  assert.match(br.headers['cache-control'], /immutable/);
  assert.match(br.headers.vary, /Accept-Encoding/i);
  const gzip = await raw('/assets/index-abc123.js', { encoding: 'gzip' });
  assert.equal(gzip.headers['content-encoding'], 'gzip');
  assert.equal(gunzipSync(gzip.body).toString(), bundle);
});

test('مرورگری که فشرده‌سازی نمی‌خواهد خام می‌گیرد', async () => {
  const plain = await raw('/assets/index-abc123.js');
  assert.equal(plain.headers['content-encoding'], undefined);
  assert.equal(plain.body.toString(), bundle);
});

test('پاسخ کوچک و قلم woff2 فشرده نمی‌شوند', async () => {
  const health = await raw('/api/health', { encoding: 'br, gzip' });
  assert.equal(health.headers['content-encoding'], undefined);
  assert.equal(JSON.parse(health.body.toString()).ok, true);
  const font = await raw('/fonts/Vazirmatn-33.0.3.woff2', { encoding: 'br, gzip' });
  assert.equal(font.headers['content-encoding'], undefined);
  assert.equal(font.body.subarray(0, 4).toString(), 'wOF2');
});

test('پاسخ JSON بزرگ API فشرده می‌رود و no-store می‌ماند', async () => {
  const login = await raw('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'compress-owner', password: 'Feshorde-Sazi-Strong-9931' }) });
  assert.equal(login.status, 200);
  const cookie = login.headers['set-cookie'].map((value) => value.split(';')[0]).join('; ');
  const boot = await raw('/api/bootstrap', { encoding: 'br, gzip', headers: { cookie } });
  assert.equal(boot.status, 200);
  assert.equal(boot.headers['content-encoding'], 'br');
  assert.match(boot.headers['cache-control'], /no-store/);
  assert.equal(typeof JSON.parse(brotliDecompressSync(boot.body).toString()), 'object');
});
