// پایلوت دفتر حسابداری — لایهٔ داده. منطق و تعریف شاخص‌ها در server/pilot.js است.
//
// گزارش دو دامنه دارد: پروندهٔ فعال، و همهٔ پرونده‌هایی که همین کاربر عضوشان است
// (همان مرز میز کار دفتر). زمان‌سنجی پارسیان روی پروندهٔ همان مشتری ثبت می‌شود.

import { randomUUID } from 'node:crypto';
import { addLocalDays, audit, currentTimeZone, currentWorkspace, db, invalidInput, localDay, runInWorkspace, userIdentity, zonedMidnight } from './core.js';
import { listUserWorkspaces } from './workspaces.js';
import {
  PILOT_DEFINITIONS, PILOT_THRESHOLDS, combinePilotMetrics, deleteBaseline, listBaselines, pilotComparison, recordActivity, saveBaseline, workspacePilotMetrics,
} from '../pilot.js';
import { buildWorkbook } from '../spreadsheet.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DEFAULT_DAYS = 30;
const MAX_DAYS = 366;

/** بازهٔ روزهای محلی [fromDay, toDay] — هر دو شامل. پیش‌فرض: سی روز تا امروز. */
export function pilotRange({ fromDay = '', toDay = '' } = {}, now = new Date()) {
  const timeZone = currentTimeZone();
  const today = localDay(now, timeZone);
  const to = DAY.test(String(toDay)) ? String(toDay) : today;
  const from = DAY.test(String(fromDay)) ? String(fromDay) : addLocalDays(to, -(DEFAULT_DAYS - 1));
  if (from > to) throw invalidInput('شروع بازه بعد از پایانش است.');
  const toDayExclusive = addLocalDays(to, 1);
  const days = Math.round((Date.parse(`${toDayExclusive}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
  if (days > MAX_DAYS) throw invalidInput('بازهٔ گزارش پایلوت حداکثر یک سال است.');
  return {
    fromDay: from, toDay: to, toDayExclusive, days, timeZone,
    from: zonedMidnight(from, timeZone).toISOString(), toExclusive: zonedMidnight(toDayExclusive, timeZone).toISOString(),
  };
}

export function recordPilotHeartbeat(seconds, now = new Date()) {
  const userId = currentWorkspace()?.userId;
  if (!userId) return null;
  return recordActivity(db, { userId, day: localDay(now, currentTimeZone()), seconds });
}

export function savePilotBaseline(values = {}) {
  const item = saveBaseline(db, values, { id: randomUUID(), userId: currentWorkspace()?.userId || null });
  audit('create', 'pilot_baseline', item.id, { durationSeconds: item.durationSeconds, documents: item.documents, software: item.software });
  return withUser(item);
}

export function listPilotBaselines() {
  return listBaselines(db).map(withUser);
}

export function deletePilotBaseline(id) {
  const removed = deleteBaseline(db, id);
  if (removed) audit('delete', 'pilot_baseline', String(id), {});
  return removed;
}

function withUser(item) {
  return { ...item, user: userIdentity(item.userId) };
}

function workspaceReport(workspace, range) {
  const metrics = workspacePilotMetrics(db, range);
  return {
    workspace: { id: workspace.id, name: workspace.name },
    ...metrics,
    time: { ...metrics.time, activity: metrics.time.activity.map((item) => ({ ...item, user: userIdentity(item.userId) })) },
    baseline: { ...metrics.baseline, items: metrics.baseline.items.map(withUser) },
    comparison: pilotComparison({ documents: metrics.volume.documents, activeSeconds: metrics.time.activeSeconds, baseline: metrics.baseline, days: range.days }),
  };
}

/**
 * گزارش پایلوت. `scope: 'workspace'` فقط پروندهٔ فعال؛ `scope: 'portfolio'` همهٔ
 * پرونده‌های عضویت همین کاربر. پروندهٔ خراب کل گزارش را نمی‌اندازد؛ ردیفش خطا دارد
 * و در جمع شمرده نمی‌شود.
 */
export function pilotReport({ scope = 'workspace', fromDay = '', toDay = '' } = {}, now = new Date()) {
  const range = pilotRange({ fromDay, toDay }, now);
  const member = currentWorkspace();
  const workspaces = scope === 'portfolio'
    ? listUserWorkspaces(member.userId).filter((item) => item.profileType === 'business')
    : [{ id: member.id, name: member.name }];
  const files = workspaces.map((workspace) => {
    try {
      return runInWorkspace(workspace.id, { role: workspace.role || member.role, userId: member.userId }, () => workspaceReport(workspace, range));
    } catch (error) {
      return { workspace: { id: workspace.id, name: workspace.name }, error: error.message };
    }
  });
  const readable = files.filter((item) => !item.error);
  const combined = combinePilotMetrics(readable);
  // زمان هر کاربر در همهٔ پرونده‌ها، تا معلوم باشد عدد از کار چند نفر آمده.
  const people = new Map();
  for (const file of readable) {
    for (const item of file.time.activity) {
      const entry = people.get(item.userId) || { user: item.user, seconds: 0, files: 0 };
      entry.seconds += item.seconds;
      entry.files += 1;
      people.set(item.userId, entry);
    }
  }
  return {
    generatedAt: now.toISOString(),
    scope: scope === 'portfolio' ? 'portfolio' : 'workspace',
    range: { fromDay: range.fromDay, toDay: range.toDay, days: range.days, timeZone: range.timeZone },
    thresholds: PILOT_THRESHOLDS,
    summary: {
      ...combined,
      comparison: pilotComparison({ documents: combined.volume.documents, activeSeconds: combined.time.activeSeconds, baseline: combined.baseline, days: range.days }),
      fileCount: files.length,
      unreadableFiles: files.length - readable.length,
      people: [...people.values()].sort((first, second) => second.seconds - first.seconds),
    },
    files,
    definitions: PILOT_DEFINITIONS.map(([title, text]) => ({ title, text })),
  };
}

const percent = (value) => (value == null ? 'دادهٔ کافی نیست' : `${Math.round(value * 100)}٪`);
const minutes = (seconds) => (seconds == null ? 'دادهٔ کافی نیست' : Math.round((seconds / 60) * 10) / 10);
const hours = (value) => (value == null ? 'دادهٔ کافی نیست' : Math.round(value * 10) / 10);

/** همان گزارش، اکسل واقعی؛ تعریف شاخص‌ها شیت جدای خودش را دارد تا عدد بی‌تعریف دست به دست نشود. */
export function pilotReportWorkbook(options = {}, now = new Date()) {
  const report = pilotReport(options, now);
  const { summary } = report;
  const comparison = summary.comparison;
  const overview = [
    ['گزارش پایلوت حساب‌یار'],
    ['بازه', `${report.range.fromDay} تا ${report.range.toDay} (${report.range.days} روز)`],
    ['دامنه', report.scope === 'portfolio' ? `همهٔ پرونده‌های من (${summary.fileCount})` : 'پروندهٔ فعال'],
    ['ساخته‌شده در', report.generatedAt],
    [],
    ['سند حساب‌یار', summary.volume.documents],
    ['ثبت گفتاری، متنی و تصویری', summary.volume.captureTotal],
    ['فاکتور', summary.volume.invoices],
    ['چک', summary.volume.cheques],
    ['زمان فعال در حساب‌یار (دقیقه)', minutes(summary.time.activeSeconds)],
    ['دقیقه برای هر سند — حساب‌یار', minutes(comparison.hesabyarSecondsPerDocument)],
    ['دقیقه برای هر سند — پارسیان (زمان‌سنجی)', minutes(comparison.baselineSecondsPerDocument)],
    ['صرفه‌جویی هر سند (دقیقه)', minutes(comparison.savedSecondsPerDocument)],
    ['صرفه‌جویی (درصد)', comparison.savedPercent == null ? 'دادهٔ کافی نیست' : `${Math.round(comparison.savedPercent)}٪`],
    ['ساعت صرفه‌جویی در ماه', hours(comparison.savedHoursPerMonth)],
    ['ثبت آماده بی‌بازبینی', percent(summary.quality.readyRate)],
    ['اصلاح (معکوس) به‌ازای سند', percent(summary.quality.correctionRate)],
    ['برگشت از کنترل به‌ازای سند', percent(summary.quality.returnRate)],
    ['پیشنهاد AI پذیرفته', percent(summary.quality.aiAcceptRate)],
    ['صف حسابدار: ورودی / رسیدگی‌شده / باز', `${summary.queue.created} / ${summary.queue.resolved} / ${summary.queue.open}`],
    ['میانهٔ زمان رسیدگی صف (ساعت)', hours(summary.queue.medianResolveHours)],
    ['بستهٔ تحویل پارسیان / تحویل‌شده', `${summary.delivery.batches} / ${summary.delivery.delivered}`],
    ['آزمون ورود پارسیان: موفق / ناموفق', `${summary.delivery.trialsPassed} / ${summary.delivery.trialsFailed}`],
    [],
    ['چرا صرفه‌جویی ساخته نشد', comparison.reasons.join(' ') || '—'],
  ];
  const fileRows = [['پرونده', 'سند', 'زمان فعال (دقیقه)', 'دقیقه/سند حساب‌یار', 'دقیقه/سند پارسیان', 'صرفه‌جویی ٪', 'ثبت آماده', 'اصلاح', 'صف باز', 'بستهٔ تحویل', 'خطا']];
  for (const file of report.files) {
    if (file.error) { fileRows.push([file.workspace.name, '', '', '', '', '', '', '', '', '', file.error]); continue; }
    fileRows.push([
      file.workspace.name, file.volume.documents, minutes(file.time.activeSeconds), minutes(file.comparison.hesabyarSecondsPerDocument),
      minutes(file.comparison.baselineSecondsPerDocument), file.comparison.savedPercent == null ? '—' : Math.round(file.comparison.savedPercent),
      percent(file.quality.readyRate), file.quality.corrections, file.queue.open, file.delivery.batches, '',
    ]);
  }
  const baselineRows = [['پرونده', 'شروع', 'پایان', 'دقیقه', 'سند', 'ردیف', 'نرم‌افزار', 'ثبت‌کننده', 'یادداشت']];
  for (const file of report.files.filter((item) => !item.error)) {
    for (const item of file.baseline.items) {
      baselineRows.push([file.workspace.name, item.startedAt, item.endedAt, Math.round(item.durationSeconds / 6) / 10, item.documents, item.rows, item.software, item.user?.label || '', item.note]);
    }
  }
  const peopleRows = [['کاربر', 'زمان فعال (دقیقه)', 'تعداد پرونده'], ...summary.people.map((item) => [item.user?.label || '', minutes(item.seconds), item.files])];
  return {
    report,
    buffer: buildWorkbook([
      { name: 'خلاصه', rows: overview },
      { name: 'پرونده‌ها', rows: fileRows },
      { name: 'زمان‌سنجی پارسیان', rows: baselineRows },
      { name: 'کاربران', rows: peopleRows },
      { name: 'تعریف شاخص‌ها', rows: [['شاخص', 'تعریف'], ...report.definitions.map((item) => [item.title, item.text])] },
    ]),
  };
}
