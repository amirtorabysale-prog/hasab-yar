import { normalizePersian } from './normalize.js';
import { unitLabel } from './amountUnit.js';

/**
 * قسطِ وامی که اصل و سودش در خودِ جمله گفته شده.
 *
 * «قسط وام ۱۲ میلیون و ۹۰۰ از آینده کسر شد، ۹ میلیون و ۹۰۰ اصلش ۳ میلیون بهره» (آزمون ۱۰۰، A069):
 * تفکیک گفته شده و جمعش می‌خواند، ولی هر قسط به «اصل و سود دارد؛ تفکیکش با حسابدار است» می‌رفت.
 * وقتی جمله تفکیک را گفته، قضاوتی نمانده جز اینکه «قسطِ کدام وام؟» — که پرسیده می‌شود، از میانِ
 * وام‌های بازِ همین دفتر (`resolution.loans`، از سرور)؛ حتی یک وام، پرسیده می‌شود.
 *
 * قسطِ بی‌تفکیک، تفکیکی که جمعش نمی‌خواند، یا دفتری که وامِ بازی ندارد: همان مسیرِ پیشین (حسابدار).
 */
const INSTALLMENT = /قسط|اقساط/;
const PRINCIPAL = /اصل/;
const INTEREST = /بهره|سود|کارمزد/;
const money = (value) => Number(value || 0).toLocaleString('fa-IR');

export function planLoanInstallment(facts, { transcript = '', answers = {}, resolution = {}, now = new Date(), question } = {}) {
  const said = normalizePersian(transcript);
  if (facts.event.kind !== 'loan-repayment' && !INSTALLMENT.test(said)) return null;
  if (!resolution.loans?.length) return null;
  const accepted = facts.amounts.filter((item) => item.accepted !== false && Number(item.value) > 0);
  const evidence = (item) => normalizePersian(item.evidence || '');
  const principal = accepted.find((item) => item.role === 'loan-principal') || accepted.find((item) => PRINCIPAL.test(evidence(item)) && !INTEREST.test(evidence(item)));
  const interest = accepted.find((item) => item.role === 'interest') || accepted.find((item) => item !== principal && INTEREST.test(evidence(item)));
  if (!principal || !interest) return null;
  const total = accepted.find((item) => item !== principal && item !== interest && ['installment', 'total', 'paid-now', 'other'].includes(item.role));
  const sum = Number(principal.value) + Number(interest.value);
  if (total && Number(total.value) !== sum) return null;
  const amount = total ? Number(total.value) : sum;

  const components = [];
  const loanId = answers['loan.account']?.value;
  if (!loanId) {
    question({ id: 'loan.account', kind: 'information', picker: 'options', text: 'قسطِ کدام وام است؟',
      options: [...resolution.loans.map((loan) => ({ value: loan.id, label: `${loan.name} — ماندهٔ اصل ${money(loan.balance)} ${unitLabel()}` })), { value: 'none', label: 'هیچ‌کدام' }] });
    return { components };
  }
  if (loanId === 'none' || !resolution.loans.some((loan) => loan.id === loanId)) return { components, accountant: 'این قسط مالِ هیچ‌کدام از وام‌های بازِ دفتر نیست؛ ثبتش با حسابدار است.' };
  const movement = (facts.movements || []).find((item) => ['out', 'transfer'].includes(item.direction)) || null;
  const questionId = movement ? `movements.${movement.id}.account` : 'loan.cash';
  const endpoint = movement ? resolution.endpoints?.[`${movement.id}.from`] : null;
  const accountId = answers[questionId]?.valueId || endpoint?.accountId || null;
  if (!accountId) {
    question({ id: questionId, kind: 'information', picker: 'account', options: [], text: 'قسط از کدام حساب کم شد؟' });
    return { components };
  }
  const loan = resolution.loans.find((item) => item.id === loanId);
  const occurredAt = (facts.dates || []).find((item) => item.accepted && ['payment', 'occurrence'].includes(item.role))?.iso || new Date(now).toISOString();
  components.push({
    id: 'loan-installment', kind: 'loan-installment', amount, principal: Number(principal.value), interest: Number(interest.value),
    loanAccountId: loan.id, accountId, occurredAt, item: null,
    label: `قسط ${money(amount)} ${unitLabel()}: اصل ${money(principal.value)} از «${loan.name}» و سود ${money(interest.value)}`,
  });
  return { components };
}
