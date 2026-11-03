// بخش‌های سایت — روی دیتابیس مرکزی؛ منطق در server/siteSections.js است.

import { controlDb } from './core.js';
import { disabledSections, listSiteSections, setSiteSection } from '../siteSections.js';

export function disabledSiteSections() {
  return disabledSections(controlDb);
}

export function siteSectionList() {
  return listSiteSections(controlDb);
}

export function updateSiteSection(id, enabled, updatedBy) {
  return setSiteSection(controlDb, id, enabled, { updatedBy });
}
