/**
 * تیک حسابرسی — نشان امضایی حساب‌یار (docs/projects/design/principles.md).
 *
 * حسابدار کنار هر رقم بررسی‌شده با مداد تیک می‌زند. این همان تیک است: یک خط دستیِ کوتاه و
 * بلند، نه علامت چک‌باکس. خالی یعنی «هنوز بررسی نشده»؛ با `done` خط کشیده می‌شود.
 * تنها حرکتِ آگاهانهٔ صف حسابدار همین کشیده شدن است (۱۸۰ms، با «کاهش حرکت» بی‌حرکت).
 */
export function AuditTickMark({ size = 18, done = false }) {
  return <svg className={`audit-tick-mark${done ? ' is-done' : ''}`} width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <path d="M4.2 10.9c1.3.9 2.4 2.2 3.3 3.8 1.8-4 4.4-7.2 8.3-9.9" pathLength="1" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}

export function AuditTick({ label, done = false, disabled = false, onClick }) {
  return <button type="button" className="audit-tick" aria-label={label} title={label} disabled={disabled} data-done={done || undefined} onClick={onClick}>
    <AuditTickMark done={done} />
  </button>;
}
