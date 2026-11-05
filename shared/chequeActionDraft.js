import { normalizePersian } from './normalize.js';
import { detectBank } from './banks.js';
import { extractAmounts } from './parser.js';
import { chequeEndorseeName, chequePartyName, readChequeAction } from './chequeSpeech.js';

/**
 * پیش‌نویسِ کارت «کار با چکِ دفتر» در مسیر بی‌AI: وصول، پاس، سپردن، برگشت، واگذاری.
 *
 * تا ۱۴ آبان ۱۴۰۵ وصول چک به کارت تسویه می‌رفت که فقط «طلب و بدهی»ای با واژهٔ «چک»
 * در عنوانش را می‌جست — نه دفتر چک‌ها — و برگشت چک می‌گفت «حساب‌یار خودش سندی نمی‌زند».
 * چکِ تازه همان کارت چک قبلی است (`detectVoiceIntent`)؛ این‌جا null.
 *
 * مبلغ به واحد گفته‌شده (تومان) است؛ فراخوان با `draftInLedgerUnit` به واحد دفتر می‌برد.
 */
export function chequeActionDraft(input, { now = new Date() } = {}) {
  const read = readChequeAction(input);
  if (!read || read.action === 'record') return null;
  const text = normalizePersian(String(input || ''));
  const amounts = extractAmounts(text).spans.map((span) => span.amount).filter((value) => Number.isSafeInteger(value) && value >= 1_000);
  const bankAfter = (prepositions) => {
    for (const match of text.matchAll(new RegExp(`(?<![آ-ی])(?:${prepositions})\\s+(?:حساب\\s+|بانک\\s+)?([آ-ی]+)(?![آ-ی])`, 'g'))) {
      const bank = detectBank(`بانک ${match[1]}`);
      if (bank) return bank.bankId;
    }
    return null;
  };
  // «چکمون به جونقان برگشت خورد»: چکِ خودِ ما نامِ صاحب ندارد؛ طرف، گیرندهٔ آن است.
  const party = chequePartyName(text) || (read.direction === 'payable' ? chequeEndorseeName(text) : '');
  return {
    intent: 'cheque-action', action: read.action, direction: read.direction,
    amount: amounts.length === 1 ? amounts[0] : null,
    name: read.action === 'endorse' ? (read.drawer || party) : party,
    endorsee: read.action === 'endorse' ? chequeEndorseeName(text) : '',
    bankId: read.direction === 'payable' ? bankAfter('از') : bankAfter('به|تو|توی') || bankAfter('از'),
    occurredAt: null, transcript: text, createdAt: new Date(now).toISOString(),
  };
}
