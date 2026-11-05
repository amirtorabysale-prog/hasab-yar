import { db } from './core.js';
import { linkedLedgerAccount } from '../accounting/ledgerAccounts.js';
import { normalizePersian } from '../../shared/normalize.js';

/**
 * وام‌های بازِ دفتر — بدهی‌ای که نامش وام یا تسهیلات است (یا حسابِ «اصل وام پرداختنی» حساب‌یار) و
 * ماندهٔ بستانکار دارد. فهرست برای پرسشِ «قسطِ کدام وام؟» است؛ هیچ‌کدام خودکار انتخاب نمی‌شود.
 */
export function openLoanAccounts() {
  return db.prepare(`SELECT la.id, la.name, la.source_kind AS sourceKind, COALESCE(SUM(jl.credit),0)-COALESCE(SUM(jl.debit),0) AS balance
    FROM ledger_accounts la LEFT JOIN journal_lines jl ON jl.account_id=la.id
    WHERE la.type='liability' AND la.active=1 GROUP BY la.id`).all()
    .filter((account) => account.balance > 0)
    .filter((account) => { const name = normalizePersian(account.name); return account.sourceKind === 'loan-payable' || (/وام|تسهیلات/.test(name) && !/سود|بهره|کارمزد/.test(name)); })
    .map(({ id, name, balance }) => ({ id, name, balance }));
}

/**
 * حسابِ هزینهٔ سودِ وام: همان حسابِ هزینهٔ مالیِ خودِ دفتر اگر دقیقاً یکی هست (پارسیان معمولاً دارد)،
 * وگرنه حسابِ «هزینهٔ سود و کارمزد تسهیلات» حساب‌یار.
 */
export function interestExpenseAccount() {
  const named = db.prepare("SELECT id, name FROM ledger_accounts WHERE type='expense' AND active=1").all()
    .filter((account) => /بهره|سود\s*(?:و\s*کارمزد\s*)?(?:تسهیلات|وام)|کارمزد\s*(?:تسهیلات|وام)|هزینه\s*(?:ها(?:ی)?\s*)?مالی/.test(normalizePersian(account.name)));
  return named.length === 1 ? named[0].id : linkedLedgerAccount(db, 'system', 'interest-expense', 'هزینهٔ سود و کارمزد تسهیلات', 'expense');
}
