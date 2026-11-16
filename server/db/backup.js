import { ensureTaxRefundSchema } from '../reviewTaxRefund.js';
import { ensureInsuranceSettlementSchema } from '../reviewInsurance.js';
import { ensureUnidentifiedSchema } from '../unidentifiedReceipts.js';
import { ensureChequeSchema } from './cheques.js';
import { appendRestoredAudit, writeAudit } from '../auditLog.js';
import { OPTIONAL_BACKUP_TABLES, PRESERVED_WHEN_ABSENT_TABLES } from '../backup.js';
import { ensureAccountingSchema } from '../accounting.js';
import { ensurePayrollSchema } from '../payroll.js';
import { ensureDepreciationSchema } from '../depreciationLedger.js';
import { activeWorkspaceDatabase, currentTimeZone, currentWorkspace, db, invalidInput } from './core.js';
import { acknowledgeWholesaleRestore } from '../balanceGuard.js';
import { ensureTaxSchema } from '../tax.js';
import { insertTransactions } from './transactions.js';
import { migrateAccountingLedger } from '../accounting.js';
import { migrateInventory } from '../inventory.js';
import { ensureReviewAiSchema } from '../accountingReviewAi.js';
import { ensureUnderstandingSchema } from './understanding.js';
import { ensureAiLessonSchema } from './aiLessons.js';

export const FINANCIAL_BACKUP_TABLES = [
  'categories', 'accounts', 'petty_cash_funds', 'contacts', 'transactions', 'bank_statement_imports', 'bank_statement_lines', 'obligations', 'recurring_rules', 'invoices',
  'invoice_items', 'invoice_payments', 'daily_closings', 'receipts', 'products', 'stock_movements', 'learnings',
  'automation_rules', 'settings', 'voice_metrics', 'provider_usage', 'collaboration_requests', 'pilot_checkins', 'tax_rates',
  'tax_knowledge_sources', 'tax_assistant_questions',
  'tax_documents', 'tax_document_versions', 'tax_provisions', 'tax_document_relations', 'tax_document_mirrors',
  // کدینگ، تفصیلی و مرکز هزینه پیش از حساب‌ها و سطرهای سند که به آن‌ها ارجاع می‌دهند.
  'chart_accounts', 'analytic_accounts', 'cost_centers',
  'ledger_accounts', 'journal_entries', 'journal_lines', 'accounting_periods', 'financial_alert_feedback',
  'payroll_runs', 'payroll_lines', 'fixed_asset_settings', 'journal_templates',
  'accountant_intakes', 'financial_events', 'accounting_decisions', 'recognition_schedule_items', 'financial_event_audit', 'accounting_review_ai', 'accounting_review_tax_refunds', 'accounting_review_insurance', 'unidentified_receipt_resolutions', 'accounting_review_messages', 'accounting_review_context', 'cheques',
  'accounting_transfer_settings', 'accounting_transfer_mappings', 'accounting_transfer_batches', 'accounting_transfer_validations', 'audit_log',
  // پروندهٔ فهم رویداد: متن اصلی، نسخه‌ها و پاسخ‌ها — ردِ اینکه هر سند از کدام گفته آمد.
  'understanding_cases', 'understanding_versions',
  // درس‌هایی که پارسر از ثبت‌های AI گرفته: در حال یادگیری، یادگرفته، اختلاف‌های ساختاری.
  'ai_lessons',
];

const BACKUP_DELETE_ORDER = [
  'ai_lessons', 'understanding_versions', 'understanding_cases',
  'accounting_review_tax_refunds', 'accounting_review_insurance', 'unidentified_receipt_resolutions', 'accounting_review_messages', 'accounting_review_context', 'cheques', 'accountant_intakes', 'accounting_review_ai', 'financial_event_audit', 'recognition_schedule_items', 'accounting_decisions', 'financial_events',
  'accounting_transfer_validations', 'accounting_transfer_batches', 'accounting_transfer_mappings', 'accounting_transfer_settings',
  'payroll_lines', 'payroll_runs', 'fixed_asset_settings', 'journal_templates',
  'provider_usage', 'collaboration_requests', 'pilot_checkins', 'financial_alert_feedback', 'journal_lines', 'journal_entries', 'accounting_periods', 'ledger_accounts',
  'cost_centers', 'analytic_accounts', 'chart_accounts', 'bank_statement_lines', 'bank_statement_imports', 'invoice_payments',
  'stock_movements', 'invoice_items', 'obligations', 'transactions', 'receipts', 'daily_closings',
  'tax_document_mirrors', 'tax_document_relations', 'tax_provisions', 'tax_document_versions', 'tax_documents',
  'tax_assistant_questions', 'tax_knowledge_sources', 'automation_rules', 'recurring_rules', 'invoices', 'products', 'contacts', 'learnings', 'voice_metrics', 'tax_rates',
  'petty_cash_funds', 'accounts', 'categories', 'settings',
];

/**
 * جدول‌هایی که کنار قابلیت‌ها و ورود بکاپ پارسیان به دفتر اضافه شده‌اند و هر کدام
 * را ماژول خودش با تأخیر می‌سازد.
 *
 * تا ۱۱ آبان ۱۴۰۵ در پشتیبان نبودند: بازیابی، بایگانی فاکتور و مؤدیان پارسیان،
 * تاریخچهٔ چک، پرسنل، تولید، بستن سال و فهرست ضدتکرار ورود و خروجی پارسیان را گم
 * می‌کرد — یا بدتر، آن‌ها را نگه می‌داشت در حالی که سندهایی که به آن‌ها اشاره
 * می‌کردند پاک شده بودند. ساختار هر جدول هم در پشتیبان می‌رود تا بازیابی بی‌آنکه
 * بداند کدام ماژول آن را می‌سازد، بسازدش.
 *
 * `approval_requests` عمداً بیرون است: درخواست HTTP معلق را نگه می‌دارد و
 * برگرداندنش یعنی اجرای دوبارهٔ کاری که دیگر معنا ندارد. کش‌ها و نشست‌ها هم بیرون‌اند.
 */
export const EXTENDED_BACKUP_TABLES = [
  'employees', 'cheque_events', 'production_runs', 'inventory_close_entries',
  'fiscal_year_closings', 'year_close_entries', 'year_close_lines', 'year_close_scanned',
  'history_lessons', 'accounting_transfer_entries', 'overdraft_approvals', 'recognition_notices',
  'topic_promotions', 'chart_mapping_repairs', 'bank_sms_config', 'bank_sms_account_hints', 'bank_sms_messages',
  'parsian_import_log', 'parsian_imported_entries', 'parsian_money_units', 'parsian_contact_cards',
  'parsian_guarantee_cheques', 'parsian_invoice_archive', 'parsian_moadian_records', 'parsian_production_formulas',
  // نشان ترمیم‌های یک‌بارهٔ اشخاص. وضعیت خود داده است: پشتیبانِ پیش از ترمیم باید پس از
  // بازیابی دوباره ترمیم شود. تا ۲۵ آبان ۱۴۰۵ بیرون بود و نشان دفتر مقصد می‌ماند، پس
  // اشخاص پشتیبان قدیمی هرگز ترمیم نمی‌شدند. ترمیم ویرایش دستی را دست نمی‌زند.
  'contact_repairs',
];

/**
 * جدول‌هایی که **عمداً** در پشتیبان دفتر نیستند، هر کدام با دلیل. هر جدول تازه باید یا در
 * یکی از دو فهرست بالا بیاید یا این‌جا؛ `test/backup-table-coverage.test.js` جدول بی‌تصمیم
 * را رد می‌کند. (تمرین بازیابی ۲۵ آبان ۱۴۰۵ نشان داد `contact_repairs` بی‌تصمیم مانده بود.)
 */
export const BACKUP_EXCLUDED_TABLES = Object.freeze({
  // پایگاه کنترل: حساب‌ها، عضویت و نشست‌ها مال سامانه‌اند، نه مال یک دفتر.
  users: 'پایگاه کنترل', sessions: 'پایگاه کنترل', workspaces: 'پایگاه کنترل', workspace_members: 'پایگاه کنترل',
  workspace_plans: 'پایگاه کنترل', workspace_invitations: 'پایگاه کنترل', auth_attempts: 'پایگاه کنترل', security_events: 'پایگاه کنترل', server_errors: 'پایگاه کنترل',
  idempotency_keys: 'پایگاه کنترل', account_deletion_requests: 'پایگاه کنترل', legal_acceptances: 'پایگاه کنترل',
  problem_reports: 'پایگاه کنترل', site_sections: 'پایگاه کنترل',
  firm_client_cache: 'کش؛ از دفتر دوباره ساخته می‌شود',
  understanding_extractions: 'کش پاسخ AI؛ نبودنش فقط یک فراخوانی دوباره است',
  approval_requests: 'درخواست HTTP معلق؛ برگرداندنش یعنی اجرای دوبارهٔ کاری که دیگر معنا ندارد',
  shadow_runs: 'مقایسهٔ تشخیصی مسیر سایه؛ در دفتر اثری ندارد',
  // اندازه‌گیری پایلوت (زمان فعال و زمان‌سنج پارسیان) وضعیت دفتر نیست: بازیابی روی همان
  // دفتر نباید اندازه‌گیری روزهای پس از پشتیبان را پاک کند. بهایش: با از دست رفتن کامل
  // فایل دفتر، این اندازه‌گیری‌ها هم می‌روند (پرسش باز در docs/projects/readiness).
  pilot_activity: 'اندازه‌گیری پایلوت، نه وضعیت دفتر', pilot_baselines: 'اندازه‌گیری پایلوت، نه وضعیت دفتر',
});

const tableSchema = (database, table) => database.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name=?").get(table)?.sql || null;

/** فقط تعریف همان یک جدول؛ پشتیبان دست‌ساز نباید بتواند دستور دیگری اجرا کند. */
function createTableFromSchema(database, table, sql) {
  const text = String(sql || '').trim();
  const head = new RegExp(`^CREATE TABLE\\s+(?:IF NOT EXISTS\\s+)?["\`\\[]?${table}["\`\\]]?\\s*\\(`, 'i');
  if (!head.test(text) || text.includes(';')) throw invalidInput(`ساختار جدول ${table} در پشتیبان معتبر نیست.`);
  database.exec(text.replace(/^CREATE TABLE\s+(?:IF NOT EXISTS\s+)?/i, 'CREATE TABLE IF NOT EXISTS '));
}

function ensureStructureSchemas(database) {
  ensureAccountingSchema(database);
  ensurePayrollSchema(database);
  ensureDepreciationSchema(database);
}

export function financialBackupSnapshot(workspace = currentWorkspace()) {
  // جدول پیشنهادهای AI و بازخورد حسابدار جزئی از سابقهٔ همان دفتر است.
  ensureReviewAiSchema(db);
  ensureTaxRefundSchema(db);
  ensureInsuranceSettlementSchema(db);
  ensureUnidentifiedSchema(db);
  ensureChequeSchema(db);
  ensureUnderstandingSchema(db);
  ensureAiLessonSchema(db);
  ensureStructureSchemas(db);
  const tables = {};
  for (const table of FINANCIAL_BACKUP_TABLES) tables[table] = db.prepare(`SELECT * FROM ${table}`).all();
  const schemas = {};
  for (const table of EXTENDED_BACKUP_TABLES) {
    const sql = tableSchema(db, table);
    if (!sql) continue;
    schemas[table] = sql;
    tables[table] = db.prepare(`SELECT * FROM ${table}`).all();
  }
  return {
    format: 'hesab-yar-financial-data', version: 1, exportedAt: new Date().toISOString(),
    workspace: { id: workspace?.id || 'primary' }, tables, schemas,
  };
}

export function restoreFinancialSnapshot(snapshot) {
  if (!snapshot || snapshot.format !== 'hesab-yar-financial-data' || snapshot.version !== 1 || !snapshot.tables) throw invalidInput('ساختار پشتیبان معتبر نیست.');
  ensureReviewAiSchema(db);
  ensureTaxRefundSchema(db);
  ensureInsuranceSettlementSchema(db);
  ensureUnidentifiedSchema(db);
  ensureChequeSchema(db);
  ensureUnderstandingSchema(db);
  ensureAiLessonSchema(db);
  ensureStructureSchemas(db);
  db.exec('PRAGMA defer_foreign_keys = ON');
  db.exec('BEGIN IMMEDIATE');
  try {
    // پشتیبان قدیمی که ساختار دفتر را ندارد، همان ساختار فعلی را نگه می‌دارد.
    const kept = (table) => PRESERVED_WHEN_ABSENT_TABLES.has(table) && snapshot.tables[table] === undefined;
    // جدول‌های گسترده همیشه خالی می‌شوند، حتی اگر پشتیبانِ قدیمی آن‌ها را نداشته باشد:
    // نگه‌داشتنشان یعنی بایگانی و بستن سالی که به سندهای پاک‌شده اشاره می‌کند.
    for (const table of [...EXTENDED_BACKUP_TABLES].reverse()) if (tableSchema(db, table)) db.prepare(`DELETE FROM ${table}`).run();
    for (const table of BACKUP_DELETE_ORDER) if (!kept(table)) db.prepare(`DELETE FROM ${table}`).run();
    for (const table of FINANCIAL_BACKUP_TABLES) {
      if (kept(table)) continue;
      // جدولی که بعد از ساخت آن پشتیبان به محصول اضافه شده، خالی بازیابی می‌شود؛
      // پشتیبان قدیمی نباید به‌خاطر قابلیتی که آن روز وجود نداشته رد شود.
      const rows = snapshot.tables[table] ?? (OPTIONAL_BACKUP_TABLES.has(table) ? [] : undefined);
      if (!Array.isArray(rows)) throw invalidInput(`جدول ${table} در پشتیبان کامل نیست.`);
      const validColumns = new Set(db.prepare(`PRAGMA table_info(${table})`).all().map((item) => item.name));
      for (const row of rows) {
        if (table === 'audit_log') { appendRestoredAudit(db, row); continue; }
        const columns = Object.keys(row).filter((column) => validColumns.has(column));
        if (!columns.length) continue;
        const placeholders = columns.map(() => '?').join(',');
        const command = table === 'audit_log' ? 'INSERT OR IGNORE' : 'INSERT';
        db.prepare(`${command} INTO ${table} (${columns.join(',')}) VALUES (${placeholders})`).run(...columns.map((column) => row[column]));
      }
    }
    for (const table of EXTENDED_BACKUP_TABLES) {
      const rows = snapshot.tables[table];
      if (!Array.isArray(rows) || !rows.length) continue;
      if (!tableSchema(db, table)) createTableFromSchema(db, table, snapshot.schemas?.[table]);
      const validColumns = new Set(db.prepare(`PRAGMA table_info(${table})`).all().map((item) => item.name));
      for (const row of rows) {
        if (!row || typeof row !== 'object' || Array.isArray(row)) throw invalidInput(`دادهٔ جدول ${table} معتبر نیست.`);
        const columns = Object.keys(row).filter((column) => validColumns.has(column));
        if (!columns.length) continue;
        db.prepare(`INSERT INTO ${table} (${columns.join(',')}) VALUES (${columns.map(() => '?').join(',')})`).run(...columns.map((column) => row[column]));
      }
    }
    ensureTaxSchema(db);
    const cash = db.prepare("SELECT id FROM accounts WHERE id='cash'").get();
    if (!cash) throw invalidInput('پشتیبان حساب صندوق اصلی را ندارد.');
    migrateAccountingLedger(db, { createdBy: currentWorkspace()?.userId });
    migrateInventory(db, { createdBy: currentWorkspace()?.userId, timeZone: currentTimeZone() });
    writeAudit(db, { action: 'restore', entityType: 'workspace', entityId: currentWorkspace()?.id || 'primary', payload: { restoredAt: new Date().toISOString() } });
    // ماندهٔ منفی خود پشتیبان عملیات تازه نیست؛ نگهبان موجودی جلوی بازیابی را نگیرد.
    acknowledgeWholesaleRestore(activeWorkspaceDatabase());
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
  return financialBackupSnapshot();
}

export function seedDemo() {
  if (db.prepare('SELECT COUNT(*) AS count FROM transactions').get().count) return 0;
  const now = new Date();
  const samples = [
    { amount: 12_000_000, type: 'income', category: 'فروش', rawText: 'امروز دوازده میلیون فروش داشتم', occurredAt: new Date(now.getTime() - 30 * 60_000).toISOString() },
    { amount: 2_500_000, type: 'expense', category: 'حقوق و دستمزد', rawText: 'دو میلیون و پانصد هزار حقوق دادم', occurredAt: new Date(now.getTime() - 90 * 60_000).toISOString() },
    { amount: 1_200_000, type: 'expense', category: 'مواد و کالا', rawText: 'یک میلیون و دویست مواد خریدم', occurredAt: new Date(now.getTime() - 160 * 60_000).toISOString() },
  ];
  insertTransactions({ transcript: 'داده نمونه', transactions: samples });
  return samples.length;
}
