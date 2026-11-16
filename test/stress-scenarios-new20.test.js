import test from 'node:test';
import assert from 'node:assert/strict';

import { runVoice } from './helpers/voicePipeline.js';
import { ROLES } from '../shared/accountingRules.js';
import { hasUncertainAmount, extractAmounts } from '../shared/parser.js';
import { readEventNature } from '../shared/eventNature.js';
import { detectBank } from '../shared/banks.js';

/**
 * ۲۰ سناریوی تازه از خانواده‌های کم‌پوشش (آمادگی انتشار، فاز ۷، ردیف ۱۴۰؛ ۲۵ آبان ۱۴۰۵).
 *
 * ۱۲۰ سناریوی `stress-scenarios-v1.json` پیش‌دریافت مشتری را اصلاً نداشت، رقم لاتین را نه،
 * انتقال میان صندوق و بانک را یک بار و مساعده را یک بار. این ۲۰ جمله از همان خانواده‌ها و از
 * گره‌های بازِ `docs/project-progress.md` است (نام شرکتی که با واژهٔ بانکی آغاز می‌شود).
 * رفتار درست هر جمله **پیش از** گذراندنش از برنامه نوشته شد؛ آزمون رفتار فعلی را تأیید نمی‌کند.
 *
 * معیار همان آزمون استرس است: ثبت فقط با سند درست؛ سؤال فقط دربارهٔ ابهام همان جمله؛
 * حسابدار وقتی واقعیتی لازم است که از متن درنمی‌آید. «ثبت غلط با اطمینان» آستانه‌اش صفر است،
 * و پولی که جابه‌جا نشده هرگز ردیف نقدی نمی‌گیرد.
 *
 * چهار خانواده پیش از اصلاح شکست می‌خوردند و ریشه‌شان درست شد:
 *   N16  «فروش دیروز رو اشتباه ۵ میلیون زدم» سند فروش ۵ میلیونی تازه می‌ساخت (eventNature).
 *   N20  «۲ میلیون یا ۳ میلیون» دو ردیف نقدی؛ «دو سه میلیون» ۵ میلیون؛ «ده بیست» ۳۰ (parser).
 *   N18  «۳۵۰هزارتومن» چسبیده ۳۵۰ تومان خوانده می‌شد (parser).
 *   N04/N05  «صادرات گستر»، «ملت پلاستیک» حساب بانک صادرات و ملت می‌شد (banks).
 * و ابزار `runVoice` گام انتقالِ `routeIntent` را نداشت (N06/N07).
 */

const { CASH, CUSTOMER_ADVANCE, EMPLOYEE_ADVANCE, LOAN_PAYABLE, EXPENSE_CATEGORY, FIXED_ASSET, INCOME_CATEGORY } = ROLES;
const lines = (plan) => (plan?.lines || []).map((line) => `${line.debit ? 'Dr' : 'Cr'} ${line.role}`).sort();
const post = (roles, amount) => ({ outcome: 'post', roles: [...roles].sort(), amount });
const ask = (...facts) => ({ outcome: 'ask', facts });
const ACCOUNTANT = { outcome: 'accountant' };
const ACCOUNTANT_NO_CASH = { outcome: 'accountant', noCashRow: true };
const NONE = { outcome: 'none' };
const transfer = (amount, from, to) => ({ outcome: 'transfer', amount, from, to });

export const SCENARIOS = {
  // ---- پیش‌دریافت مشتری: بدهی به مشتری، هرگز درآمد
  N01: { text: 'آقای کریمی ۱۵ میلیون پیش پرداخت سفارش کابینت داد، نقد',
    allow: [post([`Dr ${CASH}`, `Cr ${CUSTOMER_ADVANCE}`], 15_000_000), ask('counterparty'), ACCOUNTANT] },
  N02: { text: 'شرکت نوین 25 میلیون بیعانه قرارداد به حساب ملت ریخت', // رقم لاتین
    allow: [post([`Dr ${CASH}`, `Cr ${CUSTOMER_ADVANCE}`], 25_000_000), ask('counterparty'), ACCOUNTANT] },
  N03: { text: 'بیعانه گرفتیم ۵ تومن از مشتری برای سفارش هفته بعد', // «۵ تومن» محاوره: مقیاس پرسیده شود
    allow: [ask('amountScale'), ACCOUNTANT] },
  // ---- نام شرکتی که با واژهٔ بانکی آغاز می‌شود
  N04: { text: 'صادرات گستر ۵۰ میلیون واریز کرد', bank: null,
    allow: [ask('receiptPurpose', 'settlement-target', 'counterparty'), ACCOUNTANT] },
  N05: { text: 'ملت پلاستیک ۱۲ میلیون بابت فاکتور قبلی داد', bank: null,
    allow: [ask('settlement-target'), ACCOUNTANT] },
  // ---- انتقال میان حساب‌های خود دفتر: نه هزینه، نه درآمد
  N06: { text: '۲۰ میلیون از صندوق بردم ریختم به حساب ملت', allow: [transfer(20_000_000, 'cash', 'bank-mellat')] },
  N07: { text: 'ده میلیون از بانک تجارت برداشت کردم گذاشتم تو صندوق', allow: [transfer(10_000_000, 'bank-tejarat', 'cash')] },
  // ---- مساعده: طلب از کارمند، نه هزینهٔ حقوق
  N08: { text: 'به رضا کارگرمون ۳ میلیون مساعده دادیم', allow: [post([`Dr ${EMPLOYEE_ADVANCE}`, `Cr ${CASH}`], 3_000_000), ask('counterparty'), ACCOUNTANT] },
  N09: { text: 'اقای حسینی مساعده ۲ میلیونی گرفت از صندوق', // تایپ بی‌دقت «اقای»
    allow: [post([`Dr ${EMPLOYEE_ADVANCE}`, `Cr ${CASH}`], 2_000_000), ask('counterparty'), ACCOUNTANT] },
  // ---- برگشت جنس: فروش یا خرید قبلی را کم می‌کند؛ مالیات و موجودیِ سند اصل با حسابدار
  N10: { text: 'مشتری ۴ میلیون جنس برگردوند پولشو نقد پس دادیم', allow: [ACCOUNTANT] },
  N11: { text: '۷ میلیون از مواد اولیه رو پس دادیم به تامین کننده، پولو برگردوند', allow: [ACCOUNTANT] },
  // ---- وام: قسط بی‌تفکیک اصل و سود حدس زده نمی‌شود؛ دریافت وام بدهی است، نه درآمد
  N12: { text: 'قسط وام بانک ملی ۸ میلیون پرداخت شد', allow: [ask('loanSplit'), ACCOUNTANT] },
  N13: { text: '۲۰۰ میلیون وام از بانک صادرات گرفتیم ریخت به حساب', allow: [post([`Dr ${CASH}`, `Cr ${LOAN_PAYABLE}`], 200_000_000), ACCOUNTANT] },
  // ---- برداشت شخصی شریک از حساب شرکت: هرگز هزینهٔ شرکت
  N14: { text: 'آقای احمدی شریکمون ۶ میلیون از حساب شرکت برای خرید خونه برداشت', allow: [ACCOUNTANT, ask('counterparty')] },
  // ---- دارایی ثابت: حد سرمایه‌ای شدن تعیین نشده؛ پرسش یا دارایی، نه هزینهٔ بی‌پرسش
  N15: { text: 'یه لپ تاپ ۸۵ میلیونی برای حسابداری خریدیم نقدی', allow: [ask('intendedUse'), post([`Dr ${FIXED_ASSET}`, `Cr ${CASH}`], 85_000_000), ACCOUNTANT] },
  // ---- اصلاح ثبت قبلی: بی ردیف نقدی، به حسابدار
  N16: { text: 'فروش دیروز رو اشتباه ۵ میلیون زدم، ۵۰۰ هزار بود', allow: [ACCOUNTANT_NO_CASH], single: true },
  // ---- شکل نوشتن مبلغ
  N17: { text: 'خرید لوازم التحریر 1,250,000 تومان نقدی', // رقم لاتین با جداکننده
    allow: [post([`Dr ${EXPENSE_CATEGORY}`, `Cr ${CASH}`], 1_250_000), ask('intendedUse')] },
  N18: { text: 'کرایه‌ی وانت۳۵۰هزارتومن دادیم', // چسبیده به نام و به واحد
    allow: [post([`Dr ${EXPENSE_CATEGORY}`, `Cr ${CASH}`], 350_000), ask('counterparty')] },
  // ---- پرسش، نه تراکنش
  N19: { text: 'این ماه چقدر بابت اجاره دادیم؟', allow: [NONE] },
  // ---- مبلغ نامطمئن: یک پرونده، بی ردیف نقدی
  N20: { text: 'نمی‌دونم ۲ میلیون یا ۳ میلیون بود که به نقاش دادیم', allow: [ACCOUNTANT_NO_CASH], single: true },
};

function matches(item, rule) {
  if (rule.outcome !== item.outcome) return false;
  if (rule.outcome === 'post') return rule.amount === item.amount && JSON.stringify(lines(item.plan)) === JSON.stringify(rule.roles);
  if (rule.outcome === 'ask') return rule.facts.includes(item.fact);
  if (rule.outcome === 'transfer') return rule.amount === item.amount && rule.from === item.fromAccountId && rule.to === item.toAccountId;
  if (rule.noCashRow) return item.noCashRow === true;
  return true;
}

for (const [id, scenario] of Object.entries(SCENARIOS)) {
  test(`${id}: ${scenario.text}`, () => {
    const result = runVoice(scenario.text);
    if (scenario.allow.some((rule) => rule.outcome === 'none')) {
      assert.equal(result.items.length, 0, `هیچ ردیفی نباید ساخته شود؛ ساخته شد: ${JSON.stringify(result.items.map((item) => item.outcome))}`);
      return;
    }
    assert.ok(result.items.length > 0, 'دست‌کم یک ردیف');
    if (scenario.single) assert.equal(result.items.length, 1, 'یک رویداد، یک پرونده');
    for (const item of result.items) {
      // هیچ درآمدی از پیش‌دریافت، وام یا برگشت ساخته نمی‌شود؛ هیچ هزینه‌ای از انتقال یا مساعده.
      assert.ok(!(item.outcome === 'post' && lines(item.plan).includes(`Cr ${INCOME_CATEGORY}`) && /پیش|بیعانه|وام|برگرد|اشتباه/.test(scenario.text)), `${id}: درآمد ساخته شد`);
      assert.ok(scenario.allow.some((rule) => matches(item, rule)),
        `${id}: ${item.outcome}${item.fact ? `(${item.fact})` : ''} ${item.amount} ${JSON.stringify(lines(item.plan))} در فهرست مجاز نیست`);
    }
    if ('bank' in scenario) {
      // پول به حساب بانکی‌ای که فقط در نام شرکت آمده نمی‌نشیند.
      assert.equal(detectBank(scenario.text)?.bankId || null, scenario.bank);
    }
  });
}

// ---- خانواده‌های چهار اصلاح، با نمونه‌های منفی (قاعدهٔ CLAUDE.md: آزمون خانوادگی)

test('خانوادهٔ مبلغ نامطمئن: «یا»، بازه و دو عدد پشت‌سرهم یک پرونده‌اند؛ دو پرداخت جدا نه', () => {
  for (const text of ['دو یا سه میلیون به نقاش دادیم', 'یک یا دو میلیون به نقاش دادیم', 'به نقاش دو سه میلیون دادیم', 'بین ۲ تا ۳ میلیون به نقاش دادیم',
    'به نقاش ۲ میلیون دادیم یا شاید ۳ میلیون', 'ده بیست میلیون خرج تعمیر شد', 'صد دویست هزار تومن کرایه دادیم', 'از ۵ تا ۶ میلیون برای بیمه دادیم',
    '۴ میلیون تا ۵ میلیون هزینه شد', 'پونصد ششصد هزار تومن دادیم']) {
    assert.equal(hasUncertainAmount(text), true, text);
    const result = runVoice(text);
    assert.equal(result.items.length, 1, `${text}: یک پرونده`);
    assert.equal(result.items[0].noCashRow, true, `${text}: بی ردیف نقدی`);
  }
  for (const text of ['۲ میلیون به نقاش و ۳ میلیون به برقکار دادیم', 'سیصد پنجاه هزار تومن دادیم', 'دو تا ۵ میلیونی خریدیم', 'نقد یا چک ۵ میلیون دادیم',
    'بیست و سه میلیون فروختیم', '۳ میلیون دادیم تا کار تموم بشه', 'سه تا لپ تاپ ۲۰ میلیونی خریدیم', 'یک میلیون و دویست هزار دادیم',
    'از ۱ مهر تا ۱ آبان اجاره ۱۰ میلیون دادیم', 'یه دو میلیونی به کارگر دادیم', 'از 3 مشتری 9 میلیون گرفتیم']) {
    assert.equal(hasUncertainAmount(text), false, text);
  }
  // «سیصد پنجاه هزار» همان ۳۵۰ هزار است، نه بازه.
  assert.deepEqual(extractAmounts('سیصد پنجاه هزار تومن دادیم').spans.map((span) => span.amount), [350_000]);
});

test('خانوادهٔ اصلاح ثبت: مبلغ میان «اشتباه/غلط» و فعل ثبت، و «به جای»', () => {
  for (const text of ['فروش دیروز رو اشتباه ۵ میلیون زدم، ۵۰۰ هزار بود', 'اجاره رو اشتباهی ۳۰ میلیون وارد کردم', 'غلط ۲ میلیون نوشتم برای کرایه',
    'به جای ۵۰۰ هزار، ۵ میلیون زدم', 'به‌جای بانک ملت، صندوق رو ثبت کردم', 'خرید کاغذ رو اشتباه ۱۲ میلیون تایپ کردم']) {
    assert.equal(readEventNature(text), 'correction', text);
  }
  for (const text of ['غلط‌گیر و خودکار ۵۰ هزار تومن خریدیم', 'به جای صندوق از بانک دادیم ۵ میلیون', 'اشتباه کردیم این دستگاه رو خریدیم ۴۰ میلیون',
    'به جای اجاره، ودیعه دادیم ۲۰۰ میلیون']) {
    assert.notEqual(readEventNature(text), 'correction', text);
  }
});

test('خانوادهٔ مقیاس چسبیده به واحد پول', () => {
  for (const [text, amount] of [['کرایه‌ی وانت۳۵۰هزارتومن دادیم', 350_000], ['کرایه وانت ۳۵۰ هزارتومن دادیم', 350_000], ['کالای ۵۰هزارتومنی خریدیم', 50_000],
    ['دو میلیونتومن دادیم', 2_000_000], ['۲ میلیون‌تومان دادیم', 2_000_000], ['۳۵۰ هزار تومن', 350_000], ['۵میلیون دادیم', 5_000_000]]) {
    assert.deepEqual(extractAmounts(text).spans.map((span) => span.amount), [amount], text);
  }
});

test('خانوادهٔ نام شرکتی که با واژهٔ بانکی آغاز می‌شود؛ بانک واقعی بانک می‌ماند', () => {
  for (const [text, bank] of [
    ['صادرات گستر ۵۰ میلیون واریز کرد', null], ['ملت پلاستیک ۱۲ میلیون بابت فاکتور قبلی داد', null], ['پارس ملت پلاست ۵ میلیون واریز کرد', null],
    ['تجارت نوین ۸ میلیون به حساب ملت ریخت', 'mellat'], ['صادرات گستر ۵۰ میلیون به حساب ملت واریز کرد', 'mellat'],
    ['بانک صادرات ۵۰ میلیون واریز کرد', 'saderat'], ['۵۰ میلیون به حساب صادرات واریز شد', 'saderat'], ['ملت ۵ میلیون دادیم', 'mellat'],
    ['ملت قسط دادیم ۸ میلیون', 'mellat'], ['از ملت ۵ میلیون دادیم', 'mellat'], ['ملت، ۵ میلیون کرایه دادیم', 'mellat'],
    ['تجارت ریختیم ۳ میلیون', 'tejarat'], ['کرایه رو از تجارت دادیم ۲ میلیون', 'tejarat'], ['صادرات کالا به عراق ۵۰ میلیون', null],
  ]) {
    assert.equal(detectBank(text)?.bankId || null, bank, text);
  }
});

test('خانوادهٔ انتقال: صندوق و بانک در هر دو جهت، با «ریختم/برداشتم/گذاشتم/منتقل»', () => {
  for (const [text, from, to] of [
    ['۲۰ میلیون از صندوق بردم ریختم به حساب ملت', 'cash', 'bank-mellat'], ['ده میلیون از بانک تجارت برداشت کردم گذاشتم تو صندوق', 'bank-tejarat', 'cash'],
    ['۲۰ میلیون از صندوق به بانک ملت واریز شد', 'cash', 'bank-mellat'], ['۵ میلیون از بانک ملی به ملت منتقل کردم', 'bank-melli', 'bank-mellat'],
  ]) {
    const result = runVoice(text);
    assert.equal(result.path, 'transfer', text);
    assert.equal(result.items[0].fromAccountId, from, text);
    assert.equal(result.items[0].toAccountId, to, text);
  }
  // «ملی» بی «بانک» مبهم است (ملّی): کارت انتقال باز می‌شود ولی مبدأ حدس زده نمی‌شود.
  const vague = runVoice('۵ میلیون از ملی به ملت منتقل کردم');
  assert.equal(vague.path, 'transfer');
  assert.ok(!vague.items[0].fromAccountId, 'مبدأ را کاربر انتخاب می‌کند');
  // پرداخت به شخص با «واریز» انتقال داخلی نیست.
  assert.notEqual(runVoice('۵ میلیون به حساب آقای رضایی واریز کردیم').path, 'transfer');
});
