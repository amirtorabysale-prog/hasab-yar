import { useState } from 'react';
import { BANKS, bankById, detectBank } from '../../../shared/banks.js';
import { api } from '../../lib/api.js';
import { digitsOnly } from '../../components/common.jsx';
import { unitLabel } from '../../lib/format.js';

const ACCOUNT_KINDS = [['cash', 'صندوق'], ['bank', 'بانک'], ['wallet', 'کیف پول'], ['other', 'سایر']];

/**
 * تنها فرم تعریف و ویرایش بانک و صندوق.
 *
 * پیش‌تر دو فرم بود: «تعریف بانک» در کارت حساب (فقط ساختن) و «حساب تازه» در تنظیمات
 * (ساختن و ویرایش، با اجازهٔ اضافه‌برداشت). دو فهرست با یک داده، و ویرایش فقط از
 * جایی ممکن بود که کسی وسط کار سراغش نمی‌رفت. حالا همین یک فرم در کارت حساب است.
 *
 * چرا بانک فیلد جداست و در نام حساب حل نمی‌شود: کاربر می‌گوید «از ملت دادم» ولی
 * حسابش را «جاری شرکت» اسم گذاشته. بدون هویت مشترک، گفتار به حساب نمی‌رسد و هر
 * ثبت بانکی در صندوق می‌نشیند.
 */
export function AccountEditor({ account = null, kind = 'bank', onSaved, onCancel, notify }) {
  const editing = Boolean(account?.id);
  const [draft, setDraft] = useState(() => (account
    ? { ...account, bankId: account.bankId || '', openingBalance: String(account.openingBalance ?? 0) }
    : { name: '', kind, bankId: '', openingBalance: '', allowNegative: false, active: true }));
  const [busy, setBusy] = useState(false);
  const isBank = draft.kind === 'bank';
  const guessed = isBank && !draft.bankId ? detectBank(draft.name)?.bankId : null;
  const bankId = draft.bankId || guessed || '';
  const suggested = isBank && bankId ? `جاری ${bankById(bankId)?.name.replace(/^بانک\s*/, '')}` : '';

  const save = async (event) => {
    event.preventDefault();
    // حساب بانکی بی‌هویت همانی است که گفتار هیچ‌وقت پیدایش نمی‌کند.
    if (isBank && !bankId) { notify('بانک را از فهرست انتخاب کن.'); return; }
    setBusy(true);
    try {
      const result = await api.saveAccount({
        ...draft, name: (draft.name || suggested || 'صندوق').trim(), bankId: isBank ? bankId : '',
        allowNegative: Boolean(draft.allowNegative), openingBalance: Number(digitsOnly(String(draft.openingBalance)) || 0),
      });
      notify(editing ? 'حساب ذخیره شد.' : isBank ? 'بانک تعریف شد.' : 'صندوق تعریف شد.');
      await onSaved(result.item || result);
    } catch (error) { notify(error.message); }
    setBusy(false);
  };

  return (
    <form onSubmit={save} className="mt-4 space-y-2 rounded-2xl border border-line bg-surface p-4">
      <p className="text-[13px] font-extrabold">{editing ? `ویرایش ${account.name}` : isBank ? 'تعریف بانک' : 'تعریف صندوق'}</p>
      <div className="grid grid-cols-2 gap-2">
        <select value={draft.kind} onChange={(event) => setDraft({ ...draft, kind: event.target.value })} aria-label="نوع حساب" className="tap rounded-lg border border-line bg-paper px-2 text-[13px]">
          {ACCOUNT_KINDS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
        {isBank && <select value={draft.bankId} onChange={(event) => setDraft({ ...draft, bankId: event.target.value })} aria-label="بانک" className="tap rounded-lg border border-line bg-paper px-2 text-[13px]">
          <option value="">{guessed ? `از روی نام: ${bankById(guessed).name}` : '— بانک را انتخاب کن —'}</option>
          {BANKS.map((bank) => <option key={bank.id} value={bank.id}>{bank.name}</option>)}
        </select>}
      </div>
      <input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} aria-label="نام حساب"
        placeholder={suggested || (isBank ? 'نام حساب، مثلاً جاری ملت شرکت' : 'نام صندوق، مثلاً صندوق فروشگاه')}
        className="tap w-full rounded-lg border border-line bg-paper px-3 text-[13px]" />
      <label className="block text-xs text-muted">موجودی ابتدای دوره ({unitLabel()})
        <input inputMode="numeric" value={draft.openingBalance} onChange={(event) => setDraft({ ...draft, openingBalance: digitsOnly(event.target.value) })}
          placeholder="۰" className="numbers tap mt-1 w-full rounded-lg border border-line bg-paper px-3 text-left text-[13px]" />
      </label>
      {/* صندوق و بانک منفی نمی‌شوند مگر با تأیید حسابدار؛ این کلید فقط برای حسابی است که واقعاً اضافه‌برداشت دارد. */}
      <label className="flex items-start gap-2 rounded-lg border border-line bg-paper px-3 py-2 text-[12px] leading-6">
        <input type="checkbox" checked={Boolean(draft.allowNegative)} onChange={(event) => setDraft({ ...draft, allowNegative: event.target.checked })} className="mt-1" />
        <span><b>اجازهٔ منفی شدن (اضافه‌برداشت)</b><span className="block text-muted">خاموش: اگر ثبتی این حساب را منفی کند، فقط با تأیید حسابدار و دلیل انجام می‌شود. فقط برای بانکی که قرارداد اضافه‌برداشت دارد روشن کن.</span></span>
      </label>
      <div className="flex gap-2">
        <button disabled={busy} className="tap flex-1 rounded-lg bg-ink px-3 text-[13px] font-bold text-on-fill disabled:opacity-60 hover:bg-ink/90">{busy ? 'در حال ذخیره…' : 'ذخیره'}</button>
        <button type="button" onClick={onCancel} className="tap rounded-lg border border-line px-3 text-[13px] font-bold hover:bg-paper hover:text-ink">انصراف</button>
      </div>
    </form>
  );
}

export default AccountEditor;
