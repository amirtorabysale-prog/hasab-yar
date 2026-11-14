// فهرست مجوز همهٔ بسته‌های نصب‌شده، از package-lock.json و package.json هر بسته.
//
//   node scripts/license-report.mjs            → جدول markdown روی خروجی
//
// «production» یعنی بسته‌ای که با برنامه به سرور یا مرورگر کاربر می‌رود؛ بقیه فقط ابزار ساخت‌اند.
// آزمون `test/licenses.test.js` همین تابع را صدا می‌زند و مجوز ناسازگار را قرمز می‌کند.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** مجوزهایی که استفادهٔ تجاری و بسته را بی‌شرط انتشار کد خودمان اجازه می‌دهند. */
export const PERMISSIVE = new Set(['MIT', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', '0BSD', 'CC0-1.0', 'BlueOak-1.0.0', 'Unlicense', 'CC-BY-4.0', 'Python-2.0', 'MIT-0']);

export function licenseReport(root = '.') {
  const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'));
  const rows = [];
  for (const [path, entry] of Object.entries(lock.packages || {})) {
    if (!path) continue;
    const name = path.replace(/^.*node_modules\//, '');
    let license = entry.license || '';
    const manifest = join(root, path, 'package.json');
    if (!license && existsSync(manifest)) {
      const data = JSON.parse(readFileSync(manifest, 'utf8'));
      license = typeof data.license === 'string' ? data.license : data.license?.type || (data.licenses || []).map((item) => item.type).join(' OR ');
    }
    rows.push({ name, version: entry.version || '', license: license || 'نامشخص', production: !entry.dev, optional: Boolean(entry.optional) });
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

/** آیا این عبارت مجوز (با OR و AND و پرانتز) با فهرست مجاز می‌خواند. */
export function isPermissive(expression) {
  const parts = String(expression).replace(/[()]/g, ' ').split(/\s+OR\s+/i);
  return parts.some((part) => part.split(/\s+AND\s+/i).every((item) => PERMISSIVE.has(item.trim())));
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) {
  const rows = licenseReport();
  const counts = (list) => Object.entries(list.reduce((map, row) => ({ ...map, [row.license]: (map[row.license] || 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);
  const production = rows.filter((row) => row.production);
  console.log(`بسته‌های production: ${production.length}؛ ابزار ساخت و آزمون: ${rows.length - production.length}\n`);
  console.log('| مجوز | production | ابزار ساخت |\n|---|---|---|');
  const dev = Object.fromEntries(counts(rows.filter((row) => !row.production)));
  const prod = Object.fromEntries(counts(production));
  for (const license of [...new Set([...Object.keys(prod), ...Object.keys(dev)])]) console.log(`| ${license} | ${prod[license] || 0} | ${dev[license] || 0} |`);
  console.log('\n| بستهٔ production | نسخه | مجوز |\n|---|---|---|');
  for (const row of production) console.log(`| ${row.name} | ${row.version} | ${row.license} |`);
  const odd = rows.filter((row) => !isPermissive(row.license));
  console.log(`\nناسازگار یا نامشخص: ${odd.length ? odd.map((row) => `${row.name} (${row.license}${row.production ? '' : '، ابزار ساخت'})`).join('، ') : 'هیچ'}`);
}
