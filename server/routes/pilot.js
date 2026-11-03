// پایلوت دفتر حسابداری: تپش زمان فعال، زمان‌سنجی پارسیان، گزارش و خروجی اکسل.
//
// احراز هویت، CSRF و نقش پیش از این‌ها در index.js اعمال می‌شود (server/access.js).

import { deletePilotBaseline, listPilotBaselines, pilotReport, pilotReportWorkbook, recordPilotHeartbeat, savePilotBaseline } from '../db.js';

const rangeOf = (query = {}) => ({
  scope: query.scope === 'portfolio' ? 'portfolio' : 'workspace',
  fromDay: String(query.from || ''), toDay: String(query.to || ''),
});

export function registerPilotRoutes(app) {
  // سبک و بی‌پاسخ: رابط هر دقیقه می‌فرستد و منتظر نتیجه نمی‌ماند.
  app.post('/api/office-pilot/heartbeat', (request, response, next) => {
    try { recordPilotHeartbeat(request.body?.seconds); return response.status(204).end(); }
    catch (error) { return next(error); }
  });
  app.get('/api/office-pilot/baselines', (_request, response) => response.json({ items: listPilotBaselines() }));
  app.post('/api/office-pilot/baselines', (request, response, next) => {
    try { return response.status(201).json({ item: savePilotBaseline(request.body || {}) }); }
    catch (error) { return next(error); }
  });
  app.delete('/api/office-pilot/baselines/:id', (request, response) => response.status(deletePilotBaseline(request.params.id) ? 204 : 404).end());
  app.get('/api/office-pilot/report', (request, response, next) => {
    try { return response.json(pilotReport(rangeOf(request.query))); }
    catch (error) { return next(error); }
  });
  app.get('/api/office-pilot/report.xlsx', (request, response, next) => {
    try {
      const { buffer, report } = pilotReportWorkbook(rangeOf(request.query));
      response.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      response.setHeader('Content-Disposition', `attachment; filename="hesab-yar-pilot-${report.range.fromDay}-${report.range.toDay}.xlsx"`);
      return response.send(buffer);
    } catch (error) { return next(error); }
  });
}
