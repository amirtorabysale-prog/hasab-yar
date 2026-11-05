import test from 'node:test';
import assert from 'node:assert/strict';
import { tempDatabase } from './helpers/tempPath.js';
import { FIXTURE_OVERDRAFT } from './helpers/fixtureOverdraft.js';
import { readPayrollPayment } from '../shared/payrollPlan.js';

/**
 * خانوادهٔ پرداختِ حقوق در مسیر فهم (آزمون زندهٔ ۱۰۰، A032، A033، A034، A036، A037، A039؛ ۱۴ آبان ۱۴۰۵).
 *
 * هزینهٔ حقوق را سندِ لیست حقوق شناسایی می‌کند؛ پرداخت، همان بدهی را می‌بندد. دفترِ آزمون مثل
 * بکاپ پارسیان است: سندِ لیست حقوق «حقوق و دستمزد» را بدهکار و حسابِ هر پرسنل، «سازمان تامین
 * اجتماعی» و «مالیات حقوق» را بستانکار کرده. نام‌ها ساختگی‌اند.
 */
const NOW = '2026-11-05T09:00:00.000Z';
const none = { op: null, of: [] };
process.env.DATABASE_PATH = tempDatabase('payroll-payment');
process.env.ADMIN_USERNAME = 'payroll-owner';
process.env.ADMIN_PASSWORD = 'a1Strong-ledger-pass-4417';
const database = await import('../server/db.js');
const { linkedLedgerAccount, counterpartyLedgerAccount } = await import('../server/accounting/ledgerAccounts.js');
const { postJournalEntry } = await import('../server/accounting.js');
const { ensureCounterpartyIdentitySchema } = await import('../server/counterparties.js');
database.ensureAdmin();
const owner = database.authenticateUser('payroll-owner', 'a1Strong-ledger-pass-4417');

let counter = 0;
const inWorkspace = (callback, { payroll = true } = {}) => {
  const workspace = database.createWorkspace(owner.id, { name: `دفتر حقوق — ${++counter}`, profileType: 'business' });
  return database.runInWorkspace(workspace.id, { overdraftApproval: FIXTURE_OVERDRAFT, role: 'owner', userId: owner.id }, async () => {
    database.installChartTemplate();
    database.saveAutomationPolicy({ ...database.automationPolicy(), engineV2: true, understandingMode: 'active', understandingScope: 'all' });
    const db = database.activeWorkspaceDatabase();
    const mellat = database.saveAccount({ name: 'جاری ملت', kind: 'bank', bankId: 'mellat', openingBalance: 900_000_000 });
    const contact = (name) => { const id = `k-${name}`; db.prepare('INSERT INTO contacts (id,name) VALUES (?,?)').run(id, name); return id; };
    const ids = { kaveh: contact('امین کاوه پرسنل'), sadri: contact('حامد صدری پرسنل'), supplier: contact('پارس پخش') };
    ensureCounterpartyIdentitySchema(db);
    const accounts = {
      kaveh: counterpartyLedgerAccount(db, ids.kaveh, 'امین کاوه پرسنل', 'purchase'),
      sadri: counterpartyLedgerAccount(db, ids.sadri, 'حامد صدری پرسنل', 'purchase'),
      supplier: counterpartyLedgerAccount(db, ids.supplier, 'پارس پخش', 'purchase'),
      insurance: linkedLedgerAccount(db, 'test', 'ssi', 'سازمان تامین اجتماعی', 'liability'),
      tax: linkedLedgerAccount(db, 'test', 'salary-tax', 'مالیات حقوق', 'liability'),
      salary: linkedLedgerAccount(db, 'test', 'salary-expense', 'حقوق و دستمزد کارخانه', 'expense'),
      goods: linkedLedgerAccount(db, 'test', 'goods', 'خرید مواد', 'expense'),
    };
    if (payroll) {
      // سندِ لیست حقوقِ مهر، شکلِ پارسیان.
      postJournalEntry(db, { sourceType: 'test-payroll', sourceId: 'mehr', occurredAt: '2026-10-20T09:00:00.000Z', memo: 'لیست حقوق مهر', lines: [
        { accountId: accounts.salary, debit: 120_000_000 }, { accountId: accounts.kaveh, credit: 60_000_000 }, { accountId: accounts.sadri, credit: 40_000_000 },
        { accountId: accounts.insurance, credit: 15_000_000 }, { accountId: accounts.tax, credit: 5_000_000 },
      ] });
    }
    // خریدِ نسیه از تأمین‌کننده: حسابِ پرداختنیِ او هرگز حسابِ حقوق نیست.
    postJournalEntry(db, { sourceType: 'test-purchase', sourceId: 'p1', occurredAt: '2026-10-21T09:00:00.000Z', memo: 'خرید', lines: [
      { accountId: accounts.goods, debit: 30_000_000 }, { accountId: accounts.supplier, credit: 30_000_000 },
    ] });
    return callback({ mellat, ids, accounts, db });
  });
};
const amount = (id, value, evidence) => ({ id, value, currency: 'toman', role: 'total', status: 'done', partOf: null, basis: 'explicit', computedFrom: none, evidence });
const model = (kind, amounts, names) => ({
  event: { kind, description: '', status: 'done' }, amounts: amounts.map(([id, value, evidence]) => amount(id, value, evidence)), nonAmountNumbers: [], dates: [],
  counterparties: names.map((name, index) => ({ id: `c${index + 1}`, name, role: 'other', evidence: name })),
  movements: amounts.map(([id], index) => ({ id: `m${index + 1}`, amountRef: id, direction: 'out', from: { kind: 'bank', name: 'ملت' }, to: names[index] ? { kind: 'counterparty', name: names[index] } : { kind: 'unknown', name: null }, evidence: 'از ملت' })),
  subject: { what: null, kind: null, use: 'unknown', delivered: 'unknown', usefulLifeMonths: null, evidence: null }, conditions: [], ambiguities: [],
});
const fetcherFor = (said) => async () => ({ ok: true, status: 200, json: async () => ({ status: 'completed', output: [{ content: [{ type: 'output_text', text: JSON.stringify(said) }] }], usage: { input_tokens: 1, output_tokens: 1 } }) });
const options = (said) => ({ fetcher: fetcherFor(said), env: { OPENAI_API_KEY: 'test-key-not-real', OPENAI_UNDERSTANDING_MODEL: 'test-model' }, now: new Date(NOW) });
const understand = async (text, said, answers = []) => {
  let item = await database.createUnderstandingCase({ text, clientId: `payroll-${counter}-${Math.random()}` }, options(said));
  for (const answer of answers) item = await database.answerUnderstandingCase(item.id, answer, options(said));
  return item;
};
const balance = (db, accountId) => db.prepare('SELECT COALESCE(SUM(debit)-SUM(credit),0) AS net FROM journal_lines WHERE account_id=?').get(accountId).net;

test('خواندن: حقوقِ یک نفر، عیدی، بیمه و مالیات حقوق؛ لیستِ کامل، پرداختِ آینده و بیمهٔ غیرحقوقی نه', () => {
  for (const [text, kind] of [
    ['حقوق آبان امین کاوه ۴ میلیون از ملت واریز شد', 'salary'],
    ['واریز حقوق حامد صدری ۵ میلیون و امین کاوه ۳ میلیون از حساب ملت', 'salary'],
    ['امین کاوه ۲۰ میلیون حقوقشو از آینده گرفت', 'salary'],
    ['عیدی امین کاوه ۱۴ میلیون و ۵۰۰ از ملت', 'salary'],
    ['بیمه تامین اجتماعی پرسنل مهر ۳۸ میلیون از ملت', 'insurance'],
    ['مالیات حقوق آذر ۲۶ میلیون و ۸۰۰ از صادرات پرداخت شد', 'tax'],
    ['حقوق پرسنل آبان جمعا ۲۴۰ میلیون، بیمه سهم کارفرما ۴۰ میلیون، از ملت', 'whole'],
  ]) assert.equal(readPayrollPayment(text), kind, text);
  for (const text of ['حقوق آبان رو هنوز ندادیم', 'بیمه ماشین ۵ میلیون از ملت', 'مالیات عملکرد ۱۴۰۳ رو ۲۷ میلیون از ملت دادیم', 'اجاره دفتر ۱۵ میلیون از ملت']) {
    assert.equal(readPayrollPayment(text), null, text);
  }
});

test('A032، A039: حقوقِ یک نفر حسابِ همان پرسنل را می‌بندد — بدهکار پرسنل، بستانکار بانک؛ هزینهٔ تازه نه', () => inWorkspace(async ({ mellat, accounts, db }) => {
  for (const [text, value, evidence] of [['حقوق آبان امین کاوه ۴ میلیون از ملت واریز شد', 4_000_000, '۴ میلیون'], ['امین کاوه ۲۰ میلیون حقوقشو از ملت گرفت', 20_000_000, '۲۰ میلیون']]) {
    const before = balance(db, accounts.kaveh);
    const item = await understand(text, model('payroll', [['a1', value, evidence]], ['امین کاوه']), [{ 'counterparties.c1': { valueId: 'k-امین کاوه پرسنل' } }]);
    assert.equal(item.status, 'ready', `${text}: ${JSON.stringify(item.plan.questions)} ${item.plan.reasons}`);
    assert.deepEqual(item.plan.components.map((component) => [component.kind, component.accountId]), [['payroll-payment', mellat.id]]);
    assert.deepEqual(item.plan.components[0].preview.lines.map((line) => [line.role, line.debit || -line.credit]), [['payroll-liability', value], ['cash', -value]]);
    database.commitUnderstandingCase(item.id, { now: new Date(NOW) });
    assert.equal(balance(db, accounts.kaveh) - before, value, text);
  }
  assert.equal(balance(db, accounts.salary), 120_000_000, 'هزینهٔ حقوق فقط همان لیست حقوق');
}));

test('A033: دو نفر در یک جمله — دو پرداخت، هر کدام به حسابِ خودش', () => inWorkspace(async ({ accounts, db }) => {
  const text = 'واریز حقوق حامد صدری ۵ میلیون و امین کاوه ۳ میلیون از حساب ملت';
  const said = model('payroll', [['a1', 5_000_000, '۵ میلیون'], ['a2', 3_000_000, '۳ میلیون']], ['حامد صدری', 'امین کاوه']);
  said.amounts[0].evidence = 'حامد صدری ۵ میلیون'; said.amounts[1].evidence = 'امین کاوه ۳ میلیون';
  const item = await understand(text, said, [{ 'counterparties.c1': { valueId: 'k-حامد صدری پرسنل' } }, { 'counterparties.c2': { valueId: 'k-امین کاوه پرسنل' } }]);
  assert.equal(item.status, 'ready', JSON.stringify(item.plan.questions));
  database.commitUnderstandingCase(item.id, { now: new Date(NOW) });
  assert.equal(balance(db, accounts.sadri), -40_000_000 + 5_000_000);
  assert.equal(balance(db, accounts.kaveh), -60_000_000 + 3_000_000);
}));

test('A037، A036: بیمهٔ تأمین اجتماعی و مالیات حقوق همان بدهی‌های لیست حقوق را می‌بندند', () => inWorkspace(async ({ accounts, db }) => {
  for (const [text, kind, value, evidence, account] of [
    ['بیمه تامین اجتماعی پرسنل مهر ۱۵ میلیون از ملت', 'insurance', 15_000_000, '۱۵ میلیون', accounts.insurance],
    ['مالیات حقوق مهر ۵ میلیون از ملت پرداخت شد', 'expense', 5_000_000, '۵ میلیون', accounts.tax],
  ]) {
    const item = await understand(text, model(kind, [['a1', value, evidence]], []));
    assert.equal(item.status, 'ready', `${text}: ${JSON.stringify(item.plan.questions)} ${item.plan.reasons}`);
    database.commitUnderstandingCase(item.id, { now: new Date(NOW) });
    assert.equal(balance(db, account), 0, text);
  }
}));

test('منفی: تأمین‌کننده، دفترِ بی‌لیست حقوق، و لیستِ کامل به حسابدار — بی‌سند حدسی', () => inWorkspace(async ({ db }) => {
  const supplier = await understand('حقوق پارس پخش ۴ میلیون از ملت واریز شد', model('payroll', [['a1', 4_000_000, '۴ میلیون']], ['پارس پخش']));
  assert.equal(supplier.status, 'needs-accountant');
  // تأمین‌کننده حسابِ حقوق ندارد: همان مسیرِ پیشین (حسابدار)، نه بستنِ بدهیِ خرید.
  const whole = await understand('حقوق پرسنل آبان جمعا ۲۴۰ میلیون، بیمه سهم کارفرما ۴۰ میلیون، از ملت', model('payroll', [['a1', 240_000_000, '۲۴۰ میلیون'], ['a2', 40_000_000, '۴۰ میلیون']], []));
  assert.equal(whole.status, 'needs-accountant');
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM journal_entries WHERE source_type='payroll_payment'").get().n, 0);
}));

test('منفی: دفتری که هیچ لیست حقوقی ندارد — همان مسیرِ پیشین: حقوق و بیمه به حسابدار، مالیات حقوق هزینه', () => inWorkspace(async () => {
  for (const [text, kind, names, value, evidence, status] of [
    ['حقوق آبان امین کاوه ۴ میلیون از ملت واریز شد', 'payroll', ['امین کاوه'], 4_000_000, '۴ میلیون', 'needs-accountant'],
    ['بیمه تامین اجتماعی پرسنل مهر ۱۵ میلیون از ملت', 'expense', [], 15_000_000, '۱۵ میلیون', 'needs-accountant'],
    ['مالیات حقوق مهر ۵ میلیون از ملت پرداخت شد', 'expense', [], 5_000_000, '۵ میلیون', 'ready'],
  ]) {
    const item = await understand(text, model(kind, [['a1', value, evidence]], names));
    assert.equal(item.status, status, text);
    assert.ok(!item.plan.components.some((component) => component.kind === 'payroll-payment'), text);
  }
}, { payroll: false }));

test('A036: مدل مبلغِ «مالیات حقوق» را نقشِ tax داد — همان پرداختِ بدهیِ مالیات حقوق است، نه کنار گذاشتن', () => inWorkspace(async ({ accounts, db }) => {
  const text = 'مالیات حقوق آذر ۵ میلیون از ملت پرداخت شد';
  const said = model('expense', [['a1', 5_000_000, '۵ میلیون']], []);
  said.amounts[0].role = 'tax';
  const item = await understand(text, said);
  assert.equal(item.status, 'ready', `${JSON.stringify(item.plan.questions)} ${item.plan.reasons}`);
  database.commitUnderstandingCase(item.id, { now: new Date(NOW) });
  assert.equal(balance(db, accounts.tax), 0);
}));

test('A034: هم‌نامِ دقیقِ بی‌حسابِ حقوق، در حالی که همان نام با حسابِ حقوق هست — پرسیده می‌شود و به حسابِ پرسنل می‌نشیند', () => inWorkspace(async ({ db }) => {
  // مخاطبِ تکراری (مثلاً ساختهٔ یک ثبتِ قبلی) کنارِ پرسنلی که لیست حقوق دارد.
  db.prepare('INSERT INTO contacts (id,name) VALUES (?,?)').run('k-dup', 'سارا کاوه');
  db.prepare('INSERT INTO contacts (id,name) VALUES (?,?)').run('k-staff', 'سارا کاوه (پرسنل کارمند اداری)');
  const { ensureCounterpartyIdentitySchema: identity } = await import('../server/counterparties.js');
  identity(db);
  const staff = counterpartyLedgerAccount(db, 'k-staff', 'سارا کاوه (پرسنل کارمند اداری)', 'purchase');
  const salary = db.prepare("SELECT id FROM ledger_accounts WHERE name='حقوق و دستمزد کارخانه'").get().id;
  postJournalEntry(db, { sourceType: 'test-payroll', sourceId: 'staff', occurredAt: '2026-10-20T09:00:00.000Z', memo: 'لیست حقوق', lines: [
    { accountId: salary, debit: 30_000_000 }, { accountId: staff, credit: 30_000_000 },
  ] });
  const text = 'عیدی سارا کاوه ۱۴ میلیون و ۵۰۰ از ملت';
  const said = model('expense', [['a1', 14_500_000, '۱۴ میلیون و ۵۰۰']], ['سارا کاوه']);
  const asked = await understand(text, said);
  const question = asked.plan.questions.find((item) => item.id === 'counterparties.c1');
  assert.deepEqual(question?.options.map((option) => option.value), ['k-staff', 'new'], JSON.stringify(asked.plan));
  const item = await understand(text, said, [{ 'counterparties.c1': { valueId: 'k-staff' } }]);
  assert.equal(item.status, 'ready', `${JSON.stringify(item.plan.questions)} ${item.plan.reasons}`);
  database.commitUnderstandingCase(item.id, { now: new Date(NOW) });
  assert.equal(balance(db, staff), -30_000_000 + 14_500_000);
}));
