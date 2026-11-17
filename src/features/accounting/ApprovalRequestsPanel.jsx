import { ChevronLeft } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { formatAmount, persianDate, toPersianDigits } from '../../lib/format.js';
import { askText } from '../../components/AppDialog.jsx';
import { AuditTick } from '../../components/AuditTick.jsx';

const KIND_LABEL = { cash: 'صندوق یا بانک منفی', stock: 'کالا بیش از موجودی', export: 'اصلاح سند صادرشده' };
const STATUS_LABEL = { pending: 'منتظر تأیید', approved: 'تأییدشده، آمادهٔ اجرا', rejected: 'رد شد', executed: 'اجرا شد', cancelled: 'لغو شد' };
const STATUS_TONE = { pending: ' tone-warn', approved: ' tone-income' };

/**
 * صف تأیید دونفره.
 *
 * ثبت‌کننده‌ای که دفترش حسابدار یا مدیر دیگری دارد، منفی شدن صندوق، فروش بیش از
 * موجودی یا اصلاح سند رفته به پارسیان را خودش تأیید نمی‌کند؛ درخواستش این‌جا
 * می‌آید. نفر دوم با دلیل تأیید یا رد می‌کند و درخواستِ تأییدشده — با همان
 * جزئیاتی که فرستاده شد — یک بار اجرا می‌شود (هر دو نفر می‌توانند دکمهٔ اجرا را بزنند).
 *
 * همان الگوی فهرست کار کارتابل سند: یک سطر برای هر درخواست، تأیید با تیک حسابرسی، و
 * جزئیات، رد و لغو زیر همان سطر.
 */
export function ApprovalRequestsPanel({ canApprove, notify }) {
  const [items, setItems] = useState(null);
  const [busy, setBusy] = useState('');
  const [openId, setOpenId] = useState('');
  const load = useCallback(() => api.approvalRequests('open').then((result) => setItems(result.items || [])).catch(() => setItems([])), []);
  useEffect(() => { load(); }, [load]);

  const act = async (item, action) => {
    let reason = '';
    if (action === 'approve') {
      // تأیید بی‌دلیل پذیرفته نمی‌شود؛ دکمهٔ پنجره تا سه نویسه خاموش می‌ماند، نه این‌که بی‌صدا هیچ نشود.
      reason = await askText('دلیل تأیید (با سند می‌ماند):', '', { minLength: 3, multiline: true, confirmLabel: 'تأیید درخواست' });
      if (!reason) return;
    } else if (action === 'reject') {
      reason = await askText('دلیل رد درخواست:', '', { minLength: 0, multiline: true, confirmLabel: 'رد درخواست' });
      if (reason == null) return;
    }
    setBusy(item.id);
    try {
      if (action === 'approve' || action === 'reject') {
        await api.decideApprovalRequest(item.id, { decision: action, reason });
        notify(action === 'approve' ? 'درخواست تأیید شد؛ با «اجرا» ثبت می‌شود.' : 'درخواست رد شد.');
      } else if (action === 'execute') {
        await api.executeApprovalRequest(item);
        notify('درخواست تأییدشده اجرا و ثبت شد.');
      } else {
        await api.cancelApprovalRequest(item.id);
        notify('درخواست لغو شد.');
      }
      setOpenId((current) => (current === item.id ? '' : current));
      await load();
    } catch (error) { notify(error.message); }
    setBusy('');
  };

  if (!items?.length) return null;
  return <section className="mt-5">
    <h2 className="text-[13px] font-semibold">درخواست‌های تأیید <span className="numbers font-normal text-muted">{toPersianDigits(items.length)}</span></h2>
    <div className="mt-2 overflow-hidden rounded-lg border border-line bg-surface">
      <table className="queue-table w-full table-fixed text-right text-[13px]">
        <caption className="sr-only">درخواست‌های تأیید باز</caption>
        <thead><tr>
          <th className="w-[10.5rem] px-3">نوع</th>
          <th className="hidden px-3 md:table-cell">شرح</th>
          <th className="hidden w-[11rem] px-3 sm:table-cell">وضعیت</th>
          <th className="hidden w-[6.5rem] px-3 sm:table-cell">تاریخ</th>
          <th className="w-[4.5rem] px-2"><span className="sr-only">اقدام</span></th>
        </tr></thead>
        <tbody>{items.map((item) => {
          const open = openId === item.id;
          const detailId = `approval-detail-${item.id}`;
          const kind = KIND_LABEL[item.kind] || item.kind;
          return [
            <tr key={item.id} className={`queue-row${open ? ' is-open' : ''}`}
              onClick={(event) => { if (!event.target.closest('button, a, input, textarea, select, label')) setOpenId(open ? '' : item.id); }}>
              <td>
                <button type="button" aria-expanded={open} aria-controls={detailId} onClick={() => setOpenId(open ? '' : item.id)} className="queue-open">
                  <ChevronLeft size={14} aria-hidden="true" className="queue-chevron" />
                  <span className="truncate">{kind}</span>
                </button>
              </td>
              <td className="queue-reason hidden md:table-cell"><span className="block truncate" title={item.message || ''}>{item.message || '—'}</span></td>
              <td className="hidden whitespace-nowrap sm:table-cell"><span className={`queue-stage${STATUS_TONE[item.status] || ''}`}>{STATUS_LABEL[item.status] || item.status}</span></td>
              <td className="numbers hidden whitespace-nowrap text-muted sm:table-cell">{persianDate(item.createdAt)}</td>
              <td className="queue-action">
                {item.status === 'pending' && canApprove && <AuditTick label={`تأیید درخواست: ${kind}`} disabled={busy === item.id} onClick={() => act(item, 'approve')} />}
                {item.status === 'approved' && <button type="button" disabled={busy === item.id} onClick={() => act(item, 'execute')} className="worklist-send">اجرا</button>}
              </td>
            </tr>,
            open && <tr key={`${item.id}-detail`} id={detailId} className="queue-detail"><td colSpan={5}>
              <div className="py-2 text-[13px] leading-6">
                <p className="sm:hidden"><span className="text-muted">وضعیت:</span> {STATUS_LABEL[item.status] || item.status}، {persianDate(item.createdAt)}</p>
                {item.message && <p>{item.message}</p>}
                {item.items?.length > 0 && <ul className="text-muted">
                  {item.items.map((row) => <li key={row.accountId}>{row.name}{row.kind !== 'export' && Number.isFinite(row.after) && row.after !== 0 ? <>، پس از ثبت <span className="numbers">{row.after < 0 ? '−' : ''}{formatAmount(Math.abs(row.after))}</span></> : null}</li>)}
                </ul>}
                {item.note && <p><span className="text-muted">توضیح ثبت‌کننده:</span> {item.note}</p>}
                {item.decisionReason && <p><span className="text-muted">دلیل تأیید:</span> {item.decisionReason}</p>}
                <div className="mt-2 flex flex-wrap gap-2">
                  {item.status === 'pending' && canApprove && <button type="button" disabled={busy === item.id} onClick={() => act(item, 'reject')} className="tap rounded-lg border border-line bg-surface px-3 text-[13px] font-semibold hover:text-ink disabled:opacity-45">رد درخواست</button>}
                  <button type="button" disabled={busy === item.id} onClick={() => act(item, 'cancel')} className="tap rounded-lg border border-line bg-surface px-3 text-[13px] font-semibold hover:text-ink disabled:opacity-45">لغو درخواست</button>
                </div>
              </div>
            </td></tr>,
          ];
        })}</tbody>
      </table>
    </div>
  </section>;
}
