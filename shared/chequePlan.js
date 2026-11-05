import { normalizePersian } from './normalize.js';
import { detectBank } from './banks.js';
import { canonicalCounterpartyName } from './counterpartyIdentity.js';
import { readChequeAction, chequeLeafCount } from './chequeSpeech.js';
import { readDocumentService, isTimeBoundCategory } from './documentReading.js';
import { FACT_QUESTIONS } from './factRequirements.js';
import { applyAnswer } from './questionAnswer.js';
import { splitDateRoles } from './voiceIntent.js';
import { todayPersian } from './persianDate.js';
import { unitLabel } from './amountUnit.js';

/**
 * جزءِ «چک» در پروندهٔ فهم — چکِ تازه، وصول، سپردن به بانک، برگشت، واگذاری.
 *
 * تا ۱۴ آبان ۱۴۰۵ هر گفته‌ای که «چک» داشت به صف حسابدار می‌رفت (A022 تا A031). کارهای
 * دفتر چک‌ها همه هست (`server/db/cheques.js`)؛ این‌جا فقط معلوم می‌شود کدام کار، با چه
 * مبلغ و طرفی، و چه چیزی را باید پرسید. انتخابِ چکِ بازِ دفتر (وصول، برگشت، واگذاری) و
 * حسابِ بانکی را سرور می‌کند، چون دفتر را می‌شناسد (`planCase`).
 *
 * حدس زده نمی‌شود:
 * - «بابت چه؟» برای چکِ تازه پیش‌فرض ندارد — همان قاعدهٔ کارت چک — مگر جمله صریح بگوید
 *   «بابت بدهی/طلب/فاکتور».
 * - سری چک («۳ تا چک»)، چک و نقدِ با هم («نقد … بقیه چک») و چکِ بی‌طرف به حسابدار می‌روند.
 *
 * برمی‌گرداند null وقتی جمله از چک نمی‌گوید؛ وگرنه { components } و سؤال‌ها و دلیل‌های
 * حسابدار را با `question` و `toAccountant` ِ فراخوان می‌گذارد.
 */
const PRIOR_BALANCE = /بابت\s*(?:بدهی|طلب|فاکتور|حساب|مانده|باقیمانده|قبلی)|(?:بدهی|طلب)(?:مون|مان|ش|شون)(?![آ-ی])|از\s*طلب|تسویه|علی\s*الحساب/;
const MIXED = /(?<![آ-ی])(?:بقیه|بقیش|بقیه‌اش|مابقی|باقیش|باقیشو|نصفش|نصف)(?![آ-ی])/;
const VAT = /ارزش\s*افزوده|مالیات\s*بر\s*ارزش/;
// چک همان «بقیه»ی مبلغ است: «بقیه چک داد»، «باقیشو چک دادیم»، «مابقی رو با چک».
const REMAINDER_CHEQUE = /(?<![آ-ی])(?:بقیه|بقیش|بقیشو|بقیه‌اش|مابقی|باقیش|باقیشو|باقی)(?:\s*(?:رو|را|شو))?\s*(?:هم\s*)?(?:با\s*|یه\s*)?چک/;
const ACTION_WORD = { clear: { receivable: 'وصول', payable: 'پاس' }, bounce: 'برگشت', deposit: 'سپردن به بانک برای وصول', endorse: 'واگذاری' };

const money = (value) => Number(value || 0).toLocaleString('fa-IR');
const faDate = (iso) => {
  if (!iso) return '';
  const { year, month, day } = todayPersian(new Date(iso));
  return `${year}/${month}/${day}`.replace(/\d/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[digit]);
};

/** بانکِ گفته‌شده کنار حرف اضافه: «به آینده»، «تو ملت»، «از حساب صادرات». */
function bankAfter(text, prepositions) {
  for (const match of text.matchAll(new RegExp(`(?<![آ-ی])(?:${prepositions})\\s+(?:حساب\\s+|بانک\\s+)?([آ-ی]+)(?![آ-ی])`, 'g'))) {
    const bank = detectBank(`بانک ${match[1]}`);
    if (bank) return bank.bankId;
  }
  return null;
}

export function planCheque(facts, { transcript = '', answers = {}, resolution = {}, now = new Date(), question, toAccountant, bankName = () => false } = {}) {
  const said = normalizePersian(transcript || '');
  const read = readChequeAction(said);
  if (!read) return null;
  const legacy = 'چک تا وصول نشود پول نیست؛ ثبت چک از کارت چک یا با حسابدار است.';
  const moneyAmounts = facts.amounts.filter((item) => item.accepted !== false && item.status !== 'context' && !['tax', 'rate', 'unit-price'].includes(item.role) && Number(item.value) > 0);
  const values = [...new Set(moneyAmounts.map((item) => Number(item.value)))];
  const components = [];
  // نقد و چک با هم، یا چند مبلغ: کدام بخش چک است، از جمله درنمی‌آید.
  // «۳۰۰ میلیون فروختیم، ۱۰۰ میلیون نقد … بقیه چک داد» (آزمون ۱۰۰، A089): مسیرِ اصلی فروش، نقد و «بقیه» را
  // مثل نسیه می‌سازد؛ چک همان مانده را از طلب به اسناد می‌برد (`remainder`، در `buildUnderstandingPlan`).
  if ((MIXED.test(said) || values.length > 1) && read.action === 'record' && REMAINDER_CHEQUE.test(said)) return { remainder: { direction: read.direction } };
  if (MIXED.test(said) || values.length > 1) { toAccountant(legacy); return { components }; }
  const leaves = chequeLeafCount(said);
  if (leaves) {
    toAccountant(`سری ${leaves.toLocaleString('fa-IR')} چک: سررسید هر برگ گفته نشده و چکِ تک با جمعشان ثبت نمی‌شود؛ برگ‌ها با سررسیدشان در صف حسابدار ثبت می‌شوند.`);
    return { components };
  }
  const amount = values[0] || null;
  const parties = facts.counterparties.filter((item) => !bankName(item.name) && item.role !== 'bank');
  const direction = read.direction || answers['cheque.direction']?.value || null;

  if (read.action !== 'record') {
    // کدام چکِ بازِ دفتر: سرور با همین نام و مبلغ می‌گردد. واگذاری: صاحبِ چک، نه گیرنده.
    const drawerKey = read.drawer ? canonicalCounterpartyName(read.drawer) : null;
    const drawer = drawerKey ? parties.find((item) => { const key = canonicalCounterpartyName(item.name); return key.includes(drawerKey) || drawerKey.includes(key); }) : null;
    const searchName = read.action === 'endorse' ? (drawer?.name || read.drawer || '') : (parties[0]?.name || '');
    const component = {
      id: 'cheque', kind: 'cheque', action: read.action, direction, amount, searchName,
      bankId: read.action === 'clear' && direction === 'payable' ? bankAfter(said, 'از') : bankAfter(said, 'به|تو|توی') || (read.action === 'clear' && !direction ? bankAfter(said, 'از') : null),
      label: `${read.action === 'clear' ? (direction ? ACTION_WORD.clear[direction] : 'وصول/پاس') : ACTION_WORD[read.action]} چک${searchName ? ` ${searchName}` : ''}${amount ? ` — ${money(amount)} ${unitLabel()}` : ''}`,
    };
    if (read.action === 'endorse') {
      const endorsee = parties.find((item) => item !== drawer);
      if (!endorsee) { toAccountant('چک به چه کسی واگذار شد، در جمله نیست؛ واگذاری بی‌گیرنده ثبت نمی‌شود.'); return { components }; }
      const resolved = resolution.counterparties?.[endorsee.id];
      const picked = answers[`counterparties.${endorsee.id}`]?.valueId;
      const contactId = picked && picked !== 'new' ? picked : resolved?.status === 'exact' ? resolved.contactId : null;
      if (!contactId && !picked && resolved?.status === 'similar') {
        question({
          id: `counterparties.${endorsee.id}`, kind: 'information', picker: 'contact',
          text: `«${endorsee.name}» همان «${resolved.candidates?.[0]?.name}» است؟`,
          options: [...(resolved.candidates || []).map((item) => ({ value: item.id, label: item.name })), { value: 'new', label: `طرف حساب تازه: ${endorsee.name}` }],
        });
      }
      component.endorsee = { name: endorsee.name, contactId };
      component.label += ` به ${endorsee.name}`;
    }
    components.push(component);
    return { components };
  }

  // چکِ تازه.
  if (!amount) { toAccountant('مبلغ چک در جمله نیست؛ چکِ بی‌مبلغ ثبت نمی‌شود.'); return { components }; }
  if (!direction) {
    question({ id: 'cheque.direction', kind: 'information', picker: 'options', text: 'این چک را گرفتیم یا دادیم؟',
      options: [{ value: 'receivable', label: 'از طرف حساب گرفتیم' }, { value: 'payable', label: 'به طرف حساب دادیم' }] });
    return { components };
  }
  let party = parties.length === 1 ? parties[0] : null;
  if (parties.length > 1) {
    const chosen = answers['cheque.party']?.value;
    party = parties.find((item) => item.id === chosen) || null;
    if (!party) {
      question({ id: 'cheque.party', kind: 'information', picker: 'options',
        text: direction === 'receivable' ? 'این چک را از چه کسی گرفتیم؟' : 'این چک را به چه کسی دادیم؟',
        options: parties.map((item) => ({ value: item.id, label: item.name })) });
      return { components };
    }
  }
  if (!party) { toAccountant(direction === 'receivable' ? 'صاحبِ چک در جمله نیست؛ چکِ بی‌طرف ثبت نمی‌شود.' : 'گیرندهٔ چک در جمله نیست؛ چکِ بی‌طرف ثبت نمی‌شود.'); return { components }; }
  const resolved = resolution.counterparties?.[party.id];
  const picked = answers[`counterparties.${party.id}`]?.valueId;
  const contactId = picked && picked !== 'new' ? picked : resolved?.status === 'exact' ? resolved.contactId : null;
  if (!contactId && !picked && resolved?.status === 'similar') {
    question({
      id: `counterparties.${party.id}`, kind: 'information', picker: 'contact',
      text: `«${party.name}» همان «${resolved.candidates?.[0]?.name}» است؟`,
      options: [...(resolved.candidates || []).map((item) => ({ value: item.id, label: item.name })), { value: 'new', label: `طرف حساب تازه: ${party.name}` }],
    });
    return { components };
  }
  const contactName = contactId ? (resolved?.candidates?.find((item) => item.id === contactId)?.name || resolved?.name || party.name) : party.name;
  // «بابت چه؟» — پیش‌فرض ندارد (کارت چک)، مگر جمله صریح بگوید بابت بدهی یا طلب قبلی.
  const against = answers['cheque.against']?.value || (PRIOR_BALANCE.test(said) ? 'receivable' : null);
  if (!against) {
    question({ id: 'cheque.against', kind: 'information', picker: 'options', text: FACT_QUESTIONS.chequeAgainst.text,
      options: FACT_QUESTIONS.chequeAgainst.options.map((option) => ({ value: option.value, label: option.label })) });
    return { components };
  }
  const occurredAt = (facts.dates || []).find((item) => item.accepted && ['payment', 'occurrence'].includes(item.role))?.iso || new Date(now).toISOString();
  const dueAt = (facts.dates || []).find((item) => item.accepted && item.role === 'due')?.iso || splitDateRoles(transcript, { now, isCheque: true })?.dueAt || null;
  const component = {
    id: 'cheque', kind: 'cheque', action: 'record', direction, amount, against, contactId, counterpartyName: contactName,
    occurredAt, dueAt, note: transcript.slice(0, 300),
    label: `چک ${direction === 'receivable' ? 'دریافتی از' : 'پرداختی به'} ${contactName} — ${money(amount)} ${unitLabel()}${dueAt ? ` — سررسید ${faDate(dueAt)}` : ''}`,
  };
  if (against === 'income') {
    // همان مانع‌های `recordCheque`، پیش از «آماده»: بی‌آن پرونده آماده نشان داده می‌شد و ثبتش به صف می‌رفت.
    if (VAT.test(said)) { toAccountant(direction === 'payable' ? 'خرید با ارزش افزوده و چک: بهای کالا و اعتبار مالیات خرید باید جدا ثبت شوند.' : 'فروش با ارزش افزوده و چک: درآمد و مالیات فروش باید جدا ثبت شوند.'); return { components }; }
    let item = { occurredAt, servicePeriodStart: null, servicePeriodEnd: null };
    for (const fact of ['servicePeriodStart', 'servicePeriodEnd']) {
      const answer = answers[`cheque.${fact}`];
      if (!answer) continue;
      try { item = { ...item, ...applyAnswer(item, { fact, value: answer.value, freeText: answer.freeText || '' }, { today: occurredAt }) }; } catch { /* پاسخِ نامعتبر دوباره پرسیده می‌شود */ }
    }
    const service = readDocumentService(transcript, { direction, occurredAt, servicePeriodStart: item.servicePeriodStart, servicePeriodEnd: item.servicePeriodEnd });
    if (!service.category) {
      toAccountant(direction === 'payable'
        ? 'معلوم نیست این چک بابت چه خرید یا هزینه‌ای است؛ هزینهٔ حدسی ساخته نمی‌شود.'
        : 'معلوم نیست این چک بابت چه فروش یا درآمدی است؛ درآمد حدسی ساخته نمی‌شود.');
      return { components };
    }
    // اجاره و خدمتِ دوره‌دار با چک: دوره همین‌جا پرسیده می‌شود، همان گزینه‌های پرداخت نقدی.
    const periodStart = item.servicePeriodStart || service.servicePeriodStart;
    const periodEnd = item.servicePeriodEnd || service.servicePeriodEnd;
    if (isTimeBoundCategory(service.category) && !(periodStart && periodEnd)) {
      const fact = periodStart ? 'servicePeriodEnd' : 'servicePeriodStart';
      question({ id: `cheque.${fact}`, kind: 'information', picker: 'options', text: FACT_QUESTIONS[fact].text,
        options: FACT_QUESTIONS[fact].options.filter((option) => !option.freeInput).map((option) => ({ value: option.value, label: option.label })) });
      return { components };
    }
    Object.assign(component, { category: service.category, servicePeriodStart: periodStart || null, servicePeriodEnd: periodEnd || null });
  }
  component.preview = { route: 'confirm', decisionStatus: 'decided', treatment: 'cheque', lines: direction === 'receivable'
    ? [{ role: 'notes-receivable', debit: amount, credit: 0 }, { role: against === 'income' ? 'income-category' : 'receivable', key: against === 'income' ? component.category : contactName, debit: 0, credit: amount }]
    : [{ role: against === 'income' ? 'expense-category' : 'payable', key: against === 'income' ? component.category : contactName, debit: amount, credit: 0 }, { role: 'notes-payable', debit: 0, credit: amount }] };
  components.push(component);
  return { components };
}
