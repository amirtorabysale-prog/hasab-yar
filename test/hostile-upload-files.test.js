// فایل بارگذاری‌شدهٔ دست‌ساز نباید سرور را قفل کند یا حافظه‌اش را پر کند.
// سرور تک‌رشته‌ای است: چند ثانیه خواندن هم‌زمان یعنی همهٔ دفترها منتظر می‌مانند.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readWorkbook } from '../server/spreadsheet.js';
import { parseParsianBackup } from '../server/parsianBackup.js';
import { readParsianTemplate } from '../server/parsianAccessFile.js';
import { buildParsianBackup } from './helpers/parsianBakFixture.js';

function crc32(buffer) {
  let crc = -1;
  for (const byte of buffer) {
    let value = (crc ^ byte) & 0xff;
    for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? (value >>> 1) ^ 0xEDB88320 : value >>> 1;
    crc = (crc >>> 8) ^ value;
  }
  return (crc ^ -1) >>> 0;
}

// ZIP بی‌فشرده: مهاجم برای رد شدن از سقف نسبت فشرده‌سازی همین را می‌فرستد.
function storedZip(files) {
  const local = [];
  const central = [];
  let offset = 0;
  for (const [name, content] of files) {
    const nameBuffer = Buffer.from(name);
    const raw = Buffer.from(content);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt32LE(crc32(raw), 14);
    head.writeUInt32LE(raw.length, 18); head.writeUInt32LE(raw.length, 22); head.writeUInt16LE(nameBuffer.length, 26);
    local.push(head, nameBuffer, raw);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt32LE(crc32(raw), 16);
    entry.writeUInt32LE(raw.length, 20); entry.writeUInt32LE(raw.length, 24);
    entry.writeUInt16LE(nameBuffer.length, 28); entry.writeUInt32LE(offset, 42);
    central.push(entry, nameBuffer);
    offset += 30 + nameBuffer.length + raw.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}

const WORKBOOK = '<workbook><sheets><sheet name="a" sheetId="1" r:id="rId1"/></sheets></workbook>';
const workbook = (sheet, extra = []) => storedZip([['xl/workbook.xml', WORKBOOK], ['xl/worksheets/sheet1.xml', sheet], ...extra]);
const repeat = (text, bytes) => text.repeat(Math.floor(bytes / text.length));

function timed(run) {
  const started = Date.now();
  try { run(); } catch (error) { if (!error.code) throw error; }
  return Date.now() - started;
}

test('اکسل دست‌ساز با تگ بی‌پایان سرور را قفل نمی‌کند (پیش از اصلاح ۲۰۰ کیلوبایت ۷ ثانیه بود)', () => {
  const size = 1_500_000;
  const shapes = {
    'ردیف بی‌پایان': workbook(repeat('<row r="1">', size)),
    'تگ ردیف بی «>»': workbook(repeat('<row ', size)),
    'سلول بی‌پایان': workbook(`<row r="1">${repeat('<c r="A1">', size)}</row>`),
    'متن مشترک بی‌پایان': workbook('<row r="1"></row>', [['xl/sharedStrings.xml', repeat('<si>', size)]]),
    'رابطهٔ بی‌شناسه': workbook('<row r="1"></row>', [['xl/_rels/workbook.xml.rels', repeat('<Relationship ', size)]]),
  };
  for (const [label, file] of Object.entries(shapes)) {
    const elapsed = timed(() => readWorkbook(file));
    assert.ok(elapsed < 1500, `${label}: ${elapsed} میلی‌ثانیه`);
  }
});

test('خوانندهٔ خطی همان فایل‌های درست را می‌خواند', () => {
  const sheet = '<worksheet><cols><col min="1" max="1"/></cols><sheetData>'
    + '<row r="1"><c r="A1" t="inlineStr"><is><t>کد</t></is></c><c r="C1"><v>12</v></c></row>'
    + '<row><c t="s"><v>0</v></c><c r="B2"/><c t="inlineStr"><is><t>&#99999999999;الف&amp;ب</t></is></c></row>'
    + '</sheetData></worksheet>';
  const [first] = readWorkbook(workbook(sheet, [['xl/sharedStrings.xml', '<sst><si><t>مشترک</t></si></sst>']]));
  assert.deepEqual(first.rows, [['کد', '', '12'], ['مشترک', '', 'الف&ب']]);
  // نام شیت و شناسهٔ رابطه به هر ترتیبی که بیایند.
  const reordered = storedZip([
    ['xl/workbook.xml', '<workbook><sheets><sheet r:id="rId9" sheetId="1" name="دوم"/></sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', '<Relationships><Relationship Target="worksheets/x.xml" Id="rId9"/></Relationships>'],
    ['xl/worksheets/x.xml', '<row r="1"><c r="A1"><v>7</v></c></row>'],
  ]);
  assert.deepEqual(readWorkbook(reordered), [{ name: 'دوم', rows: [['7']] }]);
});

test('بکاپ پارسیان دست‌ساز: slot تکراری ردیف نمی‌سازد و سقف ردیف فایل را رد می‌کند', () => {
  const kol = [{ Code: 10, CName: 'صندوق', GroupCode: 11, iType: 0 }];
  const document = Array.from({ length: 40 }, (_unused, index) => ({
    ID: index + 1, Sanad_Num: 1, SanadDate: '1403/01/01', KolCode: 10, MoeenCode: 1, TafsiliCode: 0,
    Comment: 'نمونه', Bed: index % 2 ? 0 : 1000, Bes: index % 2 ? 1000 : 0, SanadComment: null,
  }));
  const tables = {
    tbl_ACCGroup: [{ Code: 11, CName: 'دارایی' }], tbl_Kol: kol,
    tbl_Moeen: [{ KolCode: 10, Code: 1, CName: 'صندوق' }], tbl_Tafsili: [], tbl_Document: document,
  };
  const clean = buildParsianBackup(tables, { pageOrder: 'ordered' });
  assert.equal(parseParsianBackup(clean).documents.rows.length, 40);

  // هر صفحهٔ دادهٔ کاربری: هزاران slot که همه به اولین ردیف اشاره می‌کنند.
  const hostile = Buffer.from(clean);
  let changed = 0;
  for (let offset = 0; offset + 8192 <= hostile.length; offset += 512) {
    if (hostile[offset] !== 1 || hostile[offset + 1] !== 1 || hostile.readUInt32LE(offset + 24) < 100) continue;
    const slots = hostile.readUInt16LE(offset + 22);
    const freeData = hostile.readUInt16LE(offset + 30);
    if (slots < 2 || hostile.readUInt16LE(offset + 4) & 0x100) continue;
    const firstRecord = hostile.readUInt16LE(offset + 8192 - 2);
    const many = Math.floor((8192 - freeData) / 2);
    for (let slot = 0; slot < many; slot += 1) hostile.writeUInt16LE(firstRecord, offset + 8192 - 2 - 2 * slot);
    hostile.writeUInt16LE(many, offset + 22);
    changed += 1;
    offset += 8192 - 512;
  }
  if (changed) {
    let parsed = null;
    try { parsed = parseParsianBackup(hostile); } catch (error) { assert.ok(error.code, error.message); }
    if (parsed) assert.ok(parsed.documents.rows.length <= 40, `ردیف چندبرابر شد: ${parsed.documents.rows.length}`);
  }
});

test('فایل Access دست‌ساز با شمار ستون ساختگی خواندن الگو را کند نمی‌کند', () => {
  const pages = 4000;
  const buffer = Buffer.alloc(pages * 4096);
  buffer.write('Standard Jet DB', 4, 'latin1');
  for (let page = 1; page < pages; page += 1) {
    const base = page * 4096;
    buffer[base] = 0x02; buffer[base + 40] = 0x4e;
    buffer.writeUInt16LE(65535, base + 45);
  }
  let code = '';
  const started = Date.now();
  try { readParsianTemplate(buffer); } catch (error) { code = error.code; }
  assert.equal(code, 'PARSIAN_TEMPLATE_NO_DOCUMENT_TABLE');
  assert.ok(Date.now() - started < 1500, `${Date.now() - started} میلی‌ثانیه`);
});
