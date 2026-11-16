// ساخت حساب و زیرمجموعه، دور دوم (۲۶ آبان ۱۴۰۵).
//
// خانواده:
//  - افزودن دوبارهٔ عضوِ همین دفتر: تغییر نقش است و نگهبان «دست‌کم یک مالک» را می‌بیند
//    (مالک تنها با افزودن دوبارهٔ خودش دفتر را بی‌مالک می‌کرد). مثبت: با دو مالک، تنزل یکی شدنی است.
//  - مدیر سامانه: نامش از یک جا خوانده می‌شود؛ عضوی به نام `admin` یا `owner` مدیر سامانه نیست.
//  - ساخت دفتر: حسابی که مالک یک دفتر ساخته دفتر نمی‌سازد، با هر نقشی؛ مدیر سامانه اجازه
//    می‌دهد و پس می‌گیرد؛ خود کاربر و مالک دفتر نمی‌توانند؛ سقف روی «ساخته‌شده به دست این
//    کاربر» است و با بایگانی یا سپردن مالکیت صفر نمی‌شود؛ مدیر سامانه سقف ندارد.
//  - کاربرِ دفتر دیگر: دعوت می‌شود، نه عضو. تا نپذیرد دفتر را نمی‌بیند و به آن نمی‌رسد؛ نام
//    نمایشی‌اش به دعوت‌کننده برنمی‌گردد؛ بازیابی پشتیبانِ آن دفتر نشستش را نمی‌بندد؛ دیگری
//    به‌جای او نمی‌پذیرد؛ رد، پس گرفتن و پذیرش؛ دعوت در سهمیهٔ عضو شمرده می‌شود.
//    منفی: نام کاربری تازه مستقیم ساخته می‌شود؛ کاربر بی‌دفتر مستقیم عضو می‌شود.
//  - تغییر رمز: رمز فعلیِ غلط سقف دارد؛ قفل آن ورود را نمی‌بندد و به کاربر دیگر نمی‌رسد.
// دادهٔ آزمون ساختگی است.

import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { removeTempDatabase, tempDatabase } from './helpers/tempPath.js';

const databasePath = tempDatabase('account-creation-family');
process.env.DATABASE_PATH = databasePath;
process.env.ADMIN_USERNAME = 'family-admin';
process.env.ADMIN_PASSWORD = 'Modir-Samaneh-Pass-5521';
process.env.PORT = '0';
process.env.MIGRATION_SNAPSHOTS = 'off';
process.env.DEFAULT_WORKSPACE_PLAN = 'accountant';
process.env.MAX_CREATED_WORKSPACES_PER_USER = '3';
process.env.RATE_LIMIT_USER_PER_MINUTE = '100000';
process.env.RATE_LIMIT_USER_MUTATIONS_PER_MINUTE = '100000';
process.env.RATE_LIMIT_ANONYMOUS_PER_MINUTE = '100000';

const { server } = await import(`../server/index.js?accountfamily=${process.pid}`);
const database = await import('../server/db.js');
const { systemAdminUsername } = await import('../server/security.js');
if (!server.listening) await once(server, 'listening');
const base = `http://127.0.0.1:${server.address().port}`;

test.after(() => { server.close(); removeTempDatabase(databasePath); });

async function login(username, password, expected = 200) {
  const response = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password }) });
  assert.equal(response.status, expected, `ورود ${username}`);
  if (expected !== 200) return null;
  const body = await response.json();
  return { cookie: response.headers.getSetCookie().map((value) => value.split(';')[0]).filter((value) => !value.startsWith('hy_device=')).join('; '), csrf: body.csrfToken, workspace: body.workspace?.id, user: body.user, body };
}

async function call(session, method, path, body, { workspace = session.workspace } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: { cookie: session.cookie, 'x-csrf-token': session.csrf, ...(workspace ? { 'x-workspace-id': workspace } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  let data = text;
  try { data = text ? JSON.parse(text) : null; } catch { /* متن */ }
  return { status: response.status, data, headers: response.headers };
}

const admin = await login('family-admin', 'Modir-Samaneh-Pass-5521');

let serial = 0;
/** عضو تازه در یک دفتر، با رمز دائمی و نشست آماده. */
async function newMember(ownerSession, workspaceId, username, role) {
  serial += 1;
  const temporary = `Movaghat-ramz-${serial}-8821`;
  const added = await call(ownerSession, 'POST', '/api/workspace/members', { username, displayName: `نام ${username}`, role, temporaryPassword: temporary }, { workspace: workspaceId });
  assert.equal(added.status, 201, JSON.stringify(added.data));
  assert.equal(added.data.item.mustChangePassword, 1, 'حساب تازه مستقیم و با رمز موقت ساخته می‌شود');
  const first = await login(username, temporary);
  const final = `Daemi-ramz-${serial}-7743`;
  assert.equal((await call(first, 'POST', '/api/auth/password', { currentPassword: temporary, newPassword: final })).status, 204);
  return { ...(await login(username, final)), password: final, userId: added.data.item.id };
}

async function office(name, ownerUsername) {
  const created = await call(admin, 'POST', '/api/workspaces', { name, profileType: 'business' });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const workspaceId = created.data.workspace.id;
  const owner = await newMember(admin, workspaceId, ownerUsername, 'owner');
  // مدیر سامانه از دفتر مشتری بیرون می‌رود تا مالک تازه تنها مالک باشد.
  assert.equal((await call(owner, 'DELETE', `/api/workspace/members/${admin.user.id}`, undefined, { workspace: workspaceId })).status, 204);
  return { ...owner, workspaceId };
}

const alef = await office('دفتر الف', 'malek-alef');
const be = await office('دفتر ب', 'malek-be');

// ── افزودن دوبارهٔ عضو ─────────────────────────────────────────────────────────

test('مالک تنها با افزودن دوبارهٔ خودش دفتر را بی‌مالک نمی‌کند', async () => {
  for (const role of ['manager', 'accountant', 'viewer']) {
    const result = await call(alef, 'POST', '/api/workspace/members', { username: 'malek-alef', role });
    assert.equal(result.status, 400, `نقش ${role}: ${JSON.stringify(result.data)}`);
    assert.match(result.data.message, /حداقل یک مالک/);
  }
  const members = await call(alef, 'GET', '/api/workspace/members');
  assert.equal(members.data.items.find((item) => item.username === 'malek-alef').role, 'owner');
});

test('افزودن دوبارهٔ عضو دیگر همان تغییر نقش است و با دو مالک، تنزل یکی شدنی است', async () => {
  const helper = await newMember(alef, alef.workspaceId, 'hamkar-alef', 'viewer');
  const promoted = await call(alef, 'POST', '/api/workspace/members', { username: 'hamkar-alef', role: 'owner' });
  assert.equal(promoted.status, 201);
  assert.equal(promoted.data.item.role, 'owner');
  // حالا دو مالک هست: مالک دوم می‌تواند اولی را پایین بیاورد و دوباره بالا ببرد.
  assert.equal((await call(helper, 'POST', '/api/workspace/members', { username: 'malek-alef', role: 'manager' })).status, 201);
  assert.equal((await call(helper, 'POST', '/api/workspace/members', { username: 'malek-alef', role: 'owner' })).status, 201);
  assert.equal((await call(alef, 'POST', '/api/workspace/members', { username: 'hamkar-alef', role: 'accountant' })).status, 201);
});

// ── مدیر سامانه ───────────────────────────────────────────────────────────────

test('نام مدیر سامانه از یک جا خوانده می‌شود و پیش‌فرضش همان نامی است که ساخته می‌شود', () => {
  assert.equal(systemAdminUsername({}), 'owner');
  assert.equal(systemAdminUsername({ ADMIN_USERNAME: '  Daftar-Modir ' }), 'daftar-modir');
  const offenders = [];
  const walk = (folder) => {
    for (const name of readdirSync(folder)) {
      const path = join(folder, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (name.endsWith('.js') && /process\.env\.ADMIN_USERNAME|environment\.ADMIN_USERNAME/.test(readFileSync(path, 'utf8')) && !path.replace(/\\/g, '/').endsWith('server/security.js')) offenders.push(path);
    }
  };
  walk('server');
  assert.deepEqual(offenders, [], 'ADMIN_USERNAME فقط در server/security.js خوانده می‌شود');
});

test('عضوی به نام admin یا owner مدیر سامانه نیست', async () => {
  for (const username of ['admin', 'owner']) {
    const impostor = await newMember(alef, alef.workspaceId, username, 'owner');
    assert.equal(impostor.user.isSystemAdmin, false);
    assert.equal((await call(impostor, 'GET', '/api/security/events')).status, 403);
    assert.equal((await call(impostor, 'PUT', `/api/security/users/${impostor.userId}/workspace-creation`, { allowed: true })).status, 403);
  }
});

// ── ساخت دفتر ─────────────────────────────────────────────────────────────────

test('حسابی که مالک یک دفتر ساخته، با هیچ نقشی دفتر تازه نمی‌سازد', async () => {
  const sessions = { owner: alef };
  for (const role of ['manager', 'accountant', 'viewer']) sessions[role] = await newMember(alef, alef.workspaceId, `naghsh-${role}`, role);
  for (const [role, session] of Object.entries(sessions)) {
    assert.equal(session.user.canCreateWorkspaces, false, role);
    const created = await call(session, 'POST', '/api/workspaces', { name: `دفتر ${role}`, profileType: 'business' });
    assert.equal(created.status, 403, `${role}: ${JSON.stringify(created.data)}`);
    assert.equal(created.data.code, 'WORKSPACE_CREATION_DISABLED');
  }
});

test('فقط مدیر سامانه اجازهٔ ساخت دفتر می‌دهد و پس می‌گیرد', async () => {
  const path = `/api/security/users/${be.userId}/workspace-creation`;
  assert.equal((await call(be, 'PUT', path, { allowed: true })).status, 403, 'خود کاربر');
  assert.equal((await call(alef, 'PUT', path, { allowed: true })).status, 403, 'مالک دفتر دیگر');
  assert.equal((await call(admin, 'PUT', path, { allowed: 'yes' })).status, 400, 'مقدار نامعتبر');
  assert.equal((await call(admin, 'PUT', '/api/security/users/no-such-user/workspace-creation', { allowed: true })).status, 404);
  assert.equal((await call(admin, 'PUT', path, { allowed: true })).status, 200);
  assert.equal((await call(be, 'GET', '/api/workspaces')).data.user.canCreateWorkspaces, true);
});

test('سقف ساخت دفتر با بایگانی یا سپردن مالکیت صفر نمی‌شود', async () => {
  const made = [];
  for (let index = 1; index <= 3; index += 1) {
    const created = await call(be, 'POST', '/api/workspaces', { name: `پروندهٔ ${index}`, profileType: 'business' });
    assert.equal(created.status, 201, JSON.stringify(created.data));
    made.push(created.data.workspace.id);
  }
  const refused = async (label) => {
    const result = await call(be, 'POST', '/api/workspaces', { name: 'پروندهٔ اضافه', profileType: 'business' });
    assert.equal(result.status, 409, `${label}: ${JSON.stringify(result.data)}`);
    assert.equal(result.data.code, 'WORKSPACE_LIMIT');
  };
  await refused('سقف');
  assert.equal((await call(be, 'POST', `/api/workspaces/${made[0]}/archive`, {})).status, 200);
  await refused('پس از بایگانی');
  // مالکیت به حساب دیگری سپرده می‌شود و سازنده از دفتر بیرون می‌رود.
  const heir = await newMember(be, made[1], 'vares-be', 'owner');
  assert.equal((await call(heir, 'DELETE', `/api/workspace/members/${be.userId}`, undefined, { workspace: made[1] })).status, 204);
  await refused('پس از سپردن مالکیت');
  assert.equal((await call(be, 'GET', '/api/workspaces')).data.user.canCreateWorkspaces, false);
  assert.equal((await call(admin, 'PUT', `/api/security/users/${be.userId}/workspace-creation`, { allowed: false })).status, 200);
  assert.equal((await call(be, 'POST', '/api/workspaces', { name: 'پس از برداشتن اجازه', profileType: 'business' })).data.code, 'WORKSPACE_CREATION_DISABLED');
});

test('مدیر سامانه سقف ساخت دفتر ندارد', async () => {
  for (let index = 1; index <= 4; index += 1) {
    assert.equal((await call(admin, 'POST', '/api/workspaces', { name: `دفتر مدیر ${index}`, profileType: 'business' })).status, 201);
  }
});

// ── دعوت کاربرِ دفتر دیگر ───────────────────────────────────────────────────────

test('کاربر دفتر دیگر تا نپذیرد عضو نیست، دفتر را نمی‌بیند و نشستش بسته نمی‌شود', async () => {
  const invited = await call(alef, 'POST', '/api/workspace/members', { username: 'malek-be', displayName: 'پشتیبان حساب‌یار', role: 'accountant' });
  assert.equal(invited.status, 201, JSON.stringify(invited.data));
  assert.equal(invited.data.item.status, 'invited');
  assert.equal(JSON.stringify(invited.data).includes('نام malek-be'), false, 'نام نمایشی کاربر دفتر دیگر برنمی‌گردد');
  const listed = await call(alef, 'GET', '/api/workspace/members');
  assert.equal(listed.data.items.some((item) => item.username === 'malek-be'), false);
  assert.deepEqual(listed.data.invitations.map((item) => [item.username, item.role]), [['malek-be', 'accountant']]);

  const mine = await call(be, 'GET', '/api/workspaces');
  assert.equal(mine.data.workspaces.some((item) => item.id === alef.workspaceId), false);
  assert.deepEqual(mine.data.invitations.map((item) => [item.workspaceId, item.role, item.invitedBy]), [[alef.workspaceId, 'accountant', 'malek-alef']]);
  assert.equal((await call(be, 'GET', '/api/reports', undefined, { workspace: alef.workspaceId })).status, 403);

  // بازیابی پشتیبان دفتر الف نشست همهٔ اعضایش را می‌بندد؛ دعوت‌شده عضو نیست.
  database.revokeWorkspaceSessions(alef.workspaceId, alef.userId);
  assert.equal((await call(be, 'GET', '/api/workspaces')).status, 200, 'نشست دعوت‌شده سر جایش است');
});

test('دیگری به‌جای دعوت‌شده نمی‌پذیرد و نمی‌تواند دعوت او را رد کند', async () => {
  const stranger = await newMember(alef, alef.workspaceId, 'gharibe', 'viewer');
  assert.equal((await call(stranger, 'POST', `/api/account/invitations/${alef.workspaceId}/accept`, {})).status, 404);
  assert.equal((await call(stranger, 'POST', `/api/account/invitations/${alef.workspaceId}/decline`, {})).status, 404);
  assert.equal((await call(be, 'GET', '/api/account/invitations')).data.items.length, 1);
});

test('رد، پس گرفتن و پذیرش دعوت', async () => {
  assert.equal((await call(be, 'POST', `/api/account/invitations/${alef.workspaceId}/decline`, {})).status, 200);
  assert.equal((await call(be, 'GET', '/api/account/invitations')).data.items.length, 0);
  assert.equal((await call(be, 'POST', `/api/account/invitations/${alef.workspaceId}/accept`, {})).status, 404, 'دعوت ردشده پذیرفتنی نیست');

  await call(alef, 'POST', '/api/workspace/members', { username: 'malek-be', role: 'viewer' });
  assert.equal((await call(alef, 'DELETE', `/api/workspace/members/${be.userId}`)).status, 204, 'مالک دعوت را پس می‌گیرد');
  assert.equal((await call(be, 'POST', `/api/account/invitations/${alef.workspaceId}/accept`, {})).status, 404);

  // دعوت دوباره نقش را عوض می‌کند؛ پذیرش با همان نقش آخر است.
  for (const role of ['viewer', 'manager']) {
    const again = await call(alef, 'POST', '/api/workspace/members', { username: 'malek-be', role });
    assert.equal(again.status, 201, JSON.stringify(again.data));
    assert.equal(again.data.item.status, 'invited');
  }
  const accepted = await call(be, 'POST', `/api/account/invitations/${alef.workspaceId}/accept`, {});
  assert.equal(accepted.status, 200, JSON.stringify(accepted.data));
  assert.equal(accepted.data.workspaces.find((item) => item.id === alef.workspaceId).role, 'manager');
  assert.deepEqual(accepted.data.invitations, []);
  assert.equal((await call(be, 'GET', '/api/reports', undefined, { workspace: alef.workspaceId })).status, 200);
  assert.equal((await call(alef, 'GET', '/api/workspace/members')).data.invitations.length, 0);
});

test('دعوت باز در سهمیهٔ عضو شمرده می‌شود', async () => {
  const created = await call(admin, 'POST', '/api/workspaces', { name: 'دفتر سهمیه', profileType: 'business' });
  const workspaceId = created.data.workspace.id;
  assert.equal((await call(admin, 'POST', `/api/commercial/admin/workspaces/${workspaceId}`, { planId: 'free', providerBudgetUsd: 0 })).status, 200);
  // پلن رایگان دو عضو دارد: مدیر سامانه و یک دعوت.
  assert.equal((await call(admin, 'POST', '/api/workspace/members', { username: 'malek-alef', role: 'viewer' }, { workspace: workspaceId })).data.item.status, 'invited');
  const overflow = await call(admin, 'POST', '/api/workspace/members', { username: 'malek-be', role: 'viewer' }, { workspace: workspaceId });
  assert.equal(overflow.status >= 400, true, JSON.stringify(overflow.data));
  assert.equal(overflow.data.details?.quota?.id, 'members');
  // دعوت دوبارهٔ همان کاربر سهمیهٔ تازه نمی‌خواهد.
  assert.equal((await call(admin, 'POST', '/api/workspace/members', { username: 'malek-alef', role: 'accountant' }, { workspace: workspaceId })).status, 201);
});

test('کاربری که در هیچ دفتر فعالی نیست مستقیم عضو می‌شود، چون راهی برای پذیرفتن ندارد', async () => {
  const lonely = await newMember(alef, alef.workspaceId, 'tanha', 'viewer');
  assert.equal((await call(alef, 'DELETE', `/api/workspace/members/${lonely.userId}`)).status, 204);
  assert.equal((await call(lonely, 'GET', '/api/workspaces')).status, 403, 'بی‌دفتر به برنامه راه ندارد');
  const added = await call(be, 'POST', '/api/workspace/members', { username: 'tanha', role: 'viewer' }, { workspace: be.workspaceId });
  assert.equal(added.status, 201, JSON.stringify(added.data));
  assert.notEqual(added.data.item.status, 'invited');
  assert.equal((await call(lonely, 'GET', '/api/workspaces', undefined, { workspace: be.workspaceId })).status, 200);
});

// ── تغییر رمز ────────────────────────────────────────────────────────────────

test('رمز فعلیِ غلط در تغییر رمز سقف دارد؛ ورود و کاربر دیگر را نمی‌بندد', async () => {
  const victim = await newMember(alef, alef.workspaceId, 'ramz-azmoon', 'viewer');
  const other = await newMember(alef, alef.workspaceId, 'ramz-digar', 'viewer');
  const attempt = (session, currentPassword) => call(session, 'POST', '/api/auth/password', { currentPassword, newPassword: 'Ramz-Kamelan-Taze-9090' });
  for (let index = 0; index < 5; index += 1) assert.equal((await attempt(victim, `hads-${index}-ghalat-0000`)).status, 401, `تلاش ${index + 1}`);
  const blocked = await attempt(victim, victim.password);
  assert.equal(blocked.status, 429, 'رمز درست هم پس از قفل رد می‌شود');
  assert.equal(blocked.data.code, 'PASSWORD_CHANGE_RATE_LIMIT');
  assert.equal(Number(blocked.headers.get('retry-after')) > 0, true);
  await login('ramz-azmoon', victim.password);
  assert.equal((await attempt(other, other.password)).status, 204, 'کاربر دیگر قفل نیست');
});

test('خطای غیر از رمز فعلی (رمز ضعیف) در سقف شمرده نمی‌شود و رمز درست شمارش را صفر می‌کند', async () => {
  const user = await newMember(alef, alef.workspaceId, 'ramz-zaeef', 'viewer');
  for (let index = 0; index < 7; index += 1) {
    assert.equal((await call(user, 'POST', '/api/auth/password', { currentPassword: user.password, newPassword: 'kootah' })).status, 400);
  }
  for (let index = 0; index < 4; index += 1) assert.equal((await call(user, 'POST', '/api/auth/password', { currentPassword: 'ghalat-ghalat-0000', newPassword: 'Ramz-Kamelan-Taze-9090' })).status, 401);
  assert.equal((await call(user, 'POST', '/api/auth/password', { currentPassword: user.password, newPassword: 'Ramz-Kamelan-Taze-9090' })).status, 204);
});
