import test from 'node:test';
import assert from 'node:assert/strict';
import { validateUnderstanding } from '../shared/eventUnderstanding.js';
import { buildUnderstandingPlan } from '../shared/understandingPlan.js';
import { readUnsaidSettlement } from '../shared/eventNature.js';
import { runVoice } from './helpers/voicePipeline.js';

/**
 * خرید و فروشی که جمله از پولش هیچ نگفته — «نقد یا نسیه؟» پرسیده می‌شود، حدس زده نمی‌شود.
 *
 * آزمون زندهٔ ۱۰۰ (A014): «فروش ۲۰۹ میلیون به تابان … با ۱۰ درصد مالیات» نقد فرض می‌شد و
 * «پول به کدام حساب آمد؟» می‌پرسید؛ مسیر بی‌AI دریافتِ نقد ثبت می‌کرد. تصمیم کاربر (۱۴ آبان ۱۴۰۵):
 * بپرسد نقد یا نسیه. مسیر بی‌AI پرسشِ پیش از ثبت ندارد و به صف حسابدار می‌رود، بی‌ردیف نقدی.
 * نام‌ها ساختگی‌اند؛ جملهٔ A014 عین گفتهٔ آزمون است.
 */
const NOW = new Date('2026-11-03T09:00:00.000Z');
const none = { op: null, of: [] };
const amount = (id, value, evidence, extra = {}) => ({ id, value, currency: 'toman', role: 'total', status: 'done', partOf: null, basis: 'explicit', computedFrom: none, evidence, ...extra });
const reading = ({ kind, amounts, name, role, movements = [], status = 'done', category = null }) => ({
  event: { kind, description: '', status }, amounts, nonAmountNumbers: [], dates: [],
  counterparties: name ? [{ id: 'c1', name, role, evidence: name }] : [], movements,
  subject: { what: null, kind: null, use: 'unknown', category, delivered: 'unknown', usefulLifeMonths: null, evidence: null }, conditions: [], ambiguities: [],
});
const plan = (raw, text, answers = {}) => {
  const { understanding } = validateUnderstanding(raw, { text, now: NOW, ledgerBanks: ['ayandeh', 'mellat'] });
  const name = raw.counterparties[0]?.name;
  return buildUnderstandingPlan(understanding, { transcript: text, now: NOW, answers,
    resolution: { counterparties: name ? { c1: { status: 'exact', contactId: 'k1', name } } : {} } });
};
const SETTLE = 'movements.a1-implied.settle';
// مبلغِ همان شاهدِ جمله: «۳۰۰ میلیون» → ۳۰۰٬۰۰۰٬۰۰۰.
const spoken = (text) => { const said = text.match(/([\d۰-۹]+) میلیون/); return [Number(said[1].replace(/[۰-۹]/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(digit))) * 1_000_000, said[0]]; };
const asks = (result) => result.questions.some((item) => item.id === SETTLE);

// خروجیِ واقعیِ مدل روی سایت برای A014 (کش مدل، ۱۴ آبان).
const A014 = 'فروش ۲۰۹ میلیون به تابان بافت دلیجان با ۱۰ درصد مالیات';
const a014 = () => reading({ kind: 'sale', name: 'تابان بافت دلیجان', role: 'customer', category: 'فروش', amounts: [
  amount('a1', 209_000_000, 'فروش ۲۰۹ میلیون'),
  amount('a2', null, 'با ۱۰ درصد مالیات', { role: 'tax', status: 'context' }),
] });

test('A014: فروشِ بی‌حرفِ پول اول «نقد بود یا نسیه؟» می‌پرسد، نه «پول به کدام حساب آمد؟»', () => {
  const result = plan(a014(), A014);
  const question = result.questions.find((item) => item.id === SETTLE);
  assert.ok(question, 'پرسش نقد یا نسیه');
  assert.deepEqual(question.options.map((item) => item.value), ['cash', 'credit', 'mixed']);
  assert.ok(!result.questions.some((item) => /کدام حساب/.test(item.text)));
  assert.equal(result.components.length, 0);
});

test('A014: «نسیه» طلبِ ۲۲۹٫۹ میلیون با ارزش افزودهٔ جدا؛ «نقد» حساب را می‌پرسد؛ «بخشی» حسابدار', () => {
  const credit = plan(a014(), A014, { [SETTLE]: { value: 'credit' } });
  assert.deepEqual(credit.components.map((item) => [item.kind, item.amount]), [['obligation', 229_900_000]]);
  assert.match(credit.components[0].label, /۲۰۹٬۰۰۰٬۰۰۰ \+ ۲۰٬۹۰۰٬۰۰۰ ارزش افزوده/);
  const cash = plan(a014(), A014, { [SETTLE]: { value: 'cash' } });
  assert.ok(cash.questions.some((item) => item.id === 'movements.a1-implied.account'));
  const paid = plan(a014(), A014, { [SETTLE]: { value: 'cash' }, 'movements.a1-implied.account': { valueId: 'bank-1' } });
  assert.deepEqual(paid.components.map((item) => item.kind), ['cash']);
  const mixed = plan(a014(), A014, { [SETTLE]: { value: 'mixed' } });
  assert.equal(mixed.route, 'accountant');
  assert.equal(mixed.components.length, 0);
});

test('خانواده: خرید، دارایی، و هزینه یا درآمدِ داد و ستد با طرفِ نام‌دار — همه می‌پرسند', () => {
  for (const [text, kind, name, role, category] of [
    ['خرید ۲۰ میلیون پارچه از نوین بافت', 'purchase', 'نوین بافت', 'supplier', 'مواد و کالا'],
    ['از نوین بافت ۲۰ میلیون پارچه خریدیم', 'purchase', 'نوین بافت', 'supplier', 'مواد و کالا'],
    ['یه دستگاه دوخت ۳۰۰ میلیون از نوین بافت خریدیم', 'asset-purchase', 'نوین بافت', 'supplier', 'ماشین‌آلات'],
    ['فروختیم به اقای کاوه 50 میلیون', 'sale', 'اقای کاوه', 'customer', 'فروش'],
    ['فاکتور خدمات ۴۰ میلیون برای زرین کار', 'income', 'زرین کار', 'customer', 'خدمات'],
    ['خرید ۸ میلیون لوازم از نوشت افزار سما', 'expense', 'نوشت افزار سما', 'supplier', 'ملزومات اداری'],
    // نامِ شرکتی که واژهٔ بانک دارد، بانک نیست (A017، A082).
    ['فروش ۵۰ میلیون به هومان تجارت', 'sale', 'هومان تجارت', 'customer', 'فروش'],
  ]) {
    const result = plan(reading({ kind, name, role, category, amounts: [amount('a1', ...spoken(text))] }), text);
    assert.ok(asks(result), text);
    const out = result.questions.find((item) => item.id === SETTLE).options[0].label;
    assert.match(out, ['sale', 'income'].includes(kind) ? /آمد/ : /رفت/, text);
  }
});

test('خانواده منفی: پولِ گفته‌شده، بانک، «نسیه»، آینده و هزینهٔ بی‌طرف پرسش نمی‌گیرند', () => {
  for (const [text, kind, name, status = 'done'] of [
    ['فروش ۵۰ میلیون به زرین کار، واریز کرد', 'sale', 'زرین کار'],
    ['فروش ۵۰ میلیون به زرین کار از ملت', 'sale', 'زرین کار'],
    ['۵۰ میلیون به زرین کار فروختیم نقدی', 'sale', 'زرین کار'],
    ['خرید ۲۰ میلیون پارچه از نوین بافت، کارت کشیدیم', 'purchase', 'نوین بافت'],
    ['خرید ۲۰ میلیون پارچه از نوین بافت، پولشو دادیم', 'purchase', 'نوین بافت'],
    ['خرید ۲۰ میلیون پارچه از نوین بافت نسیه', 'purchase', 'نوین بافت'],
    ['قراره ۵۰ میلیون به زرین کار بفروشیم', 'sale', 'زرین کار', 'future'],
    ['قبض برق ۲ میلیون', 'expense', null],
    ['کرایه اقای کاوه ۲ میلیون', 'expense', 'اقای کاوه'],
  ]) {
    const result = plan(reading({ kind, name, role: 'other', status, amounts: [amount('a1', ...spoken(text), status === 'future' ? { status: 'future' } : {})] }), text);
    assert.ok(!asks(result), text);
  }
});

test('مسیر بی‌AI: داد و ستدِ بی‌حرفِ پول به صف حسابدار، بی‌ردیف نقدی؛ پولِ گفته‌شده همان مسیر پیشین', () => {
  for (const text of [
    A014,
    'فروش ۵۰ میلیون به زرین کار',
    '۵۰ میلیون جنس به زرین کار فروختیم',
    'خرید ۲۰ میلیون پارچه از نوین',
    'از نوین ۲۰ میلیون پارچه خریدیم',
    'فروختیم به اقای کاوه 50 میلیون',
    'فروش ۵۰ میلیون به هومان تجارت',
    '۱۰ میلیون مواد از هومان تجارت خریدیم',
  ]) {
    assert.equal(readUnsaidSettlement(text), true, text);
    const result = runVoice(text);
    assert.equal(result.path, 'queued', text);
    assert.ok(result.items.every((item) => item.outcome === 'accountant' && item.noCashRow && item.reason === 'unsaid-settlement'), text);
  }
  for (const text of [
    'فروش ۵۰ میلیون به زرین کار، واریز کرد',
    'فروش ۵۰ میلیون به زرین کار از ملت',
    '۵۰ میلیون به زرین کار فروختیم نقدی',
    'خرید ۲۰ میلیون پارچه از نوین از تجارت',
    'خرید ۲۰ میلیون پارچه از نوین نسیه',
    'قراره ۵۰ میلیون به زرین کار بفروشیم',
    'قیمت فروش ۵۰ میلیون به زرین کار چنده؟',
    'قبض برق ۲ میلیون',
    'خرید ۲ میلیون نوشت افزار',
    'زرین کار ۲۰ میلیون از جنس فاکتور ۱۵۵ رو برگشت داد',
  ]) assert.equal(readUnsaidSettlement(text), false, text);
});
