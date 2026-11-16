// دادهٔ خود کاربر: خروجی «دادهٔ من»، درخواست حذف حساب و سیاست نگهداری (server/accountData.js).
//
// همه فقط روی حساب خود کاربرِ نشست کار می‌کنند؛ هیچ شناسهٔ کاربری از نشانی یا بدنه خوانده
// نمی‌شود. بررسی و انجام درخواست حذف فقط با مدیر سامانه است.

import { controlDb } from '../db/core.js';
import {
  RETENTION, cancelDeletion, decideDeletion, deletionBlocker, exportMyData, listDeletionRequests, myDeletionRequest, requestDeletion,
} from '../accountData.js';
import { recordSecurityEvent } from '../securityEvents.js';
import { requireSystemAdmin } from './http.js';
import { systemAdminUsername } from '../security.js';

const adminUsername = () => systemAdminUsername();
const event = (request, type, values = {}) => recordSecurityEvent(controlDb, { type, userId: request.user.id, workspaceId: request.workspace?.id || null, ...values });

export function registerAccountDataRoutes(app) {
  app.get('/api/account/retention', (_request, response) => response.json({ items: RETENTION }));
  app.get('/api/account/my-data', (request, response) => {
    const data = exportMyData(controlDb, request.user.id);
    event(request, 'data-exported');
    response.setHeader('Content-Disposition', 'attachment; filename="hesab-yar-my-data.json"');
    return response.json(data);
  });
  app.get('/api/account/deletion-request', (request, response) => response.json({
    item: myDeletionRequest(controlDb, request.user.id),
    blocker: deletionBlocker(controlDb, request.user.id, { systemAdminUsername: adminUsername() }),
  }));
  app.post('/api/account/deletion-request', (request, response, next) => {
    try {
      const item = requestDeletion(controlDb, request.user.id, { reason: request.body?.reason, systemAdminUsername: adminUsername() });
      event(request, 'account-deletion-requested');
      return response.status(201).json({ item });
    } catch (error) { return next(error); }
  });
  app.delete('/api/account/deletion-request', (request, response) => {
    if (!cancelDeletion(controlDb, request.user.id)) return response.status(404).json({ code: 'DELETION_REQUEST_NOT_FOUND', message: 'درخواست بازی نیست.' });
    event(request, 'account-deletion-cancelled');
    return response.status(204).end();
  });

  app.get('/api/security/deletion-requests', (request, response) => {
    if (!requireSystemAdmin(request, response)) return undefined;
    return response.json({ items: listDeletionRequests(controlDb, { status: request.query.status === 'all' ? 'all' : 'open' }) });
  });
  app.post('/api/security/deletion-requests/:id/decide', (request, response, next) => {
    if (!requireSystemAdmin(request, response)) return undefined;
    try {
      const result = decideDeletion(controlDb, request.params.id, {
        action: request.body?.action, note: request.body?.note, decidedBy: request.user.id, systemAdminUsername: adminUsername(),
      });
      event(request, result.status === 'done' ? 'account-deleted' : 'account-deletion-rejected', { detail: { targetUserId: result.userId } });
      return response.json({ item: result });
    } catch (error) { return next(error); }
  });
}
