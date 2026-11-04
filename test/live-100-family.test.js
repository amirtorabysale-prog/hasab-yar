import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { tempDatabase, removeTempDatabase } from './helpers/tempPath.js';
import { validateUnderstanding } from '../shared/eventUnderstanding.js';
import { buildUnderstandingPlan } from '../shared/understandingPlan.js';
import { detectBank } from '../shared/banks.js';
import { canonicalCounterpartyName } from '../shared/counterpartyIdentity.js';

/**
 * آزمون زندهٔ ۱۰۰ تراکنش (۱۲ آبان ۱۴۰۵) — ریشه‌های ۱، ۲ و ۵.
 *
 * ۱. «آینده» نام بانک است، نه زمان، وقتی دفتر بانک آینده دارد.
 * ۲. حساب بانکیِ ورودی از پارسیان نوع بانک را از نامش می‌گیرد («بانک اينده …»).
 * ۵. «شرکت محترم X» همان X است و پرداخت به طرفِ «شبیه» با بدهیِ باز اول «همان است؟» می‌پرسد.
 * نام‌ها ساختگی‌اند؛ شکل جمله‌ها عین گفته‌های آزمون است.
 */
const NOW = new Date('2026-11-03T09:00:00.000Z');
const none = { op: null, of: [] };
const blank = () => ({
  event: { kind: 'expense', description: '', status: 'done' }, amounts: [], nonAmountNumbers: [], dates: [], counterparties: [], movements: [],
  subject: { what: null, kind: null, use: 'unknown', delivered: 'unknown', usefulLifeMonths: null, evidence: null }, conditions: [], ambiguities: [],
});
const amount = (id, value, evidence, extra = {}) => ({ id, value, currency: null, role: 'total', status: 'done', partOf: null, basis: 'explicit', computedFrom: none, evidence, ...extra });

// خروجیِ مدل در آزمون زنده: «آینده» قید زمان خوانده شد، شرط «قول» و وضعیت future.
const futureReading = (text, value, evidence, ayandehEvidence) => ({
  ...blank(), event: { kind: 'expense', description: '', status: 'future' },
  amounts: [amount('a1', value, evidence, { status: 'future' })],
  conditions: [{ kind: 'promise', text: 'پرداخت در آینده', affects: ['a1'], evidence: ayandehEvidence }],
});
const understand = (raw, text, ledgerBanks = ['ayandeh', 'mellat']) => validateUnderstanding(raw, { text, now: NOW, ledgerBanks }).understanding;

test('ریشهٔ ۱: «آینده»ِ نام بانک، پرداخت انجام‌شده است — در هر شکل گفتن', () => {
  for (const [text, value, evidence, said] of [
    ['واریز به حساب ظریف‌نما بابت خرید پیگمنت ۱۰۴ میلیون و ۵۰۰ از آینده', 104_500_000, '۱۰۴ میلیون و ۵۰۰', 'از آینده'],
    ['از نگین‌آبی ۲۹۱ میلیون و ۴۰۰ گرفتیم آینده', 291_400_000, '۲۹۱ میلیون و ۴۰۰', 'گرفتیم آینده'],
    ['از آینده ۵ میلیون رفت ملت بابت مدیریت نقدینگی', 5_000_000, '۵ میلیون', 'از آینده'],
    ['نوشت افزار سما ۲۰۰ هزار تومن از آینده', 200_000, '۲۰۰ هزار تومن', 'از آینده'],
    ['زرین‌کار 250000000 تومان واریز کرد آینده', 250_000_000, '250000000 تومان', 'واریز کرد آینده'],
    ['واس پارس‌نو صد میلیون از آینده زدیم', 100_000_000, 'صد میلیون', 'از آینده زدیم'],
    ['۳۰۰ میلیون ریخت به حساب اینده', 300_000_000, '۳۰۰ میلیون', 'به حساب اینده'],
  ]) {
    const result = understand(futureReading(text, value, evidence, said), text);
    assert.equal(result.conditions.length, 0, text);
    assert.equal(result.amounts[0].status, 'done', text);
    assert.equal(result.event.status, 'done', text);
  }
});

test('ریشهٔ ۱ منفی: «ماه آینده»، «در آینده» و دفتر بی‌بانک آینده زمان می‌مانند', () => {
  for (const [text, said, banks] of [
    ['ماه آینده ۲۰ میلیون به آقای کاوه می‌دیم', 'ماه آینده', ['ayandeh']],
    ['در آینده ۲۰ میلیون به آقای کاوه می‌دیم', 'در آینده', ['ayandeh']],
    ['از آینده ۲۰ میلیون میدیم اگه جنس برسه', 'اگه جنس برسه', ['ayandeh']],
    ['از آینده ۲۰ میلیون دادیم', 'از آینده', ['mellat']],
  ]) {
    const result = understand(futureReading(text, 20_000_000, '۲۰ میلیون', said), text, banks);
    assert.equal(result.amounts[0].status, 'future', text);
  }
  // «بانک آینده» در جمله کافی است، حتی وقتی دفتر هنوز نوع بانک را نمی‌داند.
  const named = 'از بانک آینده ۲۰ میلیون دادیم';
  assert.equal(understand(futureReading(named, 20_000_000, '۲۰ میلیون', 'از بانک آینده'), named, []).amounts[0].status, 'done');
});

test('ریشهٔ ۱: «از آینده» به‌تنهایی مبلغ نیست', () => {
  const text = 'تعمیر دستگاه ۲ میلیون شد از آینده';
  const raw = { ...blank(), amounts: [amount('a1', 2_000_000, '۲ میلیون'), amount('a2', 1, 'از آینده')] };
  const result = understand(raw, text);
  assert.equal(result.amounts.find((item) => item.id === 'a2').accepted, false);
  assert.equal(result.amounts.find((item) => item.id === 'a1').accepted, true);
});

test('ریشهٔ ۲: نام حساب بانکی پارسیان نوع بانک را می‌دهد، با «ي» عربی و بی‌«آ»', () => {
  for (const [name, bankId] of [
    ['بانک اينده 0101219326003', 'ayandeh'], ['بانک آینده', 'ayandeh'],
    ['بانک ملت 9614525051', 'mellat'], ['بانک صادرات 0340077083004', 'saderat'],
  ]) assert.equal(detectBank(name)?.bankId, bankId, name);
  assert.equal(detectBank('صندوق دفتر')?.bankId ?? null, null);
});

test('ریشهٔ ۲: ترمیم دفتر قدیمی فقط bank_id تهی را پر می‌کند', async () => {
  const path = tempDatabase('repair-banks');
  process.env.DATABASE_PATH ||= tempDatabase('repair-banks-control');
  const { repairAccountBanks } = await import('../server/db/core.js');
  const database = new DatabaseSync(path);
  try {
    database.exec("CREATE TABLE accounts (id TEXT PRIMARY KEY, name TEXT, kind TEXT, bank_id TEXT)");
    const insert = database.prepare('INSERT INTO accounts (id,name,kind,bank_id) VALUES (?,?,?,?)');
    insert.run('b1', 'بانک اينده 0101', 'bank', null);
    insert.run('b2', 'بانک ملت 9614', 'bank', 'tejarat'); // انتخاب کاربر
    insert.run('b3', 'حساب جاری شماره ۲', 'bank', null);
    insert.run('c1', 'صندوق آینده‌نگر', 'cash', null);
    assert.equal(repairAccountBanks(database, 'k1'), 1);
    assert.equal(repairAccountBanks(database, 'k1'), 0, 'یک بار برای هر دفتر');
    const banks = Object.fromEntries(database.prepare('SELECT id,bank_id FROM accounts').all().map((row) => [row.id, row.bank_id]));
    assert.deepEqual(banks, { b1: 'ayandeh', b2: 'tejarat', b3: null, c1: null });
  } finally { database.close(); removeTempDatabase(path); }
});

test('ریشهٔ ۵: پیشوندِ احترام نام را عوض نمی‌کند', () => {
  for (const name of ['شرکت محترم زرین‌کار', 'محترم زرین‌کار', 'جناب زرین‌کار', 'شرکت زرین‌کار']) {
    assert.equal(canonicalCounterpartyName(name), canonicalCounterpartyName('زرین‌کار'), name);
  }
  assert.notEqual(canonicalCounterpartyName('محترمی'), canonicalCounterpartyName('زرین‌کار'));
});

test('ریشهٔ ۵: پرداخت یا دریافت از طرفِ «شبیه» با سند باز، اول «همان است؟» می‌پرسد', () => {
  for (const [text, direction, docDirection] of [
    ['۵۰ میلیون به آروین پیشه دادیم از ملت', 'out', 'payable'],
    ['آروین پیشه ۵۰ میلیون به ملت واریز کرد', 'in', 'receivable'],
  ]) {
    const raw = {
      ...blank(), event: { kind: 'settlement', description: '', status: 'done' },
      amounts: [amount('a1', 50_000_000, '۵۰ میلیون')],
      counterparties: [{ id: 'c1', name: 'آروین پیشه', role: 'supplier', evidence: 'آروین پیشه' }],
      movements: [{ id: 'm1', amountRef: 'a1', direction, from: { kind: direction === 'out' ? 'us' : 'counterparty', name: null }, to: { kind: direction === 'out' ? 'counterparty' : 'bank', name: null }, evidence: text }],
    };
    const { understanding } = validateUnderstanding(raw, { text, now: NOW });
    const candidate = { id: 'k-arvin', name: 'شرکت آروین پیشه صنعت' };
    const resolution = (documents) => ({
      counterparties: { c1: { status: 'similar', contactId: null, name: 'آروین پیشه', candidates: [candidate] } },
      endpoints: { [direction === 'out' ? 'm1.from' : 'm1.to']: { status: 'resolved', accountId: 'mellat-1' } },
      documents: { 'k-arvin': documents },
    });
    const asked = buildUnderstandingPlan(understanding, { transcript: text, now: NOW, resolution: resolution([{ kind: 'obligation', id: 'o1', direction: docDirection, remaining: 80_000_000, reference: 'مانده' }]) })
      .questions.find((item) => item.id === 'counterparties.c1');
    assert.match(asked?.text || '', /همان/, text);
    assert.deepEqual(asked.options.map((option) => option.value), ['k-arvin', 'new']);
    // منفی: طرفِ قطعی («resolved») پرسش «همان است؟» ندارد.
    const sure = buildUnderstandingPlan(understanding, { transcript: text, now: NOW, resolution: { ...resolution([]), counterparties: { c1: { status: 'resolved', contactId: 'k-arvin', name: 'آروین پیشه', candidates: [] } } } })
      .questions.find((item) => /همان «/.test(item.text || ''));
    assert.equal(sure, undefined, text);
  }
});

test('«تحلیل کن» در دفتر بزرگ: کد یا نامِ حساب به‌جای شناسه، به همان حساب می‌رسد؛ مبهم و ناپیدا رد می‌شود', async () => {
  const { catalogResolver } = await import('../server/accountingReviewAi.js');
  const resolve = catalogResolver([
    ['uuid-bank', '10101', 'بانک اينده 0101'],
    ['uuid-cash', '10102', 'صندوق'],
    ['uuid-a', '60101', 'هزینه حمل'],
    ['uuid-b', '60102', 'هزینه حمل'], // نام تکراری
  ]);
  for (const [said, id] of [['uuid-bank', 'uuid-bank'], ['10101', 'uuid-bank'], ['۱۰۱۰۱', 'uuid-bank'], ['101-01', 'uuid-bank'],
    ['بانک اینده 0101', 'uuid-bank'], ['صندوق', 'uuid-cash'], [10102, 'uuid-cash']]) assert.equal(resolve(said), id, String(said));
  for (const said of ['هزینه حمل', '99999', 'بانک آینده', '', null]) assert.equal(resolve(said), null, String(said));
});

// ریشهٔ ۴: مدل جهت و طرف‌ها را با هم برعکس نوشت؛ حرف اضافهٔ بانکِ خودمان داور است.
const flowOf = (text, kind, value, evidence, direction, from, to) => validateUnderstanding({
  ...blank(), event: { kind, description: '', status: 'done' }, amounts: [amount('a1', value, evidence)],
  movements: [{ id: 'm1', amountRef: 'a1', direction, from, to, evidence: text }],
}, { text, now: NOW, ledgerBanks: ['ayandeh', 'mellat', 'saderat'] }).understanding.movements[0];
const side = (kind, name = null) => ({ kind, name });

test('ریشهٔ ۴: «از <بانک ما>» پول رفته و «به <بانک ما>» پول آمده، هر طور که مدل طرف‌ها را چیده باشد', () => {
  for (const [text, kind, value, evidence, wrong, from, to, expected] of [
    ['اقای کاوه راننده ۲ میلیون و ۲۰۰ کرایه گرفت از آینده', 'revenue', 2_200_000, '۲ میلیون و ۲۰۰', 'in', side('counterparty', 'اقای کاوه'), side('bank', 'آینده'), 'out'],
    ['مشاوره ناصر کاوه این ماه ۷ میلیون از ملت', 'sale', 7_000_000, '۷ میلیون', 'in', side('counterparty', 'ناصر کاوه'), side('bank', 'ملت'), 'out'],
    ['مشاوره ناصر کاوه این ماه 7 میلیون از حساب ملت', 'sale', 7_000_000, '7 میلیون', 'in', side('bank', 'ملت'), side('us'), 'out'],
    ['۱۰۰ میلیون به امید نوین از آینده واریز شد', 'sale', 100_000_000, '۱۰۰ میلیون', 'in', side('counterparty', 'امید نوین'), side('bank', 'آینده'), 'out'],
    ['شرکت ترمه‌گل ۳۰۰ میلیون ریخت به آینده', 'prepayment', 300_000_000, '۳۰۰ میلیون', 'out', side('bank', 'آینده'), side('counterparty', 'شرکت ترمه‌گل'), 'in'],
    ['مجید ۴ میلیون و ۸۰۰ به ملت ریخت بابت فاکتور ۱۵۸', 'expense', 4_800_000, '۴ میلیون و ۸۰۰', 'out', side('bank', 'ملت'), side('counterparty', 'مجید'), 'in'],
    ['زرین‌کار ۵۰ میلیون تومن به حساب صادرات واریز کرد', 'purchase', 50_000_000, '۵۰ میلیون تومن', 'out', side('bank', 'صادرات'), side('counterparty', 'زرین‌کار'), 'in'],
  ]) {
    const movement = flowOf(text, kind, value, evidence, wrong, from, to);
    assert.equal(movement.direction, expected, text);
    const [ours, theirs] = expected === 'out' ? [movement.from, movement.to] : [movement.to, movement.from];
    assert.equal(ours.kind, 'bank', text);
    assert.notEqual(theirs.kind, 'bank', text);
  }
});

test('ریشهٔ ۴ منفی: وام، انتقال میان حساب‌ها، «به ما»، فعلِ واریزِ طرف با «از بانک» و جملهٔ بی‌بانک دست نمی‌خورند', () => {
  for (const [text, kind, direction, from, to] of [
    ['از ملت ۲۰۰ میلیون وام گرفتیم', 'loan-received', 'in', side('counterparty', 'ملت'), side('bank', 'ملت')],
    ['از آینده ۵ میلیون رفت ملت', 'transfer', 'out', side('bank', 'آینده'), side('bank', 'ملت')],
    ['از آینده به ملت ۵ میلیون زدیم', 'transfer', 'out', side('bank', 'آینده'), side('bank', 'ملت')],
    ['اقای کاوه ۵ میلیون از ملت به حساب ما ریخت', 'sale', 'in', side('counterparty', 'اقای کاوه'), side('bank', 'ملت')],
    ['اقای کاوه ۵ میلیون از ملت واریز کرد', 'sale', 'in', side('counterparty', 'اقای کاوه'), side('bank', 'ملت')],
    ['۵ میلیون به ملت ریختیم', 'other', 'out', side('cash'), side('bank', 'ملت')],
    ['۵ میلیون از اقای کاوه گرفتیم', 'sale', 'in', side('counterparty', 'اقای کاوه'), side('cash')],
    ['۵ میلیون به فروشگاه ملت دادیم', 'expense', 'out', side('cash'), side('counterparty', 'فروشگاه ملت')],
  ]) {
    assert.equal(flowOf(text, kind, 5_000_000, text.match(/(?:۲۰۰|۵) میلیون/)[0], direction, from, to).direction, direction, text);
  }
});

test('ریشهٔ ۴: نقشهٔ سند از جهتِ درست‌شده پیروی می‌کند', () => {
  for (const [text, kind, value, evidence, direction, from, to, type] of [
    ['اقای کاوه راننده ۲ میلیون و ۲۰۰ کرایه گرفت از آینده', 'revenue', 2_200_000, '۲ میلیون و ۲۰۰', 'in', side('counterparty', 'اقای کاوه'), side('bank', 'آینده'), 'expense'],
    ['شرکت ترمه‌گل ۳۰۰ میلیون ریخت به آینده', 'prepayment', 300_000_000, '۳۰۰ میلیون', 'out', side('bank', 'آینده'), side('counterparty', 'شرکت ترمه‌گل'), 'income'],
  ]) {
    const { understanding } = validateUnderstanding({
      ...blank(), event: { kind, description: '', status: 'done' }, amounts: [amount('a1', value, evidence)],
      movements: [{ id: 'm1', amountRef: 'a1', direction, from, to, evidence: text }],
    }, { text, now: NOW, ledgerBanks: ['ayandeh'] });
    const result = buildUnderstandingPlan(understanding, { transcript: text, now: NOW, resolution: { endpoints: { 'm1.from': { status: 'resolved', accountId: 'b' }, 'm1.to': { status: 'resolved', accountId: 'b' } } } });
    assert.deepEqual(result.components.map((item) => item.item.type), [type], text);
  }
});

test('«تحلیل کن»: شناسهٔ بانک یا شخص به حساب دفتر کلِ همان منبع می‌رسد؛ سرفصل در خانهٔ اشتباه جابه‌جا می‌شود؛ ناپیدا می‌گوید کدام', async () => {
  const { catalogResolver, parseReviewProposal } = await import('../server/accountingReviewAi.js');
  // [id, code, name, type, normalSide, sourceKind, sourceKey, chartAccountId]
  const ledger = catalogResolver([
    ['L-bank', '1010101', 'بانک اينده', 'asset', 'debit', 'account', 'acc-ayandeh', 'C-bank'],
    ['L-recv', '1030001', 'طلب زرین‌کار', 'asset', 'debit', 'contact', 'k-zarin', 'C-recv'],
    ['L-pay', '3010001', 'بدهی زرین‌کار', 'liability', 'credit', 'contact', 'k-zarin', 'C-pay'],
    ['L-single', '3010002', 'بدهی کاوه', 'liability', 'credit', 'contact', 'k-kaveh', 'C-pay'],
  ], { sourceKeyIndex: 6 });
  const chart = catalogResolver([['C-bank', '10101', 'بانک‌ها'], ['C-income', '61001', 'درآمد خدمات']]);
  assert.equal(ledger('acc-ayandeh'), 'L-bank');
  assert.equal(ledger('k-kaveh'), 'L-single');
  assert.equal(ledger('k-zarin'), null, 'شخص با دو حساب: حدس نه');
  const parse = (lines) => parseReviewProposal(JSON.stringify({ summary: '', explanation: '', questions: [], lines }), 5_000_000, ledger, chart);
  const moved = parse([
    { role: 'cash', key: null, accountId: 'acc-ayandeh', chartAccountId: null, debit: 5_000_000, credit: 0 },
    { role: 'income-category', key: null, accountId: 'C-income', chartAccountId: null, debit: 0, credit: 5_000_000 },
  ]).lines;
  assert.equal(moved[0].accountId, 'L-bank');
  assert.equal(moved[1].chartAccountId, 'C-income');
  assert.equal(moved[1].accountId, undefined);
  assert.throws(() => parse([
    { role: 'cash', key: null, accountId: 'k-zarin', chartAccountId: null, debit: 5_000_000, credit: 0 },
    { role: 'income-category', key: null, accountId: null, chartAccountId: 'C-income', debit: 0, credit: 5_000_000 },
  ]), (error) => error.code === 'AI_PLAN_INVALID' && /accountId: k-zarin/.test(error.message));
});

// ریشهٔ ۳: «تحلیل کن» در دفتر ریالی سند را تومانی می‌ساخت.
test('ریشهٔ ۳: جمعی که درست یک‌دهمِ مبلغ رویدادِ دفتر ریالی است به ریال برمی‌گردد؛ بقیه دست نمی‌خورند', async () => {
  const { parseReviewProposal } = await import('../server/accountingReviewAi.js');
  const parse = (debit, amount, ledgerUnit, extra = {}) => parseReviewProposal(JSON.stringify({ summary: '', explanation: '', questions: [], ...extra, lines: [
    { role: 'expense-category', key: 'حمل', accountId: null, chartAccountId: null, debit, credit: 0 },
    { role: 'cash', key: null, accountId: null, chartAccountId: null, debit: 0, credit: debit },
  ] }), amount, new Set(), new Set(), { ledgerUnit }).lines.map((line) => line.debit + line.credit);
  assert.deepEqual(parse(2_200_000, 22_000_000, 'rial'), [22_000_000, 22_000_000], 'تومانِ گفته‌شده در دفتر ریالی');
  assert.deepEqual(parse(22_000_000, 22_000_000, 'rial'), [22_000_000, 22_000_000], 'ریالِ درست');
  assert.deepEqual(parse(4_400_000, 22_000_000, 'rial'), [4_400_000, 4_400_000], 'بخشی از مبلغ: حدس نه');
  assert.deepEqual(parse(2_200_000, 22_000_000, 'toman'), [2_200_000, 2_200_000], 'دفتر تومانی');
  // فاکتور با کالا: جمع کالا هم ریالی می‌شود.
  const { parseReviewProposal: again } = await import('../server/accountingReviewAi.js');
  const withItem = again(JSON.stringify({ summary: '', explanation: '', questions: [], inventoryItems: [{ productId: null, name: 'پیگمنت', unit: 'کیلو', quantity: 10, total: 1_000_000 }], lines: [
    { role: 'inventory-asset', key: null, accountId: null, chartAccountId: null, debit: 1_000_000, credit: 0 },
    { role: 'payable', key: null, accountId: null, chartAccountId: null, debit: 0, credit: 1_000_000 },
  ] }), 10_000_000, new Set(), new Set(), { ledgerUnit: 'rial' });
  assert.equal(withItem.inventoryItems[0].total, 10_000_000);
});

test('ریشهٔ ۳: پرداختِ گفته‌شده در پیشنهاد قاعده‌ای بخشودگی مشروط، در دفتر ریالی ریال است', async () => {
  const { setAmountUnitResolver } = await import('../shared/amountUnit.js');
  const { conditionalPaymentProposal } = await import('../shared/reviewSettlement.js');
  const text = '۸۰ میلیون به شرکت قیاسی بدهکار بودیم، امروز ۵۰ میلیون پرداخت کردیم، گفت اگر ۱۰ میلیون دیگر بدهید، ۲۰ میلیون باقی‌مانده را می‌بخشم.';
  try {
    setAmountUnitResolver(() => 'rial');
    assert.deepEqual(conditionalPaymentProposal(text)?.lines.map((line) => line.debit + line.credit), [500_000_000, 500_000_000]);
    setAmountUnitResolver(() => 'toman');
    assert.deepEqual(conditionalPaymentProposal(text)?.lines.map((line) => line.debit + line.credit), [50_000_000, 50_000_000]);
  } finally { setAmountUnitResolver(null); }
});

// ریشهٔ ۶: «هنوز ندادیم / پرداخت نکردیم» با خدمت یا کالای گرفته‌شده بدهی است. خروجی مدل عینِ سایت.
const unpaid = (text, raw, answers = {}) => {
  const { understanding } = validateUnderstanding(raw, { text, now: NOW });
  const counterparties = Object.fromEntries(understanding.counterparties.map((item, index) => [item.id, { status: 'exact', contactId: `k${index}`, name: item.name }]));
  return { understanding, plan: buildUnderstandingPlan(understanding, { transcript: text, now: NOW, answers, resolution: { counterparties } }) };
};
const haul = (text, kind = 'other', negation = 'هنوز ندادیم', subjectKind = 'service') => ({
  ...blank(), event: { kind, description: 'حمل بار', status: 'future' },
  amounts: [amount('a1', 5_000_000, '۵ میلیون', { role: 'other', status: 'future', currency: 'toman' })],
  counterparties: [{ id: 'c1', name: 'پلی‌نو', role: 'other', evidence: 'از پلی‌نو' }, { id: 'c2', name: 'مهرداد کاوه', role: 'other', evidence: 'مهرداد کاوه' }],
  movements: [{ id: 'm1', amountRef: 'a1', direction: 'none', from: { kind: 'unknown', name: null }, to: { kind: 'unknown', name: null }, evidence: '۵ میلیون' }],
  subject: { what: 'حمل بار', kind: subjectKind, use: 'internal', delivered: 'unknown', usefulLifeMonths: null, evidence: 'حمل بار' },
  conditions: [{ kind: 'negation', text: negation, affects: ['a1'], evidence: negation }],
});

test('ریشهٔ ۶: خدمتِ گرفته‌شده با «هنوز ندادیم» بدهی است؛ با چند نام، طرفش پرسیده می‌شود', () => {
  for (const [text, negation] of [
    ['حمل بار از پلی‌نو به کارخونه، مهرداد کاوه ۵ میلیون، هنوز ندادیم', 'هنوز ندادیم'],
    ['حمل بار از پلی‌نو به کارخونه مهرداد کاوه 5 میلیون هنوز پرداخت نکردیم', 'هنوز پرداخت نکردیم'],
    ['حمل بار از پلی‌نو به کارخونه، مهرداد کاوه ۵ میلیون، پولشو هنوز ندادیم', 'هنوز ندادیم'],
  ]) {
    const first = unpaid(text, haul(text, 'other', negation));
    assert.equal(first.understanding.event.kind, 'expense', text);
    const asked = first.plan.questions.find((item) => item.id === 'parties.a1');
    assert.deepEqual(asked?.options.map((option) => option.label), ['پلی‌نو', 'مهرداد کاوه'], text);
    const done = unpaid(text, haul(text, 'other', negation), { 'parties.a1': { value: 'c2' } }).plan;
    assert.deepEqual(done.components.map((item) => [item.kind, item.item.type, item.amount, item.item.contactName]), [['obligation', 'expense', 5_000_000, 'مهرداد کاوه']], text);
  }
});

test('ریشهٔ ۶: آینهٔ طلب و یک نام — «هنوز نداده» طلب است و نام تنها بی‌پرسش', () => {
  const text = 'تعمیر دستگاه برای مهرداد کاوه ۵ میلیون، هنوز پولشو نداده';
  const raw = { ...haul(text, 'other', 'هنوز پولشو نداده'), counterparties: [{ id: 'c2', name: 'مهرداد کاوه', role: 'other', evidence: 'مهرداد کاوه' }],
    subject: { what: 'تعمیر دستگاه', kind: 'service', use: 'internal', delivered: 'unknown', usefulLifeMonths: null, evidence: 'تعمیر دستگاه' } };
  const { understanding, plan } = unpaid(text, raw);
  assert.equal(understanding.event.kind, 'income');
  assert.deepEqual(plan.components.map((item) => [item.kind, item.item.type, item.item.contactName]), [['obligation', 'income', 'مهرداد کاوه']]);
});

test('ریشهٔ ۶ منفی: سفارش، «قراره» بی‌تحویل، رویداد بی‌موضوع و قراردادِ بی‌پول سند نمی‌سازند', () => {
  for (const [text, negation, subjectKind] of [
    ['حمل بار رو سفارش دادیم، مهرداد کاوه ۵ میلیون، هنوز ندادیم', 'هنوز ندادیم', 'service'],
    ['قراره حمل بار رو مهرداد کاوه انجام بده، ۵ میلیون، هنوز ندادیم', 'هنوز ندادیم', 'service'],
    ['مهرداد کاوه ۵ میلیون، هنوز ندادیم', 'هنوز ندادیم', 'other'],
  ]) {
    const raw = haul(text, 'other', negation, subjectKind);
    if (subjectKind === 'other') raw.subject = { ...raw.subject, what: null, evidence: null };
    const { understanding, plan } = unpaid(text, raw);
    assert.equal(understanding.event.kind, 'other', text);
    assert.equal(plan.components.length, 0, text);
  }
});

test('ریشهٔ ۶: «۳۰۰ تومن» با رقم — خوانش ۳۰۰ هزار مدل پذیرفته می‌شود، همیشه با ابهام مقیاس', () => {
  const text = 'آگهی روزنامه نوین ۳۰۰ تومن، فاکتورش اومد هنوز پرداخت نکردیم';
  const raw = {
    ...blank(), event: { kind: 'expense', description: '', status: 'future' },
    amounts: [amount('a1', 300_000, 'آگهی روزنامه نوین ۳۰۰ تومن', { status: 'future', currency: 'toman' }),
      amount('a2', 300_000, 'هنوز پرداخت نکردیم', { role: 'future-payment', status: 'future', currency: 'toman' })],
    counterparties: [{ id: 'c1', name: 'روزنامه نوین', role: 'other', evidence: 'آگهی روزنامه نوین' }],
    movements: [{ id: 'm1', amountRef: 'a2', direction: 'out', from: { kind: 'us', name: null }, to: { kind: 'counterparty', name: 'روزنامه نوین' }, evidence: 'هنوز پرداخت نکردیم' }],
    subject: { what: 'آگهی روزنامه نوین', kind: 'service', use: 'internal', delivered: 'unknown', usefulLifeMonths: null, evidence: 'آگهی روزنامه نوین' },
    conditions: [{ kind: 'negation', text: 'هنوز پرداخت نکردیم', affects: ['a2'], evidence: 'هنوز پرداخت نکردیم' }],
  };
  const { understanding, plan } = unpaid(text, raw);
  const a1 = understanding.amounts.find((item) => item.id === 'a1');
  assert.equal(a1.accepted, true);
  assert.equal(a1.value, 300_000);
  assert.equal(a1.scaleAmbiguous, true);
  assert.deepEqual(plan.components.map((item) => [item.kind, item.item.type, item.amount, item.item.amountScaleAmbiguous]), [['obligation', 'expense', 300_000, true]]);
  // خوانشِ ۳۰۰ هم پذیرفته است و همان ابهام را دارد؛ ۳۰ هزار یا ۳ میلیون نه.
  const read = (value) => validateUnderstanding({ ...blank(), amounts: [amount('a1', value, '۳۰۰ تومن')] }, { text: 'کرایه ۳۰۰ تومن دادیم', now: NOW }).understanding.amounts[0];
  assert.deepEqual([read(300).accepted, read(300).scaleAmbiguous], [true, true]);
  assert.equal(read(30_000).accepted, false);
  assert.equal(read(3_000_000).accepted, false);
  assert.equal(validateUnderstanding({ ...blank(), amounts: [amount('a1', 300_000, '۳۰۰ هزار تومن')] }, { text: 'کرایه ۳۰۰ هزار تومن دادیم', now: NOW }).understanding.amounts[0].scaleAmbiguous, false);
});
