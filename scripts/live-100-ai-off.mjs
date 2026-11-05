/**
 * مسیر «AI خاموش» برای آزمون زندهٔ ۱۰۰ تراکنش (docs/testing/live-100-1405-08-12.json).
 *
 *   node scripts/live-100-ai-off.mjs [فایل سناریو] > خروجی.json
 *
 * همان ترتیب `routeIntent` و `parseManual` در `src/App.jsx` وقتی AI خاموش است:
 * تنخواه، بدهیِ پرداخت‌شده با پول شریک، بی‌مبلغ، مرکب، انتقال، تسویه، کارت قصد، و در
 * آخر پارسر. شاخه‌های فهم AI عمداً بیرون‌اند.
 *   node scripts/live-100-ai-off.mjs <سناریو> [حساب‌ها.json]
 */
import { readFileSync } from 'node:fs';
import { needsUnquantifiedReview } from '../shared/reviewIntake.js';
import { detectVoiceIntent } from '../shared/voiceIntent.js';
import { detectSettleIntent } from '../shared/settleSpeech.js';
import { chequeActionDraft } from '../shared/chequeActionDraft.js';
import { detectPartnerPaidDebt } from '../shared/partnerPaidSpeech.js';
import { hasCompositeAmounts, parseFinancialText } from '../shared/parser.js';
import { detectCaptureTransfer, detectPettyCashFunding } from '../shared/bankSpeech.js';

const file = process.argv[2] || 'docs/testing/live-100-1405-08-12.json';
const { scenarios } = JSON.parse(readFileSync(file, 'utf8'));
// حساب‌های دفتر از فایل سوم (همان شکل /api/accounts)؛ دادهٔ مشتری در مخزن نمی‌آید.
const accounts = process.argv[3] ? JSON.parse(readFileSync(process.argv[3], 'utf8')) : [
  { id: 'cash', name: 'صندوق نقدی', kind: 'cash' },
  { id: 'mellat', name: 'جاری ملت', kind: 'bank', bankId: 'mellat' },
  { id: 'saman', name: 'جاری سامان', kind: 'bank', bankId: 'saman' },
];

function route(text) {
  const petty = detectPettyCashFunding(text, { accounts });
  if (petty) return { route: 'petty-cash-card', draft: petty };
  const partner = detectPartnerPaidDebt(text);
  if (partner) return { route: 'partner-paid-card', draft: partner };
  if (needsUnquantifiedReview(text)) return { route: 'accountant-queue', reason: 'unquantified' };
  if (hasCompositeAmounts(text)) return { route: 'accountant-queue', reason: 'composite' };
  const transfer = detectCaptureTransfer(text, { accounts });
  if (transfer) return { route: 'transfer-card', draft: transfer };
  const chequeAction = chequeActionDraft(text);
  if (chequeAction) return { route: 'cheque-action-card', draft: chequeAction };
  const settle = detectSettleIntent(text);
  if (settle) return { route: 'settle-card', draft: settle };
  const intent = detectVoiceIntent(text);
  if (intent) return { route: 'intent-card', draft: intent };
  const parsed = parseFinancialText(text, { learnings: [], averages: {}, source: 'text' });
  if (!parsed.transactions?.length) return { route: 'failure', reason: parsed.clarification };
  return {
    route: 'confirmation-sheet',
    // برگهٔ تأیید بی‌نام بانک، صندوق را می‌گذارد (pickBankAccount در CaptureSheets).
    transactions: parsed.transactions.map(({ confidenceDetails: _details, rawText: _raw, alternatives: _alt, source: _source, ...item }) => ({
      ...item, account: item.bankId || 'cash',
    })),
  };
}

const compact = (value) => JSON.parse(JSON.stringify(value, (key, item) => (typeof item === 'string' && item.length > 160 ? `${item.slice(0, 160)}…` : item)));
console.log(JSON.stringify(scenarios.map((item) => ({ id: item.id, ...compact(route(item.text)) })), null, 1));
