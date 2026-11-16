import { randomBytes, randomUUID } from 'node:crypto';
import { audit, controlDb, invalidInput, workspaceDatabase } from './core.js';
import { writeAudit } from '../auditLog.js';
import { CURRENT_PASSWORD_KDF, hashPassword } from './auth.js';
import { normalizePlanId, quotaError, usageQuotaSnapshot } from '../collaboration.js';
import { passwordPolicy, systemAdminUsername } from '../security.js';
import { workspacePlanRecord } from './commercial.js';

export function listUserWorkspaces(userId) {
  return controlDb.prepare(`SELECT workspaces.id,workspaces.name,workspaces.profile_type AS profileType,
    workspace_members.role,workspace_members.experience AS experiencePreference,workspaces.created_at AS createdAt
    FROM workspace_members JOIN workspaces ON workspaces.id=workspace_members.workspace_id
    WHERE workspace_members.user_id=? AND workspaces.archived_at IS NULL ORDER BY CASE workspace_members.role WHEN 'owner' THEN 0 ELSE 1 END,workspaces.created_at`).all(userId);
}

export function workspaceForUser(userId, requestedId = '') {
  const requested = String(requestedId || '').trim();
  const row = requested
    ? controlDb.prepare(`SELECT workspaces.id,workspaces.name,workspaces.profile_type AS profileType,workspace_members.role,
        workspace_members.experience AS experiencePreference
        FROM workspace_members JOIN workspaces ON workspaces.id=workspace_members.workspace_id
        WHERE workspace_members.user_id=? AND workspaces.id=? AND workspaces.archived_at IS NULL`).get(userId, requested)
    : listUserWorkspaces(userId)[0];
  return row || null;
}

/**
 * چه کسی دفتر تازه می‌سازد.
 *
 * تا ۲۶ آبان ۱۴۰۵ هر کاربری، حتی عضو «فقط مشاهدهٔ» یک پرونده، بی‌سقف دفتر می‌ساخت. هر
 * دفتر یک فایل دیتابیس روی همان Volume است و سازنده‌اش مالک آن می‌شود، پس می‌توانست
 * حساب تازه هم بسازد، و آن حساب‌ها دوباره دفتر و حساب بسازند: ثبت‌نام بازِ زنجیره‌ای در
 * محصولی که ثبت‌نام عمومی ندارد، دور زدن سهمیهٔ پلن (سهمیه مال هر دفتر است) و پر شدن دیسک
 * که کل سایت را پایین می‌آورد.
 *
 * - مدیر سامانه همیشه می‌سازد.
 * - حسابی که مالک یک دفتر برای عضوش می‌سازد بی‌اجازه ساخته می‌شود؛ مدیر سامانه اجازه می‌دهد.
 * - سقف روی «ساخته‌شده به دست این کاربر» است (بایگانی‌شده هم شمرده می‌شود)، نه «مالک فعلی»:
 *   وگرنه با سپردن مالکیت به حساب دیگر شمارش صفر می‌شد.
 */
const DEFAULT_MAX_CREATED_WORKSPACES = 200;
function maxCreatedWorkspaces() {
  const value = Number(process.env.MAX_CREATED_WORKSPACES_PER_USER);
  return Number.isInteger(value) && value > 0 ? value : DEFAULT_MAX_CREATED_WORKSPACES;
}

export function mayCreateWorkspace(userId) {
  const user = controlDb.prepare('SELECT username,can_create_workspaces AS allowed FROM users WHERE id=?').get(String(userId || ''));
  if (!user) return { allowed: false, code: 'WORKSPACE_CREATION_DISABLED' };
  if (user.username === systemAdminUsername()) return { allowed: true };
  if (!user.allowed) return { allowed: false, code: 'WORKSPACE_CREATION_DISABLED' };
  const created = Number(controlDb.prepare('SELECT COUNT(*) AS count FROM workspaces WHERE created_by=?').get(userId).count || 0);
  return created >= maxCreatedWorkspaces() ? { allowed: false, code: 'WORKSPACE_LIMIT', limit: maxCreatedWorkspaces() } : { allowed: true };
}

/** فقط مدیر سامانه صدا می‌زند (`routes/security.js`). */
export function setWorkspaceCreation(userId, allowed) {
  const result = controlDb.prepare('UPDATE users SET can_create_workspaces=? WHERE id=?').run(allowed ? 1 : 0, String(userId || ''));
  return result.changes > 0;
}

export function createWorkspace(userId, values = {}) {
  const permission = mayCreateWorkspace(userId);
  if (!permission.allowed) {
    throw permission.code === 'WORKSPACE_LIMIT'
      ? Object.assign(new Error(`سقف ساخت دفتر برای این حساب (${permission.limit}) پر شده است؛ برای بیشتر با مدیر سامانه هماهنگ کن.`), { code: 'WORKSPACE_LIMIT', status: 409 })
      : Object.assign(new Error('ساخت دفتر تازه برای این حساب فعال نیست؛ از مدیر سامانه بخواه آن را فعال کند.'), { code: 'WORKSPACE_CREATION_DISABLED', status: 403 });
  }
  const name = String(values.name || '').trim().slice(0, 100);
  if (name.length < 2) throw invalidInput('نام دفتر باید حداقل دو نویسه باشد.');
  const profileType = values.profileType === 'personal' ? 'personal' : 'business';
  const id = randomUUID();
  controlDb.exec('BEGIN IMMEDIATE');
  try {
    controlDb.prepare('INSERT INTO workspaces (id,name,profile_type,created_by) VALUES (?,?,?,?)').run(id, name, profileType, userId);
    controlDb.prepare("INSERT INTO workspace_members (workspace_id,user_id,role) VALUES (?,?, 'owner')").run(id, userId);
    controlDb.prepare('INSERT INTO workspace_plans (workspace_id,plan_id,updated_by) VALUES (?,?,?)')
      .run(id, normalizePlanId(process.env.DEFAULT_WORKSPACE_PLAN), userId);
    controlDb.exec('COMMIT');
  } catch (error) { controlDb.exec('ROLLBACK'); throw error; }
  const database = workspaceDatabase(id);
  database.prepare("UPDATE settings SET value=? WHERE key='businessName'").run(name);
  database.prepare("UPDATE settings SET value=? WHERE key='profileType'").run(profileType);
  return workspaceForUser(userId, id);
}

/**
 * رویداد نام و بایگانی در دفتر کار خودِ همان دفتر، نه در دفتری که درخواست از آن آمده.
 * `audit()` در دفتر فعال درخواست می‌نوشت: مالکی که از «دفتر اصلی» دفتر دیگرش را
 * تغییر نام می‌داد، نام قبلی و تازهٔ آن دفتر را در دفتر کار و بستهٔ ماهانهٔ دفتر اصلی
 * می‌گذاشت.
 */
function auditIn(workspaceId, action, payload) {
  writeAudit(workspaceDatabase(workspaceId), { action, entityType: 'workspace', entityId: workspaceId, payload });
}

function ownedWorkspace(userId, workspaceId) {
  const row = controlDb.prepare(`SELECT workspaces.id,workspaces.name,workspaces.archived_at AS archivedAt,workspace_members.role
    FROM workspace_members JOIN workspaces ON workspaces.id=workspace_members.workspace_id
    WHERE workspace_members.user_id=? AND workspaces.id=?`).get(userId, String(workspaceId || ''));
  if (!row) throw Object.assign(new Error('دفتر پیدا نشد.'), { code: 'WORKSPACE_NOT_FOUND', status: 404 });
  if (row.role !== 'owner') throw Object.assign(new Error('فقط مالک دفتر می‌تواند نام یا بایگانی آن را تغییر دهد.'), { code: 'WORKSPACE_OWNER_REQUIRED', status: 403 });
  return row;
}

export function renameWorkspace(userId, workspaceId, name) {
  const workspace = ownedWorkspace(userId, workspaceId);
  const clean = String(name || '').trim().slice(0, 100);
  if (clean.length < 2) throw invalidInput('نام دفتر باید حداقل دو نویسه باشد.');
  controlDb.prepare('UPDATE workspaces SET name=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').run(clean, workspace.id);
  workspaceDatabase(workspace.id).prepare("UPDATE settings SET value=? WHERE key='businessName'").run(clean);
  auditIn(workspace.id, 'rename', { from: workspace.name, to: clean });
  return { id: workspace.id, name: clean };
}

/**
 * بایگانی دفتر — نه حذف.
 *
 * دفتر از فهرست و از دسترسی بیرون می‌رود، ولی فایل داده‌اش سر جایش می‌ماند و
 * با «بازگرداندن» عیناً برمی‌گردد. حذف واقعی سند و سابقهٔ حسابرسی را از بین
 * می‌برد و راه برگشت ندارد. پشتیبان رمزشده پیش از بایگانی را فراخوان می‌سازد.
 */
export function archiveWorkspace(userId, workspaceId) {
  const workspace = ownedWorkspace(userId, workspaceId);
  if (workspace.archivedAt) return { id: workspace.id, name: workspace.name, archivedAt: workspace.archivedAt };
  if (listUserWorkspaces(userId).filter((item) => item.id !== workspace.id).length < 1) {
    throw Object.assign(new Error('آخرین دفتر فعال بایگانی نمی‌شود.'), { code: 'WORKSPACE_LAST_ACTIVE', status: 409 });
  }
  const archivedAt = new Date().toISOString();
  controlDb.prepare('UPDATE workspaces SET archived_at=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').run(archivedAt, workspace.id);
  auditIn(workspace.id, 'archive', { name: workspace.name });
  return { id: workspace.id, name: workspace.name, archivedAt };
}

export function listArchivedWorkspaces(userId) {
  return controlDb.prepare(`SELECT workspaces.id,workspaces.name,workspaces.archived_at AS archivedAt,workspaces.created_at AS createdAt
    FROM workspace_members JOIN workspaces ON workspaces.id=workspace_members.workspace_id
    WHERE workspace_members.user_id=? AND workspace_members.role='owner' AND workspaces.archived_at IS NOT NULL ORDER BY workspaces.archived_at DESC`).all(userId);
}

export function restoreArchivedWorkspace(userId, workspaceId) {
  const workspace = ownedWorkspace(userId, workspaceId);
  controlDb.prepare('UPDATE workspaces SET archived_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=?').run(workspace.id);
  auditIn(workspace.id, 'unarchive', { name: workspace.name });
  return workspaceForUser(userId, workspace.id);
}

export function listWorkspaceMembers(workspaceId) {
  return controlDb.prepare(`SELECT users.id,users.username,users.display_name AS displayName,
    users.must_change_password AS mustChangePassword,users.can_create_workspaces AS canCreateWorkspaces,
    workspace_members.role,workspace_members.created_at AS createdAt
    FROM workspace_members JOIN users ON users.id=workspace_members.user_id
    WHERE workspace_members.workspace_id=?
    ORDER BY CASE workspace_members.role WHEN 'owner' THEN 0 WHEN 'manager' THEN 1 WHEN 'accountant' THEN 2 ELSE 3 END,users.username`).all(workspaceId);
}

function assertWorkspaceRole(role) {
  if (!['owner', 'manager', 'accountant', 'viewer'].includes(role)) throw invalidInput('نقش انتخاب‌شده معتبر نیست.');
  return role;
}

/** سهمیهٔ عضو پلن: عضوهای فعلی به‌علاوهٔ دعوت‌های بازِ دیگران، تا دعوت راه دور زدن سقف نشود. */
function assertMemberQuota(workspaceId, exceptInvitedUserId = '') {
  const plan = workspacePlanRecord(workspaceId);
  const members = Number(controlDb.prepare('SELECT COUNT(*) AS count FROM workspace_members WHERE workspace_id=?').get(workspaceId).count || 0);
  const invited = Number(controlDb.prepare('SELECT COUNT(*) AS count FROM workspace_invitations WHERE workspace_id=? AND user_id<>?').get(workspaceId, String(exceptInvitedUserId || '')).count || 0);
  const memberQuota = usageQuotaSnapshot(plan.planId, { members: members + invited }).find((item) => item.id === 'members');
  if (memberQuota.exhausted) throw quotaError(memberQuota);
}

/**
 * افزودن عضو، سه حالت:
 *
 * 1. **عضو همین دفتر است:** فقط نقشش عوض می‌شود، از همان راه «تغییر نقش». تا ۲۶ آبان ۱۴۰۵
 *    این‌جا مستقیم روی عضویت می‌نوشت و نگهبان «دست‌کم یک مالک» را نمی‌دید: مالکی که نام
 *    خودش را با نقش دیگری دوباره می‌فرستاد، دفتر را بی‌مالک می‌کرد و دیگر هیچ‌کس نمی‌توانست
 *    عضو، دوره یا پشتیبانش را مدیریت کند.
 * 2. **نام کاربری تازه است:** حساب با رمز موقت ساخته می‌شود و عضو همین دفتر است. این حساب
 *    برای همین دفتر ساخته شده، پس پذیرش جدا نمی‌خواهد؛ اجازهٔ ساخت دفتر ندارد.
 * 3. **کاربرِ دفتر دیگری است:** دعوت می‌شود و تا خودش نپذیرد هیچ عضویتی ساخته نمی‌شود. پیش‌تر
 *    مالک هر دفتر با دانستن یک نام کاربری، صاحب آن را بی‌خبر عضو می‌کرد: دفتری با نام دلخواه
 *    در فهرست او می‌نشست، نام نمایشی‌اش برای دعوت‌کننده آشکار می‌شد، و با هر بازیابی پشتیبانِ
 *    آن دفتر همهٔ نشست‌هایش بسته می‌شد (`revokeWorkspaceSessions`). کاربری که در هیچ دفتر
 *    فعالی نیست نمی‌تواند وارد برنامه شود تا بپذیرد، پس مستقیم عضو می‌شود.
 */
export function addWorkspaceMember(workspaceId, values = {}, { invitedBy = null } = {}) {
  const username = String(values.username || '').trim().toLowerCase().slice(0, 80);
  const displayName = String(values.displayName || '').trim().slice(0, 100);
  const role = assertWorkspaceRole(values.role || 'viewer');
  if (!/^[a-z0-9._-]{3,80}$/i.test(username)) throw invalidInput('نام کاربری باید حداقل سه نویسه و فقط شامل حروف انگلیسی، عدد، نقطه، خط تیره یا زیرخط باشد.');
  let user = controlDb.prepare('SELECT id,username FROM users WHERE username=?').get(username);
  if (user && controlDb.prepare('SELECT 1 FROM workspace_members WHERE workspace_id=? AND user_id=?').get(workspaceId, user.id)) {
    return updateWorkspaceMember(workspaceId, user.id, role);
  }
  assertMemberQuota(workspaceId, user?.id);
  if (user && listUserWorkspaces(user.id).length > 0) {
    controlDb.prepare(`INSERT INTO workspace_invitations (workspace_id,user_id,role,invited_by) VALUES (?,?,?,?)
      ON CONFLICT(workspace_id,user_id) DO UPDATE SET role=excluded.role,invited_by=excluded.invited_by,created_at=CURRENT_TIMESTAMP`)
      .run(workspaceId, user.id, role, invitedBy);
    // نام نمایشی کاربرِ دفتر دیگر به دعوت‌کننده برنمی‌گردد.
    return listWorkspaceInvitations(workspaceId).find((item) => item.id === user.id);
  }
  controlDb.exec('BEGIN IMMEDIATE');
  try {
    if (!user) {
      const password = String(values.temporaryPassword || '');
      const policy = passwordPolicy(password, username);
      if (!policy.valid) throw invalidInput(policy.message);
      const salt = randomBytes(24).toString('hex');
      user = { id: randomUUID(), username };
      controlDb.prepare(`INSERT INTO users (id,username,password_hash,password_salt,password_kdf,display_name,must_change_password,role,can_create_workspaces)
        VALUES (?,?,?,?,?,?,1,?,0)`).run(user.id, username, hashPassword(password, salt), salt, CURRENT_PASSWORD_KDF, displayName, role);
    }
    // کاربری که از قبل هست مال این دفتر نیست: مالک این دفتر نام نمایشی او را در کل
    // سامانه عوض نمی‌کند.
    controlDb.prepare('INSERT INTO workspace_members (workspace_id,user_id,role) VALUES (?,?,?)').run(workspaceId, user.id, role);
    controlDb.prepare('DELETE FROM workspace_invitations WHERE workspace_id=? AND user_id=?').run(workspaceId, user.id);
    controlDb.exec('COMMIT');
  } catch (error) { controlDb.exec('ROLLBACK'); throw error; }
  return listWorkspaceMembers(workspaceId).find((item) => item.id === user.id);
}

/** دعوت‌های بازِ یک دفتر، برای مالک و مدیرش. فقط نام کاربری، نه نام نمایشی. */
export function listWorkspaceInvitations(workspaceId) {
  return controlDb.prepare(`SELECT users.id,users.username,workspace_invitations.role,workspace_invitations.created_at AS invitedAt,'invited' AS status
    FROM workspace_invitations JOIN users ON users.id=workspace_invitations.user_id
    WHERE workspace_invitations.workspace_id=? ORDER BY workspace_invitations.created_at`).all(String(workspaceId || ''));
}

/** دعوت‌هایی که منتظر پذیرش این کاربرند. دفتر بایگانی‌شده دعوتی نشان نمی‌دهد. */
export function listUserInvitations(userId) {
  return controlDb.prepare(`SELECT workspaces.id AS workspaceId,workspaces.name AS workspaceName,workspace_invitations.role,
      workspace_invitations.created_at AS invitedAt,inviter.username AS invitedBy
    FROM workspace_invitations JOIN workspaces ON workspaces.id=workspace_invitations.workspace_id
    LEFT JOIN users inviter ON inviter.id=workspace_invitations.invited_by
    WHERE workspace_invitations.user_id=? AND workspaces.archived_at IS NULL ORDER BY workspace_invitations.created_at`).all(String(userId || ''));
}

export function acceptWorkspaceInvitation(userId, workspaceId) {
  const invitation = listUserInvitations(userId).find((item) => item.workspaceId === String(workspaceId || ''));
  if (!invitation) throw Object.assign(new Error('دعوتی برای این دفتر پیدا نشد.'), { code: 'INVITATION_NOT_FOUND', status: 404 });
  controlDb.exec('BEGIN IMMEDIATE');
  try {
    controlDb.prepare(`INSERT INTO workspace_members (workspace_id,user_id,role) VALUES (?,?,?)
      ON CONFLICT(workspace_id,user_id) DO NOTHING`).run(invitation.workspaceId, userId, invitation.role);
    controlDb.prepare('DELETE FROM workspace_invitations WHERE workspace_id=? AND user_id=?').run(invitation.workspaceId, userId);
    controlDb.exec('COMMIT');
  } catch (error) { controlDb.exec('ROLLBACK'); throw error; }
  return workspaceForUser(userId, invitation.workspaceId);
}

export function declineWorkspaceInvitation(userId, workspaceId) {
  return controlDb.prepare('DELETE FROM workspace_invitations WHERE workspace_id=? AND user_id=?').run(String(workspaceId || ''), String(userId || '')).changes > 0;
}

export function updateWorkspaceMember(workspaceId, userId, role) {
  const nextRole = assertWorkspaceRole(role);
  const current = controlDb.prepare('SELECT role FROM workspace_members WHERE workspace_id=? AND user_id=?').get(workspaceId, userId);
  if (!current) return null;
  const owners = controlDb.prepare("SELECT COUNT(*) AS count FROM workspace_members WHERE workspace_id=? AND role='owner'").get(workspaceId).count;
  if (current.role === 'owner' && nextRole !== 'owner' && owners <= 1) throw invalidInput('دفتر باید حداقل یک مالک داشته باشد.');
  controlDb.prepare('UPDATE workspace_members SET role=?,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND user_id=?').run(nextRole, workspaceId, userId);
  return listWorkspaceMembers(workspaceId).find((item) => item.id === userId);
}

export function removeWorkspaceMember(workspaceId, userId) {
  const current = controlDb.prepare('SELECT role FROM workspace_members WHERE workspace_id=? AND user_id=?').get(workspaceId, userId);
  // هنوز عضو نیست ولی دعوت باز دارد: «حذف» همان پس گرفتن دعوت است.
  if (!current) return declineWorkspaceInvitation(userId, workspaceId);
  const owners = controlDb.prepare("SELECT COUNT(*) AS count FROM workspace_members WHERE workspace_id=? AND role='owner'").get(workspaceId).count;
  if (current.role === 'owner' && owners <= 1) throw invalidInput('آخرین مالک دفتر قابل حذف نیست.');
  return controlDb.prepare('DELETE FROM workspace_members WHERE workspace_id=? AND user_id=?').run(workspaceId, userId).changes > 0;
}

export function allWorkspaces() {
  return controlDb.prepare('SELECT id,name,profile_type AS profileType,created_at AS createdAt FROM workspaces ORDER BY created_at').all();
}

/**
 * دفترهایی که کار زمان‌بندی‌شده رویشان سند می‌زند: قاعدهٔ تکرار و شناسایی ماهانه.
 *
 * دفتر بایگانی‌شده بسته است: کسی نمی‌بیندش و داده‌اش باید همان بماند که بود تا
 * اگر برگشت، همان دفتر برگردد. کار دقیقه‌ای اگر رویش اجرا شود، هر ماه تراکنش تکرار و
 * سند شناسایی تازه در دفتری می‌سازد که هیچ‌کس سراغش نمی‌آید.
 */
export function activeWorkspaces() {
  return controlDb.prepare(`SELECT id,name,profile_type AS profileType,created_at AS createdAt FROM workspaces
    WHERE archived_at IS NULL ORDER BY created_at`).all();
}

export function revokeWorkspaceSessions(workspaceId, exceptUserId = '') {
  const members = controlDb.prepare('SELECT user_id AS userId FROM workspace_members WHERE workspace_id=?').all(workspaceId);
  const remove = controlDb.prepare('DELETE FROM sessions WHERE user_id=?');
  for (const member of members) if (member.userId !== exceptUserId) remove.run(member.userId);
}

/**
 * ترجیح تجربهٔ کاربر در یک پرونده.
 *
 * فقط مالک می‌تواند انتخاب کند؛ حسابدار و مدیر همیشه محیط حرفه‌ای می‌گیرند چون
 * ابزار کارشان آنجاست. تلاش برای پایین‌آوردنشان بی‌صدا رد می‌شود، نه اینکه خطا
 * بدهد — درخواستش بی‌اثر است، نه نامعتبر.
 */
export function setExperiencePreference(workspaceId, userId, preference) {
  const value = ['simple', 'professional'].includes(preference) ? preference : null;
  controlDb.prepare('UPDATE workspace_members SET experience=?,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND user_id=?')
    .run(value, String(workspaceId || ''), String(userId || ''));
  audit('update', 'workspace-member', `${workspaceId}:${userId}`, { experience: value });
  return workspaceForUser(userId, workspaceId);
}
