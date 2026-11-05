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

// دور دوم روی سایت (۱۳ آبان ۱۴۰۵): خروجی ذخیره‌شدهٔ مدل، عیناً، با نام‌های ساختگی.
const siteCase = (text, raw) => {
  const { understanding, violations } = validateUnderstanding({ ...blank(), ...raw }, { text, now: NOW, ledgerBanks: ['ayandeh', 'mellat', 'saderat'] });
  const counterparties = Object.fromEntries(understanding.counterparties.map((item, index) => [item.id, { status: 'exact', contactId: `k${index}`, name: item.name }]));
  const endpoints = Object.fromEntries(understanding.movements.flatMap((item) => [[`${item.id}.from`, { status: 'resolved', accountId: `acc-${item.from.name || item.from.kind}` }], [`${item.id}.to`, { status: 'resolved', accountId: `acc-${item.to.name || item.to.kind}` }]]));
  return { understanding, violations, plan: buildUnderstandingPlan(understanding, { transcript: text, now: NOW, resolution: { counterparties, endpoints } }) };
};

test('سایت A051: «از آینده ۵ میلیون رفت ملت» انتقال میان دو حساب ماست، نه پرداخت از ملت', () => {
  const text = 'از آینده ۵ میلیون رفت ملت بابت مدیریت نقدینگی';
  const { understanding, plan } = siteCase(text, {
    event: { kind: 'other', description: '', status: 'future' },
    amounts: [amount('a1', 5_000_000, '۵ میلیون', { role: 'fee', status: 'future' })],
    counterparties: [{ id: 'c1', name: 'ملت', role: 'bank', evidence: 'ملت' }],
    movements: [{ id: 'm1', amountRef: 'a1', direction: 'out', from: { kind: 'us', name: null }, to: { kind: 'counterparty', name: 'ملت' }, evidence: 'از آینده ۵ میلیون رفت ملت' }],
    subject: { what: 'مدیریت نقدینگی', kind: 'service', use: 'internal', delivered: 'unknown', usefulLifeMonths: null, evidence: 'مدیریت نقدینگی' },
  });
  assert.deepEqual(understanding.movements.map((item) => [item.direction, item.from.name, item.to.name]), [['transfer', 'آینده', 'ملت']]);
  assert.deepEqual(plan.components.map((item) => [item.kind, item.fromAccountId, item.toAccountId]), [['transfer', 'acc-آینده', 'acc-ملت']]);
});

test('سایت A080: «تعمیر شد از آینده» پرداخت از آینده است، نه بدهی', () => {
  const text = 'کولینگ تاور از نادر سلیمانی ۲ میلیون تعمیر شد از آینده';
  const { understanding, plan } = siteCase(text, {
    event: { kind: 'other', description: '', status: 'conditional' },
    amounts: [amount('a1', 2_000_000, '۲ میلیون', { role: 'other', status: 'future' })],
    counterparties: [{ id: 'c1', name: 'نادر سلیمانی', role: 'other', evidence: 'نادر سلیمانی' }],
    movements: [{ id: 'm1', amountRef: 'a1', direction: 'none', from: { kind: 'unknown', name: null }, to: { kind: 'unknown', name: null }, evidence: text }],
    subject: { what: 'کولینگ تاور', kind: 'asset', use: 'internal', delivered: 'unknown', usefulLifeMonths: null, evidence: 'کولینگ تاور' },
    conditions: [{ kind: 'condition', text: 'از آینده', affects: ['a1'], evidence: 'از آینده' }],
  });
  assert.deepEqual(understanding.movements.map((item) => [item.direction, item.from.kind, item.from.name, item.to.name]), [['out', 'bank', 'آینده', 'نادر سلیمانی']]);
  assert.deepEqual(plan.components.map((item) => item.kind), ['cash']);
});

test('سایت A080 منفی: «هنوز ندادیم»، «ماه بعد» و «به <بانک>» حرکتِ بی‌جابه‌جایی را پرداخت نمی‌کنند', () => {
  for (const text of ['تعمیر دستگاه ۲ میلیون شد از آینده، هنوز ندادیم', 'تعمیر دستگاه ۲ میلیون از آینده ماه بعد میدیم', 'تعمیر دستگاه ۲ میلیون از آینده به ملت']) {
    const { understanding } = siteCase(text, {
      event: { kind: 'other', description: '', status: 'future' },
      amounts: [amount('a1', 2_000_000, '۲ میلیون', { role: 'other', status: 'future' })],
      movements: [{ id: 'm1', amountRef: 'a1', direction: 'none', from: { kind: 'unknown', name: null }, to: { kind: 'unknown', name: null }, evidence: text }],
    });
    assert.notEqual(understanding.movements[0].direction, 'out', text);
  }
});

test('سایت A093 و A087: «پرداختِ آینده»ای که فقط از نام بانک آمده، پرداختِ امروز است', () => {
  const single = 'واس امید نوین صد میلیون از آینده زدیم';
  const a093 = siteCase(single, {
    event: { kind: 'other', description: '', status: 'future' },
    amounts: [amount('a1', 100_000_000, 'صد میلیون', { role: 'future-payment', status: 'future' })],
    counterparties: [{ id: 'c1', name: 'امید نوین', role: 'other', evidence: 'امید نوین' }],
    movements: [{ id: 'm1', amountRef: 'a1', direction: 'out', from: { kind: 'us', name: null }, to: { kind: 'counterparty', name: 'امید نوین' }, evidence: single }],
  });
  assert.deepEqual(a093.understanding.amounts.map((item) => [item.role, item.status]), [['paid-now', 'done']]);
  assert.deepEqual(a093.plan.components.map((item) => [item.kind, item.amount]), [['cash', 100_000_000]]);
  const multi = 'امروز از آینده:\nکرایه کاوه ۵ میلیون\nپست ۲۰۰ هزار تومن\n۱۰۰ میلیون به امید نوین';
  const lines = [['a1', 5_000_000, 'کرایه کاوه ۵ میلیون', 'کاوه'], ['a2', 200_000, 'پست ۲۰۰ هزار تومن', 'پست'], ['a3', 100_000_000, '۱۰۰ میلیون به امید نوین', 'امید نوین']];
  const a087 = siteCase(multi, {
    event: { kind: 'other', description: '', status: 'mixed' },
    amounts: lines.map(([id, value, evidence]) => amount(id, value, evidence, { role: 'future-payment', status: 'future' })),
    counterparties: lines.map(([id, , , name]) => ({ id: `c-${id}`, name, role: 'other', evidence: name })),
    movements: lines.map(([id, , evidence, name]) => ({ id: `m-${id}`, amountRef: id, direction: 'out', from: { kind: 'us', name: null }, to: { kind: 'counterparty', name }, evidence })),
  });
  assert.deepEqual(a087.understanding.amounts.map((item) => item.status), ['done', 'done', 'done']);
  // منفی: «پرداختِ آینده» واقعی.
  const later = 'صد میلیون از آینده ماه بعد به امید نوین میدیم';
  const kept = siteCase(later, { amounts: [amount('a1', 100_000_000, 'صد میلیون', { role: 'future-payment', status: 'future' })] }).understanding.amounts[0];
  assert.deepEqual([kept.role, kept.status], ['future-payment', 'future']);
});

test('سایت A002: «انتقال» به یک شخص پرداخت است؛ انتقال میان دو حساب ما انتقال می‌ماند', () => {
  const text = '۱۰۰ میلیون به امید نوین از آینده واریز شد';
  const { understanding, plan } = siteCase(text, {
    event: { kind: 'transfer', description: '', status: 'done' },
    amounts: [amount('a1', 100_000_000, '۱۰۰ میلیون')],
    counterparties: [{ id: 'c1', name: 'امید نوین', role: 'other', evidence: 'امید نوین' }],
    movements: [{ id: 'm1', amountRef: 'a1', direction: 'transfer', from: { kind: 'us', name: 'از آینده' }, to: { kind: 'counterparty', name: 'امید نوین' }, evidence: 'به امید نوین از آینده واریز شد' }],
  });
  assert.deepEqual(understanding.movements.map((item) => [item.direction, item.from.kind, item.from.name, item.to.name]), [['out', 'bank', 'آینده', 'امید نوین']]);
  assert.deepEqual(plan.components.map((item) => item.kind), ['cash']);
  const both = '۱۲۰ میلیون از آینده به صادرات منتقل شد';
  const transfer = siteCase(both, {
    event: { kind: 'transfer', description: '', status: 'done' }, amounts: [amount('a1', 120_000_000, '۱۲۰ میلیون')],
    movements: [{ id: 'm1', amountRef: 'a1', direction: 'transfer', from: { kind: 'bank', name: 'آینده' }, to: { kind: 'bank', name: 'صادرات' }, evidence: both }],
  });
  assert.equal(transfer.understanding.movements[0].direction, 'transfer');
});

test('سایت A010: دریافت از طرفِ «شبیه» با ماندهٔ جهتِ مخالف هم اول «همان است؟» می‌پرسد؛ بی‌مانده نه', () => {
  const text = 'از نگار رز ۲۹۱ میلیون و ۴۰۰ گرفتیم آینده';
  for (const kind of ['sale', 'other']) {
    const { understanding } = validateUnderstanding({
      ...blank(), event: { kind, description: '', status: 'done' },
      amounts: [amount('a1', 291_400_000, '۲۹۱ میلیون و ۴۰۰')],
      counterparties: [{ id: 'c1', name: 'نگار رز', role: 'customer', evidence: 'از نگار رز' }],
      movements: [{ id: 'm1', amountRef: 'a1', direction: 'in', from: { kind: 'counterparty', name: 'نگار رز' }, to: { kind: 'bank', name: 'آینده' }, evidence: text }],
    }, { text, now: NOW, ledgerBanks: ['ayandeh'] });
    const plan = (documents) => buildUnderstandingPlan(understanding, { transcript: text, now: NOW, resolution: {
      counterparties: { c1: { status: 'similar', contactId: null, name: 'نگار رز', candidates: [{ id: 'k-negar', name: 'شرکت محترم صنایع نساجی نگار رز' }] } },
      endpoints: { 'm1.to': { status: 'resolved', accountId: 'b' } }, documents: { 'k-negar': documents },
    } });
    const opposite = plan([{ kind: 'ledger-balance', id: 'x', direction: 'payable', remaining: 296_969_999, reference: 'مانده' }]);
    assert.match(opposite.questions.find((item) => item.id === 'counterparties.c1')?.text || '', /همان/, kind);
    assert.equal(opposite.components.length, 0, kind);
    const settled = plan([{ kind: 'ledger-balance', id: 'x', direction: 'payable', remaining: 0, reference: 'مانده' }]);
    assert.ok(!settled.questions.some((item) => /همان «/.test(item.text || '')), `${kind}: بی‌مانده`);
  }
});

test('سایت A010: نامزدِ «شبیه» با ماندهٔ خالص (حتی بستانکار) بی‌سندِ باز هم پرسیده می‌شود؛ ماندهٔ صفر نه', () => {
  const text = 'از نگار رز ۲۹۱ میلیون و ۴۰۰ گرفتیم آینده';
  const { understanding } = validateUnderstanding({
    ...blank(), event: { kind: 'sale', description: '', status: 'done' },
    amounts: [amount('a1', 291_400_000, '۲۹۱ میلیون و ۴۰۰', { role: 'received-now' })],
    counterparties: [{ id: 'c1', name: 'نگار رز', role: 'customer', evidence: 'از نگار رز' }],
    movements: [{ id: 'm1', amountRef: 'a1', direction: 'in', from: { kind: 'counterparty', name: 'نگار رز' }, to: { kind: 'bank', name: 'آینده' }, evidence: text }],
  }, { text, now: NOW, ledgerBanks: ['ayandeh'] });
  const plan = (candidateBalance) => buildUnderstandingPlan(understanding, { transcript: text, now: NOW, resolution: {
    counterparties: { c1: { status: 'similar', contactId: null, name: 'نگار رز', candidates: [{ id: 'k-negar', name: 'شرکت محترم صنایع نساجی نگار رز' }], candidateBalance } },
    endpoints: { 'm1.to': { status: 'resolved', accountId: 'b' } }, documents: { 'k-negar': [] },
  } });
  assert.match(plan(-296_969_999).questions.find((item) => item.id === 'counterparties.c1')?.text || '', /همان/);
  assert.match(plan(5_000_000).questions.find((item) => item.id === 'counterparties.c1')?.text || '', /همان/);
  assert.ok(!plan(0).questions.some((item) => /همان «/.test(item.text || '')));
});

// A040 و A062: «پیش» بودنی که فقط از نام بانک آینده آمد. خروجی مدل عینِ سایت، نام‌ها ساختگی.
const advanceCase = (text, kind, direction, from, to, role = 'received-now', status = 'done', subject = blank().subject, conditions = []) => siteCase(text, {
  event: { kind, description: '', status },
  amounts: [amount('a1', text.includes('۲۰۰') ? 200_000 : text.includes('۳۰۰') ? 300_000_000 : 5_000_000, text.includes('۲۰۰') ? '۲۰۰ تومن' : text.includes('۳۰۰') ? '۳۰۰ میلیون' : '۵ میلیون', { role, status })],
  counterparties: [{ id: 'c1', name: from.name || to.name, role: 'other', evidence: from.name || to.name }],
  movements: [{ id: 'm1', amountRef: 'a1', direction, from, to, evidence: text }],
  subject, conditions,
});

test('سایت A040 و A062: «از آینده» پیش‌پرداخت نیست؛ هزینهٔ امروز است', () => {
  const freight = advanceCase('کرایه مهرداد کاوه ۵ میلیون از آینده واریز شد', 'advance-received', 'in',
    { kind: 'counterparty', name: 'مهرداد کاوه' }, { kind: 'us', name: null }, 'received-now', 'done',
    { what: 'کرایه', kind: 'service', use: 'internal', delivered: 'unknown', usefulLifeMonths: null, evidence: 'کرایه' });
  assert.equal(freight.understanding.event.kind, 'expense');
  assert.deepEqual(freight.plan.components.map((item) => [item.kind, item.item?.type]), [['cash', 'expense']]);
  const stationery = advanceCase('نوشت افزار نوین ۲۰۰ تومن از آینده', 'advance-received', 'in',
    { kind: 'counterparty', name: 'نوشت افزار نوین' }, { kind: 'us', name: null }, 'received-now', 'future', blank().subject,
    [{ kind: 'promise', text: 'از آینده', affects: ['a1'], evidence: 'از آینده' }]);
  assert.equal(stationery.understanding.event.kind, 'expense');
  assert.ok(!['supplier-advance', 'prepaid-asset'].includes(stationery.plan.components[0]?.item?.paymentPurpose), 'پیش‌پرداخت نه');
});

test('سایت A040 منفی: پیش‌پرداختِ واقعی با «از آینده» همان پیش‌پرداخت می‌ماند', () => {
  for (const text of [
    'اجاره ۶ ماه کارخونه از اول آذر ۳۰۰ میلیون به آقای حکیم از آینده دادیم',
    'بیعانه ۳۰۰ میلیون به آقای حکیم از آینده دادیم',
    'پیش پرداخت ۳۰۰ میلیون به آقای حکیم از آینده دادیم',
    '۳۰۰ میلیون علی الحساب به آقای حکیم از آینده دادیم',
  ]) {
    const result = advanceCase(text, 'advance-paid', 'out', { kind: 'bank', name: 'آینده' }, { kind: 'counterparty', name: 'آقای حکیم' }, 'paid-now');
    assert.equal(result.understanding.event.kind, 'advance-paid', text);
  }
  // دفتری که بانک آینده ندارد و جمله «بانک آینده» نگفته: «از آینده» شاید واقعاً «برای آینده» باشد.
  const text = '۵ میلیون از آینده به آقای کاوه دادیم';
  const { understanding } = validateUnderstanding({ ...blank(), event: { kind: 'advance-paid', description: '', status: 'done' },
    amounts: [amount('a1', 5_000_000, '۵ میلیون', { role: 'paid-now' })],
    movements: [{ id: 'm1', amountRef: 'a1', direction: 'out', from: { kind: 'us', name: null }, to: { kind: 'counterparty', name: 'آقای کاوه' }, evidence: text }],
  }, { text, now: NOW, ledgerBanks: ['mellat'] });
  assert.equal(understanding.event.kind, 'advance-paid');
});

test('سایت A040: «کرایه» راننده و وانت حمل است، مغازه و دفتر اجاره — هر طور که مدل گفته باشد', () => {
  const categoryOf = (text, said) => validateUnderstanding({ ...blank(), amounts: [amount('a1', 5_000_000, '۵ میلیون')],
    subject: { what: 'کرایه', kind: 'service', use: 'internal', category: said, delivered: 'unknown', usefulLifeMonths: null, evidence: 'کرایه' },
  }, { text, now: NOW }).understanding.subject.category;
  for (const [text, said, expected] of [
    ['کرایه مهرداد کاوه ۵ میلیون از آینده واریز شد', 'اجاره', 'حمل‌ونقل'],
    ['اقای کاوه راننده ۵ میلیون کرایه گرفت', 'اجاره', 'حمل‌ونقل'],
    ['کرایه وانت ۵ میلیون دادیم', 'اجاره', 'حمل‌ونقل'],
    ['کرایه مغازه ۵ میلیون دادیم', 'حمل‌ونقل', 'اجاره'],
    ['کرایه دفتر این ماه ۵ میلیون دادیم', 'حمل‌ونقل', 'اجاره'],
    // منفی: دستهٔ درستِ مدل، جملهٔ بی‌«کرایه» و دستهٔ دیگر دست نمی‌خورند.
    ['کرایه وانت ۵ میلیون دادیم', 'حمل‌ونقل', 'حمل‌ونقل'],
    ['اجاره انبار ۵ میلیون دادیم', 'اجاره', 'اجاره'],
    ['حمل بار ۵ میلیون دادیم', 'اجاره', 'اجاره'],
    ['کرایه وانت ۵ میلیون دادیم', 'تعمیر و نگهداری', 'تعمیر و نگهداری'],
  ]) assert.equal(categoryOf(text, said), expected, `${text} / ${said}`);
});

// ریشهٔ ۷: ارزش افزوده. شکلِ خروجیِ مدل از سایت (۱۳ آبان ۱۴۰۵)، نام‌ها ساختگی.
const vatCase = (text, kind, amounts, direction = 'none') => {
  const { understanding, violations } = validateUnderstanding({
    ...blank(), event: { kind, description: '', status: 'done' }, amounts,
    counterparties: [{ id: 'c1', name: 'زرین‌کار', role: kind === 'sale' ? 'customer' : 'supplier', evidence: 'زرین‌کار' }],
    movements: [{ id: 'm1', amountRef: 'a1', direction, from: { kind: direction === 'in' ? 'counterparty' : 'us', name: direction === 'in' ? 'زرین‌کار' : null }, to: { kind: direction === 'in' ? 'bank' : 'counterparty', name: direction === 'in' ? 'ملت' : 'زرین‌کار' }, evidence: text }],
  }, { text, now: NOW, ledgerBanks: ['mellat'] });
  const plan = buildUnderstandingPlan(understanding, { transcript: text, now: NOW, resolution: { counterparties: { c1: { status: 'exact', contactId: 'k1', name: 'زرین‌کار' } }, endpoints: { 'm1.to': { status: 'resolved', accountId: 'b' }, 'm1.from': { status: 'resolved', accountId: 'b' } } } });
  return { understanding, violations, plan };
};

test('ریشهٔ ۷: مالیات و جمعِ فاکتور جزءِ پولیِ جدا نیستند و «دقیقاً چقدر؟» پرسیده نمی‌شود', () => {
  // A012: مدل مالیات را ضرب کرد و رد شد؛ قبلاً «مبلغ ۱۰ درصد ارزش افزوده دقیقاً چقدر است؟».
  const a012 = vatCase('فاکتور فروش به زرین‌کار ۱۵۰ میلیون تومن به اضافه ۱۰ درصد ارزش افزوده، نسیه', 'sale', [
    amount('a1', 150_000_000, '۱۵۰ میلیون تومن'),
    amount('a2', 15_000_000, '۱۰ درصد ارزش افزوده', { role: 'tax', basis: 'computed', partOf: 'a1', computedFrom: { op: 'product', of: ['a1'] } }),
  ]);
  assert.ok(!a012.plan.questions.some((item) => /دقیقاً/.test(item.text)), 'پرسشِ مبلغِ مالیات نه');
  assert.deepEqual(a012.plan.components.map((item) => [item.kind, item.amount]), [['obligation', 165_000_000]]);
  // A016: مالیاتِ گفته‌شده، طلبِ دوم نمی‌شود.
  const a016 = vatCase('فاکتور ۱۶۰ صادر شد برای زرین‌کار ۲۸۷ میلیون، ارزش افزوده ۲۸ میلیون و ۷۰۰ جدا', 'sale', [
    amount('a1', 287_000_000, '۲۸۷ میلیون'), amount('a2', 28_700_000, '۲۸ میلیون و ۷۰۰', { role: 'tax' }),
  ]);
  assert.deepEqual(a016.plan.components.map((item) => [item.kind, item.amount]), [['obligation', 315_700_000]]);
  // A013: جمعِ گفته‌شده («میشه ۶۴۲ میلیون و ۴۰۰») درآمدِ دوم نمی‌شود.
  const a013 = vatCase('به زرین‌کار ۵۸۴ میلیون مستربچ فروختیم با ارزش افزوده میشه ۶۴۲ میلیون و ۴۰۰، هنوز پول نداده', 'sale', [
    amount('a1', 584_000_000, '۵۸۴ میلیون'), amount('a2', 642_400_000, '۶۴۲ میلیون و ۴۰۰'), amount('a3', 58_400_000, '۵۸۴ میلیون', { role: 'tax', basis: 'computed' }),
  ]);
  assert.deepEqual(a013.understanding.amounts.filter((item) => item.status !== 'context').map((item) => item.value), [584_000_000]);
  assert.deepEqual(a013.plan.components.map((item) => [item.kind, item.amount]), [['obligation', 642_400_000]]);
  // سرور پیش‌نمایش را با متنِ ردیف می‌سازد؛ «با ارزش افزوده میشه …» باید در آن باشد تا مالیات جدا شود.
  assert.equal(a013.plan.components[0].text, null);
  assert.match(a013.plan.components[0].item.rawText, /ارزش افزوده میشه/);
  // A017: «با ۱۰ درصد ارزش افزوده، نسیه» = ۴۰۰ + ۴۰، بی‌اعشار.
  const a017 = vatCase('از زرین‌کار ۴۰۰ میلیون مواد خریدیم با ۱۰ درصد ارزش افزوده، نسیه', 'purchase', [
    amount('a1', 400_000_000, '۴۰۰ میلیون'), amount('a2', null, '۱۰ درصد ارزش افزوده', { role: 'tax', partOf: 'a1' }),
  ]);
  assert.deepEqual(a017.plan.components.map((item) => [item.kind, item.amount]), [['obligation', 440_000_000]]);
});

test('ریشهٔ ۷: شکلِ ارزش افزوده در جمله — «با N درصد» پایه است؛ «شامل»، «با احتساب» و «با»ی بی‌نرخ شامل؛ پرداخت به سازمان دست نمی‌خورد', async () => {
  const { readVatMention, VAT_FORMS } = await import('../shared/vatSpeech.js');
  for (const [text, form] of [
    ['خرید کاغذ ۲۲ میلیون با ده درصد ارزش افزوده', VAT_FORMS.EXCLUSIVE],
    ['فروش ۲۰۹ میلیون با ۱۰ درصد مالیات', VAT_FORMS.EXCLUSIVE],
    ['فاکتور فروش ۱۵۰ میلیون به اضافه ۱۰ درصد ارزش افزوده', VAT_FORMS.EXCLUSIVE],
    ['۲۸۷ میلیون فاکتور زدیم، ارزش افزوده ۲۸ میلیون و ۷۰۰ جدا', VAT_FORMS.EXCLUSIVE],
    ['۱۲۱ میلیون جنس فرستاد با ارزش افزوده ۱۲ و ۱۰۰', VAT_FORMS.EXCLUSIVE],
    ['۵۸۴ میلیون فروختیم با ارزش افزوده میشه ۶۴۲ میلیون و ۴۰۰', VAT_FORMS.EXCLUSIVE],
    ['خرید کاغذ ۲۲ میلیون شامل ۱۰ درصد مالیات', VAT_FORMS.INCLUSIVE],
    ['خرید کاغذ ۲۲ میلیون با احتساب ۱۰ درصد مالیات', VAT_FORMS.INCLUSIVE],
    ['۱۱۰ میلیون فروختم با ارزش افزوده', VAT_FORMS.INCLUSIVE],
    ['ارزش افزوده ۲۰ میلیون دادم', VAT_FORMS.BARE],
    ['ارزش افزوده فصل تابستون ۱۴۲ میلیون به سازمان از ملت پرداخت شد', VAT_FORMS.BARE],
    ['حقوق پرسنل رو با مالیات ۱۰۰ میلیون دادم', VAT_FORMS.NONE],
  ]) assert.equal(readVatMention(text).form, form, text);
});

test('ریشهٔ ۷: عددِ مالیات یا جمعِ گفته‌شده، تومان یا ریال؛ عددِ دور یا ناسازگار نه', async () => {
  const { statedVatTotal } = await import('../shared/unpaidVatTotal.js');
  assert.deepEqual(statedVatTotal('۲۸۷ میلیون فاکتور زدیم، ارزش افزوده ۲۸ میلیون و ۷۰۰ جدا'), { net: 287_000_000, tax: 28_700_000, gross: 315_700_000, rateBps: 1000 });
  assert.deepEqual(statedVatTotal('۵۸۴ میلیون فروختیم با ارزش افزوده میشه ۶۴۲ میلیون و ۴۰۰', 5_840_000_000), { net: 5_840_000_000, tax: 584_000_000, gross: 6_424_000_000, rateBps: 1000 });
  assert.equal(statedVatTotal('۱۲۱ میلیون جنس فرستاد با ارزش افزوده ۱۲ و ۱۰۰', 1_331_000_000).gross, 1_331_000_000, 'ریال، با جمع');
  assert.equal(statedVatTotal('فروش ۱۵۰ میلیون به اضافه ۱۰ درصد ارزش افزوده'), null, 'نرخِ تنها اینجا نیست');
  assert.equal(statedVatTotal('فروش ۱۵۰ میلیون با ارزش افزوده، ۳ کارتن هم ۲۰ میلیون'), null, 'عددِ دور');
  assert.equal(statedVatTotal('فروش ۱۵۰ میلیون با ارزش افزوده ۲۰۰ میلیون'), null, 'مالیاتِ بزرگ‌تر از پایه');
  assert.equal(statedVatTotal('۲۸۷ میلیون، ارزش افزوده ۲۸ میلیون و ۷۰۰ جدا', 999), null, 'مبلغِ دیگر');
});

test('ریشهٔ ۷: مسیر بی‌AI — مالیات یا جمعِ گفته‌شده ردیفِ دوم نیست', async () => {
  const { parseFinancialText } = await import('../shared/parser.js');
  for (const [text, amounts] of [
    ['خرید پودر از نوین ۱۲۱ میلیون با ارزش افزوده ۱۲ و ۱۰۰ نقد دادیم', [121_000_000]],
    ['فروش به نوین ۵۸۴ میلیون با ارزش افزوده میشه ۶۴۲ میلیون و ۴۰۰ نقد گرفتیم', [584_000_000]],
    // منفی: دو قلمِ جدا همچنان دو ردیف‌اند.
    ['۲۰ میلیون کرایه دادیم و ۵ میلیون قبض برق', [20_000_000, 5_000_000]],
  ]) assert.deepEqual(parseFinancialText(text, { source: 'text', now: NOW }).transactions.map((item) => item.amount), amounts, text);
});

test('ریشهٔ ۷ (سایت): فروشِ نسیهٔ انجام‌شده تاریخِ تحویل دارد؛ سفارش، «قراره» و تحویل‌نشده نه', () => {
  const deliveryOf = (text) => {
    const said = text.match(/۱۵۰ میلیون|۵۸۴ میلیون/)[0];
    const amounts = [amount('a1', said.startsWith('۱۵۰') ? 150_000_000 : 584_000_000, said)];
    return vatCase(text, 'sale', amounts).plan.components[0]?.item?.deliveryDate || null;
  };
  for (const text of [
    'فاکتور فروش به زرین‌کار ۱۵۰ میلیون تومن به اضافه ۱۰ درصد ارزش افزوده، نسیه',
    'فاکتور فروش ۱۵۰ میلیون به زرین‌کار نسیه',
    'به زرین‌کار ۵۸۴ میلیون مستربچ فروختیم، هنوز پول نداده',
    'به زرین‌کار ۵۸۴ میلیون مستربچ فروختیم با ارزش افزوده میشه ۶۴۲ میلیون و ۴۰۰، هنوز پول نداده',
  ]) assert.ok(deliveryOf(text), text);
  for (const text of [
    'به زرین‌کار ۵۸۴ میلیون فروختیم ولی هنوز تحویل ندادیم',
    'پیش فاکتور فروش ۱۵۰ میلیون به زرین‌کار نسیه',
    'سفارش ۱۵۰ میلیون از زرین‌کار گرفتیم، نسیه',
    'قراره ۵۸۴ میلیون به زرین‌کار بفروشیم',
  ]) assert.equal(deliveryOf(text), null, text);
});

test('ریشهٔ ۷ (سایت A013): نفیِ «هنوز پول نداده» روی جمع، به خالص می‌نشیند و مالیات جدا می‌شود', () => {
  const text = 'به زرین‌کار ۵۸۴ میلیون مستربچ فروختیم با ارزش افزوده میشه ۶۴۲ میلیون و ۴۰۰، هنوز پول نداده';
  const { understanding } = validateUnderstanding({
    ...blank(), event: { kind: 'sale', description: '', status: 'future' },
    amounts: [
      amount('a1', 584_000_000, '۵۸۴ میلیون', { status: 'future' }),
      amount('a2', 642_400_000, '۶۴۲ میلیون و ۴۰۰', { status: 'future' }),
      amount('a3', 58_400_000, 'با ارزش افزوده میشه ۶۴۲ میلیون و ۴۰۰', { role: 'tax', status: 'future', partOf: 'a2' }),
    ],
    counterparties: [{ id: 'c1', name: 'زرین‌کار', role: 'customer', evidence: 'زرین‌کار' }],
    subject: { what: 'مستربچ', kind: 'goods', use: 'unknown', delivered: 'unknown', usefulLifeMonths: null, evidence: 'مستربچ' },
    conditions: [{ kind: 'negation', text: 'هنوز پول نداده', affects: ['a2'], evidence: 'هنوز پول نداده' }],
  }, { text, now: NOW });
  assert.deepEqual(understanding.amounts.map((item) => [item.id, item.status]), [['a1', 'done'], ['a2', 'context'], ['a3', 'context']]);
  const plan = buildUnderstandingPlan(understanding, { transcript: text, now: NOW, resolution: { counterparties: { c1: { status: 'exact', contactId: 'k1', name: 'زرین‌کار' } } } });
  assert.deepEqual(plan.components.map((item) => [item.kind, item.amount, item.text]), [['obligation', 642_400_000, null]]);
  assert.match(plan.components[0].label, /۵۸۴٬۰۰۰٬۰۰۰ \+ ۵۸٬۴۰۰٬۰۰۰ ارزش افزوده/);
});

test('سایت A043: نوعِ رویداد از جهتِ درست‌شده پیروی می‌کند — درآمدی که «از آینده» رفت هزینه است، و آینه‌اش', () => {
  const shape = (text, kind, direction, evidence, what) => ({
    ...blank(), event: { kind, description: '', status: 'done' },
    amounts: [amount('a1', 2_200_000, '۲ میلیون و ۲۰۰ ' + what, { role: 'other', currency: 'toman' })],
    counterparties: [{ id: 'c1', name: 'اقای کاوه', role: 'other', evidence: 'اقای کاوه' }],
    movements: [{ id: 'm1', amountRef: 'a1', direction,
      from: direction === 'in' ? { kind: 'counterparty', name: 'اقای کاوه' } : { kind: 'us', name: null },
      to: direction === 'in' ? { kind: 'us', name: null } : { kind: 'counterparty', name: 'اقای کاوه' }, evidence }],
    subject: { what, kind: 'service', use: 'unknown', category: 'خدمات', delivered: 'unknown', usefulLifeMonths: null, evidence: what },
  });
  // خروجیِ واقعیِ مدل روی سایت: درآمد، پول «از کاوه به ما».
  const a043 = 'اقای کاوه راننده ۲ میلیون و ۲۰۰ کرایه گرفت از آینده';
  const paid = validateUnderstanding(shape(a043, 'income', 'in', 'کرایه گرفت از آینده', 'کرایه'), { text: a043, now: NOW, ledgerBanks: ['ayandeh'] }).understanding;
  assert.equal(paid.movements[0].direction, 'out');
  assert.equal(paid.event.kind, 'expense');
  // آینه: مدل «هزینه» گفت و پول «به آینده» آمد.
  const mirror = 'اقای کاوه ۲ میلیون و ۲۰۰ اجاره انبار ریخت به آینده';
  const got = validateUnderstanding(shape(mirror, 'expense', 'out', 'ریخت به آینده', 'اجاره انبار'), { text: mirror, now: NOW, ledgerBanks: ['ayandeh'] }).understanding;
  assert.equal(got.movements[0].direction, 'in');
  assert.equal(got.event.kind, 'income');
  // منفی: بی‌جابه‌جاییِ درست‌شده، نوعِ مدل دست نمی‌خورد؛ فروش هم.
  const plain = 'اقای کاوه ۲ میلیون و ۲۰۰ کرایه داد';
  assert.equal(validateUnderstanding(shape(plain, 'income', 'in', 'کرایه داد', 'کرایه'), { text: plain, now: NOW, ledgerBanks: ['ayandeh'] }).understanding.event.kind, 'income');
  const sale = 'اقای کاوه ۲ میلیون و ۲۰۰ کرایه گرفت از آینده';
  assert.equal(validateUnderstanding(shape(sale, 'sale', 'in', 'کرایه گرفت از آینده', 'کرایه'), { text: sale, now: NOW, ledgerBanks: ['ayandeh'] }).understanding.event.kind, 'sale');
});

test('آزمون دوباره (۱۴ آبان) A044: شارژِ تنخواهِ یک شخص انتقال به تنخواه است، نه پرداخت هزینه به او', async () => {
  const { pickPettyCashAccount } = await import('../shared/pettyCashSpeech.js');
  const charge = (text, holderName, from) => ({
    ...blank(), event: { kind: 'transfer', description: '', status: 'done' },
    amounts: [amount('a1', 20_000_000, '۲۰ میلیون', { currency: 'toman' })],
    counterparties: [{ id: 'c1', name: holderName, role: 'partner', evidence: holderName }],
    movements: [{ id: 'm1', amountRef: 'a1', direction: 'transfer', from, to: { kind: 'counterparty', name: holderName }, evidence: text }],
    subject: { what: 'تنخواه', kind: 'other', use: 'unknown', delivered: 'unknown', usefulLifeMonths: null, evidence: 'تنخواه' },
  });
  for (const [text, holderName, holder, from] of [
    ['۲۰ میلیون تنخواه آقای کاوه رو از ملت شارژ کردیم', 'آقای کاوه', 'کاوه', { kind: 'bank', name: 'ملت' }],
    ['تنخواه گردان صالحی رو ۲۰ میلیون از صندوق پر کردیم', 'صالحی', 'صالحی', { kind: 'cash', name: 'صندوق' }],
  ]) {
    const { understanding } = validateUnderstanding(charge(text, holderName, from), { text, now: NOW, ledgerBanks: ['mellat'] });
    assert.equal(understanding.movements[0].direction, 'transfer', text);
    assert.deepEqual(understanding.movements[0].to, { kind: 'petty-cash', name: holder }, text);
  }
  // منفی: بی‌«تنخواه»، پول به شخص همان پرداخت است (A002).
  const paid = '۲۰ میلیون به آقای کاوه از ملت واریز شد';
  assert.equal(validateUnderstanding(charge(paid, 'آقای کاوه', { kind: 'bank', name: 'ملت' }), { text: paid, now: NOW, ledgerBanks: ['mellat'] }).understanding.movements[0].direction, 'out');
  // نامِ دارنده در دفترِ پارسیان با «ي» عربی است.
  const funds = [{ id: 'p1', kind: 'petty', holderName: 'جناب اقاي افشين کاوه' }, { id: 'p2', kind: 'petty', holderName: 'جناب اقاي مجتبي صالحي' }];
  assert.equal(pickPettyCashAccount(funds, { holder: 'صالحی' })?.id, 'p2');
  assert.equal(pickPettyCashAccount(funds, { holder: 'کاوه' })?.id, 'p1');
});

test('ریشهٔ ۸ (A066، A088): «فقط همین یک ماه» اجارهٔ همین ماه را هزینهٔ همین ماه می‌کند؛ دورهٔ بلندتر و ماهِ بعد پیش‌پرداخت می‌مانند', async () => {
  const { FACT_QUESTIONS } = await import('../shared/factRequirements.js');
  const { applyAnswer } = await import('../shared/questionAnswer.js');
  const { transactionEventDecision } = await import('../server/transactionEvent.js');
  assert.equal(FACT_QUESTIONS.servicePeriodEnd.options[0].label, 'فقط همین یک ماه');
  const at = '2026-11-03T09:00:00.000Z';
  const treatment = (type, start, end, extra = {}) => {
    let item = { type, amount: 15_000_000, category: 'اجاره', occurredAt: at, accountId: 'cash', contactName: 'خانم کاوه', rawText: 'اجاره دفتر خانم کاوه ۱۵ میلیون از ملت', description: 'اجاره دفتر', ...extra };
    item = { ...item, ...applyAnswer(item, { fact: 'servicePeriodStart', value: start }, { today: at }) };
    item = { ...item, ...applyAnswer(item, { fact: 'servicePeriodEnd', value: end }, { today: at }) };
    return [item.servicePeriodEnd.slice(0, 10), transactionEventDecision(item, { transcript: item.rawText, policy: { engineV2: true } }).accountingDecision?.treatment];
  };
  assert.deepEqual(treatment('expense', 'this-month', 'one-month', { paymentPurpose: 'expense' }), ['2026-11-21', 'period-expense'], 'آبان تا ۳۰ آبان');
  assert.equal(treatment('expense', 'this-month', 'three-months', { paymentPurpose: 'expense' })[1], 'prepaid-expense');
  assert.equal(treatment('expense', 'this-month', 'one-year', { paymentPurpose: 'expense' })[1], 'prepaid-expense');
  assert.equal(treatment('expense', 'next-month', 'one-month', { paymentPurpose: 'expense' })[1], 'prepaid-expense', 'اجارهٔ آذر که آبان پرداخت شد');
});

test('A019: «۹ میلیون مالیاتش» مالیاتِ همان خرید است — یک بدهیِ جمع، نه بدهیِ دوم؛ مسیر بی‌AI یک ردیف و دستهٔ کالا', async () => {
  const { readVatMention, VAT_FORMS } = await import('../shared/vatSpeech.js');
  const { statedVatTotal } = await import('../shared/unpaidVatTotal.js');
  const { parseFinancialText } = await import('../shared/parser.js');
  for (const text of [
    'از نوین کالا مستربچ قرمز ۹۰ میلیون خریدیم ۹ میلیون مالیاتش، پولشو بعدا میدیم',
    'از نوین ۹۰ میلیون خریدیم ۹ میلیون ارزش افزوده‌اش',
    'به نوین ۹۰ میلیون فروختیم ۹ میلیون مالیاتش هنوز پول نداده',
  ]) {
    assert.equal(readVatMention(text).form, VAT_FORMS.EXCLUSIVE, text);
    assert.deepEqual(statedVatTotal(text), { net: 90_000_000, tax: 9_000_000, gross: 99_000_000, rateBps: 1000 }, text);
  }
  // منفی: بی‌داد و ستد، بی‌عددِ پیش از واژه، یا مالیاتِ بزرگ‌تر از پایه.
  assert.equal(readVatMention('۹ میلیون مالیاتش رو دادیم').form, VAT_FORMS.NONE);
  assert.equal(readVatMention('حقوق پرسنل ۹۰ میلیون ۹ میلیون مالیاتش').form, VAT_FORMS.NONE);
  assert.equal(statedVatTotal('از نوین ۹۰ میلیون خریدیم ۹۵ میلیون مالیاتش'), null);
  assert.equal(parseFinancialText('مالیاتش رو ۵ میلیون دادیم', { source: 'voice', now: NOW }).transactions[0].category, 'مالیات و عوارض');

  // خروجیِ واقعیِ مدل روی سایت: مالیات با نقشِ tax ولی بی‌partOf، و هر دو «بعدا میدیم».
  const text = 'از نوین کالا مستربچ قرمز ۹۰ میلیون خریدیم ۹ میلیون مالیاتش، پولشو بعدا میدیم';
  const later = 'پولشو بعدا میدیم';
  const raw = {
    ...blank(), event: { kind: 'purchase', description: '', status: 'future' },
    amounts: [amount('a1', 90_000_000, '۹۰ میلیون', { currency: 'toman' }), amount('a2', 9_000_000, '۹ میلیون مالیاتش', { currency: 'toman', role: 'tax' })],
    counterparties: [{ id: 'c1', name: 'نوین کالا', role: 'supplier', evidence: 'نوین کالا' }],
    movements: ['a1', 'a2'].map((ref, index) => ({ id: `m${index + 1}`, amountRef: ref, direction: 'none', from: { kind: 'us', name: null }, to: { kind: 'counterparty', name: 'نوین کالا' }, evidence: later })),
    subject: { what: 'مستربچ قرمز', kind: 'goods', use: 'unknown', delivered: 'unknown', usefulLifeMonths: null, evidence: 'مستربچ قرمز' },
    conditions: [{ kind: 'promise', text: later, affects: ['a1', 'a2'], evidence: later }],
  };
  const { understanding } = validateUnderstanding(raw, { text, now: NOW });
  const plan = buildUnderstandingPlan(understanding, { transcript: text, now: NOW, resolution: { counterparties: { c1: { status: 'exact', contactId: 'k1', name: 'نوین کالا' } } } });
  assert.deepEqual(plan.components.map((item) => [item.kind, item.amount]), [['obligation', 99_000_000]]);
  assert.deepEqual(parseFinancialText(text, { source: 'voice', now: NOW }).transactions.map((item) => [item.amount, item.category]), [[90_000_000, 'مواد و کالا']]);
});

test('ریشهٔ ۹ (A083، A084): پیامکِ بانک ریال است — با «ریال» یا بی‌آن — و پیامکِ بی‌نام درآمد یا هزینهٔ حدسی نمی‌سازد', () => {
  // شکلِ خروجیِ مدل روی سایت (عددها ساختگی): «واریز: 40,000,000,000» با برچسب تومان.
  const sms = 'بانک آینده\nواریز: 40,000,000,000\nحساب 1111222233334\nمانده: 12,345,678,900\n1405/08/12';
  const raw = {
    ...blank(), event: { kind: 'deposit', description: '', status: 'done' },
    amounts: [amount('amt1', 40_000_000_000, 'واریز: 40,000,000,000', { role: 'received-now', currency: 'toman' }),
      amount('amt2', 12_345_678_900, 'مانده: 12,345,678,900', { role: 'other', status: 'context', currency: 'toman' })],
    counterparties: [{ id: 'cp1', name: 'بانک آینده', role: 'bank', evidence: 'بانک آینده' }],
    movements: [{ id: 'm1', amountRef: 'amt1', direction: 'in', from: { kind: 'bank', name: 'بانک آینده' }, to: { kind: 'us', name: null }, evidence: 'واریز: 40,000,000,000' }],
  };
  const { understanding } = validateUnderstanding(raw, { text: sms, now: NOW, ledgerBanks: ['ayandeh'] });
  // مقدارِ فهم به تومان است: ۴ میلیارد تومان = ۴۰ میلیارد ریالِ پیامک (نه ۴۰ میلیارد تومان).
  assert.equal(understanding.amounts.find((item) => item.id === 'amt1').value, 4_000_000_000);
  const plan = buildUnderstandingPlan(understanding, { transcript: sms, now: NOW, resolution: { endpoints: { 'm1.to': { status: 'resolved', accountId: 'b' } } } });
  assert.equal(plan.route, 'accountant');
  assert.match(plan.reasons.join(' '), /پیامکِ بانک/);
  // خانواده: برداشتِ پایا بی‌مقصد، با «ریال».
  const paya = 'ملت\nبرداشت 2,500,000,000ریال\nانتقال پایا\nمانده 3,210,000,000';
  const out = validateUnderstanding({ ...blank(), event: { kind: 'transfer', description: '', status: 'done' },
    amounts: [amount('a1', 250_000_000, 'برداشت 2,500,000,000ریال', { role: 'other', currency: 'rial' })],
    counterparties: [{ id: 'c1', name: 'ملت', role: 'bank', evidence: 'ملت' }],
    movements: [{ id: 'm1', amountRef: 'a1', direction: 'transfer', from: { kind: 'bank', name: 'ملت' }, to: { kind: 'unknown', name: null }, evidence: 'انتقال پایا' }] }, { text: paya, now: NOW, ledgerBanks: ['mellat'] }).understanding;
  assert.equal(out.amounts[0].value, 250_000_000);
  assert.equal(buildUnderstandingPlan(out, { transcript: paya, now: NOW }).route, 'accountant');
  // منفی: پیامکی که فروشگاه را نام می‌برد مسیرِ عادی است (A085)؛ جملهٔ عادی دست نمی‌خورد.
  const card = 'صادرات- خرید با کارت 7,000,000 ریال رستوران نمونه 1405/08/12 13:20';
  const meal = validateUnderstanding({ ...blank(), event: { kind: 'expense', description: '', status: 'done' },
    amounts: [amount('a1', 700_000, '7,000,000 ریال', { role: 'paid-now', currency: 'rial' })],
    counterparties: [{ id: 'c1', name: 'رستوران نمونه', role: 'supplier', evidence: 'رستوران نمونه' }],
    movements: [{ id: 'm1', amountRef: 'a1', direction: 'out', from: { kind: 'bank', name: 'صادرات' }, to: { kind: 'counterparty', name: 'رستوران نمونه' }, evidence: 'خرید با کارت' }],
    subject: { what: 'غذا', kind: 'goods', use: 'internal', delivered: 'yes', usefulLifeMonths: null, evidence: 'رستوران' } }, { text: card, now: NOW, ledgerBanks: ['saderat'] }).understanding;
  assert.equal(meal.amounts[0].value, 700_000);
  assert.ok(!buildUnderstandingPlan(meal, { transcript: card, now: NOW }).reasons.some((reason) => /پیامکِ بانک/.test(reason)));
  // جملهٔ گفتاری با «واریز» و نام بانک پیامک نیست: «۵ میلیون» ریال خوانده نمی‌شود (یافتهٔ آزمون حقوق).
  const spoken = 'واریز حقوق حامد کاوه ۵ میلیون از حساب ملت';
  assert.equal(validateUnderstanding({ ...blank(), amounts: [amount('a1', 5_000_000, '۵ میلیون')] }, { text: spoken, now: NOW }).understanding.amounts[0].value, 5_000_000);
  const plain = 'از ملت ۴۰ میلیارد به کاوه دادیم';
  const said = validateUnderstanding({ ...blank(), amounts: [amount('a1', 40_000_000_000, '۴۰ میلیارد')] }, { text: plain, now: NOW }).understanding;
  assert.equal(said.amounts[0].value, 40_000_000_000);
});

test('تنخواه (A047، A048): شارژِ بی‌مبلغ به حسابدار، نه «هیچ پرداختی نیست»؛ برگشت از تنخواهِ یک شخص، تنخواهِ همان شخص', () => {
  const charge = 'تنخواه کاوه رو شارژ کردیم';
  const empty = validateUnderstanding({ ...blank(), event: { kind: 'other', description: '', status: 'done' }, counterparties: [{ id: 'c1', name: 'کاوه', role: 'other', evidence: 'کاوه' }] }, { text: charge, now: NOW }).understanding;
  const asked = buildUnderstandingPlan(empty, { transcript: charge, now: NOW });
  assert.equal(asked.route, 'accountant');
  assert.match(asked.reasons.join(' '), /مبلغش در جمله نیست/);
  // منفی: پرسش، گفتگو، قصدِ آینده و نفی بی‌سند می‌مانند.
  for (const text of ['سلام، امروز چه خبر؟', 'مانده حساب آینده چقدره؟', 'قراره تنخواه کاوه رو شارژ کنیم', 'هنوز پولی ندادیم']) {
    const none = validateUnderstanding({ ...blank(), event: { kind: 'other', description: '', status: 'done' } }, { text, now: NOW }).understanding;
    assert.equal(buildUnderstandingPlan(none, { transcript: text, now: NOW }).route, 'no-entry', text);
  }
  // A048: مدل «از تنخواه» را بی‌دارنده نوشت؛ دارنده همان تنها شخصِ جمله است، نه «تومن».
  const back = 'کاوه پور ۵۰۰ هزار تومن از تنخواه برگردوند به صندوق';
  const { understanding } = validateUnderstanding({ ...blank(), event: { kind: 'transfer', description: '', status: 'done' },
    amounts: [amount('a1', 500_000, '۵۰۰ هزار تومن', { role: 'other', currency: 'toman' })],
    counterparties: [{ id: 'c1', name: 'کاوه پور', role: 'other', evidence: 'کاوه پور' }],
    movements: [{ id: 'm1', amountRef: 'a1', direction: 'transfer', from: { kind: 'petty-cash', name: 'تنخواه' }, to: { kind: 'cash', name: 'صندوق' }, evidence: 'از تنخواه برگردوند به صندوق' }] }, { text: back, now: NOW });
  assert.deepEqual(understanding.movements[0].from, { kind: 'petty-cash', name: 'کاوه پور' });
  assert.equal(understanding.movements[0].direction, 'transfer');
});

test('A038: کارمندی با نقشِ کاری (بازاریاب، انباردار، پیک) که هزینه را از جیبش داد — هزینه در برابر بدهی به او، نه تسویهٔ بدهی به «تاکسی»', async () => {
  const { detectPartnerFundedSpend } = await import('../shared/partnerPaidSpeech.js');
  for (const [text, role] of [['سارا کاوه بازاریاب هزینه تاکسی ۴۵۰ تومن رو از جیب خودش داد', 'بازاریاب'], ['انباردار ۲ میلیون پول حمل رو از جیبش داد', 'انباردار'], ['پیک ۵۰۰ هزار از جیبش داد', 'پیک']]) {
    assert.deepEqual([detectPartnerFundedSpend(text)?.kind, detectPartnerFundedSpend(text)?.role], ['employee', role], text);
  }
  // منفی: بدهیِ تأمین‌کننده که شریک داد مسیرِ تسویه است؛ مدیرعامل شریک است، نه کارمند.
  assert.equal(detectPartnerFundedSpend('آقای کاوه بدهی پارس پخش رو ۳۰ میلیون از پول شخصی خودش داد'), null);
  assert.equal(detectPartnerFundedSpend('اجاره دفتر این ماه رو مدیرعامل از جیبش داد ۱۵ میلیون')?.kind, 'partner');
  // خروجیِ واقعیِ مدل: نقشِ «partner» و جابه‌جاییِ بی‌جهت به «تاکسی».
  const text = 'سارا کاوه بازاریاب هزینه تاکسی ۴۵۰ تومن رو از جیب خودش داد';
  const { understanding } = validateUnderstanding({ ...blank(), event: { kind: 'paid-by-partner', description: '', status: 'done' },
    amounts: [amount('a1', 450_000, 'هزینه تاکسی ۴۵۰ تومن', { role: 'paid-now', currency: 'toman' })],
    counterparties: [{ id: 'c1', name: 'سارا کاوه', role: 'partner', evidence: 'سارا کاوه' }, { id: 'c2', name: 'تاکسی', role: 'other', evidence: 'هزینه تاکسی' }],
    movements: [{ id: 'm1', amountRef: 'a1', direction: 'none', from: { kind: 'unknown', name: 'سارا کاوه' }, to: { kind: 'unknown', name: 'تاکسی' }, evidence: 'از جیب خودش داد' }],
    subject: { what: 'تاکسی', kind: 'service', use: 'internal', category: 'حمل‌ونقل', delivered: 'unknown', usefulLifeMonths: null, evidence: 'هزینه تاکسی' } }, { text, now: NOW });
  const plan = buildUnderstandingPlan(understanding, { transcript: text, now: NOW, answers: { 'amounts.a1.scale': { value: 'yes' } },
    resolution: { counterparties: { c1: { status: 'new', name: 'سارا کاوه', candidates: [] }, c2: { status: 'new', name: 'تاکسی', candidates: [] } } } });
  assert.equal(plan.route, 'ready', JSON.stringify(plan.reasons));
  assert.deepEqual(plan.components.map((item) => [item.item.type, item.amount, item.item.fundedBy?.kind, item.item.fundedBy?.name]), [['expense', 450_000, 'employee', 'سارا کاوه']]);
});
