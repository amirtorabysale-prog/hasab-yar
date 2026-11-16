// DNA مالی — اثر انگشت رفتاری هر پرونده و پروفایلی که دفتر با یک نگاه بفهمد.
//
// این ماژول به دیتابیس دست نمی‌زند؛ فقط ردیف‌های ثبت‌شده را به صفت‌های رفتاری
// تبدیل می‌کند تا بتوان همهٔ مسیرها را بدون دیتابیس آزمود.
//
// یک قاعدهٔ سخت دارد: **هیچ صفتی بدون دادهٔ کافی ادعا نمی‌شود.** هر صفت
// نمونه‌اش را حمل می‌کند و وقتی داده کم است، به‌جای حدسِ قشنگ، صریح می‌گوید
// «هنوز نمی‌دانم». پروفایل غلط برای دفتر حسابداری بدتر از نبودِ پروفایل است،
// چون بر پایه‌اش تصمیم می‌گیرد.

const DAY_MS = 24 * 60 * 60 * 1000;

// حداقل‌هایی که زیرشان هر ادعایی نویز است، نه الگو.
export const DNA_MINIMUMS = Object.freeze({
  transactions: 20,
  activeDays: 8,
  weeksForWeekday: 4,
  monthsForBackbone: 2,
});

export const WEEKDAY_LABELS = Object.freeze(['شنبه', 'یک‌شنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنج‌شنبه', 'جمعه']);

const WEEKDAY_INDEX = Object.freeze({ Sat: 0, Sun: 1, Mon: 2, Tue: 3, Wed: 4, Thu: 5, Fri: 6 });

function parseMoment(value) {
  if (!value) return null;
  const raw = String(value).trim();
  // هم قالب ISO خودمان و هم `YYYY-MM-DD HH:MM:SS` پیش‌فرض SQLite که به وقت UTC نوشته می‌شود.
  const text = raw.includes('T') ? raw : `${raw.replace(' ', 'T')}Z`;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date;
}

// ساختن `Intl.DateTimeFormat` گران است (حدود ۰٫۱ میلی‌ثانیه) و این دو تابع برای هر ردیف
// صدا زده می‌شوند: DNA روی ۵۰۸ ردیف ۱۲۰ میلی‌ثانیه فقط قالب‌ساز می‌ساخت (۲۵ آبان ۱۴۰۵).
// برای هر منطقهٔ زمانی یکی ساخته و نگه داشته می‌شود، مثل `periodForDate`.
const formatters = new Map();
function formatterFor(locale, timeZone, options) {
  const key = `${locale}|${timeZone || ''}`;
  if (!formatters.has(key)) formatters.set(key, new Intl.DateTimeFormat(locale, { timeZone, ...options }));
  return formatters.get(key);
}

function tehranParts(date, timeZone) {
  const format = formatterFor('en-CA', timeZone, { year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' });
  const parts = Object.fromEntries(format.formatToParts(date).filter((part) => part.type !== 'literal').map((part) => [part.type, part.value]));
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    month: `${parts.year}-${parts.month}`,
    weekday: WEEKDAY_INDEX[parts.weekday] ?? null,
  };
}

/**
 * ماه و روزِ شمسی.
 *
 * صفت‌ها فقط «چند ماه» را می‌شمارند و آنجا تفاوت تقویم اثری ندارد. اما «معمولاً
 * چندم ماه» و «همین ماه ثبت شده یا نه» را کاربر با تقویم شمسی می‌فهمد؛ مرز ماه
 * میلادی وسط ماه شمسی می‌افتد و اجارهٔ اول ماه را به دو ماه مختلف می‌برد.
 */
function persianParts(date, timeZone) {
  const parts = Object.fromEntries(formatterFor('en-CA-u-ca-persian', timeZone, { year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(date).filter((part) => part.type !== 'literal').map((part) => [part.type, part.value]));
  return { month: `${parts.year}-${parts.month}`, day: Number(parts.day) };
}

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

function share(part, total) {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

/** ردیف خام را به شکل قابل تحلیل می‌آورد و ردیف بی‌تاریخ را کنار می‌گذارد. */
export function normalizeDnaRows(rows = [], timeZone = 'Asia/Tehran') {
  return rows.map((row) => {
    const occurredAt = parseMoment(row.occurredAt);
    if (!occurredAt) return null;
    // سند واردشده از بکاپ زمان ثبت واقعی ندارد (زمان ورود، زمان ثبت نیست)؛ پس انضباط
    // ثبت فقط از ردیف‌هایی سنجیده می‌شود که زمان ثبتشان معلوم است.
    const knownCreatedAt = parseMoment(row.createdAt);
    const createdAt = knownCreatedAt || occurredAt;
    const amount = Math.round(Number(row.amount) || 0);
    if (amount <= 0) return null;
    const type = row.type === 'income' ? 'income' : 'expense';
    const when = tehranParts(occurredAt, timeZone);
    const persian = persianParts(occurredAt, timeZone);
    return {
      amount,
      type,
      category: String(row.category || '').trim() || (type === 'income' ? 'سایر درآمدها' : 'سایر هزینه‌ها'),
      source: String(row.source || 'text'),
      imported: row.source === 'parsian-import',
      lagKnown: Boolean(knownCreatedAt),
      counterparty: String(row.counterparty || '').trim(),
      occurredAt,
      createdAt,
      day: when.day,
      month: when.month,
      fiscalMonth: persian.month,
      fiscalDay: persian.day,
      weekday: when.weekday,
      // فاصلهٔ ثبت تا وقوع؛ منفی یعنی ساعت‌گرد، پس صفر می‌شود.
      lagDays: Math.max(0, Math.floor((createdAt.getTime() - occurredAt.getTime()) / DAY_MS)),
    };
  }).filter(Boolean);
}

function sufficiencyOf(rows) {
  const days = new Set(rows.map((row) => row.day)).size;
  const months = new Set(rows.map((row) => row.month)).size;
  if (rows.length < DNA_MINIMUMS.transactions || days < DNA_MINIMUMS.activeDays) {
    return {
      level: 'thin',
      months,
      activeDays: days,
      reason: `برای اثر انگشت رفتاری حداقل ${DNA_MINIMUMS.transactions} ثبت در ${DNA_MINIMUMS.activeDays} روز لازم است؛ فعلاً ${rows.length} ثبت در ${days} روز هست.`,
    };
  }
  return { level: 'ok', months, activeDays: days, reason: '' };
}

// ---------------------------------------------------------------------------
// صفت‌ها
// ---------------------------------------------------------------------------

function incomeRhythm(rows, months) {
  const income = rows.filter((row) => row.type === 'income');
  if (!income.length) return null;
  const perMonth = income.length / Math.max(1, months);
  const typical = median(income.map((row) => row.amount));
  const shape = perMonth >= 30 ? 'روزانه و پرتعداد' : perMonth <= 8 ? 'پروژه‌ای و کم‌تعداد' : 'ترکیبی';
  const detail = shape === 'روزانه و پرتعداد'
    ? 'درآمد از فروش‌های خرد و مکرر می‌آید؛ کنترل روزانهٔ صندوق مهم‌تر از کنترل تک‌سند است.'
    : shape === 'پروژه‌ای و کم‌تعداد'
      ? 'درآمد در چند سند درشت می‌آید؛ هر سند وزن زیادی دارد و اشتباهش گران است.'
      : 'ترکیبی از فروش خرد و سند درشت.';
  return {
    id: 'income-rhythm',
    label: 'ریتم درآمد',
    value: shape,
    detail,
    evidence: { perMonth: Math.round(perMonth * 10) / 10, typicalAmount: typical, sample: income.length },
  };
}

function weekdayPattern(rows) {
  const income = rows.filter((row) => row.type === 'income' && row.weekday !== null);
  const weeks = new Set(income.map((row) => row.day)).size / 7;
  if (weeks < DNA_MINIMUMS.weeksForWeekday) return null;
  const totals = WEEKDAY_LABELS.map(() => 0);
  for (const row of income) totals[row.weekday] += row.amount;
  const sum = totals.reduce((left, right) => left + right, 0);
  if (!sum) return null;
  const ranked = totals.map((amount, index) => ({ index, amount })).sort((left, right) => right.amount - left.amount);
  const strongest = ranked[0];
  const weakest = ranked.at(-1);
  return {
    id: 'weekday-pattern',
    label: 'الگوی هفتگی',
    value: `اوج ${WEEKDAY_LABELS[strongest.index]}`,
    detail: `${share(strongest.amount, sum)}٪ درآمد در ${WEEKDAY_LABELS[strongest.index]} و کمترین سهم در ${WEEKDAY_LABELS[weakest.index]} ثبت شده است.`,
    evidence: { byWeekday: totals.map((amount, index) => ({ day: WEEKDAY_LABELS[index], amount, percent: share(amount, sum) })), sample: income.length },
  };
}

function expenseBackbone(rows, months) {
  const expense = rows.filter((row) => row.type === 'expense');
  if (!expense.length || months < DNA_MINIMUMS.monthsForBackbone) return null;
  const byCategory = new Map();
  for (const row of expense) {
    const entry = byCategory.get(row.category) || { total: 0, months: new Set(), count: 0 };
    entry.total += row.amount;
    entry.months.add(row.month);
    entry.count += 1;
    byCategory.set(row.category, entry);
  }
  const total = expense.reduce((sum, row) => sum + row.amount, 0);
  // دسته‌ای که در بیشتر ماه‌ها تکرار می‌شود، ستون فقرات ثابت است.
  // آستانه عمداً ۶۰٪ است نه ۷۰٪: اجاره و حقوق گاهی یکی-دو روز جابه‌جا پرداخت
  // می‌شوند و به ماه بعد می‌افتند؛ آستانهٔ سخت‌گیرانه واقعی‌ترین هزینه‌های ثابت
  // را بیرون می‌انداخت. کف دو ماه می‌ماند تا خرید یک‌باره هرگز ثابت شمرده نشود،
  // و تعداد ماه کنار هر دسته نمایش داده می‌شود تا قضاوت با خود حسابدار باشد.
  const requiredMonths = Math.max(2, Math.round(months * 0.6));
  const fixed = [...byCategory.entries()]
    .filter(([, entry]) => entry.months.size >= requiredMonths)
    .map(([category, entry]) => ({ category, total: entry.total, percent: share(entry.total, total), months: entry.months.size }))
    .sort((left, right) => right.total - left.total);
  const fixedTotal = fixed.reduce((sum, item) => sum + item.total, 0);
  return {
    id: 'expense-backbone',
    label: 'ستون فقرات هزینه',
    value: fixed.length ? `${share(fixedTotal, total)}٪ هزینهٔ تکرارشونده` : 'هزینهٔ تکرارشوندهٔ روشنی ندارد',
    detail: fixed.length
      ? `${fixed.slice(0, 3).map((item) => item.category).join('، ')} تقریباً هر ماه تکرار می‌شوند؛ بقیهٔ هزینه‌ها متغیرند.`
      : 'هیچ دستهٔ هزینه‌ای در بیشتر ماه‌ها تکرار نشده است.',
    evidence: { fixedPercent: share(fixedTotal, total), fixed: fixed.slice(0, 5), sample: expense.length },
  };
}

function incomeConcentration(rows) {
  const income = rows.filter((row) => row.type === 'income');
  if (!income.length) return null;
  const byCategory = new Map();
  for (const row of income) byCategory.set(row.category, (byCategory.get(row.category) || 0) + row.amount);
  const total = income.reduce((sum, row) => sum + row.amount, 0);
  const ranked = [...byCategory.entries()].map(([category, amount]) => ({ category, amount, percent: share(amount, total) })).sort((left, right) => right.amount - left.amount);
  const top = ranked[0];
  return {
    id: 'income-concentration',
    label: 'تمرکز درآمد',
    value: `${top.percent}٪ از «${top.category}»`,
    detail: top.percent >= 70
      ? 'درآمد تقریباً تک‌منبعی است؛ قطع همین یک منبع کل جریان نقدی را می‌خواباند.'
      : 'درآمد میان چند منبع پخش شده است.',
    evidence: { top: ranked.slice(0, 4), sample: income.length },
  };
}

/**
 * انضباط ثبت — مهم‌ترین صفت برای دفتر حسابداری.
 * تفاوت «مشتری که هر روز ثبت می‌کند» با «مشتری که روز آخر ماه شصت سند می‌ریزد»
 * مستقیم روی برنامهٔ کاری دفتر اثر دارد و از هیچ گزارش مالی دیگری پیدا نیست.
 */
function entryDiscipline(allRows) {
  const rows = allRows.filter((row) => row.lagKnown);
  if (!rows.length) return null;
  const lags = rows.map((row) => row.lagDays);
  const sameDay = rows.filter((row) => row.lagDays === 0).length;
  const typicalLag = median(lags);
  const byCreationDay = new Map();
  for (const row of rows) {
    const key = row.createdAt.toISOString().slice(0, 10);
    byCreationDay.set(key, (byCreationDay.get(key) || 0) + 1);
  }
  const counts = [...byCreationDay.values()];
  const busiest = Math.max(...counts);
  const bulkShare = share(counts.filter((count) => count >= 10).reduce((sum, count) => sum + count, 0), rows.length);
  const value = typicalLag === 0 && bulkShare < 40 ? 'روزانه و به‌موقع'
    : bulkShare >= 40 ? 'انبوه و دیرهنگام'
      : 'نامنظم';
  return {
    id: 'entry-discipline',
    label: 'انضباط ثبت',
    value,
    detail: value === 'روزانه و به‌موقع'
      ? 'ثبت‌ها همان روز وقوع وارد می‌شوند؛ کار دفتر در پایان ماه سبک است.'
      : value === 'انبوه و دیرهنگام'
        ? 'بخش بزرگی از ثبت‌ها یک‌جا و با تأخیر وارد می‌شوند؛ بار کنترل دفتر روی پایان دوره متمرکز می‌شود.'
        : 'ثبت‌ها نه کاملاً روزانه‌اند و نه یک‌جا؛ کنترل باید در طول ماه پخش شود.',
    evidence: { typicalLagDays: typicalLag, sameDayPercent: share(sameDay, rows.length), busiestDayCount: busiest, bulkPercent: bulkShare, sample: rows.length },
  };
}

function voiceAdoption(allRows) {
  // سند پارسیان هرگز با صدا ثبت نشده؛ شمردنش «سهم صوتی صفر» جعلی می‌ساخت.
  const rows = allRows.filter((row) => !row.imported);
  if (!rows.length) return null;
  const voice = rows.filter((row) => row.source === 'voice').length;
  return {
    id: 'voice-adoption',
    label: 'سهم ثبت صوتی',
    value: `${share(voice, rows.length)}٪`,
    detail: 'نسبت ثبت‌هایی که با صدا وارد شده‌اند؛ برای سنجش اینکه ابزار واقعاً جا افتاده یا نه.',
    evidence: { voice, total: rows.length },
  };
}

/**
 * مشتریان یا تأمین‌کنندگان اصلی: سهم هر طرف حساب از درآمد یا هزینه‌ای که طرفش معلوم
 * است (ردیف طلب یا بدهیِ همان سند). کمتر از هشت ردیفِ طرف‌دار، ادعا نیست.
 */
function counterpartyConcentration(rows, type) {
  const owned = rows.filter((row) => row.type === type && row.counterparty);
  if (owned.length < 8) return null;
  const totals = new Map();
  for (const row of owned) totals.set(row.counterparty, (totals.get(row.counterparty) || 0) + row.amount);
  const total = owned.reduce((sum, row) => sum + row.amount, 0);
  const ranked = [...totals].map(([category, amount]) => ({ category, amount, percent: share(amount, total) })).sort((left, right) => right.amount - left.amount);
  const topThree = ranked.slice(0, 3).reduce((sum, item) => sum + item.percent, 0);
  const income = type === 'income';
  return {
    id: income ? 'customer-concentration' : 'supplier-concentration',
    label: income ? 'مشتریان اصلی' : 'تأمین‌کنندگان اصلی',
    value: `${ranked[0].percent}٪ از «${ranked[0].category}»`,
    detail: topThree >= 70
      ? `${Math.min(3, ranked.length)} ${income ? 'مشتری' : 'تأمین‌کننده'} اول ${topThree}٪ ${income ? 'فروشی' : 'خریدی'} را دارند که طرف حسابش معلوم است؛ ${income ? 'وصول طلب همین چند نفر کل جریان نقد را می‌سازد' : 'قطع یا تأخیر همین چند نفر کار را می‌خواباند'}.`
      : `${income ? 'فروش' : 'خرید'} میان ${ranked.length} طرف حساب پخش شده است.`,
    evidence: { top: ranked.slice(0, 5), parties: ranked.length, sample: owned.length },
  };
}

/** کالاهای اصلی فروش، از ردیف فاکتورهای فروش (بایگانی پارسیان). */
function productConcentration(sales) {
  const items = (sales || []).filter((item) => item.product && Number(item.amount) > 0);
  if (items.length < 2) return null;
  const total = items.reduce((sum, item) => sum + Number(item.amount), 0);
  const ranked = items.map((item) => ({ category: item.product, amount: Number(item.amount), percent: share(Number(item.amount), total) }))
    .sort((left, right) => right.amount - left.amount);
  return {
    id: 'product-concentration',
    label: 'کالاهای اصلی فروش',
    value: `${ranked[0].percent}٪ از «${ranked[0].category}»`,
    detail: `${items.length} کالا فروش داشته‌اند؛ ${Math.min(3, items.length)} کالای اول ${ranked.slice(0, 3).reduce((sum, item) => sum + item.percent, 0)}٪ مبلغ فروش را می‌سازند.`,
    evidence: { top: ranked.slice(0, 5), sample: items.length },
  };
}

// ---------------------------------------------------------------------------

/**
 * پروفایل یک‌نگاهی برای دفتر: شکل پرونده، بار کاری ماهانه و آنچه باید بداند.
 * عمداً هیچ عدد پیش‌بینی‌شده‌ای ندارد؛ فقط آنچه واقعاً ثبت شده است.
 */
/** جمع ماهانهٔ یک نوع، به ترتیب تقویم شمسی. */
function monthlyTotals(rows, type) {
  const totals = new Map();
  for (const row of rows) {
    if (row.type !== type) continue;
    totals.set(row.fiscalMonth, (totals.get(row.fiscalMonth) || 0) + row.amount);
  }
  return [...totals.entries()].sort(([left], [right]) => left.localeCompare(right));
}

/**
 * روند درآمد، ماه‌به‌ماه.
 *
 * ماه جاری عمداً کنار گذاشته می‌شود: ماهی که هنوز تمام نشده همیشه کوچک‌تر از
 * ماه‌های کامل است و «کاهش شدید» جعلی می‌سازد — بدترین نوع گزارش، چون حسابدار
 * بر پایه‌اش زنگ می‌زند.
 */
function trendShape(rows, currentFiscalMonth) {
  const complete = rows.filter((row) => row.fiscalMonth !== currentFiscalMonth);
  const income = monthlyTotals(complete, 'income');
  const expense = monthlyTotals(complete, 'expense');
  // دو ماه کامل کمینهٔ چیزی است که «روند» نام دارد؛ با یک ماه فقط یک نقطه داریم.
  if (income.length < 2) return null;

  const half = Math.max(1, Math.floor(income.length / 2));
  const older = income.slice(0, half).map(([, value]) => value);
  const newer = income.slice(half).map(([, value]) => value);
  if (!newer.length) return null;
  const olderAverage = older.reduce((sum, value) => sum + value, 0) / older.length;
  const newerAverage = newer.reduce((sum, value) => sum + value, 0) / newer.length;
  if (!olderAverage) return null;
  const changePercent = Math.round(((newerAverage - olderAverage) / olderAverage) * 100);

  // زیر ۱۵٪ نوسان عادی یک کسب‌وکار است، نه روند.
  const direction = Math.abs(changePercent) < 15 ? 'ثابت' : changePercent > 0 ? 'رو به رشد' : 'رو به کاهش';
  const [lastMonth, lastIncome] = income.at(-1);
  const lastExpense = expense.find(([month]) => month === lastMonth)?.[1] || 0;
  return {
    id: 'trend',
    label: 'روند درآمد',
    value: direction,
    detail: direction === 'ثابت'
      ? `میانگین درآمد ماهانه در ${income.length} ماه کامل تقریباً ثابت مانده (تغییر ${Math.abs(changePercent)}٪).`
      : `میانگین درآمد ماهانه ${Math.abs(changePercent)}٪ ${changePercent > 0 ? 'بالاتر' : 'پایین‌تر'} از نیمهٔ اول همین بازه است.`,
    evidence: { sample: income.length, months: income.length, changePercent, lastMonth, lastIncome, lastExpense, lastMargin: lastIncome - lastExpense },
  };
}

/**
 * فشار پرداخت سی روز آینده.
 *
 * تعهدهای سررسیددار در برابر درآمد معمول یک ماه. این تنها صفتی است که به آینده
 * نگاه می‌کند و دقیقاً همان چیزی است که دفتر می‌خواهد بداند: «این ماه از پس
 * تعهدهایش برمی‌آید؟»
 *
 * بدون تعهد سررسیددار هیچ ادعایی نمی‌شود — نبودِ داده یعنی سکوت، نه «مشکلی
 * نیست».
 */
function cashPressure(rows, obligations, now) {
  const horizon = now.getTime() + 30 * DAY_MS;
  const due = (obligations || [])
    .map((item) => ({
      amount: Math.round(Number(item.amount) || 0),
      direction: item.direction,
      dueAt: parseMoment(item.dueAt),
    }))
    .filter((item) => item.amount > 0 && item.dueAt && item.dueAt.getTime() <= horizon && item.direction === 'payable');
  if (!due.length) return null;

  const payable = due.reduce((sum, item) => sum + item.amount, 0);
  const incomeMonths = monthlyTotals(rows, 'income');
  if (!incomeMonths.length) return null;
  const typicalIncome = median(incomeMonths.map(([, value]) => value));
  if (typicalIncome <= 0) return null;

  const ratio = payable / typicalIncome;
  const level = ratio >= 1 ? 'بالا' : ratio >= 0.5 ? 'متوسط' : 'پایین';
  const overdue = due.filter((item) => item.dueAt.getTime() < now.getTime());
  return {
    id: 'cash-pressure',
    label: 'فشار پرداخت سی روز آینده',
    value: level,
    detail: `${due.length} تعهد پرداختنی تا سی روز آینده سررسید دارد و جمعشان ${Math.round(ratio * 100)}٪ درآمد معمول یک ماه این پرونده است.`
      + (overdue.length ? ` ${overdue.length} مورد از سررسید گذشته است.` : ''),
    evidence: { sample: due.length, payable, typicalIncome, ratio: Math.round(ratio * 100) / 100, overdueCount: overdue.length },
  };
}

/**
 * دسته‌ای که این ماه از عادت خودش بیرون زده.
 *
 * مقایسه با میانهٔ ماهانهٔ خودِ همان دسته است، نه با میانگین کلی. ماه جاری فقط
 * وقتی سنجیده می‌شود که دست‌کم نیمی از ماه گذشته باشد؛ روز سوم ماه همیشه کمتر
 * از میانه است و گزارش «افت شدید» بی‌معنا می‌شود.
 */
function monthOutliers(rows, currentFiscalMonth, fiscalDayOfMonth) {
  if (fiscalDayOfMonth < 15) return null;
  const byCategory = new Map();
  for (const row of rows) {
    if (row.type !== 'expense') continue;
    if (!byCategory.has(row.category)) byCategory.set(row.category, new Map());
    const months = byCategory.get(row.category);
    months.set(row.fiscalMonth, (months.get(row.fiscalMonth) || 0) + row.amount);
  }
  const findings = [];
  for (const [category, months] of byCategory) {
    const current = months.get(currentFiscalMonth) || 0;
    const past = [...months.entries()].filter(([month]) => month !== currentFiscalMonth).map(([, value]) => value);
    // سه ماه کامل کمینهٔ چیزی است که «معمول» نام دارد.
    if (past.length < 3 || !current) continue;
    const typical = median(past);
    if (typical <= 0) continue;
    const ratio = current / typical;
    if (ratio < 1.6 && ratio > 0.4) continue;
    findings.push({ category, current, typical, ratio: Math.round(ratio * 100) / 100 });
  }
  if (!findings.length) return null;
  findings.sort((left, right) => Math.abs(right.ratio - 1) - Math.abs(left.ratio - 1));
  const top = findings[0];
  return {
    id: 'month-outlier',
    label: 'دستهٔ خارج از عادت این ماه',
    value: top.category,
    detail: `هزینهٔ «${top.category}» این ماه ${top.ratio >= 1 ? `${top.ratio} برابر` : `${Math.round(top.ratio * 100)}٪`} معمول ماهانهٔ خودش در این پرونده است.`,
    evidence: { sample: findings.length, findings: findings.slice(0, 5) },
  };
}


function accountantBrief(rows, months, traits) {
  const income = rows.filter((row) => row.type === 'income');
  const expense = rows.filter((row) => row.type === 'expense');
  const rhythm = traits.find((item) => item.id === 'income-rhythm');
  const discipline = traits.find((item) => item.id === 'entry-discipline');
  const perMonth = Math.round(rows.length / Math.max(1, months));
  const categories = new Map();
  for (const row of rows) categories.set(row.category, (categories.get(row.category) || 0) + 1);
  return {
    shape: rhythm?.value || 'نامشخص',
    documentsPerMonth: perMonth,
    typicalIncome: median(income.map((row) => row.amount)),
    typicalExpense: median(expense.map((row) => row.amount)),
    activeCategories: [...categories.entries()].sort((left, right) => right[1] - left[1]).slice(0, 6).map(([category, count]) => ({ category, count })),
    discipline: discipline?.value || 'نامشخص',
    workloadNote: perMonth >= 120
      ? 'حجم ثبت بالاست؛ کنترل نمونه‌ای بهتر از کنترل تک‌به‌تک جواب می‌دهد.'
      : perMonth <= 15
        ? 'حجم ثبت کم است؛ کنترل تک‌به‌تک شدنی است.'
        : 'حجم ثبت متوسط است.',
  };
}

/**
 * اثر انگشت مالی یک پرونده.
 * `rows` همان ردیف‌های تراکنش دورهٔ موردنظر است؛ این تابع هیچ کوئری نمی‌زند.
 */
export function financialDna(rows = [], { timeZone = 'Asia/Tehran', now = new Date(), months = 0, obligations = [], sales = [] } = {}) {
  const normalized = normalizeDnaRows(rows, timeZone);
  const sufficiency = sufficiencyOf(normalized);
  // مخرج باید ماه‌هایی باشد که واقعاً داده دارند، نه پنجره‌ای که درخواست شده.
  // وگرنه درخواست شش‌ماهه روی چهار ماه داده، آستانهٔ «تکرارشونده» را چنان بالا
  // می‌برد که اجاره و حقوق — یعنی واقعی‌ترین هزینه‌های ثابت — کنار می‌افتند.
  const monthCount = Math.max(1, sufficiency.months || months || 1);

  if (sufficiency.level !== 'ok') {
    return {
      generatedAt: now.toISOString(),
      sufficiency,
      traits: [],
      brief: null,
      // نبود داده یک واقعیت است، نه خطا؛ باید همان‌طور گفته شود.
      message: sufficiency.reason,
    };
  }

  const nowParts = persianParts(now, timeZone);
  const traits = [
    incomeRhythm(normalized, monthCount),
    weekdayPattern(normalized),
    expenseBackbone(normalized, monthCount),
    incomeConcentration(normalized),
    counterpartyConcentration(normalized, 'income'),
    counterpartyConcentration(normalized, 'expense'),
    productConcentration(sales),
    entryDiscipline(normalized),
    voiceAdoption(normalized),
    trendShape(normalized, nowParts.month),
    cashPressure(normalized, obligations, now),
    monthOutliers(normalized, nowParts.month, nowParts.day),
  ].filter(Boolean);

  return {
    generatedAt: now.toISOString(),
    sufficiency,
    traits,
    brief: accountantBrief(normalized, monthCount, traits),
    message: '',
  };
}

// ---------------------------------------------------------------------------
// از پروفایل به تصمیم
// ---------------------------------------------------------------------------

/**
 * پروفایل هر دسته: چند بار ثبت شده، مبلغ معمولش چقدر است، در چند ماه دیده شده و
 * معمولاً چندم ماه می‌آید.
 *
 * تا امروز DNA فقط نمایش داده می‌شد. این خروجی همان دانش را به شکلی می‌دهد که
 * بتوان پیش از ثبت دربارهٔ یک گفته تصمیم گرفت: مبلغ نسبت به عادت خودِ این پرونده
 * سنجیده شود، نه نسبت به یک میانگین کلی که خرید ملک و خرید نان را با هم جمع
 * می‌کند.
 *
 * ساختار خروجی عمداً ساده و JSON است تا هم سرور و هم مرورگر — که ثبت متنی را
 * محلی پارس می‌کند — از یک منبع تصمیم بگیرند.
 */
export function dnaCategoryProfiles(rows = [], { timeZone = 'Asia/Tehran' } = {}) {
  const normalized = normalizeDnaRows(rows, timeZone);
  const grouped = new Map();
  for (const row of normalized) {
    const key = `${row.type}:${row.category}`;
    const entry = grouped.get(key) || { type: row.type, category: row.category, amounts: [], months: new Set(), days: [] };
    entry.amounts.push(row.amount);
    entry.months.add(row.fiscalMonth);
    entry.days.push(row.fiscalDay);
    grouped.set(key, entry);
  }
  return {
    totalRows: normalized.length,
    months: new Set(normalized.map((row) => row.fiscalMonth)).size,
    categories: [...grouped.values()].map((entry) => ({
      type: entry.type,
      category: entry.category,
      count: entry.amounts.length,
      median: median(entry.amounts),
      months: entry.months.size,
      typicalDay: median(entry.days),
    })),
  };
}

/**
 * دسته‌های تکرارشوندهٔ ماهانه‌ای که ماه جاری هنوز ثبت نشده‌اند و روز معمولشان
 * گذشته است.
 *
 * همان تعریف «ستون فقرات هزینه» در صفت‌ها استفاده می‌شود: دسته‌ای که در بیشتر
 * ماه‌ها تکرار شده. تفاوت اینجاست که خروجی، یک صفت برای تماشا نیست؛ یک کار
 * باقی‌مانده است.
 */
export function overdueBackboneCategories(profiles, recordedThisMonth = [], { dayOfMonth = 1 } = {}) {
  const recorded = new Set(recordedThisMonth.map((item) => `${item.type}:${item.category}`));
  const requiredMonths = Math.max(2, Math.round(Number(profiles.months || 0) * 0.6));
  if (profiles.months < DNA_MINIMUMS.monthsForBackbone) return [];
  return profiles.categories
    .filter((item) => item.type === 'expense' && item.months >= requiredMonths)
    // مهلت سه روز است، نه صفر: اجاره و حقوق یکی-دو روز جابه‌جا پرداخت می‌شوند و
    // هشدار روزِ سررسید فقط نویز می‌سازد.
    .filter((item) => dayOfMonth >= item.typicalDay + 3)
    .filter((item) => !recorded.has(`expense:${item.category}`))
    .sort((left, right) => right.median - left.median);
}
