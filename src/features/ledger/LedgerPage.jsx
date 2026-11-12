import { ArrowLeft } from 'lucide-react';
import { AccountCardsPanel } from '../counterparty/AccountCardsPanel.jsx';
import { TimingContractsPanel } from './TimingContractsPanel.jsx';
import { profileDefinition } from '../../../shared/product.js';
import { LEDGER_AREAS, ledgerAreaTabs, ledgerLocation } from '../../app/menu.js';
import { TransactionsPanel } from './TransactionsPanel.jsx';
import { ObligationsPanel } from './ObligationsPanel.jsx';
import ChequesPanel from './ChequesPanel.jsx';
import { GuaranteeCheques } from './GuaranteeCheques.jsx';
import { InvoicesPanel } from './InvoicesPanel.jsx';
import { ReconciliationPanel } from './ReconciliationPanel.jsx';
import { RecurringPanel } from './RecurringPanel.jsx';
import { InventoryPanel, ProductionSection } from './InventoryPanel.jsx';
import { CashClosePanel, ReceiptsPanel } from './ToolsPanel.jsx';

/**
 * نوار زبانه‌های یک بخش دفتر مالی («خزانه و بانک»، «اشخاص»، «خرید، فروش و انبار»).
 *
 * جدا از صفحه است چون «پیامک بانکی» و «تنخواه‌گردان» صفحهٔ خودشان را دارند ولی جزو
 * خزانه‌اند: همین نوار بالای آن‌ها هم می‌آید و زبانه‌ای که از آن باز شده‌اند پررنگ می‌ماند،
 * تا کاربر بداند کجاست و با یک کلیک برگردد.
 */
export function LedgerAreaTabs({ area, active = '', profileType = 'business', onSelect, standalone = false }) {
  const tabs = ledgerAreaTabs(area, { ledgerTabs: profileDefinition(profileType).ledgerTabs, profileType });
  const nav = <nav aria-label={`بخش‌های ${LEDGER_AREAS[area].label}`} className="section-navigation">
    {tabs.map(([id, label]) => <button key={id} type="button" aria-current={active === id ? 'page' : undefined} onClick={() => onSelect(id)}>{label}</button>)}
  </nav>;
  return standalone ? <div className="mx-auto w-full max-w-[980px] px-4 pt-5">{nav}</div> : nav;
}

/** پیوند به صفحه‌ای که از دل یک زبانه باز می‌شود. */
function SubPageLink({ title, hint, onClick }) {
  return <button type="button" onClick={onClick} className="tap mt-4 flex w-full items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-right hover:bg-paper">
    <span className="min-w-0"><b className="block text-[13px] font-extrabold">{title}</b><span className="mt-0.5 block text-xs leading-5 text-muted">{hint}</span></span>
    <ArrowLeft size={18} className="shrink-0 text-muted" aria-hidden="true" />
  </button>;
}

/**
 * دفتر مالی، در سه بخش. بخش و زبانه از نشانی می‌آیند (`section`)، پس پیوند، «بازگشت» مرورگر
 * و انتخاب از منو همه یک راه دارند و صفحه حالت جدا نگه نمی‌دارد.
 */
export function LedgerPage({ profileType = 'business', categories, accounts = [], contacts: initialContacts, notify, refresh, section = '', onTabChange, navigate = null, canManageAccounts = false, canEditContacts = false, canSee = () => false }) {
  const here = ledgerLocation(section);
  const area = LEDGER_AREAS[here.area];
  const tabs = ledgerAreaTabs(here.area, { ledgerTabs: profileDefinition(profileType).ledgerTabs, profileType });
  // زبانه‌ای که این نوع پرونده ندارد، به اولین زبانهٔ همان بخش برمی‌گردد.
  const tab = tabs.some(([id]) => id === here.tab) ? here.tab : tabs[0]?.[0];
  const business = profileType === 'business';
  return <main className="mx-auto w-full max-w-[980px] px-4 py-5">
    <div><h1 className="text-xl font-extrabold">{area.label}</h1><p className="mt-1 text-[13px] text-muted">{area.description}</p></div>
    <LedgerAreaTabs area={here.area} active={tab} profileType={profileType} onSelect={(id) => onTabChange?.(id)} />
    {tab === 'transactions' && <>
      {/* رسید یک ثبت می‌سازد، پس کنار ثبت‌هاست؛ بسته تا فهرست ثبت‌ها پایین نرود. */}
      <details className="mt-5 rounded-xl border border-line bg-surface"><summary className="tap flex cursor-pointer items-center px-4 text-[13px] font-extrabold">ورود هوشمند رسید و صندوق رسیدها</summary><div className="px-4 pb-4"><ReceiptsPanel accounts={accounts} categories={categories} notify={notify} refresh={refresh} /></div></details>
      <TransactionsPanel categories={categories} accounts={accounts} contacts={initialContacts} notify={notify} refresh={refresh} />
    </>}
    {tab === 'cards-banks' && <>
      <AccountCardsPanel sections={['banks', 'cash']} accounts={accounts} contacts={initialContacts} notify={notify} refresh={refresh} initialSection={here.card} pettyAvailable={business} onNewPetty={navigate ? () => navigate('petty-cash', 'new') : null} canManage={canManageAccounts} />
      {business && <CashClosePanel notify={notify} />}
      {business && navigate && canSee('petty-cash') && <SubPageLink title="مدیریت تنخواه‌ها" hint="شارژ، تغییر سقف، بستن و خرج‌های هر تنخواه" onClick={() => navigate('petty-cash')} />}
    </>}
    {tab === 'cards-people' && <AccountCardsPanel sections={['people']} accounts={accounts} contacts={initialContacts} notify={notify} refresh={refresh} initialSection="people" canManage={canManageAccounts} canEditContacts={canEditContacts} />}
    {tab === 'obligations' && <ObligationsPanel contacts={initialContacts} notify={notify} refresh={refresh} onDefineContact={() => onTabChange?.('cards-people')} />}
    {tab === 'cheques' && <section className="mt-5"><ChequesPanel contacts={initialContacts} notify={notify} refresh={refresh} /><GuaranteeCheques /></section>}
    {tab === 'timing' && <TimingContractsPanel notify={notify} />}
    {tab === 'invoices' && <InvoicesPanel contacts={initialContacts} accounts={accounts} categories={categories} notify={notify} refresh={refresh} />}
    {tab === 'reconciliation' && <>
      {navigate && canSee('bank-sms') && <SubPageLink title="پیامک‌های بانکی" hint="هر پیامک برداشت یا واریز با ثبت دفتر تطبیق می‌خورد" onClick={() => navigate('bank-sms')} />}
      <ReconciliationPanel accounts={accounts} categories={categories} notify={notify} refresh={refresh} />
    </>}
    {tab === 'recurring' && <RecurringPanel categories={categories} notify={notify} />}
    {tab === 'inventory' && <InventoryPanel notify={notify} />}
    {tab === 'production' && <ProductionSection notify={notify} />}
  </main>;
}
