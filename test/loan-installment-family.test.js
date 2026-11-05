import test from 'node:test';
import assert from 'node:assert/strict';
import { tempDatabase } from './helpers/tempPath.js';
import { FIXTURE_OVERDRAFT } from './helpers/fixtureOverdraft.js';

/**
 * قسطِ وامی که اصل و سودش در جمله گفته شده (آزمون زندهٔ ۱۰۰، A069؛ ۱۴ آبان ۱۴۰۵).
 *
 * «قسطِ کدام وام؟» از وام‌های بازِ دفتر پرسیده می‌شود — حتی وقتی یکی است — و سند: بدهکارِ همان وام
 * (اصل)، بدهکارِ هزینهٔ سود، بستانکارِ بانک. بی‌تفکیک، تفکیکِ ناجور، یا دفترِ بی‌وام: حسابدار.
 */
const NOW = '2026-11-05T09:00:00.000Z';
const none = { op: null, of: [] };
process.env.DATABASE_PATH = tempDatabase('loan-installment');
process.env.ADMIN_USERNAME = 'loan-owner';
process.env.ADMIN_PASSWORD = 'a1Strong-ledger-pass-6620';
const database = await import('../server/db.js');
const { linkedLedgerAccount } = await import('../server/accounting/ledgerAccounts.js');
const { postJournalEntry } = await import('../server/accounting.js');
database.ensureAdmin();
const owner = database.authenticateUser('loan-owner', 'a1Strong-ledger-pass-6620');

let counter = 0;
const inWorkspace = (callback, { loan = true } = {}) => {
  const workspace = database.createWorkspace(owner.id, { name: `دفتر وام — ${++counter}`, profileType: 'business' });
  return database.runInWorkspace(workspace.id, { overdraftApproval: FIXTURE_OVERDRAFT, role: 'owner', userId: owner.id }, async () => {
    database.installChartTemplate();
    database.saveAutomationPolicy({ ...database.automationPolicy(), engineV2: true, understandingMode: 'active', understandingScope: 'all' });
    const db = database.activeWorkspaceDatabase();
    const bank = database.saveAccount({ name: 'جاری آینده', kind: 'bank', bankId: 'ayandeh', openingBalance: 900_000_000 });
    const loanAccount = linkedLedgerAccount(db, 'loan-payable', 'بانک آینده', 'تسهیلات دریافتی — بانک آینده', 'liability');
    if (loan) {
      const parking = linkedLedgerAccount(db, 'test', 'parking', 'حساب واسط آزمون', 'asset');
      postJournalEntry(db, { sourceType: 'test-loan', sourceId: 'l1', occurredAt: '2026-09-01T09:00:00.000Z', memo: 'دریافت وام', lines: [
        { accountId: parking, debit: 500_000_000 }, { accountId: loanAccount, credit: 500_000_000 },
      ] });
    }
    return callback({ bank, loanAccount, db });
  });
};
const amount = (id, value, role, evidence) => ({ id, value, currency: 'toman', role, status: 'future', partOf: null, basis: 'explicit', computedFrom: none, evidence });
// شکلِ خروجیِ واقعیِ مدل روی سایت: قسط، اصل و سود، همه «آینده»، جابه‌جاییِ «از ما».
const model = (amounts) => ({
  event: { kind: 'loan-repayment', description: '', status: 'future' }, amounts, nonAmountNumbers: [], dates: [], counterparties: [],
  movements: [{ id: 'm1', amountRef: amounts[0].id, direction: 'out', from: { kind: 'bank', name: 'آینده' }, to: { kind: 'counterparty', name: 'unknown' }, evidence: 'از آینده کسر شد' }],
  subject: { what: null, kind: null, use: 'unknown', delivered: 'unknown', usefulLifeMonths: null, evidence: null }, conditions: [], ambiguities: [],
});
const fetcherFor = (said) => async () => ({ ok: true, status: 200, json: async () => ({ status: 'completed', output: [{ content: [{ type: 'output_text', text: JSON.stringify(said) }] }], usage: { input_tokens: 1, output_tokens: 1 } }) });
const options = (said) => ({ fetcher: fetcherFor(said), env: { OPENAI_API_KEY: 'test-key-not-real', OPENAI_UNDERSTANDING_MODEL: 'test-model' }, now: new Date(NOW) });
const understand = async (text, said, answers = []) => {
  let item = await database.createUnderstandingCase({ text, clientId: `loan-${counter}-${Math.random()}` }, options(said));
  for (const answer of answers) item = await database.answerUnderstandingCase(item.id, answer, options(said));
  return item;
};
const balance = (db, accountId) => db.prepare('SELECT COALESCE(SUM(credit)-SUM(debit),0) AS net FROM journal_lines WHERE account_id=?').get(accountId).net;
const TEXT = 'قسط وام ۱۲ میلیون و ۹۰۰ از آینده کسر شد، ۹ میلیون و ۹۰۰ اصلش ۳ میلیون بهره';
const SPLIT = [amount('a1', 12_900_000, 'installment', '۱۲ میلیون و ۹۰۰'), amount('a2', 9_900_000, 'loan-principal', '۹ میلیون و ۹۰۰'), amount('a3', 3_000_000, 'interest', '۳ میلیون بهره')];

test('A069: قسطِ با اصل و سودِ گفته‌شده — «کدام وام؟» پرسیده می‌شود؛ اصل از وام، سود هزینه، جمع از بانک', () => inWorkspace(async ({ bank, loanAccount, db }) => {
  const asked = await understand(TEXT, model(SPLIT));
  assert.deepEqual(asked.plan.questions.map((question) => question.id), ['loan.account']);
  assert.deepEqual(asked.plan.questions[0].options.map((option) => option.value), [loanAccount, 'none']);
  const item = await understand(TEXT, model(SPLIT), [{ 'loan.account': { value: loanAccount } }]);
  assert.equal(item.status, 'ready', JSON.stringify(item.plan.questions));
  assert.equal(item.plan.components[0].accountId, bank.id);
  database.commitUnderstandingCase(item.id, { now: new Date(NOW) });
  assert.equal(balance(db, loanAccount), 500_000_000 - 9_900_000);
  const interest = db.prepare("SELECT COALESCE(SUM(debit),0) AS d FROM journal_lines jl JOIN journal_entries je ON je.id=jl.entry_id JOIN ledger_accounts la ON la.id=jl.account_id WHERE je.source_type='understanding_loan' AND la.type='expense'").get().d;
  assert.equal(interest, 3_000_000);
  // «هیچ‌کدام» به حسابدار.
  const refused = await understand(TEXT, model(SPLIT), [{ 'loan.account': { value: 'none' } }]);
  assert.equal(refused.status, 'needs-accountant');
}));

test('منفی: قسطِ بی‌تفکیک، تفکیکی که جمعش نمی‌خواند، و دفترِ بی‌وام — همان حسابدار', () => inWorkspace(async () => {
  const bare = await understand('قسط وام ۱۲ میلیون و ۹۰۰ از آینده کسر شد', model([amount('a1', 12_900_000, 'installment', '۱۲ میلیون و ۹۰۰')]));
  assert.equal(bare.status, 'needs-accountant');
  const wrong = await understand('قسط وام ۱۲ میلیون و ۹۰۰ از آینده کسر شد، ۹ میلیون اصلش ۳ میلیون بهره',
    model([amount('a1', 12_900_000, 'installment', '۱۲ میلیون و ۹۰۰'), amount('a2', 9_000_000, 'loan-principal', '۹ میلیون'), amount('a3', 3_000_000, 'interest', '۳ میلیون بهره')]));
  assert.equal(wrong.status, 'needs-accountant');
}));

test('منفی: دفتری که هیچ وامِ بازی ندارد — حسابدار، بی‌سند حدسی', () => inWorkspace(async () => {
  const item = await understand(TEXT, model(SPLIT));
  assert.equal(item.status, 'needs-accountant');
}, { loan: false }));
