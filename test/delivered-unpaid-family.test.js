import test from 'node:test';
import assert from 'node:assert/strict';
import { validateUnderstanding } from '../shared/eventUnderstanding.js';
import { buildUnderstandingPlan } from '../shared/understandingPlan.js';
import { readDelivery } from '../shared/deliverySpeech.js';

/**
 * آزمون زندهٔ ۱۲ آبان ۱۴۰۵، A018 و A021: جنس یا فاکتوری که رسیده یا فرستاده شده و از
 * پول حرفی نیست، خرید یا فروشِ نسیه است — بی‌سطر نقدی و بی‌«از کدام حساب؟».
 * نام‌ها ساختگی‌اند؛ شکل جمله‌ها عین گفته‌های آزمون است.
 */
const NOW = new Date('2026-11-03T09:00:00.000Z');
const none = { op: null, of: [] };
const amount = (id, value, evidence, extra = {}) => ({ id, value, currency: null, role: 'total', status: 'done', partOf: null, basis: 'explicit', computedFrom: none, evidence, ...extra });
const reading = (text, kind, value, evidence, direction, name, extra = {}) => ({
  event: { kind, description: '', status: 'done' }, amounts: [amount('a1', value, evidence), ...(extra.amounts || [])], nonAmountNumbers: [], dates: [],
  counterparties: [{ id: 'c1', name, role: 'other', evidence: name }],
  movements: [{ id: 'm1', amountRef: 'a1', direction,
    from: direction === 'in' ? { kind: 'counterparty', name } : { kind: 'us', name: null },
    to: direction === 'in' ? { kind: 'us', name: null } : { kind: 'counterparty', name }, evidence }],
  subject: { what: 'جنس', kind: 'goods', use: 'unknown', delivered: 'unknown', usefulLifeMonths: null, evidence: 'جنس' }, conditions: [], ambiguities: [],
});
const run = (text, raw) => {
  const { understanding } = validateUnderstanding(raw, { text, now: NOW, ledgerBanks: ['mellat', 'ayandeh'] });
  const plan = buildUnderstandingPlan(understanding, { transcript: text, now: NOW, answers: { 'intendedUse': { value: 'inventory' } },
    resolution: { counterparties: { c1: { status: 'exact', contactId: 'k1', name: raw.counterparties[0].name } }, endpoints: { 'm1.to': { status: 'resolved', accountId: 'b' }, 'm1.from': { status: 'resolved', accountId: 'b' } } } });
  return { understanding, plan };
};
const asksAccount = (plan) => plan.questions.some((item) => /کدام حساب|از کدام|به کدام/.test(item.text));

test('A018 و A021 (سایت): فاکتور یا جنسِ رسیده بدهیِ نسیه است، هر جهتی که مدل برای پول نوشته باشد', () => {
  for (const [text, value, evidence, name, kind, direction] of [
    ['فاکتور خرید ۲۸۱ میلیون و ۲۰۰ از پلی اکریل ایران رسید، شامل ارزش افزوده', 281_200_000, '۲۸۱ میلیون و ۲۰۰', 'پلی اکریل ایران', 'purchase', 'out'],
    ['پودرهای میکرونیزه ایران ۱۲۱ میلیون جنس فرستاد با ارزش افزوده ۱۲ و ۱۰۰', 121_000_000, '۱۲۱ میلیون', 'پودرهای میکرونیزه ایران', 'income', 'in'],
    ['پودرهای میکرونیزه ایران ۱۲۱ میلیون جنس فرستاد با ارزش افزوده ۱۲ و ۱۰۰', 121_000_000, '۱۲۱ میلیون', 'پودرهای میکرونیزه ایران', 'purchase', 'in'],
    ['فاکتور خرید ۵۰ میلیون از نوین رسید', 50_000_000, '۵۰ میلیون', 'نوین', 'purchase', 'out'],
    ['فاکتور نوین اومد ۵۰ میلیون', 50_000_000, '۵۰ میلیون', 'نوین', 'expense', 'out'],
    ['بار نوین رسید ۵۰ میلیون', 50_000_000, '۵۰ میلیون', 'نوین', 'purchase', 'out'],
    ['اقای نوین ۵۰ میلیون جنس اورد', 50_000_000, '۵۰ میلیون', 'نوین', 'income', 'in'],
    ['نوین 50 میلیون بار آورد', 50_000_000, '50 میلیون', 'نوین', 'purchase', 'none'],
  ]) {
    const { understanding, plan } = run(text, reading(text, kind, value, evidence, direction, name));
    assert.equal(understanding.event.kind, kind === 'expense' ? 'expense' : 'purchase', text);
    assert.ok(understanding.movements.every((item) => item.direction === 'none'), text);
    assert.deepEqual(plan.components.map((item) => [item.kind, item.item.contactName]), [['obligation', name]], text);
    assert.equal(asksAccount(plan), false, text);
  }
});

test('آینه: جنس یا فاکتورِ فروشی که از ما رفت، طلبِ نسیه با تاریخ تحویل است', () => {
  for (const [text, value, evidence, kind, direction] of [
    ['۵۰ میلیون جنس برای نوین فرستادیم', 50_000_000, '۵۰ میلیون', 'sale', 'in'],
    ['جنس نوین رو تحویل دادیم ۵۰ میلیون', 50_000_000, '۵۰ میلیون', 'expense', 'out'],
    ['فاکتور فروش ۵۰ میلیون برای نوین صادر شد', 50_000_000, '۵۰ میلیون', 'sale', 'in'],
  ]) {
    const { understanding, plan } = run(text, reading(text, kind, value, evidence, direction, 'نوین'));
    assert.equal(understanding.event.kind, 'sale', text);
    assert.deepEqual(plan.components.map((item) => [item.kind, item.item.type]), [['obligation', 'income']], text);
    assert.ok(plan.components[0].item.deliveryDate, text);
    assert.equal(asksAccount(plan), false, text);
  }
});

test('منفی: پول گفته شده، هنوز نیامده، برگشتی، «بابت» سندِ قبلی و قبض از این مسیر نمی‌گذرند', () => {
  for (const text of [
    'نوین ۵۰ میلیون جنس فرستاد پولشو از ملت دادیم',
    'نوین ۵۰ میلیون جنس فرستاد نقد دادیم',
    'فاکتور خرید ۵۰ میلیون از نوین رسید از آینده پرداخت شد',
    'فاکتور خرید ۵۰ میلیون از نوین رسید، کارت به کارت کردیم',
    'نوین ۵۰ میلیون جنس فرستاد چک دادیم',
    'نوین قراره ۵۰ میلیون جنس بفرسته',
    'سفارش ۵۰ میلیون جنس به نوین دادیم',
    'پیش فاکتور خرید ۵۰ میلیون از نوین رسید',
    'نوین ۵۰ میلیون جنس برگشت فرستاد',
    'جنس مرجوعی ۵۰ میلیون برای نوین فرستادیم',
    'نوین بابت پیش پرداخت ۵۰ میلیون جنس فرستاد',
    'قبض برق ۲ میلیون اومد',
    'اعتبار ۵۰ میلیون رسید',
    'نوین ۵۰ میلیون واریز کرد',
    'جنس نرسید ولی ۵۰ میلیون دادیم',
  ]) assert.equal(readDelivery(text), null, text);
  // پرداختی که گفته شده، پرداخت می‌ماند.
  const paid = 'فاکتور خرید ۵۰ میلیون از نوین رسید از ملت پرداخت شد';
  const { understanding } = run(paid, reading(paid, 'purchase', 50_000_000, '۵۰ میلیون', 'out', 'نوین'));
  assert.equal(understanding.movements[0].direction, 'out');
});

test('مسیر بی‌AI: جنس یا فاکتورِ رسیده/فرستاده کارت فاکتورِ صادرشونده با نام طرف است', async () => {
  const { runVoice } = await import('./helpers/voicePipeline.js');
  const { detectVoiceIntent } = await import('../shared/voiceIntent.js');
  for (const [text, documentType, amountValue, name] of [
    ['فاکتور خرید ۲۸۱ میلیون و ۲۰۰ از پلی اکریل ایران رسید، شامل ارزش افزوده', 'purchase', 281_200_000, 'پلی اکریل ایران'],
    ['پودرهای میکرونیزه ایران ۱۲۱ میلیون جنس فرستاد با ارزش افزوده ۱۲ و ۱۰۰', 'purchase', 121_000_000, 'پودرهای میکرونیزه ایران'],
    ['پودرهای میکرونیزه ایران ۱۲۱ میلیون جنس فرستاد', 'purchase', 121_000_000, 'پودرهای میکرونیزه ایران'],
    ['اقای نوین ۵۰ میلیون جنس اورد', 'purchase', 50_000_000, 'نوین'],
    ['بار نوین رسید ۵۰ میلیون', 'purchase', 50_000_000, 'نوین'],
    ['شرکت نوین پلاست 50 میلیون بار آورد', 'purchase', 50_000_000, 'شرکت نوین پلاست'],
    ['۵۰ میلیون جنس برای نوین فرستادیم', 'sales', 50_000_000, 'نوین'],
  ]) {
    const result = runVoice(text);
    assert.equal(result.path, 'invoice', text);
    assert.deepEqual([result.items[0].outcome, result.items[0].documentType, result.items[0].amount], ['post', documentType, amountValue], text);
    assert.equal(detectVoiceIntent(text, { now: NOW }).contactName, name, text);
  }
  // مبلغِ مبهم همچنان «هزار یا میلیون؟» می‌پرسد؛ پرداختِ گفته‌شده و برگشتی کارت فاکتور نمی‌شوند.
  assert.equal(runVoice('اقای نوین ۵۰ تومن جنس اورد').items[0].fact, 'amountScale');
  for (const text of ['نوین ۵۰ میلیون جنس فرستاد نقد دادیم', 'نوین ۵۰ میلیون جنس برگشت فرستاد']) assert.notEqual(runVoice(text).path, 'invoice', text);
  // پیش‌فاکتور و فاکتورِ بی‌فعل پیش‌نویس می‌مانند.
  for (const text of ['پیش فاکتور خرید ۵۰ میلیون از نوین رسید', 'فاکتور خرید ۵۰ میلیون از نوین']) assert.equal(runVoice(text).items[0].outcome, 'draft', text);
});

test('کارت فاکتور: مبلغِ «شامل ارزش افزوده» با نرخ انتخاب‌شده پایه می‌شود؛ «با ارزش افزوده ۱۲ و ۱۰۰» نه', async () => {
  const { detectVoiceIntent, invoiceDraftPayload } = await import('../shared/voiceIntent.js');
  const inclusive = detectVoiceIntent('فاکتور خرید ۲۸۱ میلیون و ۲۰۰ از پلی اکریل ایران رسید، شامل ارزش افزوده', { now: NOW });
  assert.equal(invoiceDraftPayload({ ...inclusive, taxRatePercent: 10 }, { taxRateId: 't10' }).items[0].unitPrice, 255_636_364);
  assert.equal(invoiceDraftPayload(inclusive, { taxRateId: null }).items[0].unitPrice, 281_200_000, 'بی‌نرخ، همان مبلغ');
  const stated = detectVoiceIntent('پودرهای میکرونیزه ایران ۱۲۱ میلیون جنس فرستاد با ارزش افزوده ۱۲ و ۱۰۰', { now: NOW });
  assert.equal(invoiceDraftPayload({ ...stated, taxRatePercent: 10 }, { taxRateId: 't10' }).items[0].unitPrice, 121_000_000);
});

test('A017 (سایت): واژهٔ بانکی در دلِ نامِ شرکت بانک نیست — طرف حساب می‌ماند، هر نقشی که مدل داده باشد', async () => {
  const { bankPartyName, detectBank } = await import('../shared/banks.js');
  for (const name of ['هومان تجارت ماندگار', 'پارس ملت پلاست', 'صادرات گستر', 'سپه سالار پخش', 'شرکت ملت']) assert.equal(bankPartyName(name), null, name);
  for (const [name, bankId] of [['تجارت', 'tejarat'], ['ملت', 'mellat'], ['بانک ملت', 'mellat'], ['ملت 9614525051', 'mellat'], ['حساب جاری ملت', 'mellat'],
    ['ملت شعبه ونک', 'mellat'], ['صادرات ایران', 'saderat'], ['بانک اينده 0101219326003', 'ayandeh']]) assert.equal(bankPartyName(name)?.bankId, bankId, name);
  // در جمله: میانِ دو واژهٔ نام، نامِ شرکت است؛ کنارِ حرف اضافه، عدد، «حساب» یا فعل، بانک.
  for (const text of ['از هومان تجارت ماندگار ۴۰۰ میلیون مواد خریدیم', 'پارس ملت پلاست ۵۰ میلیون واریز کرد']) assert.equal(detectBank(text), null, text);
  for (const [text, bankId] of [['از ملت قسط وام دادیم', 'mellat'], ['از ملت ۵ میلیون به نوین دادیم', 'mellat'], ['۵۰ میلیون ملت واریز شد', 'mellat'],
    ['از حساب ملت به سامان منتقل کردیم', 'mellat'], ['نوین ۵ میلیون به ملت ریخت', 'mellat'], ['از تجارت ۴۰۰ میلیون به نوین دادیم', 'tejarat']]) assert.equal(detectBank(text)?.bankId, bankId, text);

  const text = 'از هومان تجارت ماندگار ۴۰۰ میلیون مواد خریدیم با ۱۰ درصد ارزش افزوده، نسیه';
  for (const role of ['supplier', 'bank']) {
    const raw = reading(text, 'purchase', 400_000_000, '۴۰۰ میلیون', 'in', 'هومان تجارت ماندگار',
      { amounts: [amount('a2', null, '۱۰ درصد ارزش افزوده', { role: 'tax', partOf: 'a1' })] });
    raw.counterparties[0].role = role;
    const { understanding, plan } = run(text, raw);
    assert.notEqual(understanding.counterparties[0].role, 'bank', role);
    assert.ok(!plan.questions.some((item) => /طرف حساب چه کسی/.test(item.text)), role);
    assert.deepEqual(plan.components.map((item) => [item.kind, item.amount, item.item.contactName]), [['obligation', 440_000_000, 'هومان تجارت ماندگار']], role);
  }
});

test('A017 مسیر بی‌AI: «خریدیم/فروختیم … نسیه» کارت فاکتورِ صادرشونده با نامِ سه‌واژه‌ای است؛ تسویهٔ ترکیبی و بانکِ گفته‌شده نه', async () => {
  const { runVoice } = await import('./helpers/voicePipeline.js');
  const { detectVoiceIntent } = await import('../shared/voiceIntent.js');
  for (const [text, documentType] of [
    ['از هومان تجارت ماندگار ۴۰۰ میلیون مواد خریدیم با ۱۰ درصد ارزش افزوده، نسیه', 'purchase'],
    ['به هومان تجارت ماندگار ۴۰۰ میلیون فروختیم نسیه', 'sales'],
  ]) {
    const result = runVoice(text);
    assert.deepEqual([result.path, result.items[0].outcome, result.items[0].documentType, result.items[0].amount], ['invoice', 'post', documentType, 400_000_000], text);
    assert.equal(detectVoiceIntent(text, { now: NOW }).contactName, 'هومان تجارت ماندگار', text);
  }
  for (const text of ['از نوین ۴۰۰ میلیون خریدیم نصفش نقد بقیه نسیه', 'از ملت ۴۰۰ میلیون خریدیم نسیه', 'از نوین ۴۰۰ میلیون خریدیم']) assert.notEqual(runVoice(text).path, 'invoice', text);
});

test('نام بی‌عنوانِ پس از «از/به»: واژهٔ سوم فقط وقتی نام همان‌جا تمام می‌شود (A017 در برابر A019)', async () => {
  const { extractContactCandidate } = await import('../shared/counterpartySpeech.js');
  for (const [text, name] of [
    ['از هومان تجارت ماندگار ۴۰۰ میلیون مواد خریدیم', 'هومان تجارت ماندگار'],
    ['از پلی اکریل ایران رسید', 'پلی اکریل ایران'],
    ['۱۰۰ میلیون به امید گستر جونقان از آینده واریز شد', 'امید گستر جونقان'],
    ['از مانا کالا مستربچ قرمز ۹۰ میلیون خریدیم ۹ میلیون مالیاتش، پولشو بعدا میدیم', 'مانا کالا'],
    ['از رضا دو میلیون طلب دارم', 'رضا'],
  ]) assert.equal(extractContactCandidate(text).name, name, text);
});
