// ماندهٔ افتتاحیهٔ مهاجرت انبار فقط برای کالای بی‌سابقه، و برای هر دفتر فقط یک بار.
//
// تمرین بازیابی (۲۵ آبان ۱۴۰۵) روی یک بکاپ واقعی پارسیان: پس از بازیابی، ۲۰ ردیف گردش
// کالا بیشتر از پشتیبان بود. ریشه در بازیابی نبود: `migrateInventory` در هر راه‌اندازی سرور
// هم اجرا می‌شود و کالایی را که تنها گردشش «اضافی انبار» بی‌ارزش بود بی‌سابقه می‌دید و یک
// ماندهٔ افتتاحیهٔ دوم به اندازهٔ کل موجودی برایش می‌ساخت. کاردکس دو برابر ورودی نشان می‌داد.
//
// خانواده:
//   - نوع گردش: اضافی، کسری، برگشت از فروش، برگشت از خرید، تولید، مصرف (همه بی‌ارزش)،
//     و تعدیل دستی بی‌ارزش کالای بی‌قیمت که از گردش پیشین قابل تشخیص نیست.
//   - مسیر اجرا: راه‌اندازی سرور (فراخوانی مستقیم) و بازیابی پشتیبان.
//   - ترمیم ردیف‌های ساختگی قبلی، با ثبت در دفتر کار.
// منفی‌ها: کالای واقعاً پیشین (بی‌گردش یا فقط گردش پیشین) هنوز ماندهٔ افتتاحیه و سند
// می‌گیرد؛ ماندهٔ مهاجرت درست (پیش از گردش‌های بعدی) و ردیف ساختگی باارزش دست نمی‌خورند.

import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { tempDatabase, removeTempDatabase } from './helpers/tempPath.js';

const databasePath = tempDatabase('inventory-migration');
process.env.DATABASE_PATH = databasePath;
process.env.ADMIN_USERNAME = 'migration-owner';
process.env.ADMIN_PASSWORD = 'x-strong-password-1234';

const database = await import(`../server/db.js?inventory-migration=${process.pid}`);
const { migrateInventory } = await import('../server/inventory.js');
database.ensureAdmin();
const owner = database.authenticateUser('migration-owner', 'x-strong-password-1234');
const workspace = (name) => database.createWorkspace(owner.id, { name, profileType: 'business' });
const inWorkspace = (target, callback) => database.runInWorkspace(target.id, { role: 'owner', userId: owner.id }, callback);
const db = () => database.activeWorkspaceDatabase();
test.after(() => removeTempDatabase(databasePath));

const product = (name, stock, buyPrice = 0) => {
  const id = randomUUID();
  db().prepare('INSERT INTO products (id,name,stock,unit,low_threshold,buy_price,sale_price,average_cost,inventory_value) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(id, name, stock, 'عدد', 0, buyPrice, 0, 0, 0);
  return id;
};
const movement = (productId, quantity, movementType, sourceType, valueDelta = 0) => {
  const id = randomUUID();
  db().prepare(`INSERT INTO stock_movements (id,product_id,quantity,note,movement_type,unit_cost,value_delta,source_type,source_id,occurred_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)`).run(id, productId, quantity, 'آزمون', movementType, 0, valueDelta, sourceType, id, '2024-05-01T08:00:00.000Z');
  return id;
};
const migrationRows = (productId) => db().prepare("SELECT quantity,value_delta AS value FROM stock_movements WHERE product_id=? AND source_type='migration'").all(productId).map((row) => ({ ...row }));
const withoutMarker = () => db().prepare("DELETE FROM settings WHERE key='inventoryMigrated'").run();
const hasMarker = () => Boolean(db().prepare("SELECT 1 FROM settings WHERE key='inventoryMigrated'").get());
const run = () => migrateInventory(db(), { createdBy: owner.id });

test('کالایی که گردش غیرپیشین دارد، حتی بی‌ارزش، ماندهٔ مهاجرت نمی‌گیرد', () => inWorkspace(workspace('انواع گردش'), () => {
  withoutMarker();
  const cases = [['surplus', 'parsian_invoice'], ['shortage', 'parsian_invoice'], ['sales-return', 'parsian_invoice'], ['purchase-return', 'parsian_invoice'],
    ['production', 'production'], ['consumption', 'production'], ['adjustment', 'parsian_invoice']];
  const ids = cases.map(([type, source]) => { const id = product(`کالای ${type}`, 7); movement(id, 7, type, source); return [type, id]; });
  run();
  for (const [type, id] of ids) assert.deepEqual(migrationRows(id), [], type);
  assert.equal(hasMarker(), true);
}));

test('منفی: کالای پیشین (بی‌گردش، یا فقط گردش دستی بی‌ارزش) ماندهٔ افتتاحیه و سند می‌گیرد', () => inWorkspace(workspace('دفتر پیشین'), () => {
  withoutMarker();
  const bare = product('کالای بی‌گردش', 4, 1_000);
  const legacy = product('کالای با گردش پیشین', 6, 500);
  movement(legacy, 6, 'adjustment', 'manual');
  const empty = product('کالای بی‌موجودی', 0, 1_000);
  run();
  assert.deepEqual(migrationRows(bare), [{ quantity: 4, value: 4_000 }]);
  assert.deepEqual(migrationRows(legacy), [{ quantity: 6, value: 3_000 }]);
  assert.deepEqual(migrationRows(empty), []);
  assert.equal(db().prepare("SELECT COUNT(*) AS n FROM journal_entries WHERE source_type='inventory_movement'").get().n, 2);
  // بار دوم هیچ چیز عوض نمی‌شود.
  const before = db().prepare('SELECT COUNT(*) AS n FROM stock_movements').get().n;
  run();
  assert.equal(db().prepare('SELECT COUNT(*) AS n FROM stock_movements').get().n, before);
}));

test('دفتر مهاجرت‌شده: تعدیل دستی بی‌ارزش امروز با گردش پیشین اشتباه گرفته نمی‌شود', () => inWorkspace(workspace('دفتر امروز'), () => {
  assert.equal(hasMarker(), true, 'دفتر تازه هنگام ساخت نشان می‌گیرد');
  const item = database.saveProduct({ name: 'کالای بی‌قیمت', stock: 0 });
  database.adjustStock(item.id, { quantity: 5 });
  run();
  assert.deepEqual(migrationRows(item.id), []);
  assert.equal(db().prepare('SELECT COUNT(*) AS n FROM stock_movements WHERE product_id=?').get(item.id).n, 1);
}));

test('بازیابی پشتیبان گردش کالای تازه نمی‌سازد', () => {
  let snapshot;
  let productId;
  inWorkspace(workspace('مبدأ بازیابی'), () => {
    productId = database.saveProduct({ name: 'کالای بی‌قیمت مبدأ', stock: 0 }).id;
    database.adjustStock(productId, { quantity: 5 });
    const imported = product('کالای اضافی انبار', 3);
    movement(imported, 3, 'surplus', 'parsian_invoice');
    snapshot = database.financialBackupSnapshot();
  });
  inWorkspace(workspace('مقصد بازیابی'), () => {
    database.restoreFinancialSnapshot(snapshot);
    assert.equal(db().prepare('SELECT COUNT(*) AS n FROM stock_movements').get().n, snapshot.tables.stock_movements.length);
    assert.equal(db().prepare("SELECT COUNT(*) AS n FROM stock_movements WHERE source_type='migration'").get().n, 0);
  });
});

test('ترمیم: ماندهٔ مهاجرت ساختگیِ بی‌ارزش برداشته و در دفتر کار ثبت می‌شود؛ بقیه دست نمی‌خورند', () => inWorkspace(workspace('دفتر آسیب‌دیده'), () => {
  withoutMarker();
  // ساختگی: مهاجرت پس از «اضافی انبار» نشسته است.
  const bogus = product('کالای اضافی', 7);
  movement(bogus, 7, 'surplus', 'parsian_invoice');
  movement(bogus, 7, 'opening', 'migration');
  // درست: کالای پیشین، اول مهاجرت و بعد فروش.
  const legit = product('کالای پیشین', 2);
  movement(legit, 5, 'adjustment', 'manual');
  movement(legit, 5, 'opening', 'migration');
  movement(legit, -3, 'sale', 'invoice', -300);
  // ساختگی باارزش: سند دارد، خودکار برداشته نمی‌شود.
  const valued = product('کالای اضافی باارزش', 4, 1_000);
  movement(valued, 4, 'surplus', 'parsian_invoice');
  movement(valued, 4, 'opening', 'migration', 4_000);
  run();
  assert.deepEqual(migrationRows(bogus), []);
  assert.equal(migrationRows(legit).length, 1);
  assert.deepEqual(migrationRows(valued), [{ quantity: 4, value: 4_000 }]);
  const audit = db().prepare("SELECT payload FROM audit_log WHERE action='repair' AND entity_type='inventory'").all();
  assert.equal(audit.length, 1);
  assert.equal(JSON.parse(audit[0].payload).removed, 1);
}));
