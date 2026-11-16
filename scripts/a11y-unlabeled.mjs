// کنترل‌های فرم بی نام دسترس‌پذیر (آمادگی انتشار، فاز ۶، ردیف ۱۰۲؛ WCAG 1.3.1، 3.3.2، 4.1.2).
//
//   node scripts/a11y-unlabeled.mjs      فهرست کنترل‌های بی برچسب در src
//
// placeholder برچسب نیست: با شروع تایپ ناپدید می‌شود و صفحه‌خوان آن را نام فیلد نمی‌گیرد.
// کنترلی نام دارد که یکی از این‌ها را داشته باشد: aria-label، aria-labelledby، پخش props
// ({...rest} که برچسب را از بیرون می‌آورد)، قرار گرفتن داخل <label>، یا id که htmlFor به آن اشاره کند.
// ابتکاری است (JSX را کامل تجزیه نمی‌کند)؛ آزمون test/a11y-static-guards.test.js شمارش را جغجغه‌ای
// نگه می‌دارد: فقط کم شود.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** توضیح‌های /* *\/ و // با فاصله جایگزین می‌شوند تا شمارهٔ خط و جای متن بماند. */
export function stripComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:"'`])\/\/[^\n]*/g, (line, lead) => lead + ' '.repeat(line.length - lead.length));
}

/** هر تگ <name ...> با شمارش آکولادها تا «>» واقعی (نه «=>» درون عبارت JSX). */
export function controlTags(text, name) {
  const found = [];
  let index = 0;
  while ((index = text.indexOf(`<${name}`, index)) >= 0) {
    const next = text[index + name.length + 1] || '';
    if (!(next === ' ' || next === '\n' || next === '\r' || next === '/' || next === '>')) { index += 1; continue; }
    let depth = 0;
    let end = index;
    for (; end < text.length; end += 1) {
      const char = text[end];
      if (char === '{') depth += 1;
      else if (char === '}') depth -= 1;
      else if (char === '>' && depth === 0 && text[end - 1] !== '=') break;
    }
    found.push([index, text.slice(index, end + 1)]);
    index = end;
  }
  return found;
}

export function unlabeledIn(path, source) {
  const text = stripComments(source);
  const out = [];
  for (const name of ['input', 'select', 'textarea']) {
    for (const [at, tag] of controlTags(text, name)) {
      if (/type="(hidden|submit|button|file)"/.test(tag) || /aria-label|aria-labelledby|\{\.\.\./.test(tag)) continue;
      const before = text.slice(Math.max(0, at - 600), at);
      if (before.lastIndexOf('<label') > before.lastIndexOf('</label>')) continue;
      const id = (tag.match(/\bid=["{]([^"}]+)/) || [])[1];
      if (id && (text.includes(`htmlFor="${id}"`) || text.includes(`htmlFor={${id}}`))) continue;
      out.push({ path, line: text.slice(0, at).split('\n').length, tag: tag.replace(/\s+/g, ' ').slice(0, 120) });
    }
  }
  return out;
}

export function unlabeledControls(root = fileURLToPath(new URL('../src', import.meta.url))) {
  const out = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (name.endsWith('.jsx')) out.push(...unlabeledIn(path.split(sep).join('/').replace(/^.*?\/src\//, 'src/'), readFileSync(path, 'utf8')));
    }
  };
  walk(root);
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const rows = unlabeledControls();
  for (const row of rows) console.log(`${row.path}:${row.line}  ${row.tag}`);
  console.log(`\n${rows.length} کنترل بی نام دسترس‌پذیر.`);
}
