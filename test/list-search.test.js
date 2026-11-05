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
