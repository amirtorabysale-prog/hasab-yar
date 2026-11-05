import { db } from './core.js';
import { contactLedgerAccounts } from './counterpartyCard.js';
import { normalizePersian } from '../../shared/normalize.js';
import { canonicalCounterpartyName } from '../../shared/counterpartyIdentity.js';

/**
 * حسابِ بدهیِ حقوقی که یک پرداخت می‌بندد — فقط از روی سندِ لیست حقوقی که پیش‌تر رویش نشسته.
 *
 * «حسابِ حقوق» یعنی بدهی‌ای که در یک سند، هم‌زمان با بدهکارشدنِ هزینهٔ «حقوق/دستمزد»، بستانکار شده:
 * در پارسیان حسابِ هر پرسنل («حساب پرداختنی — … پرسنل»)، «سازمان تامین اجتماعی» و «مالیات حقوق»؛
 * در لیست حقوقِ حساب‌یار «حقوق و دستمزد پرداختنی»، «بیمهٔ پرداختنی» و «مالیات حقوق پرداختنی». حسابِ
 * پرداختنیِ یک تأمین‌کننده هرگز چنین سندی ندارد. نبودن یا چندتایی بودنش: حسابدار، نه حدس.
 *
 * برمی‌گرداند { accountId, name, analyticId } یا { reason }.
 */
function payrollCreditedAccounts() {
  return db.prepare(`SELECT la.id, la.name, la.source_kind AS sourceKind, COUNT(DISTINCT cr.entry_id) AS entries
    FROM journal_lines cr JOIN ledger_accounts la ON la.id=cr.account_id
    WHERE cr.credit>0 AND la.type='liability' AND cr.entry_id IN (
      SELECT ex.entry_id FROM journal_lines ex JOIN ledger_accounts ea ON ea.id=ex.account_id
      WHERE ex.debit>0 AND ea.type='expense' AND (ea.name LIKE '%حقوق%' OR ea.name LIKE '%دستمزد%'))
    GROUP BY la.id`).all();
}

function unpaidRunLine(names) {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='payroll_lines'").get()) return null;
  const wanted = names.map((name) => canonicalCounterpartyName(name)).filter(Boolean);
  return db.prepare('SELECT employee_name AS name FROM payroll_lines WHERE paid_at IS NULL').all()
    .find((line) => wanted.includes(canonicalCounterpartyName(line.name))) || null;
}

export function payrollPaymentTarget(kind, { contactId = null, personName = '' } = {}) {
  const credited = payrollCreditedAccounts();
  if (kind === 'salary') {
    const contactName = contactId ? db.prepare('SELECT name FROM contacts WHERE id=?').get(contactId)?.name || '' : '';
    const pending = unpaidRunLine([personName, contactName]);
    if (pending) return { reason: `حقوقِ «${pending.name}» در لیست حقوقِ حساب‌یار پرداخت‌نشده است؛ پرداختش را از صفحهٔ «حقوق» ثبت کن تا همان ردیف بسته شود.` };
    const mine = new Set(contactLedgerAccounts(contactId).map((account) => account.id));
    const hits = credited.filter((account) => mine.has(account.id));
    if (hits.length !== 1) {
      return { reason: hits.length
        ? `«${contactName || personName}» چند حسابِ حقوق در دفتر دارد؛ پرداخت روی کدام بنشیند، با حسابدار است.`
        : `برای «${contactName || personName}» هیچ لیست حقوقی در دفتر ثبت نشده؛ حقوقِ خالص و ناخالص، بیمه و مالیاتش با حسابدار است.` };
    }
    const analytic = db.prepare(`SELECT analytic_id AS id FROM journal_lines WHERE account_id=? AND credit>0 AND analytic_id IS NOT NULL
      GROUP BY analytic_id ORDER BY COUNT(*) DESC LIMIT 1`).get(hits[0].id);
    return { accountId: hits[0].id, name: hits[0].name, analyticId: analytic?.id || null };
  }
  const pattern = kind === 'insurance' ? /ت[اأ]مین\s*اجتماعی|بیمه/ : /مالیات/;
  const hits = credited.filter((account) => {
    const name = normalizePersian(account.name);
    if (/مغایرت/.test(name) || !pattern.test(name)) return false;
    return kind === 'insurance' || /حقوق|دستمزد|تکلیفی/.test(name);
  });
  const label = kind === 'insurance' ? 'بیمهٔ تأمین اجتماعیِ حقوق' : 'مالیات حقوق';
  if (hits.length !== 1) {
    return { reason: hits.length
      ? `برای ${label} چند حسابِ بدهی در دفتر هست (${hits.map((account) => account.name).join('، ')})؛ کدام بسته شود، با حسابدار است.`
      : `${label} در هیچ لیست حقوقیِ این دفتر بدهی نشده؛ این پرداخت با حسابدار است.` };
  }
  return { accountId: hits[0].id, name: hits[0].name, analyticId: null };
}

/**
 * کدام بدهیِ حقوق در این دفتر هست — پیش از ساختنِ نقشه، تا مسیرِ حقوق فقط جایی جایگزین شود
 * که دفتر خودش لیست حقوق دارد. دفترِ بی‌لیست حقوق همان مسیرِ پیشین را می‌رود (هزینه یا حسابدار).
 */
export function payrollLedgerFacts(contactIds = [], people = []) {
  const credited = payrollCreditedAccounts();
  if (!credited.length) return null;
  const named = (pattern, extra = () => true) => credited.some((account) => { const name = normalizePersian(account.name); return !/مغایرت/.test(name) && pattern.test(name) && extra(name); });
  const ids = new Set(credited.map((account) => account.id));
  const contacts = {};
  const hasPayroll = (contactId) => contactLedgerAccounts(contactId).some((account) => ids.has(account.id));
  for (const contactId of new Set(contactIds.filter(Boolean))) {
    if (hasPayroll(contactId)) contacts[contactId] = true;
  }
  // مخاطبانِ حقوق‌دارِ هم‌نام برای هر نامِ جمله، واژه‌به‌واژه: «زهره کاوه» در «زهره کاوه (پرسنل کارمند اداری)».
  const byName = {};
  if (people.length) {
    const all = db.prepare('SELECT id,name FROM contacts').all();
    for (const person of people) {
      const words = canonicalCounterpartyName(person.name).split(/\s+/).filter((word) => word.length > 1);
      if (!words.length) continue;
      const matches = all.filter((contact) => { const have = canonicalCounterpartyName(contact.name).split(/\s+/); return words.every((word) => have.includes(word)); })
        .filter((contact) => hasPayroll(contact.id));
      for (const contact of matches) contacts[contact.id] = true;
      if (matches.length) byName[person.id] = matches.map(({ id, name }) => ({ id, name }));
    }
  }
  return {
    insurance: named(/ت[اأ]مین\s*اجتماعی|بیمه/),
    tax: named(/مالیات/, (name) => /حقوق|دستمزد|تکلیفی/.test(name)),
    contacts, byName,
  };
}
