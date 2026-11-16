// کمک‌های مشترکِ server/index.js و فایل‌های مسیر: کوکی نشست، دسترسی، نقش و محدودیت بارگذاری.

import multer from 'multer';
import { listUserWorkspaces, listUserInvitations, mayCreateWorkspace, automationPolicy, disabledSiteSections, scheduleShadowUnderstanding, workspaceForUser } from '../db.js';
import { applySiteSections } from '../siteSections.js';
import { roleAllows } from '../access.js';
import { controlDb } from '../db/core.js';
import { recordSecurityEvent } from '../securityEvents.js';
import { networkOnlyFingerprint, systemAdminUsername } from '../security.js';
import { EXPERIENCES, experienceForRole, screensFor } from '../../shared/experience.js';

export const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 1 } });
export const backupUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 30 * 1024 * 1024, files: 1 } });
export const statementUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1 } });
export const chartUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1 } });
// الگوی انتقال پارسیان یک دیتابیس Access کامل است و چند مگابایت می‌شود.
export const transferTemplateUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 32 * 1024 * 1024, files: 1 } });
// بکاپ SQL Server پارسیان هم چند تا چند ده مگابایت است.
export const parsianBackupUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 64 * 1024 * 1024, files: 1 } });
// گزارش مشکل: یک صدا و یک تصویر؛ سقف هر نوع در server/problemReports.js دوباره سنجیده می‌شود.
export const problemReportUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 6 * 1024 * 1024, files: 2, fields: 10, fieldSize: 32 * 1024 } })
  .fields([{ name: 'audio', maxCount: 1 }, { name: 'image', maxCount: 1 }]);

export function cookies(request) {
  return Object.fromEntries(String(request.headers.cookie || '').split(';').map((part) => part.trim().split('=')).filter(([key, value]) => key && value).map(([key, value]) => [key, decodeURIComponent(value)]));
}

export function sessionCookie(token, maxAge = 7 * 24 * 60 * 60) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `hy_session=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Strict; Priority=High; Max-Age=${maxAge}${secure}`;
}

/** کوکی دستگاه شناخته‌شده (`security.js`): فقط به مسیرهای ورود فرستاده می‌شود و ۱۸۰ روز می‌ماند. */
export function deviceCookie(token, maxAge = 180 * 24 * 60 * 60) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `hy_device=${encodeURIComponent(token)}; HttpOnly; Path=/api/auth; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}

export function workspaceCookie(workspaceId) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `hy_workspace=${encodeURIComponent(workspaceId)}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${30 * 24 * 60 * 60}${secure}`;
}

export function accessPayload(user, requestedWorkspaceId = '') {
  const workspaces = listUserWorkspaces(user.id);
  const workspace = workspaceForUser(user.id, requestedWorkspaceId) || workspaces[0] || null;
  const experience = workspace ? experienceForRole(workspace.role, workspace.experiencePreference) : EXPERIENCES.SIMPLE;
  return {
    user: { id: user.id, username: user.username, displayName: user.displayName || user.username, mustChangePassword: Boolean(user.mustChangePassword), isSystemAdmin: isSystemAdmin(user), canCreateWorkspaces: mayCreateWorkspace(user.id).allowed },
    // دعوت‌هایی که منتظر پذیرش خود کاربرند (`db/workspaces.js`).
    invitations: listUserInvitations(user.id),
    workspaces: workspaces.map((item) => ({ ...item, experience: experienceForRole(item.role, item.experiencePreference) })),
    workspace: workspace ? { ...workspace, experience } : null,
    experience,
    // ناوبری از همین‌جا می‌آید تا فرانت‌اند فهرست موازی نسازد؛ یک منبع تصمیم
    // برای هر دو طرف، و همان قاعده‌ای که دروازهٔ بالا با آن کار می‌کند.
    // بخش‌هایی که مدیر سامانه موقتاً خاموش کرده بیرون می‌مانند (server/siteSections.js).
    screens: workspace ? applySiteSections(screensFor({ role: workspace.role, experience, profileType: workspace.profileType }), disabledSiteSections(), { isSystemAdmin: isSystemAdmin(user) }) : [],
  };
}

/** مدیر سامانه همان کاربر ADMIN_USERNAME است؛ نقش دفتر در این تصمیم نقشی ندارد. */
export function isSystemAdmin(user) {
  return Boolean(user?.username) && user.username === systemAdminUsername();
}

export function requireSystemAdmin(request, response) {
  if (isSystemAdmin(request.user)) return true;
  response.status(403).json({ code: 'SYSTEM_ADMIN_REQUIRED', message: 'این بخش فقط برای مدیر پایلوت حساب‌یار در دسترس است.' });
  return false;
}

/**
 * مرز نقش؛ هم در دروازهٔ `index.js` و هم داخل مسیرها صدا زده می‌شود، پس رویداد
 * «نقش کافی نبود» همین‌جا ثبت می‌شود تا هیچ‌کدام از دو جا جا نماند.
 */
export function requireRank(request, response, minimum) {
  if (roleAllows(request.workspace?.role, minimum)) return true;
  recordSecurityEvent(controlDb, {
    type: 'role-forbidden', userId: request.user?.id || null, workspaceId: request.workspace?.id || null,
    network: networkOnlyFingerprint(request.ip || request.socket?.remoteAddress || 'unknown').slice(0, 16),
    detail: { role: request.workspace?.role || null, required: minimum, method: request.method, path: String(request.path || '').slice(0, 120) },
  });
  response.status(403).json({ code: 'ROLE_FORBIDDEN', message: 'نقش فعلی برای انجام این کار اجازه ندارد.' });
  return false;
}

/**
 * فهم رویداد در حالت مقایسه‌ای: پس از ثبتِ مسیر قدیمی و بی‌اثر بر پاسخ کاربر.
 * شکستش فقط در خود پرونده می‌ماند؛ هیچ استثنایی به این درخواست برنمی‌گردد.
 */
export function shadowUnderstanding(transcript, source, legacy, clientId) {
  try {
    if (!transcript || automationPolicy().understandingMode !== 'shadow') return;
    scheduleShadowUnderstanding({ text: transcript, source, legacy: legacy(), clientId });
  } catch (error) { console.error(JSON.stringify({ level: 'error', event: 'shadow-understanding-failed', code: String(error?.code || error?.message || '').slice(0, 120) })); }
}
