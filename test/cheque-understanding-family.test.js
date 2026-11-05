import test from 'node:test';
import assert from 'node:assert/strict';
import { tempDatabase } from './helpers/tempPath.js';
import { FIXTURE_OVERDRAFT } from './helpers/fixtureOverdraft.js';
import { readChequeAction } from '../shared/chequeSpeech.js';

/**
 * خانوادهٔ چک در مسیر فهم (آزمون زندهٔ ۱۰۰ تراکنش، A022 تا A031؛ ۱۴ آبان ۱۴۰۵).
 *
 * تا امروز هر گفته‌ای که «چک» داشت به صف حسابدار می‌رفت. حالا هر کار از دفتر چک‌ها:
 * چکِ تازهٔ دریافتی و پرداختی، وصول و پاس، سپردن به بانک، برگشت و واگذاری — و هر کاری که
 * روی چکِ موجود است، فقط روی چکی که ثبت‌کننده از دفتر انتخاب کرده. نام‌ها ساختگی‌اند؛
 * شکل جمله‌ها عین گفته‌های آزمون است.
 */
const NOW = '2026-11-05T09:00:00.000Z';
const none = { op: null, of: [] };
process.env.DATABASE_PATH = tempDatabase('cheque-understanding');
process.env.ADMIN_USERNAME = 'cheque-owner';
process.env.ADMIN_PASSWORD = 'a1Strong-ledger-pass-7731';
const database = await import('../server/db.js');
database.ensureAdmin();
const owner = database.authenticateUser('cheque-owner', 'a1Strong-ledger-pass-7731');

let counter = 0;
const inWorkspace = (callback) => {
  const workspace = database.createWorkspace(owner.id, { name: `دفتر چک — ${++counter}`, profileType: 'business' });
  return database.runInWorkspace(workspace.id, { overdraftApproval: FIXTURE_OVERDRAFT, role: 'owner', userId: owner.id }, async () => {
    database.installChartTemplate();
    database.saveAutomationPolicy({ ...database.automationPolicy(), engineV2: true, understandingMode: 'active', understandingScope: 'all' });
    const accounts = {
      tejarat: database.saveAccount({ name: 'جاری تجارت', kind: 'bank', bankId: 'tejarat', openingBalance: 900_000_000 }),
      mellat: database.saveAccount({ name: 'جاری ملت', kind: 'bank', bankId: 'mellat', openingBalance: 900_000_000 }),
    };
    return callback(accounts);
  });
};
const amount = (value, evidence) => ({ id: 'a1', value, currency: 'toman', role: 'total', status: 'done', partOf: null, basis: 'explicit', computedFrom: none, evidence });
const model = (kind, value, evidence, names) => ({
  event: { kind, description: '', status: 'done' }, amounts: value ? [amount(value, evidence)] : [], nonAmountNumbers: [], dates: [],
  counterparties: names.map((name, index) => ({ id: `c${index + 1}`, name, role: 'other', evidence: name })), movements: [],
  subject: { what: null, kind: null, use: 'unknown', delivered: 'unknown', usefulLifeMonths: null, evidence: null }, conditions: [], ambiguities: [],
});
const fetcherFor = (said) => async () => ({ ok: true, status: 200, json: async () => ({ status: 'completed', output: [{ content: [{ type: 'output_text', text: JSON.stringify(said) }] }], usage: { input_tokens: 1, output_tokens: 1 } }) });
const options = (said) => ({ fetcher: fetcherFor(said), env: { OPENAI_API_KEY: 'test-key-not-real', OPENAI_UNDERSTANDING_MODEL: 'test-model' }, now: new Date(NOW) });
const understand = async (text, said, answers = []) => {
  let item = await database.createUnderstandingCase({ text, clientId: `cheque-${counter}-${Math.random()}` }, options(said));
  for (const answer of answers) item = await database.answerUnderstandingCase(item.id, typeof answer === 'function' ? answer(item) : answer, options(said));
  return item;
};
const chequeRows = () => (database.activeWorkspaceDatabase().prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='cheques'").get() ? database.activeWorkspaceDatabase().prepare('SELECT direction,counterparty_name AS name,amount,status,due_at AS dueAt,transferred_to AS transferredTo FROM cheques ORDER BY created_at').all() : []);
const allLines = () => database.activeWorkspaceDatabase().prepare(`SELECT a.name AS account, l.debit, l.credit FROM journal_lines l JOIN journal_entries e ON e.id=l.entry_id
  JOIN ledger_accounts a ON a.id=l.account_id WHERE e.source_type NOT IN ('opening','account-opening') ORDER BY e.created_at, l.debit DESC`).all().map((line) => [line.account, line.debit || -line.credit]);
const linesOf = (sourceType) => database.activeWorkspaceDatabase().prepare(`SELECT a.name AS account, l.debit, l.credit FROM journal_lines l JOIN journal_entries e ON e.id=l.entry_id
  JOIN ledger_accounts a ON a.id=l.account_id WHERE e.source_type=? ORDER BY e.created_at, l.debit DESC`).all(sourceType).map((line) => [line.account, line.debit || -line.credit]);
const existing = (direction, name, value, dueAt) => database.recordCheque({ direction, amount: value, counterpartyName: name, against: 'receivable', dueAt, occurredAt: '2026-10-01T09:00:00.000Z', note: 'ورود آزمون' });
const target = (id) => () => ({ 'cheque.target': { valueId: id } });

test('خواندن کار و جهت: خانوادهٔ جمله‌ها، با شکل‌های محاوره', () => {
  for (const [text, action, direction] of [
    ['یه چک ۲۵۰ میلیونی از تعاونی نوین دلیجان گرفتیم سررسید ۳۰ آذر', 'record', 'receivable'],
    ['کاوه ۳ تا چک داد هر کدوم ۱۰۰ میلیون', 'record', 'receivable'],
    ['چک ۱۵۰ میلیونی از تجارت به امید پارس سپیدان دادیم تاریخ ۱۰ دی', 'record', 'payable'],
    ['اجاره کارخانه آقای کاوه رو با چک ۵۰ میلیونی ملت دادیم', 'record', 'payable'],
    ['چک ۱۶۰ میلیونی نوین بافت وصول شد به تجارت', 'clear', 'receivable'],
    ['چک پارس پلیمر ۳۷۴ میلیون پاس شد نشست تو ملت', 'clear', 'receivable'],
    ['چک آراد ۱۸۶ میلیون و ۴۰۰ از تجارت پاس شد', 'clear', 'payable'],
    ['چک ارزش افزوده سازمان امور مالیاتی ۱۴ میلیون و ۲۰۰ از ملت کسر شد', 'clear', 'payable'],
    ['چکی که به کاوه داده بودیم پاس شد', 'clear', 'payable'],
    ['چک ۶۰ میلیونی نوین بافت برگشت خورد', 'bounce', null],
    ['چکمون به سپیدان برگشت خورد', 'bounce', 'payable'],
    ['چکی که کاوه داده بود برگشت خورد', 'bounce', 'receivable'],
    ['چک کاوه رو خوابوندیم به ملت', 'deposit', 'receivable'],
    ['چک ۱۰۰ میلیونی نوین رو دادیم به امید پارس سپیدان بابت بدهیمون', 'endorse', 'receivable'],
    ['چک مشتری رو دادیم به تامین کننده', 'endorse', 'receivable'],
  ]) {
    const read = readChequeAction(text);
    assert.deepEqual([read?.action, read?.direction], [action, direction], text);
  }
  for (const text of [
    'دسته چک جدید رسید', 'یه چک ضمانت دادیم', '۵۰ میلیون از ملت به کاوه دادیم',
    // چکی که همان‌جا داده و نقد شد، پرداختِ نقدی است (آزمون استرس T009)، نه وصولِ چکِ دفتر.
    'پونزده میلیون شارژ ساختمان اداری رو برای شش ماه جلوتر با چک نقدی تسویه کردم، چک هم پاس شد.',
    // «پس داد/برگشت داد/عودت» یعنی طرف چک را پس داد، نه برگشتِ بانکی؛ خودی‌ها چکِ دریافتی نمی‌دهند.
    'آقای احمدی چک ۵ میلیونی ما رو برگشت داد', 'آقای رضایی چک ۱۰ میلیونی مارو پس داد', 'آقای رضایی چکمون رو عودت داد',
    'مدیرعامل از حساب شخصیش چک ۲۰ میلیونی اجاره مهر رو داد', 'شریکم چک ۲۰ میلیونی اجاره دفتر رو داد', 'مدیر عامل یه چک ۲۰ میلیونی بهمون داد',
  ]) assert.equal(readChequeAction(text), null, text);
  assert.deepEqual(readChequeAction('بانک چک کاوه رو برگشت زد'), { action: 'bounce', direction: null });
  assert.deepEqual(readChequeAction('مدیرعامل شرکت پارس یه چک ۲۰ میلیونی داد'), { action: 'record', direction: 'receivable' });
});

test('A022: چکِ تازهٔ دریافتی — «بابت چه؟» پرسیده می‌شود و با «طلب قبلی» اسناد دریافتنی در برابر طلب', () => inWorkspace(async () => {
  const text = 'یه چک ۲۵۰ میلیونی از تعاونی نوین دلیجان گرفتیم سررسید ۳۰ آذر';
  const said = model('cheque', 250_000_000, '۲۵۰ میلیونی', ['تعاونی نوین دلیجان']);
  let item = await understand(text, said);
  assert.deepEqual(item.plan.questions.map((question) => question.id), ['cheque.against']);
  item = await understand(text, said, [{ 'cheque.against': { value: 'receivable' } }]);
  assert.equal(item.status, 'ready');
  assert.deepEqual(item.plan.components[0].preview.lines.map((line) => [line.role, line.debit || -line.credit]), [['notes-receivable', 250_000_000], ['receivable', -250_000_000]]);
  database.commitUnderstandingCase(item.id, { now: new Date(NOW) });
  const [row] = chequeRows();
  assert.deepEqual([row.direction, row.amount, row.status], ['receivable', 250_000_000, 'open']);
  assert.match(row.dueAt, /^2026-12-2/, 'سررسید ۳۰ آذر');
}));

test('A031: چکِ پرداختیِ اجاره — «بابت چه؟» و دوره پرسیده می‌شود؛ «فقط همین یک ماه» هزینهٔ اجاره در برابر اسناد پرداختنی', () => inWorkspace(async () => {
  const text = 'اجاره کارخانه آقای کاوه رو با چک ۵۰ میلیونی ملت دادیم';
  const said = model('expense', 50_000_000, '۵۰ میلیونی', ['آقای کاوه']);
  const item = await understand(text, said, [
    { 'cheque.against': { value: 'income' } }, { 'cheque.servicePeriodStart': { value: 'this-month' } }, { 'cheque.servicePeriodEnd': { value: 'one-month' } },
  ]);
  assert.equal(item.status, 'ready', JSON.stringify(item.plan.questions));
  database.commitUnderstandingCase(item.id, { now: new Date(NOW) });
  const [row] = chequeRows();
  assert.deepEqual([row.direction, row.amount, row.status], ['payable', 50_000_000, 'open']);
  const lines = allLines().filter(([account]) => !/سرمایه|^جاری /.test(account));
  assert.deepEqual(lines, [['اجاره', 50_000_000], ['اسناد پرداختنی (چک) — آقای کاوه', -50_000_000]]);
}));

test('A023: سه چکِ بازِ هم‌مبلغ از همان طرف — «کدام؟» با سررسیدها؛ وصول فقط همان چک و به همان بانکِ گفته‌شده', () => inWorkspace(async (accounts) => {
  const ids = ['2026-10-20', '2026-11-20', '2026-12-20'].map((due) => existing('receivable', 'الیاف نوین بافت کاشان', 160_000_000, `${due}T00:00:00.000Z`).id);
  const text = 'چک ۱۶۰ میلیونی نوین بافت وصول شد به تجارت';
  const said = model('cheque', 160_000_000, '۱۶۰ میلیونی', ['نوین بافت']);
  const asked = await understand(text, said);
  const question = asked.plan.questions.find((item) => item.id === 'cheque.target');
  assert.deepEqual(question.options.map((option) => option.value), [...ids, 'none']);
  const item = await understand(text, said, [target(ids[1])]);
  assert.equal(item.status, 'ready');
  assert.equal(item.plan.components[0].accountId, accounts.tejarat.id);
  database.commitUnderstandingCase(item.id, { now: new Date(NOW) });
  assert.deepEqual(chequeRows().map((row) => row.status), ['open', 'cleared', 'open']);
  const lines = allLines();
  // وصول یک چک: یک بدهکارِ تجارت ۱۶۰ و یک بستانکارِ اسناد دریافتنی ۱۶۰ — نه سه.
  assert.equal(lines.filter(([name, value]) => name === 'جاری تجارت' && value === 160_000_000).length, 1);
  assert.equal(lines.filter(([name, value]) => name === 'اسناد دریافتنی (چک) — الیاف نوین بافت کاشان' && value === -160_000_000).length, 1);
}));

test('وصول بی‌بانکِ گفته‌شده: حساب پرسیده می‌شود؛ «هیچ‌کدام» به حسابدار', () => inWorkspace(async (accounts) => {
  const { id } = existing('receivable', 'شرکت کاوه پلاست', 40_000_000, '2026-11-01T00:00:00.000Z');
  const text = 'چک ۴۰ میلیونی کاوه پلاست وصول شد';
  const said = model('cheque', 40_000_000, '۴۰ میلیونی', ['کاوه پلاست']);
  const asked = await understand(text, said, [target(id)]);
  assert.deepEqual(asked.plan.questions.map((question) => question.id), ['cheque.account']);
  const item = await understand(text, said, [target(id), { 'cheque.account': { valueId: accounts.mellat.id } }]);
  assert.equal(item.status, 'ready');
  const refused = await understand(text, said, [() => ({ 'cheque.target': { valueId: 'none' } })]);
  assert.equal(refused.status, 'needs-accountant');
}));

test('A029، A030، A024، A025، A027: چکی که در دفتر نیست به حسابدار می‌رود — با دلیل و چک‌های همان طرف', () => inWorkspace(async () => {
  existing('receivable', 'الیاف نوین بافت کاشان', 160_000_000, '2026-12-01T00:00:00.000Z');
  for (const [text, kind, value, evidence, names] of [
    ['چک آراد ۱۸۶ میلیون و ۴۰۰ از تجارت پاس شد', 'cheque', 186_400_000, '۱۸۶ میلیون و ۴۰۰', ['آراد']],
    ['چک ارزش افزوده سازمان امور مالیاتی ۱۴ میلیون و ۲۰۰ از ملت کسر شد', 'other', 14_200_000, '۱۴ میلیون و ۲۰۰', ['سازمان امور مالیاتی']],
    ['چک ۶۰ میلیونی نوین بافت برگشت خورد', 'cheque', 60_000_000, '۶۰ میلیونی', ['نوین بافت']],
    ['چک ۱۰۰ میلیونی نوین رو دادیم به امید پارس سپیدان بابت بدهیمون', 'settlement', 100_000_000, '۱۰۰ میلیونی', ['نوین', 'امید پارس سپیدان']],
  ]) {
    const item = await understand(text, model(kind, value, evidence, names));
    assert.equal(item.status, 'needs-accountant', text);
    assert.match(item.plan.reasons.join(' '), /در دفتر چک‌ها پیدا نشد/, text);
  }
  // همان طرف با مبلغ دیگر: گفته می‌شود چه هست، ولی انتخاب نمی‌شود.
  const bounce = await understand('چک ۶۰ میلیونی نوین بافت برگشت خورد', model('cheque', 60_000_000, '۶۰ میلیونی', ['نوین بافت']));
  assert.match(bounce.plan.reasons.join(' '), /نوین بافت کاشان — ۱۶۰٬۰۰۰٬۰۰۰/);
  assert.equal(chequeRows()[0].status, 'open');
}));

test('برگشت، سپردن، واگذاری و پاسِ چکِ خودمان — هر کدام روی همان چکِ انتخاب‌شده', () => inWorkspace(async (accounts) => {
  const bounced = existing('receivable', 'نوین بافت', 60_000_000, '2026-11-01T00:00:00.000Z');
  const deposited = existing('receivable', 'کاوه پلاست', 70_000_000, '2026-12-01T00:00:00.000Z');
  const endorsed = existing('receivable', 'تعاونی نوین', 100_000_000, '2026-12-05T00:00:00.000Z');
  const ours = existing('payable', 'آراد صنعت', 186_400_000, '2026-11-02T00:00:00.000Z');
  const run = async (text, said, id, extra = []) => {
    const item = await understand(text, said, [target(id), ...extra]);
    assert.equal(item.status, 'ready', `${text} ${JSON.stringify(item.plan.questions)} ${item.plan.reasons}`);
    database.commitUnderstandingCase(item.id, { now: new Date(NOW) });
  };
  await run('چک ۶۰ میلیونی نوین بافت برگشت خورد', model('cheque', 60_000_000, '۶۰ میلیونی', ['نوین بافت']), bounced.id);
  await run('چک ۷۰ میلیونی کاوه پلاست رو خوابوندیم به ملت', model('cheque', 70_000_000, '۷۰ میلیونی', ['کاوه پلاست']), deposited.id);
  await run('چک ۱۰۰ میلیونی نوین رو دادیم به امید پارس سپیدان بابت بدهیمون', model('settlement', 100_000_000, '۱۰۰ میلیونی', ['نوین', 'امید پارس سپیدان']), endorsed.id);
  await run('چک آراد صنعت ۱۸۶ میلیون و ۴۰۰ از تجارت پاس شد', model('cheque', 186_400_000, '۱۸۶ میلیون و ۴۰۰', ['آراد صنعت']), ours.id);
  const rows = Object.fromEntries(chequeRows().map((row) => [row.name, row]));
  assert.equal(rows['نوین بافت'].status, 'bounced');
  assert.equal(rows['کاوه پلاست'].status, 'deposited');
  assert.deepEqual([rows['تعاونی نوین'].status, rows['تعاونی نوین'].transferredTo], ['transferred', 'امید پارس سپیدان']);
  assert.equal(rows['آراد صنعت'].status, 'cleared');
  const lines = allLines();
  const has = (account, value) => assert.ok(lines.some(([name, amount]) => name === account && amount === value), `${account} ${value}`);
  has('حساب دریافتنی — نوین بافت', 60_000_000); // برگشت: طلب دوباره باز
  has('حساب پرداختنی — امید پارس سپیدان', 100_000_000); // واگذاری: بدهی ما به گیرنده کم شد
  has('اسناد دریافتنی (چک) — تعاونی نوین', -100_000_000);
  has('اسناد پرداختنی (چک) — آراد صنعت', 186_400_000); // پاسِ چکِ خودمان
  has('جاری تجارت', -186_400_000);
  // سپردن به بانک سندی ندارد: اسناد دریافتنیِ کاوه پلاست فقط همان ثبتِ اولیه را دارد.
  assert.equal(lines.filter(([name]) => name === 'اسناد دریافتنی (چک) — کاوه پلاست').length, 1);
  const bank = database.activeWorkspaceDatabase().prepare("SELECT bank_account_id AS id FROM cheques WHERE counterparty_name='کاوه پلاست'").get();
  assert.equal(bank.id, accounts.mellat.id, 'سپرده به ملت');
}));

test('منفی: سری چک، چک و نقد با هم، و چکِ تازهٔ بی‌جهت — نه سند حدسی', () => inWorkspace(async () => {
  const series = await understand('کاوه ۳ تا چک داد هر کدوم ۱۰۰ میلیون', model('cheque', 100_000_000, '۱۰۰ میلیون', ['کاوه']));
  assert.equal(series.status, 'needs-accountant');
  assert.match(series.plan.reasons.join(' '), /سری ۳ چک/);
  const mixed = await understand('دستگاه رو ۲ میلیارد خریدیم، ۵۰۰ میلیون نقد از تجارت بقیه چک', model('asset-purchase', 2_000_000_000, '۲ میلیارد', ['فروشنده']));
  assert.equal(mixed.status, 'needs-accountant');
  const unclear = await understand('چک ۲۰ میلیونی کاوه', model('cheque', 20_000_000, '۲۰ میلیونی', ['کاوه']));
  assert.deepEqual(unclear.plan.questions.map((question) => question.id), ['cheque.direction']);
  assert.equal(chequeRows().length, 0);
}));

test('مسیر بی‌AI: وصول، پاس، برگشت، سپردن و واگذاری کارتِ چکِ دفتر را باز می‌کنند؛ چکِ تازه همان کارت چک', async () => {
  const { chequeActionDraft } = await import('../shared/chequeActionDraft.js');
  const { matchOpenCheques } = await import('../shared/chequeSpeech.js');
  const { runVoice } = await import('./helpers/voicePipeline.js');
  for (const [text, action, direction, amount, name, endorsee, bankId] of [
    ['چک ۱۶۰ میلیونی نوین بافت وصول شد به تجارت', 'clear', 'receivable', 160_000_000, 'نوین بافت', '', 'tejarat'],
    ['چک آراد پیشه ۱۸۶ میلیون و ۴۰۰ از ملت پاس شد', 'clear', 'payable', 186_400_000, 'آراد پیشه', '', 'mellat'],
    ['چک ارزش افزوده سازمان امور مالیاتی ۱۴ میلیون و ۲۰۰ از ملت کسر شد', 'clear', 'payable', 14_200_000, 'سازمان امور مالیاتی', '', 'mellat'],
    ['چک ۶۰ میلیونی نوین بافت برگشت خورد', 'bounce', null, 60_000_000, 'نوین بافت', '', null],
    ['چکمون به سپیدان برگشت خورد', 'bounce', 'payable', null, 'سپیدان', '', null],
    ['چکی که کاوه داده بود برگشت خورد', 'bounce', 'receivable', null, 'کاوه', '', null],
    ['چک کاوه پلاست رو خوابوندیم به ملت', 'deposit', 'receivable', null, 'کاوه پلاست', '', 'mellat'],
    ['چک ۱۰۰ میلیونی نوین رو دادیم به امید پارس سپیدان بابت بدهیمون', 'endorse', 'receivable', 100_000_000, 'نوین', 'امید پارس سپیدان', null],
  ]) {
    const draft = chequeActionDraft(text);
    assert.deepEqual([draft.action, draft.direction, draft.amount, draft.name, draft.endorsee, draft.bankId], [action, direction, amount, name, endorsee, bankId], text);
    assert.equal(runVoice(text).path, 'cheque-action', text);
  }
  for (const text of ['یه چک ۲۵۰ میلیونی از تعاونی نوین گرفتیم سررسید ۳۰ آذر', 'اجاره کارخانه آقای کاوه رو با چک ۵۰ میلیونی ملت دادیم']) {
    assert.equal(chequeActionDraft(text), null, text);
    assert.equal(runVoice(text).path, 'cheque', text);
  }
  // همان انتخابِ سرور: نام واژه‌به‌واژه، مبلغ دقیق، جهت؛ مبلغِ دیگر فقط گفته می‌شود.
  const register = [
    { id: 'x1', direction: 'receivable', counterpartyName: 'الیاف نوین بافت کاشان', amount: 160_000_000 },
    { id: 'x2', direction: 'receivable', counterpartyName: 'الياف نوين بافت کاشان', amount: 160_000_000 },
    { id: 'x3', direction: 'payable', counterpartyName: 'نوین بافت', amount: 160_000_000 },
    { id: 'x4', direction: 'receivable', counterpartyName: 'نوین', amount: 160_000_000 },
  ];
  const found = matchOpenCheques(register, { direction: 'receivable', amount: 160_000_000, name: 'نوین بافت' });
  assert.deepEqual(found.exact.map((row) => row.id), ['x1', 'x2']);
  assert.deepEqual(matchOpenCheques(register, { direction: 'receivable', amount: 60_000_000, name: 'نوین بافت' }).sameParty.map((row) => row.id), ['x1', 'x2']);
});

test('A089: فروش با بخشی نقد و «بقیه چک داد» — نقد به بانک، مانده اسناد دریافتنی، فروش کامل؛ طلبِ باز صفر', () => inWorkspace(async (accounts) => {
  const text = 'به کاوه پلاست ۳۰۰ میلیون جنس فروختیم، ۱۰۰ میلیون نقد به تجارت ریخت بقیه چک داد';
  const am = (id, value, role, status, partOf, evidence) => ({ id, value, currency: 'toman', role, status, partOf, basis: 'explicit', computedFrom: none, evidence });
  // شکلِ خروجیِ واقعیِ مدل روی سایت.
  const said = {
    event: { kind: 'sale', description: '', status: 'mixed' },
    amounts: [am('a1', 300_000_000, 'total', 'done', null, '۳۰۰ میلیون'), am('a2', 100_000_000, 'received-now', 'future', null, '۱۰۰ میلیون نقد به تجارت ریخت'), am('a3', 200_000_000, 'future-payment', 'future', 'a1', 'بقیه چک داد')],
    nonAmountNumbers: [], dates: [], counterparties: [{ id: 'c1', name: 'کاوه پلاست', role: 'customer', evidence: 'کاوه پلاست' }],
    movements: [
      { id: 'm2', amountRef: 'a2', direction: 'in', from: { kind: 'counterparty', name: 'کاوه پلاست' }, to: { kind: 'us', name: null }, evidence: '۱۰۰ میلیون نقد به تجارت ریخت' },
      { id: 'm3', amountRef: 'a3', direction: 'in', from: { kind: 'counterparty', name: 'کاوه پلاست' }, to: { kind: 'us', name: null }, evidence: 'بقیه چک داد' },
    ],
    subject: { what: 'جنس', kind: 'goods', use: 'resale', delivered: 'yes', usefulLifeMonths: null, evidence: 'جنس' }, conditions: [], ambiguities: [],
  };
  let item = await understand(text, said);
  for (let step = 0; step < 4 && item.status === 'needs-answers'; step += 1) {
    const question = item.plan.questions[0];
    const answer = question.picker === 'account' ? { valueId: accounts.tejarat.id } : question.options?.find((option) => option.value === 'new') ? { valueId: 'new' } : { value: question.options?.[0]?.value, valueId: question.options?.[0]?.value };
    item = await database.answerUnderstandingCase(item.id, { [question.id]: answer }, options(said));
  }
  assert.equal(item.status, 'ready', `${JSON.stringify(item.plan.questions)} ${item.plan.reasons}`);
  assert.deepEqual(item.plan.components.map((component) => [component.kind, component.amount]), [['cash', 100_000_000], ['obligation', 200_000_000], ['cheque', 200_000_000]]);
  database.commitUnderstandingCase(item.id, { now: new Date(NOW) });
  const lines = allLines();
  const net = (pattern) => lines.filter(([name]) => pattern.test(name)).reduce((sum, [, value]) => sum + value, 0);
  assert.equal(net(/^جاری تجارت$/), 900_000_000 + 100_000_000);
  assert.equal(net(/^اسناد دریافتنی \(چک\) — کاوه پلاست$/), 200_000_000);
  assert.equal(net(/^حساب دریافتنی — کاوه پلاست$/), 0, 'طلبِ مانده با چک بسته شد');
  assert.equal(net(/فروش/), -300_000_000);
  assert.deepEqual(chequeRows().map((row) => [row.direction, row.amount, row.status]), [['receivable', 200_000_000, 'open']]);
}));

test('A079: وقتی مدل به «بقیه چک» عدد داده، همان مبلغ نقد نمی‌شود — نقد، یک بدهیِ مانده، یک چک', async () => {
  const { validateUnderstanding } = await import('../shared/eventUnderstanding.js');
  const { buildUnderstandingPlan } = await import('../shared/understandingPlan.js');
  const am = (id, value, role, status, partOf, evidence) => ({ id, value, currency: 'toman', role, status, partOf, basis: 'explicit', computedFrom: none, evidence });
  const text = 'مواد اولیه ۲ میلیارد تومن از نوین خریدیم، ۵۰۰ میلیون نقد از تجارت بقیه چک';
  const { understanding } = validateUnderstanding({
    event: { kind: 'purchase', description: '', status: 'mixed' },
    amounts: [am('a1', 2_000_000_000, 'total', 'done', null, '۲ میلیارد تومن'), am('a2', 500_000_000, 'paid-now', 'done', 'a1', '۵۰۰ میلیون نقد'), am('a3', 1_500_000_000, 'future-payment', 'future', 'a1', 'بقیه چک')],
    nonAmountNumbers: [], dates: [], counterparties: [{ id: 'c1', name: 'نوین', role: 'supplier', evidence: 'نوین' }],
    movements: [
      { id: 'm2', amountRef: 'a2', direction: 'out', from: { kind: 'us', name: null }, to: { kind: 'counterparty', name: 'نوین' }, evidence: '۵۰۰ میلیون نقد' },
      { id: 'm3', amountRef: 'a3', direction: 'out', from: { kind: 'us', name: null }, to: { kind: 'counterparty', name: 'نوین' }, evidence: 'بقیه چک' },
    ],
    subject: { what: 'مواد اولیه', kind: 'goods', use: 'production', delivered: 'yes', usefulLifeMonths: null, evidence: 'مواد اولیه' }, conditions: [], ambiguities: [],
  }, { text, now: new Date(NOW), ledgerBanks: ['tejarat'] });
  const plan = buildUnderstandingPlan(understanding, { transcript: text, now: new Date(NOW),
    resolution: { counterparties: { c1: { status: 'exact', contactId: 'k', name: 'نوین' } }, endpoints: { 'm2.from': { status: 'resolved', accountId: 'b' }, 'm3.from': { status: 'resolved', accountId: 'b' } }, documents: {} } });
  assert.deepEqual(plan.components.map((item) => [item.kind, item.amount]), [['cash', 500_000_000], ['obligation', 1_500_000_000], ['cheque', 1_500_000_000]]);
  assert.equal(plan.components[2].direction, 'payable');
});
