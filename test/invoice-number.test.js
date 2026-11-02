// شمارهٔ فاکتور: سال مالیِ تاریخ صدور، و ترتیب جدا برای فروش و خرید.
//
// آزمون ۱۱ آبان ۱۴۰۵: فاکتور فروش اسفند ۱۴۰۳ «FR-1405-0001» شد و اولین فاکتور خرید
// «KH-1405-0002»؛ سال از امروز می‌آمد و ترتیب از شمار همهٔ فاکتورها.
// خانواده: صدور با تاریخ گذشته، دو نوع در یک سال، سال تازه از ۰۰۰۱، پیش‌نویس بی‌تاریخ
// (سال جاری)، و فاکتور حذف‌شده که شماره را تکراری نمی‌کند.

import test from 'node:test';
import assert from 'node:assert/strict';
import { tempDatabase, removeTempDatabase } from './helpers/tempPath.js';

const databasePath = tempDatabase('invoice-number');
process.env.DATABASE_PATH = databasePath;
process.env.ADMIN_USERNAME = 'number-owner';
process.env.ADMIN_PASSWORD = 'x-strong-password-1234';
const database = await import(`../server/db.js?invoice-number=${process.pid}`);
database.ensureAdmin();
const owner = database.authenticateUser('number-owner', 'x-strong-password-1234');
const workspace = database.createWorkspace(owner.id, { name: 'شرکت شماره', profileType: 'business' });
const inWorkspace = (callback) => database.runInWorkspace(workspace.id, { role: 'owner', userId: owner.id }, callback);
test.after(() => removeTempDatabase(databasePath));

const invoice = (documentType, issuedAt) => database.createInvoice({
  documentType, customerName: 'شرکت نمونه آلفا', items: [{ title: 'خدمات', quantity: 1, unitPrice: 1_000_000 }],
  ...(issuedAt ? { issueNow: true, issuedAt } : {}),
}).number;

test('شمارهٔ فاکتور از سال مالی تاریخ صدور و ترتیب همان نوع می‌آید', () => {
  inWorkspace(() => {
    // اسفند ۱۴۰۳.
    assert.equal(invoice('sales', '2025-03-16T08:30:00.000Z'), 'FR-1403-0001');
    assert.equal(invoice('purchase', '2025-03-11T08:30:00.000Z'), 'KH-1403-0001');
    assert.equal(invoice('sales', '2025-03-17T08:30:00.000Z'), 'FR-1403-0002');
    // فروردین ۱۴۰۴: سال تازه از اول.
    assert.equal(invoice('sales', '2025-04-05T08:30:00.000Z'), 'FR-1404-0001');
    // پیش‌نویس بی‌تاریخ: سال جاری.
    const year = new Intl.DateTimeFormat('en-u-ca-persian', { timeZone: 'Asia/Tehran', year: 'numeric' }).format(new Date()).replace(/\D/g, '');
    assert.match(invoice('sales'), new RegExp(`^FR-${year}-[0-9]{4}$`));
  });
});

test('پیش‌نویس حذف‌شده شمارهٔ تکراری نمی‌سازد', () => {
  inWorkspace(() => {
    const draft = database.createInvoice({ documentType: 'purchase', customerName: 'شرکت نمونه بتا', items: [{ title: 'کالا', quantity: 1, unitPrice: 500_000 }] });
    const after = invoice('purchase');
    assert.notEqual(after, draft.number);
    database.deleteInvoice(draft.id);
    assert.notEqual(invoice('purchase'), after);
  });
});
