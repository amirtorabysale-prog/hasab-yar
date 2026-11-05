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

test('A015 و خانواده: کدِ کالا یا مشخصهٔ عددی کنارِ نرخِ پولی مبلغ نیست؛ تعداد × نرخ', () => {
  for (const [text, value] of [
    ['۱۰۰ کیلو مستربچ ۳۰۶۰ کیلویی ۱۵۰ هزار تومن به الیاف نمونه فروختیم، نقد به ملت', 15_000_000],
    ['۲۰ عدد لامپ ۱۲۰ وات خریدم عددی ۱۵۰ هزار تومن', 3_000_000],
    ['۵۰ متر لوله ۱۱۰ متری ۸۰ هزار تومن خریدیم', 4_000_000],
    // کلِ صریحِ رقمی پس از واژهٔ کل، کل می‌ماند.
    ['۵۰۰ کیلو مستربچ خریدیم کیلویی ۱۸۰ هزار، جمعا 90000000 تومن', 90_000_000],
  ]) assert.deepEqual(amounts(text), [value], text);
});

test('A015 مسیر فهم: نرخِ واحدِ مدل با تعدادِ گفته‌شده کل می‌شود، نه زمینه', async () => {
  const { validateUnderstanding } = await import('../shared/eventUnderstanding.js');
  const none = { op: null, of: [] };
  const text = '۱۰۰ کیلو مستربچ ۳۰۶۰ کیلویی ۱۵۰ هزار تومن به الیاف نمونه فروختیم، نقد به ملت';
  const { understanding } = validateUnderstanding({
    event: { kind: 'sale', description: '', status: 'done' },
    amounts: [{ id: 'a1', value: 150_000, currency: 'toman', role: 'unit-price', status: 'done', partOf: null, basis: 'explicit', computedFrom: none, evidence: '۱۵۰ هزار تومن' }],
    nonAmountNumbers: [{ value: '۱۰۰', role: 'quantity', evidence: '۱۰۰ کیلو' }, { value: '۳۰۶۰', role: 'other', evidence: '۳۰۶۰ کیلویی' }], dates: [],
    counterparties: [{ id: 'c1', name: 'الیاف نمونه', role: 'customer', evidence: 'الیاف نمونه' }],
    movements: [{ id: 'm1', amountRef: 'a1', direction: 'in', from: { kind: 'counterparty', name: 'الیاف نمونه' }, to: { kind: 'us', name: null }, evidence: 'نقد به ملت' }],
    subject: { what: 'مستربچ', kind: 'goods', use: 'resale', delivered: 'unknown', usefulLifeMonths: null, evidence: 'مستربچ' }, conditions: [], ambiguities: [],
  }, { text, now: new Date('2026-11-05T09:00:00Z'), ledgerBanks: ['mellat'] });
  assert.deepEqual(understanding.amounts.map((item) => [item.value, item.role, item.status]), [[15_000_000, 'total', 'done']]);
  // منفی: نرخِ بی‌تعداد زمینه می‌ماند.
  const bare = validateUnderstanding({ event: { kind: 'purchase', description: '', status: 'done' },
    amounts: [{ id: 'a1', value: 180_000, currency: 'toman', role: 'unit-price', status: 'done', partOf: null, basis: 'explicit', computedFrom: none, evidence: '۱۸۰ هزار تومن' }],
    nonAmountNumbers: [], dates: [], counterparties: [], movements: [], subject: { what: null, kind: null, use: 'unknown', delivered: 'unknown', usefulLifeMonths: null, evidence: null }, conditions: [], ambiguities: [] },
  { text: 'کیلویی ۱۸۰ هزار تومن مستربچ خریدیم', now: new Date('2026-11-05T09:00:00Z') }).understanding;
  assert.equal(bare.amounts[0].status, 'context');
});
