// فهرست سرویس‌های بیرونی (`shared/dataProcessors.js`) با کد یکی است.
//
// خانواده: هر دامنه‌ای که در server/، shared/ یا src/ نوشته شده باید در فهرست اعلام‌شده باشد؛
// هر دامنهٔ فهرست باید واقعاً در کد به کار رفته باشد (فهرست کهنه هم دروغ است). منفی: فضای نام XML
// اکسل نشانی شبکه نیست. درخواست‌های OpenAI که متن یا تصویر کاربر را می‌برند `store: false` دارند.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DATA_PROCESSORS } from '../shared/dataProcessors.js';

const NOT_NETWORK = new Set(['schemas.openxmlformats.org', '...']);
const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.(js|jsx)$/.test(name)) files.push(path);
  }
};
for (const dir of ['server', 'shared', 'src']) walk(dir);

const hostsInCode = new Map();
for (const file of files) {
  if (file.replace(/\\/g, '/') === 'shared/dataProcessors.js') continue;
  for (const match of readFileSync(file, 'utf8').matchAll(/https?:\/\/([a-zA-Z0-9.-]+)/g)) {
    if (NOT_NETWORK.has(match[1])) continue;
    hostsInCode.set(match[1], [...(hostsInCode.get(match[1]) || []), file]);
  }
}
const declared = new Set(DATA_PROCESSORS.flatMap((item) => item.hosts));

test('هر دامنهٔ بیرونی در کد، در فهرست سرویس‌ها اعلام شده است', () => {
  const undeclared = [...hostsInCode].filter(([host]) => !declared.has(host)).map(([host, where]) => `${host} در ${where[0]}`);
  assert.deepEqual(undeclared, []);
});

test('هر دامنهٔ فهرست واقعاً در کد به کار رفته است', () => {
  assert.deepEqual([...declared].filter((host) => !hostsInCode.has(host)), []);
});

test('هر سرویس نام، هدف، نوع داده، نگهداری و وضعیت آموزش دارد', () => {
  for (const item of DATA_PROCESSORS) for (const field of ['name', 'purpose', 'data', 'retention', 'training']) assert.ok(item[field], `${item.id}.${field}`);
});

test('درخواست‌های OpenAI Responses با store: false فرستاده می‌شوند', () => {
  const senders = files.filter((file) => readFileSync(file, 'utf8').includes('api.openai.com/v1/responses'));
  assert.ok(senders.length >= 3);
  for (const file of senders) assert.match(readFileSync(file, 'utf8'), /store:\s*false/, file);
});
