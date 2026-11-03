// گزارش مشکل — لایهٔ داده روی دیتابیس مرکزی. منطق و اعتبارسنجی در server/problemReports.js است.

import { randomUUID } from 'node:crypto';
import { controlDb, userIdentity } from './core.js';
import {
  createReport, getReport, listAllReports, listOwnReports, newReportCount, reportAttachment, updateReport,
} from '../problemReports.js';

function workspaceName(workspaceId) {
  if (!workspaceId) return '';
  return controlDb.prepare('SELECT name FROM workspaces WHERE id=?').get(workspaceId)?.name || '';
}

const forAdmin = (item) => item && ({ ...item, user: userIdentity(item.userId), workspaceName: workspaceName(item.workspaceId) });
// گزارش‌دهنده یادداشت و وضعیت را می‌بیند، نه شناسهٔ مدیری که آن را عوض کرد.
const forOwner = (item) => item && (({ updatedBy: _hidden, ...rest }) => ({ ...rest, workspaceName: workspaceName(item.workspaceId) }))(item);

export function submitProblemReport(values, meta) {
  return forOwner(createReport(controlDb, values, { ...meta, id: randomUUID() }));
}

export function myProblemReports(userId) {
  return listOwnReports(controlDb, userId).map(forOwner);
}

export function adminProblemReports(options = {}) {
  const result = listAllReports(controlDb, options);
  return { ...result, items: result.items.map(forAdmin) };
}

export function updateProblemReport(id, values, updatedBy) {
  return forAdmin(updateReport(controlDb, id, values, { updatedBy }));
}

export function problemReportById(id) {
  return forAdmin(getReport(controlDb, id));
}

export function problemReportAttachment(id, kind, viewer) {
  return reportAttachment(controlDb, id, kind, viewer);
}

export function unseenProblemReportCount() {
  return newReportCount(controlDb);
}
