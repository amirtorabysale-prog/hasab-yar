// روشن و خاموش‌کردن موقت بخش‌های سایت؛ فقط مدیر سامانه.

import { siteSectionList, updateSiteSection } from '../db.js';
import { requireSystemAdmin } from './http.js';

export function registerSiteSectionRoutes(app) {
  app.get('/api/site-sections', (request, response) => {
    if (!requireSystemAdmin(request, response)) return undefined;
    return response.json({ items: siteSectionList() });
  });
  app.put('/api/site-sections/:id', (request, response, next) => {
    if (!requireSystemAdmin(request, response)) return undefined;
    try { return response.json({ item: updateSiteSection(request.params.id, request.body?.enabled, request.user.id) }); }
    catch (error) { return next(error); }
  });
}
