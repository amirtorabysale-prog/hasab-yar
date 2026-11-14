// بررسی پس از انتشار (`scripts/release-check.mjs`) خودش درست قضاوت می‌کند.
//
// خانواده: سایت سالم همه را می‌گذراند. منفی، هر کدام جدا: نسخهٔ دیگر، CSP با دامنهٔ بیرونی، صفحه با
// منبع بیرونی، سرآیند CORS، بستهٔ فشرده‌نشده، دادهٔ مالی باز بی ورود. هر کدام فقط همان ادعا را قرمز می‌کند.

import test from 'node:test';
import assert from 'node:assert/strict';
import { releaseChecks } from '../scripts/release-check.mjs';

const SHA = 'abcdef1234567890';
function site(overrides = {}) {
  const config = {
    sha: SHA, csp: "default-src 'self'; font-src 'self' data:", html: '<link rel="preload" href="/fonts/Vazirmatn-33.0.3.woff2"><script src="/assets/index-AbC123.js"></script>',
    cors: null, encoding: 'br', transactions: 401, ...overrides,
  };
  const reply = (status, headers = {}, body = '') => new Response(body, { status, headers });
  return async (url) => {
    const path = new URL(url).pathname;
    if (path === '/api/health') return reply(200, { 'x-request-id': 'r1', ...(config.cors ? { 'access-control-allow-origin': config.cors } : {}) }, JSON.stringify({ ok: true, release: { sha: config.sha } }));
    if (path === '/') return reply(200, { 'content-security-policy': config.csp, 'strict-transport-security': 'max-age=31536000', 'x-frame-options': 'DENY' }, config.html);
    if (path.startsWith('/assets/')) return reply(200, { 'cache-control': 'public, max-age=31536000, immutable', ...(config.encoding ? { 'content-encoding': config.encoding } : {}) }, 'x');
    if (path.startsWith('/fonts/')) return reply(200, { 'content-type': 'font/woff2' }, 'wOF2');
    if (path === '/third-party-licenses.txt') return reply(200, {}, 'MIT');
    if (path === '/api/transactions') return reply(config.transactions, { 'cache-control': 'no-store, max-age=0' }, '{}');
    if (path === '/api/security/events') return reply(401, {}, '{}');
    return reply(404);
  };
}
const failed = async (overrides) => (await releaseChecks('https://example.test', SHA, site(overrides))).filter((item) => !item.ok).map((item) => item.name);

test('سایت سالم همهٔ ادعاها را می‌گذراند', async () => {
  const results = await releaseChecks('https://example.test', SHA, site());
  assert.ok(results.length >= 16);
  assert.deepEqual(results.filter((item) => !item.ok), []);
});

test('هر خرابی فقط ادعای خودش را قرمز می‌کند', async () => {
  assert.deepEqual(await failed({ sha: '9999999aaaa' }), ['نسخهٔ روی سایت همان نسخهٔ مورد انتظار است']);
  assert.deepEqual(await failed({ csp: "default-src 'self'; font-src https://fonts.gstatic.com" }), ['سیاست امنیت محتوا هیچ دامنهٔ بیرونی را مجاز نمی‌کند']);
  assert.deepEqual(await failed({ html: '<link href="https://fonts.googleapis.com/css2"><script src="/assets/index-AbC123.js"></script>' }), ['صفحهٔ اصلی هیچ منبعی از دامنهٔ بیرونی بار نمی‌کند']);
  assert.deepEqual(await failed({ cors: '*' }), ['هیچ سرآیند CORS فرستاده نمی‌شود']);
  assert.deepEqual(await failed({ encoding: '' }), ['بستهٔ برنامه فشرده فرستاده می‌شود']);
  assert.deepEqual(await failed({ transactions: 200 }), ['دادهٔ مالی بی ورود ۴۰۱ می‌گیرد']);
});

test('منبع بیرونی داخل توضیح HTML خطا نیست', async () => {
  assert.deepEqual(await failed({ html: '<!-- <link href="https://example.com/x.css"> --><script src="/assets/index-AbC123.js"></script>' }), []);
});
