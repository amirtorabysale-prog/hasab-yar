import test from 'node:test';
import assert from 'node:assert/strict';
import { validateUnderstanding } from '../shared/eventUnderstanding.js';
import { buildUnderstandingPlan } from '../shared/understandingPlan.js';
import { readGoodsReturn } from '../shared/eventNature.js';
import { runVoice } from './helpers/voicePipeline.js';

/**
 * برگشتِ جنس از فروش یا به خرید — با حسابدار (تصمیم کاربر، ۱۴ آبان ۱۴۰۵؛ آزمون زندهٔ ۱۰۰، A081 و A082).
 *
 * مالیات، موجودی و بهای تمام‌شدهٔ سندِ اصل را حسابدار از فاکتور اصل برمی‌گرداند. پیش‌تر مسیر بی‌AI
 * «… برگشت داد، از طلبش کم شد» را مستقیم از طلب کم می‌کرد و «مشتری ۵ میلیون جنس برگشت داد» را دریافت
 * پول می‌خواند؛ مسیر فهم کنار پروندهٔ حسابدار «بدهی ۲۰ میلیون به زرلیف» پیشنهاد می‌داد. نام‌ها ساختگی‌اند.
 */
const none = { op: null, of: [] };
const amount = (id, value, evidence, extra = {}) => ({ id, value, currency: 'toman', role: 'total', status: 'done', partOf: null, basis: 'explicit', computedFrom: none, evidence, ...extra });
const reading = (kind, name, role, value, evidence, direction) => ({
  event: { kind, description: '', status: 'done' }, amounts: [amount('a1', value, evidence)], nonAmountNumbers: [], dates: [],
  counterparties: [{ id: 'c1', name, role, evidence: name }],
  movements: [{ id: 'm1', amountRef: 'a1', direction, from: direction === 'in' ? { kind: 'counterparty', name } : { kind: 'us', name: null }, to: direction === 'in' ? { kind: 'us', name: null } : { kind: 'counterparty', name }, evidence }],
  subject: { what: 'جنس', kind: 'goods', use: 'resale', category: 'مواد و کالا', delivered: 'yes', usefulLifeMonths: null, evidence: 'جنس' }, conditions: [], ambiguities: [],
});
const plan = (raw, text) => {
  const { understanding } = validateUnderstanding(raw, { text, now: new Date('2026-11-03T09:00:00Z'), ledgerBanks: ['ayandeh', 'mellat'] });
  return buildUnderstandingPlan(understanding, { transcript: text, now: new Date('2026-11-03T09:00:00Z'),
    resolution: { counterparties: { c1: { status: 'exact', contactId: 'k1', name: raw.counterparties[0].name } } } });
};

const RETURNS = [
  // جمله‌های آزمون زنده، عیناً.
  ['زرلیف ۲۰ میلیون از جنس فاکتور ۱۵۵ رو برگشت داد، از طلبش کم شد', 'customer'],
  ['۱۰ میلیون از مواد هومان تجارت رو مرجوع کردیم', 'supplier'],
  ['مشتری ۵ میلیون جنس برگشت داد', 'customer'],
  ['جنسای زرین کار رو پس فرستادیم ۸ میلیون', 'supplier'],
  ['اقای کاوه ۳ میلیون از بار دیروز رو برگشت زد', 'customer'],
  ['برگشت از فروش ۸ میلیون از زرین کار', 'customer'],
  ['برگشت از خرید 8 میلیون به نوین بافت', 'supplier'],
  ['کالای مرجوعی اقای کاوه ۲ میلیون', 'customer'],
];
const NOT_RETURNS = [
  'چک زرین کار ۲۰ میلیون برگشت خورد',
  'چک ۲۰ میلیونی رو زرین کار برگشت داد',
  '۵ میلیون برگشت از تنخواه خانم کریمی',
  'قراره ۵ میلیون جنس برگردونیم',
  'فروش ۵۰ میلیون به زرین کار',
  'اقای کاوه برگشت سر کار، ۲ میلیون مساعده گرفت',
];

test('برگشتِ جنس در هر شکلِ گفتن خوانده می‌شود؛ چک، تنخواه و آینده نه', () => {
  for (const [text] of RETURNS) assert.equal(readGoodsReturn(text), true, text);
  for (const text of NOT_RETURNS) assert.equal(readGoodsReturn(text), false, text);
});

test('مسیر فهم: برگشت با حسابدار — هر نوع و جهتی که مدل گفته باشد، بی‌پیشنهاد و بی‌پرسش', () => {
  // خروجیِ واقعیِ مدل برای A081: «بدهی، پول جابه‌جا نشده». برای A082: پرداخت به هومان.
  for (const [text, role] of RETURNS) {
    const value = 20_000_000;
    for (const [kind, direction] of [['refund', 'none'], ['refund', 'out'], ['sale', 'in'], ['purchase', 'out'], ['expense', 'none']]) {
      const result = plan(reading(kind, 'زرین کار', role, value, text.match(/[\d۰-۹]+ میلیون/)[0], direction), text);
      assert.equal(result.route, 'accountant', `${text} / ${kind}`);
      assert.deepEqual([result.components.length, result.questions.length], [0, 0], `${text} / ${kind}`);
    }
  }
});

test('مسیر بی‌AI: برگشت با حسابدار، بی‌ردیفِ پرداخت‌شده؛ چک همان کارت چک', () => {
  for (const [text] of RETURNS) {
    const result = runVoice(text);
    assert.ok(result.items.length && result.items.every((item) => item.outcome === 'accountant'), `${text} → ${JSON.stringify(result.items.map((item) => item.outcome))}`);
  }
  assert.equal(runVoice('چک زرین کار ۲۰ میلیون برگشت خورد').path, 'cheque-action');
});
