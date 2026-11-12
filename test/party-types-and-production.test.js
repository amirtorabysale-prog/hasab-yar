import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tempDatabase } from './helpers/tempPath.js';
import { PARTY_TYPES, partyType, partyTypePayload } from '../src/features/counterparty/partyTypes.js';
import { LEDGER_AREAS, findMenuItem, ledgerLocation, searchMenu, sectionLabel, visibleMenu } from '../src/app/menu.js';
import { SCREENS } from '../shared/experience.js';
import { profileDefinition } from '../shared/product.js';

/**
 * خواستهٔ مالک محصول (۲۱ آبان ۱۴۰۵): «در بخش اشخاص، شخص‌های متفاوتی داریم — پرسنل، تأمین‌کننده،
 * خریدار — نمی‌شود تفکیک کرد تا مرتب شود؟ برای موجودی و انبار هم: بخش تولید جدا و موجودی جدا.»
 *
 * دفتر «تست اتیه سازان 2» روی سایت: ۵۴۹ طرف حساب = ۲۷۵ تأمین‌کننده، ۲۵ مشتری، ۲۳ پرسنل، ۲۲۶ بی‌نوع.
 * پس تفکیک از دادهٔ ذخیره‌شده است، نه حدس؛ بی‌نوع‌ها «سایر»اند تا کاربر نوعشان را بگذارد.
 */
const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('نوع طرف حساب: نقش بر نوع مقدم است و شخصِ بی‌نقش «سایر» است', () => {
  const cases = [
    [{ kind: 'customer', role: '' }, 'customer'], [{ kind: 'vendor', role: '' }, 'vendor'],
    [{ kind: 'person', role: 'employee' }, 'employee'], [{ kind: 'person', role: 'partner' }, 'partner'],
    [{ kind: 'person', role: '' }, 'other'],
    // نقش حتی روی مشتری یا تأمین‌کننده مقدم است (سرور نقش‌دار را «شخص» ذخیره می‌کند، ولی دادهٔ کهنه شاید نه).
    [{ kind: 'vendor', role: 'employee' }, 'employee'],
    // منفی: مقدار ناشناخته و خالی هیچ‌وقت به نوعی حدس زده نمی‌شود.
    [{ kind: 'supplier', role: 'boss' }, 'other'], [{}, 'other'], [{ kind: '', role: null }, 'other'],
  ];
  for (const [contact, type] of cases) assert.equal(partyType(contact), type, JSON.stringify(contact));
  assert.deepEqual(PARTY_TYPES.map(([id]) => id), ['customer', 'vendor', 'employee', 'partner', 'other']);
  // رفت و برگشت: هر نوع همان نوع برمی‌گردد.
  for (const [id] of PARTY_TYPES) assert.equal(partyType(partyTypePayload(id)), id, id);
  assert.deepEqual(partyTypePayload('employee'), { kind: 'person', role: 'employee' });
  assert.deepEqual(partyTypePayload('other'), { kind: 'person', role: '' });
});

test('تغییر نوع روی خود دفتر ذخیره می‌شود و نام و تلفن دست نمی‌خورد', async () => {
  process.env.DATABASE_PATH = tempDatabase('party-types');
  process.env.ADMIN_USERNAME = 'party-owner';
  process.env.ADMIN_PASSWORD = 'party-strong-password-7713';
  const database = await import('../server/db.js');
  database.ensureAdmin();
  const owner = database.authenticateUser('party-owner', 'party-strong-password-7713');
  const workspace = database.createWorkspace(owner.id, { name: 'دفتر انواع طرف حساب', profileType: 'business' });
  database.runInWorkspace(workspace.id, { role: 'owner', userId: owner.id }, () => {
    const created = database.saveContact({ name: 'شرکت  محترم   آفتاب', phone: '09120000000' });
    assert.equal(partyType(created), 'other');
    const typeOf = () => partyType(database.listContacts().find((item) => item.id === created.id));
    for (const type of ['vendor', 'employee', 'customer', 'partner', 'other', 'vendor']) {
      database.saveContact({ id: created.id, name: created.name, ...partyTypePayload(type) });
      assert.equal(typeOf(), type, `→ ${type}`);
    }
    const after = database.listContacts().find((item) => item.id === created.id);
    assert.equal(after.name, created.name);
    assert.equal(after.phone, '09120000000');
    // ثبتی تازه که همان شخص را «مشتری» می‌خواند، نوع صریح کاربر را بی‌صدا عوض نمی‌کند.
    database.saveContact({ name: created.name, kind: 'customer' });
    assert.notEqual(typeOf(), 'customer');
  });
});

test('فهرست اشخاص اول نوع را جدا می‌کند و فیلتر مانده درون همان نوع است', () => {
  const panel = source('src/features/counterparty/CounterpartyCardPanel.jsx');
  assert.match(panel, /aria-label="نوع طرف حساب"/);
  assert.match(panel, /const ofType = useMemo\(\(\) => \(type \? contacts\.filter\(\(contact\) => partyType\(contact\) === type\) : contacts\)/);
  assert.match(panel, /useListView\(ofType, /, 'جست‌وجو و فیلتر مانده روی همان نوع');
  assert.match(panel, /ofType\.filter\(test\)\.length/, 'شمار فیلترهای مانده از همان نوع');
  // نوعی که هیچ عضوی ندارد دکمه نمی‌گیرد.
  assert.match(panel, /PARTY_TYPES\.filter\(\(\[id\]\) => typeCounts\[id\]\)/);
  // تغییر نوع فقط برای کسی که اجازهٔ نوشتن طرف حساب را دارد (حسابدار به بالا، همان مرز سرور).
  assert.match(panel, /canEdit && onTypeChange/);
  // نوع از خود ردیف فهرست هم عوض می‌شود (برای صدها «سایر» پس از ورود بکاپ)، با همان مرز.
  assert.match(panel, /onSetType=\{canEdit \? setRowType : null\}/);
  assert.match(panel, /aria-label=\{`نوع \$\{contact\.name\}`\}/);
  // ذخیرهٔ ناموفق برمی‌گردد؛ چند تغییر پشت سر هم یک بار دفتر را تازه می‌کند.
  assert.match(panel, /delete next\[contact\.id\]/);
  assert.match(panel, /refreshLater\.current = window\.setTimeout/);
  assert.match(source('src/App.jsx'), /canEditContacts=\{\['owner', 'manager', 'accountant'\]\.includes\(access\.workspace\?\.role\)\}/);
});

test('خرید، فروش و انبار: موجودی کالا و تولید دو زبانه‌اند', () => {
  assert.deepEqual(LEDGER_AREAS.trade.tabs.map(([id, label]) => `${id}:${label}`), ['invoices:فاکتور', 'inventory:موجودی کالا', 'production:تولید']);
  assert.deepEqual(ledgerLocation('production'), { area: 'trade', tab: 'production', card: '' });
  assert.equal(sectionLabel('ledger', 'production'), 'تولید');
  const groups = visibleMenu(SCREENS.filter((screen) => !screen.hidden), { ledgerTabs: profileDefinition('business').ledgerTabs });
  assert.equal(findMenuItem(groups, 'ledger', 'production').group.id, 'trade');
  const first = (query) => { const { item } = searchMenu(groups, query)[0]; return item.section; };
  assert.equal(first('تولید'), 'production');
  assert.equal(first('فرمول'), 'production');
  assert.equal(first('موجودی کالا'), 'inventory');
  // پروندهٔ شخصی انبار ندارد، پس تولید هم ندارد.
  const personal = visibleMenu(SCREENS.filter((screen) => !screen.hidden), { ledgerTabs: profileDefinition('personal').ledgerTabs });
  assert.ok(!searchMenu(personal, 'تولید').some(({ item }) => item.section === 'production'));
  // صفحه: تولید از ته موجودی بیرون آمد.
  const inventory = source('src/features/ledger/InventoryPanel.jsx');
  assert.equal(inventory.split('<ProductionPanel ').length, 2, 'فقط یک جا: زبانهٔ تولید');
  assert.match(inventory, /export function ProductionSection\(/);
  const ledger = source('src/features/ledger/LedgerPage.jsx');
  assert.match(ledger, /tab === 'production' && <ProductionSection /);
  assert.match(ledger, /tab === 'inventory' && <InventoryPanel /);
});
