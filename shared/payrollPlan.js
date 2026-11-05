import { normalizePersian } from './normalize.js';
import { unitLabel } from './amountUnit.js';

/**
 * پرداختِ بدهیِ حقوق — خالصِ یک نفر، بیمهٔ تأمین اجتماعی، مالیات حقوق.
 *
 * آزمون زندهٔ ۱۰۰ (A032، A033، A037، A039؛ ۱۴ آبان ۱۴۰۵): هر جملهٔ حقوق با «حقوق خالص و ناخالص،
 * بیمه و مالیات دارد» به حسابدار می‌رفت، و «عیدی …» و «مالیات حقوق …» هزینهٔ تازه می‌شدند.
 * ولی هزینهٔ حقوق را سندِ لیست حقوق شناسایی کرده — در پارسیان «حقوق و دستمزد» بدهکار و حسابِ
 * هر پرسنل، «سازمان تامین اجتماعی» و «مالیات حقوق» بستانکار. پرداختِ هرکدام، بستنِ همان بدهی
 * است: بدهکارِ همان حساب، بستانکارِ بانک. هزینه نوشتنش هزینه را دو بار ثبت می‌کرد.
 *
 * حدسی در کار نیست: حسابِ بدهیِ حقوق را سرور در دفتر پیدا می‌کند (`planCase`)، فقط از روی
 * سندِ لیست حقوقی که پیش‌تر رویش نشسته؛ نبودش یعنی حسابدار — همان رفتار قبلی. ناخالص، کسور و
 * جمعِ لیست («حقوق پرسنل جمعا …، بیمه سهم کارفرما …») با حسابدار می‌ماند.
 */
const SALARY = /(?<![آ-ی])(?:حقوق|دستمزد|عیدی|پاداش|اضافه\s*کار|کارانه)(?:ش|شو|شون|شونو|اش)?(?![آ-ی])/;
const INSURANCE = /ت[اأ]مین\s*اجتماعی|لیست\s*بیمه|بیمه\s*(?:پرسنل|کارکنان|کارگران|کارگرها)/;
const PAYROLL_TAX = /مالیات\s*(?:تکلیفی\s*)?(?:حقوق|دستمزد)/;
// لیستِ کامل یا ناخالص: تفکیکش قضاوت است.
const WHOLE_PAYROLL = /(?<![آ-ی])(?:جمعا|جمعاً|جمع|کلا|کلاً|ناخالص|کسور|سهم\s*کارفرما|سهم\s*کارگر|لیست\s*حقوق)(?![آ-ی])|حقوق\s*(?:پرسنل|کارکنان|کارگران|همه)/;
// پرداختِ آینده یا بدهیِ ثبت‌نشده: «باید بدیم»، «هنوز ندادیم» — پرداخت نیست.
const NOT_PAID = /هنوز|باید|قراره|قرار\s*است|می\s*(?:دیم|دهیم|ریزیم|پردازیم)|ن(?:دادیم|ریختیم|پرداختیم)/;
// مساعده و علی‌الحسابِ حقوق طلب از کارمند است (`employee-advance`)، نه پرداختِ حقوقِ شناسایی‌شده (R065).
const ADVANCE = /مساعده|علی[\s‌]*الحساب|پیش\s*(?:پرداخت|دریافت)?\s*حقوق|(?<![آ-ی])(?:قرض|وام)(?![آ-ی])|از\s*حقوق[^.،]{0,20}کم\s*(?:می|کنیم|میکنیم)/;
const money = (value) => Number(value || 0).toLocaleString('fa-IR');

/** کدام بدهیِ حقوق: 'insurance'، 'tax'، 'salary' یا null. */
export function readPayrollPayment(input) {
  const text = normalizePersian(String(input || ''));
  if (NOT_PAID.test(text) || ADVANCE.test(text)) return null;
  if (INSURANCE.test(text)) return SALARY.test(text.replace(INSURANCE, ' ')) ? 'whole' : 'insurance';
  if (PAYROLL_TAX.test(text)) return 'tax';
  if (SALARY.test(text)) return WHOLE_PAYROLL.test(text) ? 'whole' : 'salary';
  return null;
}

export function planPayroll(facts, { transcript = '', answers = {}, resolution = {}, now = new Date(), question, toAccountant, bankName = () => false } = {}) {
  const kind = readPayrollPayment(transcript);
  // فقط در دفتری که خودش لیست حقوق دارد (`resolution.payroll`، از سرور). دفترِ بی‌لیست حقوق، یا
  // پرسنلی که حسابِ حقوق ندارد، همان مسیرِ پیشین را می‌رود.
  const ledger = resolution.payroll;
  if (!kind || !ledger) return null;
  const components = [];
  if (kind === 'whole') { toAccountant('حقوق خالص و ناخالص، بیمه و مالیات دارد؛ ثبتش با حسابدار است.'); return { components }; }
  if ((kind === 'insurance' || kind === 'tax') && !ledger[kind]) return null;
  const said = normalizePersian(transcript);
  // در پرداختِ مالیات حقوق یا بیمه، خودِ پرداخت «مالیات» است: مدل نقشِ مبلغ را tax نوشت و کنار رفت (A036).
  const amounts = facts.amounts.filter((item) => item.accepted !== false && item.status !== 'context' && !(kind === 'salary' && item.role === 'tax') && item.role !== 'rate' && Number(item.value) > 0)
    .sort((a, b) => said.indexOf(normalizePersian(a.evidence || '')) - said.indexOf(normalizePersian(b.evidence || '')));
  if (!amounts.length || amounts.some((item) => item.status === 'future')) return null;
  const movements = facts.movements || [];
  const occurredAt = (facts.dates || []).find((item) => item.accepted && ['payment', 'occurrence'].includes(item.role))?.iso || new Date(now).toISOString();
  // حسابِ پرداخت: همان حسابِ مبلغ («از ملت»، «از آینده»)، از هر سمتی که مدل نوشته باشد —
  // «حقوقشو از آینده گرفت» را مدل ورودی می‌نویسد ولی پول از ما رفته است.
  const cashFor = (amount) => {
    const movement = movements.find((item) => item.amountRef === amount.id) || movements.find((item) => ['in', 'out'].includes(item.direction)) || null;
    if (!movement) return { accountId: answers[`payroll.${amount.id}.account`]?.valueId || null, questionId: `payroll.${amount.id}.account` };
    const questionId = `movements.${movement.id}.account`;
    const endpoint = resolution.endpoints?.[`${movement.id}.from`]?.accountId ? resolution.endpoints[`${movement.id}.from`] : resolution.endpoints?.[`${movement.id}.to`];
    return { accountId: answers[questionId]?.valueId || endpoint?.accountId || null, questionId };
  };
  const askAccount = (questionId) => question({ id: questionId, kind: 'information', picker: 'account', options: [], text: 'پول از کدام حساب رفت؟' });

  if (kind === 'insurance' || kind === 'tax') {
    if (amounts.length !== 1) { toAccountant('چند مبلغ برای یک پرداختِ بیمه یا مالیات حقوق گفته شده؛ کدام پرداخت شد، با حسابدار است.'); return { components }; }
    const [amount] = amounts;
    const cash = cashFor(amount);
    if (!cash.accountId) { askAccount(cash.questionId); return { components }; }
    components.push({ id: `payroll-${amount.id}`, kind: 'payroll-payment', payrollKind: kind, amount: amount.value, accountId: cash.accountId, occurredAt, item: null,
      label: `پرداخت ${kind === 'insurance' ? 'بیمهٔ تأمین اجتماعی' : 'مالیات حقوق'} ${money(amount.value)} ${unitLabel()}` });
    return { components };
  }

  // خالصِ حقوق، به تفکیک نفر: «واریز حقوق حامد ۵ میلیون و علی ۳ میلیون از ملت» دو پرداخت است.
  const people = facts.counterparties.filter((item) => !bankName(item.name) && item.role !== 'bank')
    .sort((a, b) => said.indexOf(normalizePersian(a.evidence || a.name)) - said.indexOf(normalizePersian(b.evidence || b.name)));
  if (!people.length) return null;
  // «حقوق ۲۰ میلیون و اضافه کار ۵ میلیون به آقای رضایی»: یک نفر، همهٔ مبلغ‌ها مالِ اوست.
  if (people.length > 1 && people.length !== amounts.length) { toAccountant(`${people.length} نام و ${amounts.length} مبلغ گفته شده؛ سهمِ هر نفر از جمله درنمی‌آید و با حسابدار است.`); return { components }; }
  // اول بی‌هیچ پرسشی: اگر کسی حسابِ حقوق در این دفتر ندارد، کلِ جمله مسیرِ پیشین را می‌رود.
  const plans = [];
  for (const person of people) {
    const resolved = resolution.counterparties?.[person.id];
    const picked = answers[`counterparties.${person.id}`]?.valueId;
    const contactId = picked && picked !== 'new' ? picked : resolved?.status === 'exact' ? resolved.contactId : null;
    if (picked === 'new') return null;
    // هم‌نامِ دقیقی که حسابِ حقوق ندارد، در حالی که مخاطبِ دیگری با همان نام («… (پرسنل کارمند اداری)») دارد:
    // «عیدی …» به هم‌نامِ بی‌حساب رسید و هزینه شد (آزمون ۱۰۰، A034). حدس نمی‌زنیم؛ پرسیده می‌شود.
    const sameNamePayroll = (ledger.byName?.[person.id] || []).filter((item) => item.id !== contactId);
    if (contactId && ledger.contacts?.[contactId]) { plans.push({ person, contactId }); continue; }
    if (contactId && !picked && sameNamePayroll.length) { plans.push({ person, candidates: sameNamePayroll }); continue; }
    if (contactId) return null;
    const candidates = [...(resolved?.candidates || []).filter((item) => ledger.contacts?.[item.id]), ...sameNamePayroll]
      .filter((item, index, list) => list.findIndex((other) => other.id === item.id) === index);
    if (!candidates.length) return null;
    plans.push({ person, candidates });
  }
  for (const [index, { person, contactId, candidates }] of plans.entries()) {
    if (!contactId) {
      question({ id: `counterparties.${person.id}`, kind: 'information', picker: 'contact',
        text: `«${person.name}» همان «${candidates[0].name}» است؟`,
        options: [...candidates.map((item) => ({ value: item.id, label: item.name })), { value: 'new', label: 'هیچ‌کدام' }] });
      continue;
    }
    for (const amount of people.length === 1 ? amounts : [amounts[index]]) {
      const cash = cashFor(amount);
      if (!cash.accountId) { askAccount(cash.questionId); continue; }
      components.push({ id: `payroll-${amount.id}`, kind: 'payroll-payment', payrollKind: 'salary', amount: amount.value, accountId: cash.accountId, contactId,
        personName: person.name, occurredAt, item: null, label: `پرداخت حقوق ${person.name} ${money(amount.value)} ${unitLabel()}` });
    }
  }
  return { components };
}
