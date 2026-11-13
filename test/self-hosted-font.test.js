// قلم از سرور خودمان: مرورگر کاربر برای باز کردن برنامه به هیچ دامنهٔ بیرونی درخواست نمی‌دهد.
//
// خانواده: هر راهی که مرورگر را به بیرون می‌فرستد — link در index.html، گرهٔ ساختهٔ main.jsx،
// @import و url() در CSS، و دامنهٔ مجاز در CSP. منفی: فایل قلم و مجوزش در مخزن‌اند و
// @font-face به همان فایل نسخه‌دار اشاره می‌کند که index.html پیش‌بارگذاری می‌کند.

import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { setSecurityHeaders } from '../server/security.js';

const read = (path) => readFileSync(path, 'utf8');
const EXTERNAL = /https?:\/\/(?!127\.0\.0\.1|localhost)[a-z0-9.-]+/gi;

test('index.html، main.jsx و styles.css هیچ منبعی از دامنهٔ بیرونی بار نمی‌کنند', () => {
  const html = read('index.html').replace(/<!--[\s\S]*?-->/g, '');
  const loaders = [...html.matchAll(/<(?:link|script|img|iframe)[^>]*(?:href|src)="([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(loaders.filter((url) => /^https?:|^\/\//.test(url)), []);
  assert.doesNotMatch(read('src/main.jsx').replace(/\/\/.*$/gm, ''), /fonts\.googleapis|fonts\.gstatic/);
  const css = read('src/styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.deepEqual(css.match(/@import[^;]*;/g) || [], []);
  assert.deepEqual([...css.matchAll(/url\(([^)]+)\)/g)].map((match) => match[1]).filter((url) => EXTERNAL.test(url)), []);
});

test('CSP هیچ دامنهٔ بیرونی را مجاز نمی‌کند', () => {
  const headers = {};
  setSecurityHeaders({ setHeader: (name, value) => { headers[name] = value; } }, { production: true });
  assert.deepEqual(headers['Content-Security-Policy'].match(EXTERNAL) || [], []);
  assert.match(headers['Content-Security-Policy'], /font-src 'self' data:/);
});

test('فایل قلم و مجوزش در مخزن‌اند و همه به همان فایل نسخه‌دار اشاره می‌کنند', () => {
  const file = '/fonts/Vazirmatn-33.0.3.woff2';
  assert.ok(existsSync(`public${file}`));
  assert.ok(statSync(`public${file}`).size > 50_000);
  assert.equal(readFileSync(`public${file}`).subarray(0, 4).toString('latin1'), 'wOF2', 'woff2 واقعی');
  assert.match(read('public/fonts/Vazirmatn-OFL.txt'), /SIL OPEN FONT LICENSE/i);
  assert.ok(read('index.html').includes(`href="${file}" crossorigin`));
  assert.ok(read('src/styles.css').includes(`url('${file}')`));
  assert.match(read('src/styles.css'), /font-weight: 100 900;[^}]*font-display: swap/);
});
