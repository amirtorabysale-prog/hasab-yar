// شرایط استفاده: خواندن متن و ثبت پذیرش (server/legal.js، shared/legal.js).
//
// متن منتشرنشده (پیش‌نویس) فقط به مدیر سامانه داده می‌شود، همراه فهرست آنچه جلوی انتشار را گرفته.

import { controlDb } from '../db/core.js';
import { acceptanceStatus, currentLegal, legalIsLive, recordAcceptance } from '../legal.js';
import { legalReadiness } from '../../shared/legal.js';
import { recordSecurityEvent } from '../securityEvents.js';
import { networkOnlyFingerprint } from '../security.js';
import { isSystemAdmin } from './http.js';

export function registerLegalRoutes(app) {
  app.get('/api/legal', (request, response) => {
    const legal = currentLegal();
    const live = legalIsLive(legal);
    const admin = isSystemAdmin(request.user);
    return response.json({
      status: acceptanceStatus(controlDb, request.user.id, legal),
      document: live || admin ? { version: legal.version, business: legal.business, sections: legal.sections, draft: !live } : null,
      ...(admin ? { readiness: legalReadiness(legal) } : {}),
    });
  });
  app.post('/api/legal/accept', (request, response, next) => {
    try {
      const network = networkOnlyFingerprint(request.ip || request.socket?.remoteAddress || 'unknown');
      const status = recordAcceptance(controlDb, request.user.id, request.body?.version, { network, legal: currentLegal() });
      recordSecurityEvent(controlDb, { type: 'terms-accepted', userId: request.user.id, network: network.slice(0, 16), detail: { version: status.version } });
      return response.json({ status });
    } catch (error) { return next(error); }
  });
}
