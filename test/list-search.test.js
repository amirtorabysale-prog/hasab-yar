import test from 'node:test';
import assert from 'node:assert/strict';
import { matchesQuery, searchText } from '../src/lib/listSearch.js';

/**
 * جست‌وجوی فهرست‌های بلند (کالاها، اشخاص، چک‌ها، کدینگ، انتخاب‌گرهای کالا و شخص).
 * بکاپ پارسیان ۱۳۰۲ کالا آورد؛ نام‌ها با «ي/ك» عربی، رقم لاتین و نیم‌فاصله ذخیره شده‌اند و
 * کاربر با کیبورد فارسی و رقم فارسی می‌نویسد. هر دو باید به هم برسند.
 */
const hit = (fields, query) => matchesQuery(searchText(...fields), query);

test('حروف عربی، رقم فارسی و لاتین، نیم‌فاصله و بزرگیِ حروف لاتین یکسان‌اند', () => {
  assert.ok(hit(['كيسه سفيد 50 كيلويي'], 'کیسه سفید'));
  assert.ok(hit(['کیسه ۵۰ کیلویی'], '50'));
  assert.ok(hit(['کیسه 50 کیلویی'], '۵۰'));
  assert.ok(hit(['مستر‌بچ سفید'], 'مستر بچ'));
  assert.ok(hit(['Masterbatch TiO2'], 'tio2'));
});

test('هر واژه جایی در متن؛ ترتیب مهم نیست؛ چند فیلد با هم', () => {
  assert.ok(hit(['کیسه سفید ۵۰ کیلویی'], 'سفید کیسه'));
  assert.ok(hit(['زرین کار', '09121234567'], 'زرین 0912'));
  assert.ok(hit(['۱۱۰۱', 'صندوق'], '1101 صندوق'));
  assert.ok(!hit(['کیسه سفید'], 'کیسه مشکی'));
  assert.ok(hit(['هر چیزی'], '   '), 'جست‌وجوی خالی همه را نشان می‌دهد');
});

test('فیلدِ تهی یا عددی خطا نمی‌دهد', () => {
  assert.ok(hit([null, undefined, 0, 'چک ۱۲۳'], '123'));
  assert.equal(searchText(null, ''), '');
});

// فاز ۵ آمادگی انتشار (ردیف ۲۳): جست‌وجو یک بار نرمال می‌شود، نه برای هر ردیف.
// تابع تطبیق ساخته‌شده و حافظهٔ یک‌خانه‌ای `matchesQuery` باید همان جواب قبلی را بدهند.
test('queryMatcher و matchesQuery روی همهٔ شکل‌های نوشتن یک جواب می‌دهند', async () => {
  const { queryMatcher } = await import('../src/lib/listSearch.js');
  const rows = ['كيسه سفيد 50 كيلويي', 'مستر‌بچ سفید', 'Masterbatch TiO2', 'زرین کار 09121234567', '۱۱۰۱ صندوق', 'کیسه مشکی'].map((text) => searchText(text));
  for (const query of ['کیسه سفید', '۵۰', 'مستر بچ', 'TIO2', 'زرین 0912', '1101 صندوق', 'کیسه مشکی', '   ', 'ناموجود']) {
    const matches = queryMatcher(query);
    assert.deepEqual(rows.map((row) => matches(row)), rows.map((row) => matchesQuery(row, query)), query);
  }
});

test('حافظهٔ matchesQuery با جست‌وجوهای پشت‌سرهمِ متفاوت قاطی نمی‌شود', () => {
  const row = searchText('کیسه سفید');
  assert.equal(matchesQuery(row, 'سفید'), true);
  assert.equal(matchesQuery(row, 'مشکی'), false);
  assert.equal(matchesQuery(row, 'سفید'), true);
  assert.equal(matchesQuery(searchText('کیسه مشکی'), 'مشکی'), true);
});

test('هزینهٔ یک کلید روی ۲۰ هزار ردیف به اندازهٔ چند includes ساده است، نه نرمال‌سازی هر ردیف', async () => {
  const { queryMatcher } = await import('../src/lib/listSearch.js');
  const rows = Array.from({ length: 20000 }, (_, index) => searchText(`کالای ${index} کیسه سفید`, String(10000 + index)));
  const time = (fn) => { const start = performance.now(); for (let round = 0; round < 5; round += 1) fn(); return performance.now() - start; };
  const plain = time(() => rows.filter((row) => row.includes('سفید') && row.includes('۱۲')));
  const viaMatcher = time(() => rows.filter(queryMatcher('سفيد 12')));
  const viaMatches = time(() => rows.filter((row) => matchesQuery(row, 'سفيد 12')));
  // نسبتی، تا بار دستگاه آزمون را قرمز نکند. پیش از اصلاح نسبت حدود ۳۰ برابر بود.
  assert.ok(viaMatcher < plain * 6 + 5, `queryMatcher ${viaMatcher.toFixed(1)}ms در برابر ${plain.toFixed(1)}ms`);
  assert.ok(viaMatches < plain * 6 + 5, `matchesQuery ${viaMatches.toFixed(1)}ms در برابر ${plain.toFixed(1)}ms`);
});
