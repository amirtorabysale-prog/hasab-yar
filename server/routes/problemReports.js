// گزارش مشکل: فرستادن از هر صفحه، دیدن گزارش‌های خود، و صندوق مدیر سامانه.
//
// احراز هویت و CSRF پیش از این‌ها در index.js اعمال می‌شود؛ نقش دفتر برای فرستادن
// مهم نیست (server/access.js: هر عضوی، حتی «فقط مشاهده»). صندوق و تغییر وضعیت فقط
// برای مدیر سامانه است.

import {
  adminProblemReports, myProblemReports, problemReportAttachment, problemReportById, submitProblemReport, unseenProblemReportCount, updateProblemReport,
} from '../db.js';
import { releaseIdentity } from '../release.js';
import { isSystemAdmin, problemReportUpload, requireSystemAdmin } from './http.js';

export function registerProblemReportRoutes(app) {
  app.post('/api/problem-reports', problemReportUpload, (request, response, next) => {
    try {
      const files = request.files || {};
      const item = submitProblemReport({
        description: request.body?.description,
        screen: request.body?.screen,
        section: request.body?.section,
        context: request.body?.context,
        audioSeconds: request.body?.audioSeconds,
        audio: files.audio?.[0]?.buffer || null,
        image: files.image?.[0]?.buffer || null,
      }, {
        userId: request.user.id,
        workspaceId: request.workspace?.id || null,
        releaseSha: releaseIdentity().sha,
        userAgent: request.get('user-agent') || '',
      });
      return response.status(201).json({ item });
    } catch (error) { return next(error); }
  });

  app.get('/api/problem-reports/mine', (request, response) => response.json({ items: myProblemReports(request.user.id) }));

  app.get('/api/problem-reports/unseen-count', (request, response) => {
    if (!requireSystemAdmin(request, response)) return undefined;
    return response.json({ count: unseenProblemReportCount() });
  });

  app.get('/api/problem-reports', (request, response) => {
    if (!requireSystemAdmin(request, response)) return undefined;
    return response.json(adminProblemReports({ status: String(request.query.status || 'open'), limit: request.query.limit }));
  });

  app.patch('/api/problem-reports/:id', (request, response, next) => {
    if (!requireSystemAdmin(request, response)) return undefined;
    try {
      if (!problemReportById(request.params.id)) return response.status(404).json({ code: 'NOT_FOUND', message: 'گزارش پیدا نشد.' });
      return response.json({ item: updateProblemReport(request.params.id, request.body || {}, request.user.id) });
    } catch (error) { return next(error); }
  });

  // پیوست با نوعی پس داده می‌شود که سرور از بایت‌ها تشخیص داد؛ inline و بی‌نام فایل.
  // Express 5 الگوی regex در مسیر ندارد؛ دو مسیر جدا.
  for (const kind of ['audio', 'image']) {
    app.get(`/api/problem-reports/:id/${kind}`, (request, response) => {
      const attachment = problemReportAttachment(request.params.id, kind, { userId: request.user.id, isAdmin: isSystemAdmin(request.user) });
      if (!attachment) return response.status(404).json({ code: 'NOT_FOUND', message: 'پیوست پیدا نشد.' });
      response.setHeader('Content-Type', attachment.type);
      response.setHeader('Content-Disposition', 'inline');
      response.setHeader('Content-Length', String(attachment.data.length));
      return response.end(attachment.data);
    });
  }
}
