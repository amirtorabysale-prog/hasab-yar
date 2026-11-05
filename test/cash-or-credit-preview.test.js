import test from 'node:test';
import assert from 'node:assert/strict';
import { tempDatabase } from './helpers/tempPath.js';
import { FIXTURE_OVERDRAFT } from './helpers/fixtureOverdraft.js';
import { validateUnderstanding } from '../shared/eventUnderstanding.js';
import { buildUnderstandingPlan } from '../shared/understandingPlan.js';

/**
 * «نقد یا نسیه؟» → «نسیه» تا قاعدهٔ ثبتِ سرور (آزمون دوبارهٔ ۱۰۰ روی سایت، ۱۵ آبان ۱۴۰۵).
 *
 * A014 «فروش ۲۰۹ میلیون به تابان … با ۱۰ درصد مالیات» با جوابِ «نسیه» طلبِ ۲۲۹٫۹ میلیونی ساخت ولی
 * پیش‌نمایشِ سرور «برای این ماهیت هنوز قاعدهٔ ثبتی تعریف نشده» گفت: «فروش ۲۰۹ میلیون» فعلِ «فروختیم»
 * ندارد و تاریخ تحویل خالی ماند. جوابِ «نسیه» یعنی معاملهٔ انجام‌شده — تحویل امروز.
 */
process.env.DATABASE_PATH = tempDatabase('cash-or-credit-preview');
process.env.ADMIN_USERNAME = 'cash-credit-owner';
process.env.ADMIN_PASSWORD = 'cash-credit-strong-password-7731';
const database = await import('../server/db.js');
database.ensureAdmin();
const owner = database.authenticateUser('cash-credit-owner', 'cash-credit-strong-password-7731');
const workspace = database.createWorkspace(owner.id, { name: 'دفتر نقد یا نسیه', profileType: 'business' });
const run = (callback) => database.runInWorkspace(workspace.id, { overdraftApproval: FIXTURE_OVERDRAFT, role: 'owner', userId: owner.id }, callback);
run(() => {
  database.installChartTemplate();
  database.saveAutomationPolicy({ ...database.automationPolicy(), engineV2: true });
  database.saveTaxRate({ name: 'ارزش افزوده ۱۰', rate: 10, treatment: 'taxable', active: true, isDefault: true });
});

const NOW = new Date('2026-11-03T09:00:00.000Z');
const none = { op: null, of: [] };
const reading = (kind, name, role, value, evidence) => ({
  event: { kind, description: '', status: 'done' },
  amounts: [{ id: 'a1', value, currency: 'toman', role: 'total', status: 'done', partOf: null, basis: 'explicit', computedFrom: none, evidence }],
  nonAmountNumbers: [], dates: [], counterparties: [{ id: 'c1', name, role, evidence: name }], movements: [],
  subject: { what: null, kind: null, use: 'unknown', category: kind === 'sale' ? 'فروش' : 'مواد و کالا', delivered: 'unknown', usefulLifeMonths: null, evidence: null },
  conditions: [], ambiguities: [],
});
const contactFor = (name) => run(() => database.saveContact({ name }).id);
const credit = (raw, text) => {
  const { understanding } = validateUnderstanding(raw, { text, now: NOW });
  const plan = buildUnderstandingPlan(understanding, { transcript: text, now: NOW, answers: { 'movements.a1-implied.settle': { value: 'credit' } },
    resolution: { counterparties: { c1: { status: 'exact', contactId: contactFor(raw.counterparties[0].name), name: raw.counterparties[0].name } } } });
  assert.ok(plan.components.length, JSON.stringify({ route: plan.route, q: plan.questions.map((item) => item.text), r: plan.reasons }));
  return plan.components[0];
};

test('A014: «نسیه» در جوابِ پرسش، فروشِ انجام‌شده است — تاریخ تحویل دارد و سرور قاعده‌اش را دارد', () => {
  const text = 'فروش ۲۰۹ میلیون به تابان بافت دلیجان با ۱۰ درصد مالیات';
  const component = credit(reading('sale', 'تابان بافت دلیجان', 'customer', 209_000_000, 'فروش ۲۰۹ میلیون'), text);
  assert.equal(component.kind, 'obligation');
  assert.ok(component.item.deliveryDate, 'تاریخ تحویل');
  const [preview] = run(() => database.previewTransactions({ transcript: text, transactions: [{ ...component.item, amount: component.item.amount }] }));
  assert.notEqual(preview.route, 'accountant-review', JSON.stringify(preview.reasons));
  assert.ok(preview.lines.some((line) => line.role === 'receivable' && line.debit > 0), JSON.stringify(preview.lines));
});

test('آینه: خریدِ بی‌حرفِ پول با «نسیه» بدهی است، نه پیش‌پرداخت یا صف', () => {
  const text = 'خرید ۲۰ میلیون پارچه از نوین بافت';
  const component = credit(reading('purchase', 'نوین بافت', 'supplier', 20_000_000, '۲۰ میلیون'), text);
  assert.equal(component.kind, 'obligation');
  assert.ok(component.item.deliveryDate);
  const [preview] = run(() => database.previewTransactions({ transcript: text, transactions: [component.item] }));
  assert.ok(!preview.lines?.some((line) => line.role === 'supplier-advance'), JSON.stringify(preview.lines));
});
