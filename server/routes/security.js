// دفتر رویدادهای امنیتی و صندوق خطاهای سرور — فقط مدیر سامانه.
//
// مرز واقعی `requireSystemAdmin` است، نه نقش دفتر فعال: این داده مال همهٔ دفترهاست.
// هر کاربر سابقهٔ ورود خودش را جداگانه می‌بیند (`/api/security/my-events`).

import { controlDb } from '../db/core.js';
import { SECURITY_EVENT_TYPES, listSecurityEvents, listServerErrors, resolveServerError } from '../securityEvents.js';
import { requireSystemAdmin } from './http.js';
import { setWorkspaceCreation } from '../db.js';
import { activeWorkspaces, workspaceDatabase } from '../db.js';
import { verifyAuditChain } from '../auditLog.js';
import { verifyFinancialEventAuditChain } from '../financialEvents/base.js';

const OWN_EVENT_TYPES = new Set(['login-success', 'login-failure', 'login-blocked', 'logout', 'password-changed', 'password-change-failed', 'session-revoked', 'sessions-revoked-others']);

export function registerSecurityRoutes(app) {
  app.get('/api/security/events', (request, response) => {
    if (!requireSystemAdmin(request, response)) return undefined;
    const type = SECURITY_EVENT_TYPES.includes(request.query.type) ? request.query.type : '';
    return response.json({
      items: listSecurityEvents(controlDb, { type, userId: String(request.query.userId || '').slice(0, 64), before: request.query.before, limit: request.query.limit }),
      types: SECURITY_EVENT_TYPES,
    });
  });
  app.get('/api/security/my-events', (request, response) => {
    const items = listSecurityEvents(controlDb, { userId: request.user.id, limit: 200 })
      .filter((item) => OWN_EVENT_TYPES.has(item.type)).slice(0, 50)
      .map(({ id, at, type, network }) => ({ id, at, type, network }));
    return response.json({ items });
  });
  app.get('/api/security/server-errors', (request, response) => {
    if (!requireSystemAdmin(request, response)) return undefined;
    return response.json({ items: listServerErrors(controlDb, { includeResolved: request.query.all === '1' }) });
  });
  // سنجش زنجیرهٔ دفتر کار و دفتر رویداد صف حسابدار همهٔ دفترهای فعال، همین حالا.
  // `ok` بالایی فقط وقتی درست است که هر دو زنجیره سالم باشند.
  app.get('/api/security/audit-chain', (request, response) => {
    if (!requireSystemAdmin(request, response)) return undefined;
    return response.json({ items: activeWorkspaces().map((workspace) => {
      const database = workspaceDatabase(workspace.id);
      const auditLog = verifyAuditChain(database);
      const financialEvents = verifyFinancialEventAuditChain(database);
      return { workspaceId: workspace.id, name: workspace.name, ...auditLog, ok: auditLog.ok && financialEvents.ok, auditLog, financialEvents };
    }) });
  });
  // اجازهٔ ساخت دفتر برای یک کاربر (`db/workspaces.js`: `mayCreateWorkspace`).
  app.put('/api/security/users/:userId/workspace-creation', (request, response) => {
    if (!requireSystemAdmin(request, response)) return undefined;
    if (typeof request.body?.allowed !== 'boolean') return response.status(400).json({ code: 'INPUT_INVALID', message: 'مقدار اجازه معتبر نیست.' });
    return setWorkspaceCreation(request.params.userId, request.body.allowed)
      ? response.json({ userId: request.params.userId, canCreateWorkspaces: request.body.allowed })
      : response.status(404).json({ code: 'USER_NOT_FOUND', message: 'کاربر پیدا نشد.' });
  });
  app.post('/api/security/server-errors/:fingerprint/resolve', (request, response) => {
    if (!requireSystemAdmin(request, response)) return undefined;
    return resolveServerError(controlDb, request.params.fingerprint)
      ? response.status(204).end()
      : response.status(404).json({ code: 'SERVER_ERROR_NOT_FOUND', message: 'این خطا پیدا نشد.' });
  });
}
