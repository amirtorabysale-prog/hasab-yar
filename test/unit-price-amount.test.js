// نرخ یک واحد × تعدادی که همان جمله گفته.
//
// آزمون ۱۱ آبان ۱۴۰۵: «۵۰۰ کیلو مستربچ قرمز از شرکت ماهان کالا نسیه خریدیم کیلویی
// ۱۸۰ هزار تومن» ۱۸۰ هزار تومان خوانده شد، نه ۹۰ میلیون.
// خانواده: «کیلویی»، «عددی»، «متری»، «هر کیلو»، «هرکدام»، تعداد با حروف، با بانک.
// منفی‌ها: نرخ بی‌تعداد (پرسش، نه مبلغ کل)، کلِ صریح کنار نرخ (کل می‌ماند)، تعدادِ
// بی‌نرخ («۳۰ کیلو میوه ۴ میلیون») و جملهٔ عادی دست نمی‌خورند.

import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFinancialText, UNIT_PRICE_ONLY_REASON } from '../shared/parser.js';
import { runVoice } from './helpers/voicePipeline.js';

const amounts = (sentence) => parseFinancialText(sentence, { source: 'voice' }).transactions.map((item) => item.amount);

test('جملهٔ واقعی کاربر: ۵۰۰ کیلو × ۱۸۰ هزار = ۹۰ میلیون، و بی‌پول به صف حسابدار', () => {
  const sentence = '۵۰۰ کیلو مستربچ قرمز از شرکت ماهان کالا نسیه خریدیم کیلویی ۱۸۰ هزار تومن';
  assert.deepEqual(amounts(sentence), [90_000_000]);
  const result = runVoice(sentence);
  assert.ok(result.items.every((item) => item.amount === 90_000_000), JSON.stringify(result.items));
  // از ۱۴ آبان ۱۴۰۵ «نسیه خریدیم» کارت فاکتور خریدِ نسیه است (A017) — آن هم بی‌سطر نقدی.
  assert.equal(result.path, 'invoice');
  assert.ok(result.items.every((item) => item.outcome !== 'post' || item.noCashRow || result.path === 'invoice'), 'خرید نسیه ردیف نقدی نمی‌سازد');
});

test('خانوادهٔ نرخ واحد', () => {
  assert.deepEqual(amounts('۲۰ عدد لامپ خریدم عددی ۱۵۰ هزار تومن'), [3_000_000]);
  assert.deepEqual(amounts('پانصد کیلو گرانول خریدیم هر کیلو ۹۰ هزار تومن'), [45_000_000]);
  assert.deepEqual(amounts('۱۰۰ متر کابل خریدیم متری ۴۵ هزار تومن از بانک ملت'), [4_500_000]);
  assert.deepEqual(amounts('۳ تا کارتن کاغذ خریدیم هرکدام ۲ میلیون تومن'), [6_000_000]);
  assert.deepEqual(amounts('۲ تن ضایعات فروختیم تنی ۱۵ میلیون تومن'), [30_000_000]);
});

test('منفی: نرخ بی‌تعداد مبلغ کل نیست و پرسیده می‌شود', () => {
  const [item] = parseFinancialText('کیلویی ۱۸۰ هزار تومن مستربچ خریدیم', { source: 'voice' }).transactions;
  assert.equal(item.needsReview, true);
  assert.equal(item.reviewReasons[0], UNIT_PRICE_ONLY_REASON);
});

test('منفی: کلِ صریح کنار نرخ همان کل است؛ جمله‌های بی‌نرخ دست نمی‌خورند', () => {
  assert.deepEqual(amounts('۵۰۰ کیلو مستربچ خریدیم کیلویی ۱۸۰ هزار، جمعا ۹۰ میلیون تومن'), [90_000_000]);
  assert.deepEqual(amounts('۳۰ کیلو میوه برای آبدارخانه ۴ میلیون تومن خریدیم'), [4_000_000]);
  assert.deepEqual(amounts('۵ میلیون تومن قبض برق دادیم'), [5_000_000]);
  assert.deepEqual(amounts('حقوق ماهیانه ۱۰ میلیون تومن دادیم'), [10_000_000]);
});
