import test from 'node:test';
import assert from 'node:assert/strict';
import { groupProducts, nameGroupWord } from '../shared/productGroups.js';

/**
 * دسته‌بندی کالاها برای نمایش (درخواست کاربر، ۱۴ آبان ۱۴۰۵؛ بکاپ ۱۳۰۲ کالایی).
 * گروهِ خودِ پارسیان (`tbl_GoodsGroup`) اول است؛ کالای بی‌گروه از واژهٔ اولِ نامش دسته می‌گیرد،
 * فقط اگر دست‌کم سه کالا همان واژه را دارند. نام‌ها ساختگی و به شکل نام‌های بکاپ‌اند.
 */
const product = (name, groupName = '') => ({ id: name, name, groupName });

test('واژهٔ اولِ نام: «ي/ك» عربی، پرانتز، عدد و لاتین کنار؛ «آینه»/«آينه» یکی', () => {
  assert.equal(nameGroupWord('آينه بغل راست کاميون'), 'آینه');
  assert.equal(nameGroupWord('آینه بغل چپ'), 'آینه');
  assert.equal(nameGroupWord('براکت (DAYUN) سپر جلو'), 'براکت');
  assert.equal(nameGroupWord('5000 x رادياتور'), 'رادیاتور');
  assert.equal(nameGroupWord('(DAYUN) آرم کاميون'), 'آرم');
  assert.equal(nameGroupWord('...'), '');
  assert.equal(nameGroupWord('P8 N8'), '');
});

test('گروهِ پارسیان مقدم است؛ بی‌گروه‌ها با واژهٔ مشترکِ دست‌کم سه کالا؛ تک‌ها در «سایر»', () => {
  const groups = groupProducts([
    product('آينه بغل راست', ''), product('آینه بغل چپ', ''), product('آینه جلو', ''),
    product('براکت سپر', ''), product('براکت چراغ', ''),
    product('فیلتر روغن', 'لوازم مصرفی'), product('روغن موتور', 'لوازم مصرفی'),
    product('آینه داخل کابین', 'لوازم داخلی'),
    product('...', ''),
  ]);
  const byName = Object.fromEntries(groups.map((group) => [group.name, group.items.map((item) => item.name)]));
  assert.deepEqual(byName['آینه'], ['آينه بغل راست', 'آینه بغل چپ', 'آینه جلو']);
  assert.deepEqual(byName['لوازم مصرفی'], ['فیلتر روغن', 'روغن موتور']);
  assert.deepEqual(byName['لوازم داخلی'], ['آینه داخل کابین'], 'گروه پارسیان بر واژهٔ نام مقدم است');
  assert.deepEqual(byName['سایر'].sort(), ['...', 'براکت چراغ', 'براکت سپر'].sort(), 'دو براکت به حد سه نمی‌رسد');
  assert.equal(groups.at(-1).name, 'سایر', '«سایر» همیشه آخر');
  assert.equal(groups.find((group) => group.name === 'آینه').source, 'name');
  assert.equal(groups.find((group) => group.name === 'لوازم مصرفی').source, 'parsian');
});

test('«آینه» و «اینه» یک دسته‌اند، با املای رایج‌تر', () => {
  const groups = groupProducts([product('آینه بغل'), product('آینه جلو'), product('اينه عقب'), product('اینه داخل')]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].items.length, 4);
  assert.equal(groups[0].name, 'آینه', 'در تساوی، شکلِ با «آ»');
});

test('ترتیب: پرکالاترین دسته اول؛ همهٔ کالاها دقیقاً یک بار', () => {
  const items = [...Array(5)].map((_, index) => product(`قاب ${index}`)).concat([...Array(3)].map((_, index) => product(`آرم ${index}`)));
  const groups = groupProducts(items);
  assert.deepEqual(groups.map((group) => [group.name, group.items.length]), [['قاب', 5], ['آرم', 3]]);
  assert.equal(groups.reduce((sum, group) => sum + group.items.length, 0), items.length);
});
