// بررسی پس از انتشار، روی سایت واقعی. فقط می‌خواند؛ هیچ چیزی نمی‌نویسد و ورود نمی‌کند.
//
//   npm run release:check                      → سایت اصلی، SHA همین HEAD
//   node scripts/release-check.mjs <url> <sha>
//
// هر سطر یک ادعای چک‌لیست انتشار (`docs/release-checklist.md`) است که از بیرون قابل سنجش است.
import { execFileSync } from 'node:child_process';

const base = String(process.argv[2] || process.env.PRODUCTION_URL || 'https://hasab-yar-production.up.railway.app').replace(/\/$/, '');
const sha = String(process.argv[3] || process.env.EXPECTED_SHA || (() => {
  try { return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(); } catch { return ''; }
})()).toLowerCase();

export async function releaseChecks(baseUrl, expectedSha, fetcher = fetch) {
  const results = [];
  const check = (name, ok, detail = '') => results.push({ name, ok: Boolean(ok), detail: String(detail) });
  const get = (path, headers = {}) => fetcher(baseUrl + path, { headers, redirect: 'manual', signal: AbortSignal.timeout(20_000) });

  const health = await get('/api/health');
  const body = await health.json().catch(() => ({}));
  check('سرور بالا و سالم است', health.status === 200 && body.ok === true, `HTTP ${health.status}`);
  check('نسخهٔ روی سایت همان نسخهٔ مورد انتظار است', !expectedSha || String(body.release?.sha || '').startsWith(expectedSha.slice(0, 7)), `${String(body.release?.sha || 'نامشخص').slice(0, 7)} در برابر ${expectedSha.slice(0, 7) || '—'}`);

  const page = await get('/');
  const html = await page.text();
  const csp = page.headers.get('content-security-policy') || '';
  check('سیاست امنیت محتوا هیچ دامنهٔ بیرونی را مجاز نمی‌کند', csp && !/https?:\/\//.test(csp), csp ? '' : 'سرآیند نیست');
  check('HSTS فعال است', /max-age=\d{7,}/.test(page.headers.get('strict-transport-security') || ''));
  check('صفحه در iframe بار نمی‌شود', page.headers.get('x-frame-options') === 'DENY');
  check('صفحهٔ اصلی هیچ منبعی از دامنهٔ بیرونی بار نمی‌کند', !/(?:href|src)="https?:\/\//.test(html.replace(/<!--[\s\S]*?-->/g, '')));
  check('هیچ سرآیند CORS فرستاده نمی‌شود', !health.headers.get('access-control-allow-origin'));
  check('نام چارچوب سرور پنهان است', !health.headers.get('x-powered-by'));
  check('هر پاسخ شناسهٔ درخواست دارد', Boolean(health.headers.get('x-request-id')));

  const bundle = html.match(/\/assets\/index-[A-Za-z0-9_-]+\.js/)?.[0];
  if (bundle) {
    const asset = await get(bundle, { 'accept-encoding': 'br, gzip' });
    await asset.arrayBuffer();
    check('بستهٔ برنامه فشرده فرستاده می‌شود', ['br', 'gzip'].includes(asset.headers.get('content-encoding')), asset.headers.get('content-encoding') || 'خام');
    check('فایل‌های هش‌دار یک سال کش می‌شوند', /immutable/.test(asset.headers.get('cache-control') || ''));
  } else check('بستهٔ برنامه در صفحهٔ اصلی پیدا شد', false);

  const font = await get('/fonts/Vazirmatn-33.0.3.woff2');
  await font.arrayBuffer();
  check('قلم از سرور خودمان می‌آید', font.status === 200 && /font\/woff2/.test(font.headers.get('content-type') || ''), `HTTP ${font.status}`);
  check('مجوز نرم‌افزارهای متن‌باز سرو می‌شود', (await get('/third-party-licenses.txt')).status === 200);

  const anonymous = await get('/api/transactions');
  check('دادهٔ مالی بی ورود ۴۰۱ می‌گیرد', anonymous.status === 401, `HTTP ${anonymous.status}`);
  const admin = await get('/api/security/events');
  check('رویدادهای امنیتی بی ورود ۴۰۱ می‌گیرد', admin.status === 401, `HTTP ${admin.status}`);
  check('پاسخ API کش نمی‌شود', /no-store/.test(anonymous.headers.get('cache-control') || ''));
  return results;
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) {
  const results = await releaseChecks(base, sha);
  for (const item of results) console.log(`${item.ok ? '✔' : '✖'} ${item.name}${item.detail ? ` (${item.detail})` : ''}`);
  const failed = results.filter((item) => !item.ok).length;
  console.log(`\n${results.length - failed} از ${results.length} درست${failed ? `؛ ${failed} نادرست` : ''} — ${base}`);
  process.exit(failed ? 1 : 0);
}
