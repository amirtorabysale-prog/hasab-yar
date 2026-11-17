import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { ApprovalRequestsPanel } from './ApprovalRequestsPanel.jsx';
import { JournalWorklistPanel } from './AccountingPage.jsx';

/**
 * کارتابل اسناد: سندهای پیش‌نویس، منتظر تأیید و برگشتی، و درخواست‌های تأیید.
 *
 * تا آبان ۱۴۰۵ زبانهٔ «حسابداری و اسناد» بود و حالا زبانهٔ «صف حسابدار» است؛ هر دو صفِ
 * کارِ منتظرِ همان حسابدارند. نشانی (`#/accounting/worklist`) و مجوز (حسابداری) همان است.
 */
// سقف سرور ۲۰۰ است؛ پیش‌فرضش ۵۰ بود و دفتر پرپیش‌نویس (بکاپ پارسیان) بی‌صدا بریده می‌شد.
const WORKLIST_LIMIT = 200;

export function WorklistPage({ access, notify, tabs = null }) {
  const role = access.workspace?.role || 'viewer';
  const [worklist, setWorklist] = useState(null);
  const load = useCallback(async () => {
    try { setWorklist(await api.journalWorklist(WORKLIST_LIMIT)); } catch (error) { notify(error.message); }
  }, [notify]);
  useEffect(() => { load(); }, [load, access.workspace?.id]);
  return <main className="mx-auto w-full max-w-[1240px] px-4 py-5">
    <div className="page-header"><h1>کارتابل اسناد</h1></div>
    {tabs}
    <ApprovalRequestsPanel canApprove={['owner', 'manager', 'accountant'].includes(role)} notify={notify} />
    {worklist && <JournalWorklistPanel worklist={worklist} canApprove={['owner', 'manager'].includes(role)} notify={notify} refresh={load} />}
  </main>;
}

export default WorklistPage;
