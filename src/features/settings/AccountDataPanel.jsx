import { useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { toPersianDigits } from '../../lib/format.js';
import { DATA_PROCESSORS } from '../../../shared/dataProcessors.js';
import { askConfirm } from '../../components/AppDialog.jsx';

// تنظیمات › حریم خصوصی: مدت نگهداری، سرویس‌های بیرونی، خروجی «دادهٔ من» و درخواست حذف حساب.
// مدت‌ها از سرور می‌آیند (server/accountData.js) و فهرست سرویس‌ها از shared/dataProcessors.js،
// تا متن این صفحه هرگز از رفتار واقعی برنامه جدا نشود.

const duration = (item) => (item.days === null ? '—' : item.days === 0 ? 'نگهداری نمی‌شود' : `${toPersianDigits(item.days)} روز`);
const cell = 'px-3 py-2 align-top';
const head = 'px-3 py-2 text-right text-xs font-bold text-muted';

export function AccountDataPanel({ notify }) {
  const [retention, setRetention] = useState([]);
  const [deletion, setDeletion] = useState({ item: null, blocker: null });
  const [busy, setBusy] = useState('');

  useEffect(() => {
    let cancelled = false;
    api.retentionPolicy().then((result) => { if (!cancelled) setRetention(result.items || []); }).catch(() => {});
    api.deletionRequest().then((result) => { if (!cancelled) setDeletion(result); }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const download = async () => {
    setBusy('download');
    try {
      const data = await api.myData();
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'hesab-yar-my-data.json';
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) { notify(error.message); }
    finally { setBusy(''); }
  };

  const requestDeletion = async () => {
    if (!await askConfirm('درخواست حذف حساب برای مدیر سامانه فرستاده شود؟ پس از انجام، دیگر نمی‌توانی وارد شوی. سندهای مالی دفتر پاک نمی‌شوند.', { confirmLabel: 'فرستادن درخواست', danger: true })) return;
    setBusy('delete');
    try { const result = await api.requestAccountDeletion(); setDeletion({ item: result.item, blocker: null }); notify('درخواست حذف حساب ثبت شد.'); }
    catch (error) { notify(error.message); }
    finally { setBusy(''); }
  };

  const cancelDeletion = async () => {
    setBusy('delete');
    try { await api.cancelAccountDeletion(); setDeletion({ item: null, blocker: null }); notify('درخواست حذف حساب لغو شد.'); }
    catch (error) { notify(error.message); }
    finally { setBusy(''); }
  };

  return <section aria-labelledby="account-data-title" className="mx-auto mt-5 w-full max-w-[760px] px-4">
    <h2 id="account-data-title" className="font-extrabold">مدت نگهداری داده</h2>
    {retention.length ? <div className="mt-2 overflow-x-auto border-y border-line"><table className="w-full text-[13px]">
      <thead><tr className="border-b border-line"><th className={head}>داده</th><th className={head}>مدت</th><th className={head}>روش</th></tr></thead>
      <tbody>{retention.map((item) => <tr key={item.id} className="border-b border-line last:border-0">
        <td className={cell}>{item.label}</td>
        <td className={`${cell} numbers whitespace-nowrap`}>{duration(item)}</td>
        <td className={`${cell} text-muted`}>{item.enforced}</td>
      </tr>)}</tbody>
    </table></div> : null}

    <h2 className="mt-8 font-extrabold">سرویس‌های بیرونی</h2>
    <div className="mt-2 overflow-x-auto border-y border-line"><table className="w-full min-w-[560px] text-[13px]">
      <thead><tr className="border-b border-line"><th className={head}>سرویس</th><th className={head}>برای چه</th><th className={head}>چه داده‌ای</th><th className={head}>آموزش مدل</th></tr></thead>
      <tbody>{DATA_PROCESSORS.map((item) => <tr key={item.id} className="border-b border-line last:border-0">
        <td className={`${cell} whitespace-nowrap font-bold`} dir="ltr">{item.name}</td>
        <td className={cell}>{item.purpose}</td>
        <td className={`${cell} text-muted`}>{item.data}</td>
        <td className={`${cell} text-muted`}>{item.training}</td>
      </tr>)}</tbody>
    </table></div>
    <p className="mt-2 text-xs leading-6 text-muted">برنامه هیچ ردیاب، آنالیتیکس یا کوکی تبلیغاتی ندارد. قلم و همهٔ فایل‌ها از سرور خود برنامه می‌آیند. <a href="/third-party-licenses.txt" target="_blank" rel="noreferrer" className="underline">مجوز نرم‌افزارهای متن‌باز</a></p>

    <h2 className="mt-8 font-extrabold">دادهٔ حساب من</h2>
    <p className="mt-1 text-[13px] leading-6 text-muted">حساب، عضویت‌ها، نشست‌ها، سابقهٔ ورود و گزارش‌های خودت در یک فایل. دادهٔ مالی دفتر در «پشتیبان» است.</p>
    <button disabled={busy === 'download'} onClick={download} className="tap mt-3 rounded-md border border-line px-4 text-[13px] font-bold disabled:opacity-40 hover:bg-paper">{busy === 'download' ? 'در حال آماده‌سازی…' : 'دانلود دادهٔ من'}</button>

    <h2 className="mt-8 font-extrabold">حذف حساب</h2>
    {deletion.item
      ? <><p className="mt-1 text-[13px] leading-6 text-muted">درخواست حذف حساب ثبت شده و منتظر مدیر سامانه است.</p>
        <button disabled={busy === 'delete'} onClick={cancelDeletion} className="tap mt-3 rounded-md border border-line px-4 text-[13px] font-bold disabled:opacity-40 hover:bg-paper">لغو درخواست</button></>
      : deletion.blocker
        ? <p className="mt-1 text-[13px] leading-6 text-muted">{deletion.blocker.message}</p>
        : <><p className="mt-1 text-[13px] leading-6 text-muted">با حذف حساب، ورود، عضویت در دفترها و گزارش‌هایت پاک می‌شود. سندهای مالی که ثبت کرده‌ای در دفتر می‌مانند، بی‌نام تو.</p>
          <button disabled={busy === 'delete'} onClick={requestDeletion} className="tap mt-3 rounded-md border border-expense px-4 text-[13px] font-bold text-expense disabled:opacity-40">درخواست حذف حساب</button></>}
  </section>;
}

/** صندوق درخواست‌های حذف حساب، برای مدیر سامانه (کنار رویدادهای امنیتی). */
export function DeletionRequestsPanel({ notify }) {
  const [items, setItems] = useState(null);
  const [busy, setBusy] = useState('');
  useEffect(() => {
    let cancelled = false;
    api.deletionRequests().then((result) => { if (!cancelled) setItems(result.items || []); }).catch(() => { if (!cancelled) setItems([]); });
    return () => { cancelled = true; };
  }, []);
  const decide = async (item, action) => {
    if (action === 'complete' && !await askConfirm(`حساب «${item.username}» برای همیشه حذف شود؟ این کار برگشت ندارد.`, { confirmLabel: 'حذف حساب', danger: true })) return;
    setBusy(item.id);
    try { await api.decideDeletionRequest(item.id, action); setItems((current) => current.filter((entry) => entry.id !== item.id)); notify(action === 'complete' ? 'حساب حذف شد.' : 'درخواست رد شد.'); }
    catch (error) { notify(error.message); }
    finally { setBusy(''); }
  };
  if (!items?.length) return null;
  return <section className="mx-auto mt-8 w-full max-w-[960px] px-4">
    <h2 className="text-lg font-extrabold">درخواست‌های حذف حساب</h2>
    <div className="mt-2 overflow-x-auto border-y border-line"><table className="w-full min-w-[560px] text-[13px]">
      <thead><tr className="border-b border-line"><th className={head}>کاربر</th><th className={head}>دلیل</th><th className={head}>تاریخ</th><th className={head}><span className="sr-only">عملیات</span></th></tr></thead>
      <tbody>{items.map((item) => <tr key={item.id} className="border-b border-line last:border-0">
        <td className={cell}>{item.username}</td>
        <td className={`${cell} text-muted`}>{item.reason || '—'}</td>
        <td className={`${cell} numbers whitespace-nowrap`}>{new Intl.DateTimeFormat('fa-IR', { dateStyle: 'short' }).format(new Date(item.createdAt))}</td>
        <td className={`${cell} whitespace-nowrap`}>
          <button disabled={busy === item.id} onClick={() => decide(item, 'complete')} className="tap rounded-md border border-expense px-3 text-xs font-bold text-expense disabled:opacity-40">حذف حساب</button>
          <button disabled={busy === item.id} onClick={() => decide(item, 'reject')} className="tap mr-2 rounded-md border border-line px-3 text-xs font-bold disabled:opacity-40">رد</button>
        </td>
      </tr>)}</tbody>
    </table></div>
  </section>;
}
