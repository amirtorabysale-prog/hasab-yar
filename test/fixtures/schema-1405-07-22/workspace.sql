CREATE TABLE accountant_intakes (
    id TEXT PRIMARY KEY, client_id TEXT NOT NULL UNIQUE, transcript TEXT NOT NULL,
    source TEXT NOT NULL, created_by TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','resolved')),
    resolution TEXT, resolved_by TEXT, resolved_at TEXT, journal_entry_id TEXT
  );
CREATE TABLE accounting_decisions (
      id TEXT PRIMARY KEY,
      event_id TEXT REFERENCES financial_events(id) ON DELETE CASCADE,
      supersedes TEXT,
      family TEXT NOT NULL,
      treatment TEXT,
      policy_key TEXT,
      policy_version TEXT,
      recognition_date TEXT,
      recognition_method TEXT,
      required_facts TEXT NOT NULL DEFAULT '[]',
      missing_facts TEXT NOT NULL DEFAULT '[]',
      assumptions TEXT NOT NULL DEFAULT '[]',
      risk_level TEXT NOT NULL,
      explanation TEXT,
      question TEXT,
      source_references TEXT NOT NULL DEFAULT '[]',
      decision_status TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
CREATE TABLE accounting_periods (
      period TEXT PRIMARY KEY,
      status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','locked')),
      locked_by TEXT,
      locked_at TEXT,
      reopened_by TEXT,
      reopened_at TEXT,
      reopen_reason TEXT NOT NULL DEFAULT ''
    );
CREATE TABLE accounting_transfer_batches (
      id TEXT PRIMARY KEY,
      period TEXT NOT NULL,
      target_system TEXT NOT NULL CHECK(target_system IN ('generic-csv','parsian-review-csv')),
      file_name TEXT NOT NULL,
      row_count INTEGER NOT NULL,
      entry_count INTEGER NOT NULL,
      debit_total INTEGER NOT NULL,
      credit_total INTEGER NOT NULL,
      digest TEXT NOT NULL,
      readiness_snapshot TEXT NOT NULL,
      file_data BLOB NOT NULL,
      download_count INTEGER NOT NULL DEFAULT 0,
      first_downloaded_at TEXT,
      last_downloaded_at TEXT,
      last_downloaded_by TEXT,
      last_download_reason TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'generated' CHECK(status IN ('generated','delivered','accepted','rejected')),
      status_note TEXT NOT NULL DEFAULT '',
      generated_by TEXT,
      reviewed_by TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, file_format TEXT NOT NULL DEFAULT 'csv', amount_unit TEXT NOT NULL DEFAULT 'toman',
      UNIQUE(period,target_system,digest)
    );
CREATE TABLE accounting_transfer_mappings (
      target_system TEXT NOT NULL CHECK(target_system IN ('generic-csv','parsian-review-csv')),
      ledger_account_id TEXT NOT NULL REFERENCES ledger_accounts(id) ON DELETE CASCADE,
      target_code TEXT NOT NULL,
      target_name TEXT NOT NULL DEFAULT '',
      updated_by TEXT,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (target_system,ledger_account_id)
    );
CREATE TABLE accounting_transfer_settings (
      target_system TEXT PRIMARY KEY CHECK(target_system IN ('generic-csv','parsian-review-csv')),
      template_name TEXT NOT NULL DEFAULT '',
      template_verified INTEGER NOT NULL DEFAULT 0,
      note TEXT NOT NULL DEFAULT '',
      updated_by TEXT,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    , file_format TEXT NOT NULL DEFAULT 'csv', amount_unit TEXT NOT NULL DEFAULT 'toman', columns_json TEXT NOT NULL DEFAULT '[]', transfer_template BLOB, transfer_template_name TEXT NOT NULL DEFAULT '', fiscal_year_start TEXT NOT NULL DEFAULT '', fiscal_year_end TEXT NOT NULL DEFAULT '');
CREATE TABLE accounting_transfer_validations (
      id TEXT PRIMARY KEY,
      batch_id TEXT NOT NULL REFERENCES accounting_transfer_batches(id) ON DELETE CASCADE,
      software_name TEXT NOT NULL,
      software_version TEXT NOT NULL,
      test_company_label TEXT NOT NULL,
      attempt_type TEXT NOT NULL CHECK(attempt_type IN ('dry-run','trial-import')),
      outcome TEXT NOT NULL CHECK(outcome IN ('passed','failed')),
      amount_unit TEXT NOT NULL CHECK(amount_unit IN ('toman','rial')),
      imported_rows INTEGER NOT NULL DEFAULT 0,
      rejected_rows INTEGER NOT NULL DEFAULT 0,
      imported_debit_total INTEGER NOT NULL DEFAULT 0,
      imported_credit_total INTEGER NOT NULL DEFAULT 0,
      error_summary TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      tested_by TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
CREATE TABLE accounts (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    kind TEXT NOT NULL DEFAULT 'cash' CHECK(kind IN ('cash','bank','wallet','other')),
    opening_balance INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  , bank_id TEXT, allow_negative INTEGER NOT NULL DEFAULT 0);
CREATE TABLE analytic_accounts (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'custom' CHECK(kind IN ('contact','project','employee','custom')),
      source_kind TEXT,
      source_key TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, external_code TEXT,
      UNIQUE(source_kind,source_key)
    );
CREATE TABLE approval_requests (
    id TEXT PRIMARY KEY, kind TEXT NOT NULL, method TEXT NOT NULL, path TEXT NOT NULL, body TEXT NOT NULL DEFAULT '',
    message TEXT NOT NULL DEFAULT '', items TEXT NOT NULL DEFAULT '[]', note TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','executed','cancelled')),
    requested_by TEXT, decided_by TEXT, decider_role TEXT, decision_reason TEXT NOT NULL DEFAULT '', decided_at TEXT,
    executed_by TEXT, executed_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE audit_log (
    id TEXT PRIMARY KEY,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    payload TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
CREATE TABLE auth_attempts (
    fingerprint TEXT PRIMARY KEY,
    attempts INTEGER NOT NULL DEFAULT 0,
    window_started_at TEXT NOT NULL,
    locked_until TEXT,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
CREATE TABLE automation_rules (
      id TEXT PRIMARY KEY,
      source TEXT NOT NULL CHECK(source IN ('merchant','bank_description')),
      pattern TEXT NOT NULL COLLATE NOCASE,
      type TEXT CHECK(type IN ('income','expense')),
      category TEXT NOT NULL,
      account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(source,pattern)
    );
CREATE TABLE bank_statement_imports (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
      file_name TEXT NOT NULL,
      file_hash TEXT NOT NULL,
      period_start TEXT NOT NULL,
      period_end TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','reconciled')),
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      reconciled_by TEXT,
      reconciled_at TEXT, format_name TEXT NOT NULL DEFAULT 'generic', column_map TEXT NOT NULL DEFAULT '{}', import_warnings TEXT NOT NULL DEFAULT '[]',
      UNIQUE(account_id,file_hash)
    );
CREATE TABLE bank_statement_lines (
      id TEXT PRIMARY KEY,
      import_id TEXT NOT NULL REFERENCES bank_statement_imports(id) ON DELETE CASCADE,
      row_number INTEGER NOT NULL,
      occurred_at TEXT NOT NULL,
      amount INTEGER NOT NULL CHECK(amount>0),
      direction TEXT NOT NULL CHECK(direction IN ('income','expense')),
      description TEXT NOT NULL DEFAULT '',
      reference TEXT NOT NULL DEFAULT '',
      statement_balance INTEGER,
      status TEXT NOT NULL DEFAULT 'unmatched' CHECK(status IN ('unmatched','matched','ignored')),
      transaction_id TEXT REFERENCES transactions(id) ON DELETE RESTRICT,
      resolution_note TEXT NOT NULL DEFAULT '',
      resolved_by TEXT,
      resolved_at TEXT,
      UNIQUE(import_id,row_number)
    );
CREATE TABLE categories (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    type TEXT NOT NULL CHECK(type IN ('income','expense')),
    sort_order INTEGER NOT NULL DEFAULT 0
  );
CREATE TABLE chart_accounts (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      level TEXT NOT NULL CHECK(level IN ('group','general','subsidiary')),
      parent_id TEXT REFERENCES chart_accounts(id) ON DELETE RESTRICT,
      type TEXT NOT NULL CHECK(type IN ('asset','liability','equity','income','expense')),
      normal_side TEXT NOT NULL CHECK(normal_side IN ('debit','credit')),
      role TEXT NOT NULL DEFAULT '',
      level_code TEXT NOT NULL DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      source TEXT NOT NULL DEFAULT 'manual' CHECK(source IN ('manual','template','import')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    , requires_analytic INTEGER NOT NULL DEFAULT 0);
CREATE TABLE collaboration_requests (
      id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL CHECK(entity_type IN ('general','transaction','receipt','closing','reconciliation','obligation')),
      entity_id TEXT,
      question TEXT NOT NULL,
      answer TEXT NOT NULL DEFAULT '',
      priority TEXT NOT NULL DEFAULT 'normal' CHECK(priority IN ('normal','urgent')),
      status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','answered','resolved')),
      requested_by TEXT,
      answered_by TEXT,
      resolved_by TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      answered_at TEXT,
      resolved_at TEXT
    );
CREATE TABLE contacts (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'person' CHECK(kind IN ('person','customer','vendor')),
    phone TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  , canonical_name TEXT NOT NULL DEFAULT '');
CREATE TABLE cost_centers (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      parent_id TEXT REFERENCES cost_centers(id) ON DELETE RESTRICT,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
CREATE TABLE daily_closings (
    id TEXT PRIMARY KEY,
    day TEXT NOT NULL UNIQUE,
    expected_cash INTEGER NOT NULL,
    counted_cash INTEGER NOT NULL,
    difference INTEGER NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
CREATE TABLE financial_alert_feedback (
      id TEXT PRIMARY KEY,
      alert_id TEXT NOT NULL,
      action TEXT NOT NULL CHECK(action IN ('snooze')),
      snoozed_until TEXT NOT NULL,
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
CREATE TABLE financial_event_audit (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL REFERENCES financial_events(id) ON DELETE CASCADE,
      stage TEXT NOT NULL,
      actor TEXT,
      detail TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
CREATE TABLE financial_events (
      id TEXT PRIMARY KEY,
      -- شناسهٔ منبع: همان ضبط، همان تراکنش، همان ردیف ایمپورت.
      -- یکتایی اینجا تضمین می‌شود، نه با کنترل بالادستی که دور زدنی است.
      source_event_id TEXT NOT NULL UNIQUE,
      kind TEXT NOT NULL,
      amount INTEGER NOT NULL CHECK(amount > 0),
      occurred_at TEXT NOT NULL,
      due_at TEXT,
      payload TEXT NOT NULL DEFAULT '{}',
      confidence TEXT NOT NULL DEFAULT '{}',
      route TEXT NOT NULL CHECK(route IN ('auto','confirm','accountant-review')),
      status TEXT NOT NULL DEFAULT 'pending'
        CHECK(status IN ('pending','posted','reversed','rejected')),
      journal_entry_id TEXT,
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    , decision_id TEXT, posting_plan TEXT, fingerprint TEXT, journal_source TEXT);
CREATE TABLE firm_client_cache (
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      month TEXT NOT NULL,
      payload TEXT NOT NULL,
      computed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (workspace_id,month)
    );
CREATE TABLE fixed_asset_settings (
      asset_key TEXT PRIMARY KEY,
      useful_life_months INTEGER NOT NULL,
      salvage INTEGER NOT NULL DEFAULT 0,
      in_service_month TEXT NOT NULL,
      method TEXT NOT NULL DEFAULT 'straight-line' CHECK(method IN ('straight-line')),
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
CREATE TABLE invoice_items (
    id TEXT PRIMARY KEY,
    invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    quantity REAL NOT NULL DEFAULT 1,
    unit_price INTEGER NOT NULL CHECK(unit_price >= 0),
    total INTEGER NOT NULL CHECK(total >= 0)
  , product_id TEXT REFERENCES products(id) ON DELETE RESTRICT, inventory_cost INTEGER NOT NULL DEFAULT 0, tax_rate_id TEXT REFERENCES tax_rates(id) ON DELETE SET NULL, tax_rate_bps INTEGER NOT NULL DEFAULT 0, tax_treatment TEXT NOT NULL DEFAULT 'exempt', tax_base INTEGER NOT NULL DEFAULT 0, tax_amount INTEGER NOT NULL DEFAULT 0);
CREATE TABLE invoice_payments (
      id TEXT PRIMARY KEY,
      invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE RESTRICT,
      amount INTEGER NOT NULL CHECK(amount > 0),
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
      transaction_id TEXT REFERENCES transactions(id) ON DELETE SET NULL,
      occurred_at TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
CREATE TABLE invoices (
    id TEXT PRIMARY KEY,
    number TEXT NOT NULL UNIQUE,
    contact_id TEXT REFERENCES contacts(id) ON DELETE SET NULL,
    customer_name TEXT NOT NULL,
    total INTEGER NOT NULL CHECK(total > 0),
    status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','sent','paid','cancelled')),
    due_at TEXT,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  , document_type TEXT NOT NULL DEFAULT 'sales' CHECK(document_type IN ('sales','purchase')), category TEXT NOT NULL DEFAULT 'فروش', subtotal INTEGER NOT NULL DEFAULT 0, discount INTEGER NOT NULL DEFAULT 0, tax INTEGER NOT NULL DEFAULT 0, issued_at TEXT, posted_at TEXT, tax_calculation TEXT NOT NULL DEFAULT 'none');
CREATE TABLE journal_entries (
      id TEXT PRIMARY KEY,
      source_type TEXT NOT NULL,
      source_id TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 1,
      entry_kind TEXT NOT NULL DEFAULT 'normal' CHECK(entry_kind IN ('normal','reversal','adjustment','opening')),
      occurred_at TEXT NOT NULL,
      memo TEXT NOT NULL DEFAULT '',
      reverses_entry_id TEXT REFERENCES journal_entries(id) ON DELETE RESTRICT,
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, document_number INTEGER, fiscal_year TEXT NOT NULL DEFAULT '', approval_state TEXT NOT NULL DEFAULT 'approved', submitted_by TEXT, submitted_at TEXT, reviewed_by TEXT, reviewed_at TEXT, return_reason TEXT NOT NULL DEFAULT '',
      UNIQUE(source_type,source_id,revision)
    );
CREATE TABLE journal_lines (
      id TEXT PRIMARY KEY,
      entry_id TEXT NOT NULL REFERENCES journal_entries(id) ON DELETE RESTRICT,
      account_id TEXT NOT NULL REFERENCES ledger_accounts(id) ON DELETE RESTRICT,
      debit INTEGER NOT NULL DEFAULT 0 CHECK(debit>=0),
      credit INTEGER NOT NULL DEFAULT 0 CHECK(credit>=0),
      description TEXT NOT NULL DEFAULT '', analytic_id TEXT REFERENCES analytic_accounts(id) ON DELETE RESTRICT, cost_center_id TEXT REFERENCES cost_centers(id) ON DELETE RESTRICT,
      CHECK((debit>0 AND credit=0) OR (credit>0 AND debit=0))
    );
CREATE TABLE journal_templates (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      memo TEXT NOT NULL DEFAULT '',
      lines TEXT NOT NULL DEFAULT '[]',
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
CREATE TABLE learnings (
    id TEXT PRIMARY KEY,
    keyword TEXT NOT NULL UNIQUE COLLATE NOCASE,
    category TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
CREATE TABLE ledger_accounts (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('asset','liability','equity','income','expense')),
      normal_side TEXT NOT NULL CHECK(normal_side IN ('debit','credit')),
      source_kind TEXT,
      source_key TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, chart_account_id TEXT REFERENCES chart_accounts(id) ON DELETE RESTRICT,
      UNIQUE(source_kind,source_key)
    );
CREATE TABLE obligations (
    id TEXT PRIMARY KEY,
    contact_id TEXT REFERENCES contacts(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    amount INTEGER NOT NULL CHECK(amount > 0),
    direction TEXT NOT NULL CHECK(direction IN ('receivable','payable')),
    due_at TEXT,
    status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','paid','cancelled')),
    note TEXT NOT NULL DEFAULT '',
    paid_transaction_id TEXT REFERENCES transactions(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  , paid_amount INTEGER NOT NULL DEFAULT 0, occurred_at TEXT);
CREATE TABLE overdraft_approvals (
    id INTEGER PRIMARY KEY AUTOINCREMENT, account_id TEXT NOT NULL, account_name TEXT NOT NULL,
    balance_before INTEGER NOT NULL, balance_after INTEGER NOT NULL, reason TEXT NOT NULL,
    approved_by TEXT, approver_role TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, kind TEXT NOT NULL DEFAULT 'cash', request_id TEXT, requested_by TEXT);
CREATE TABLE petty_cash_funds (
    account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE RESTRICT,
    holder_name TEXT NOT NULL,
    ceiling INTEGER NOT NULL CHECK(ceiling>0),
    status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed')),
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    closed_at TEXT
  );
CREATE TABLE pilot_checkins (
      id TEXT PRIMARY KEY,
      week_start TEXT NOT NULL,
      respondent_type TEXT NOT NULL CHECK(respondent_type IN ('owner','accountant')),
      saved_minutes INTEGER NOT NULL DEFAULT 0,
      error_count INTEGER NOT NULL DEFAULT 0,
      friction TEXT NOT NULL DEFAULT '',
      dropout_reason TEXT NOT NULL DEFAULT '',
      willingness_to_pay TEXT NOT NULL DEFAULT 'unknown' CHECK(willingness_to_pay IN ('yes','maybe','no','unknown')),
      plan_interest TEXT NOT NULL DEFAULT 'none' CHECK(plan_interest IN ('free','professional','accountant','none')),
      note TEXT NOT NULL DEFAULT '',
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(week_start,respondent_type)
    );
CREATE TABLE products (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    stock REAL NOT NULL DEFAULT 0,
    unit TEXT NOT NULL DEFAULT 'عدد',
    low_threshold REAL NOT NULL DEFAULT 0,
    buy_price INTEGER NOT NULL DEFAULT 0,
    sale_price INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  , average_cost INTEGER NOT NULL DEFAULT 0, inventory_value INTEGER NOT NULL DEFAULT 0, track_inventory INTEGER NOT NULL DEFAULT 1);
CREATE TABLE provider_usage (
      id TEXT PRIMARY KEY,
      capability TEXT NOT NULL CHECK(capability IN ('server_voice','realtime_session','realtime_duration','receipt_ocr')),
      provider TEXT NOT NULL DEFAULT 'unknown',
      status TEXT NOT NULL DEFAULT 'started' CHECK(status IN ('started','succeeded','failed')),
      request_count INTEGER NOT NULL DEFAULT 1,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      estimated_cost_microusd INTEGER,
      error_code TEXT NOT NULL DEFAULT '',
      -- شناسهٔ همان «تلاش» کاربر: یک ضبط ممکن است هم نشست realtime بسازد و هم
      -- فایل را روی سرور بفرستد. هزینهٔ provider دو تاست، ولی از دید کاربر یک
      -- بار حرف زده و سهمیه باید یک واحد کم شود.
      attempt_id TEXT,
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      completed_at TEXT
    );
CREATE TABLE receipts (
    id TEXT PRIMARY KEY,
    file_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    image_data BLOB NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    amount INTEGER,
    type TEXT CHECK(type IN ('income','expense')),
    category TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  , merchant TEXT NOT NULL DEFAULT '', occurred_at TEXT, payment_method TEXT NOT NULL DEFAULT '', reference TEXT NOT NULL DEFAULT '', account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL, transaction_id TEXT REFERENCES transactions(id) ON DELETE SET NULL, statement_line_id TEXT, status TEXT NOT NULL DEFAULT 'pending', ocr_provider TEXT NOT NULL DEFAULT '', ocr_model TEXT NOT NULL DEFAULT '', ocr_confidence REAL NOT NULL DEFAULT 0, field_confidence TEXT NOT NULL DEFAULT '{}', ocr_text TEXT NOT NULL DEFAULT '', review_reasons TEXT NOT NULL DEFAULT '[]', updated_at TEXT);
CREATE TABLE recognition_schedule_items (
      key TEXT PRIMARY KEY,
      event_id TEXT NOT NULL REFERENCES financial_events(id) ON DELETE CASCADE,
      period_key TEXT NOT NULL,
      recognition_date TEXT,
      amount INTEGER NOT NULL CHECK(amount > 0),
      status TEXT NOT NULL DEFAULT 'planned'
        CHECK(status IN ('planned','posted','blocked-closed-period','superseded')),
      journal_entry_id TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    , account_id TEXT);
CREATE TABLE recurring_rules (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    amount INTEGER NOT NULL CHECK(amount > 0),
    type TEXT NOT NULL CHECK(type IN ('income','expense')),
    category TEXT NOT NULL,
    day_of_month INTEGER NOT NULL CHECK(day_of_month BETWEEN 1 AND 31),
    next_due_at TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
CREATE TABLE stock_movements (
    id TEXT PRIMARY KEY,
    product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    quantity REAL NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  , movement_type TEXT NOT NULL DEFAULT 'adjustment', unit_cost INTEGER NOT NULL DEFAULT 0, value_delta INTEGER NOT NULL DEFAULT 0, source_type TEXT NOT NULL DEFAULT 'manual', source_id TEXT, occurred_at TEXT, created_by TEXT);
CREATE TABLE tax_assistant_questions (
      id TEXT PRIMARY KEY,
      question TEXT NOT NULL,
      question_kind TEXT NOT NULL CHECK(question_kind IN ('general','case')),
      context_note TEXT NOT NULL DEFAULT '',
      related_entities TEXT NOT NULL DEFAULT '[]',
      risk_level TEXT NOT NULL CHECK(risk_level IN ('low','high')),
      status TEXT NOT NULL CHECK(status IN ('answered','referred','resolved')),
      answer TEXT NOT NULL DEFAULT '',
      source_snapshot TEXT NOT NULL DEFAULT '[]',
      referral_reason TEXT NOT NULL DEFAULT '',
      created_by TEXT,
      answered_by TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      answered_at TEXT
    );
CREATE TABLE tax_document_mirrors (
      id TEXT PRIMARY KEY,
      version_id TEXT NOT NULL REFERENCES tax_document_versions(id) ON DELETE CASCADE,
      mirror_url TEXT NOT NULL,
      provider TEXT NOT NULL,
      trust TEXT NOT NULL DEFAULT 'discovery' CHECK(trust IN ('discovery','unverified')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(version_id,mirror_url)
    );
CREATE TABLE tax_document_relations (
      id TEXT PRIMARY KEY,
      source_version_id TEXT NOT NULL REFERENCES tax_document_versions(id) ON DELETE CASCADE,
      target_version_id TEXT NOT NULL REFERENCES tax_document_versions(id) ON DELETE CASCADE,
      relation TEXT NOT NULL CHECK(relation IN
        ('amends','repeals','annuls','interprets','implements','replaces','references')),
      scope TEXT NOT NULL DEFAULT '',
      -- ابطال دیوان گاهی از تاریخ تصویب مقررهٔ باطل‌شده اثر دارد، نه از تاریخ رأی.
      effect_from TEXT,
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(source_version_id,target_version_id,relation)
    );
CREATE TABLE tax_document_versions (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL REFERENCES tax_documents(id) ON DELETE CASCADE,
      version_label TEXT NOT NULL,
      approved_at TEXT,
      published_at TEXT,
      effective_from TEXT NOT NULL,
      effective_to TEXT,
      -- زمان دانش: از کی این نسخه در پایگاه ما بود و تا کی باور ما این بود.
      known_from TEXT NOT NULL,
      known_to TEXT,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN
        ('active','superseded','annulled','expired','withdrawn')),
      official_url TEXT NOT NULL,
      content_hash TEXT NOT NULL DEFAULT '',
      summary TEXT NOT NULL DEFAULT '',
      raw_text TEXT NOT NULL DEFAULT '',
      -- دروازهٔ انسانی: بدون این دو، نسخه در بازیابی نمی‌آید.
      verified_by TEXT,
      verified_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(document_id,version_label)
    );
CREATE TABLE tax_documents (
      id TEXT PRIMARY KEY,
      document_class TEXT NOT NULL CHECK(document_class IN
        ('law','regulation','ruling','circular','opinion','educational','news','draft')),
      authority_tier INTEGER NOT NULL CHECK(authority_tier BETWEEN 1 AND 7),
      issuer TEXT NOT NULL,
      official_number TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL,
      jurisdiction TEXT NOT NULL DEFAULT 'IR',
      -- فقط برای احکام مالیاتی بودجهٔ سالانه؛ خالی یعنی محدود به یک سال نیست.
      fiscal_year TEXT NOT NULL DEFAULT '',
      subject_tags TEXT NOT NULL DEFAULT '[]',
      legacy_source_id TEXT UNIQUE,
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
CREATE TABLE tax_knowledge_sources (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      issuer TEXT NOT NULL,
      jurisdiction TEXT NOT NULL DEFAULT 'IR',
      official_url TEXT NOT NULL,
      summary TEXT NOT NULL,
      keywords TEXT NOT NULL DEFAULT '[]',
      version_label TEXT NOT NULL,
      published_at TEXT,
      effective_from TEXT NOT NULL,
      effective_to TEXT,
      verified_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','expired','withdrawn')),
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
CREATE TABLE tax_provisions (
      id TEXT PRIMARY KEY,
      version_id TEXT NOT NULL REFERENCES tax_document_versions(id) ON DELETE CASCADE,
      path TEXT NOT NULL,
      citation TEXT NOT NULL,
      text TEXT NOT NULL,
      ordinal INTEGER NOT NULL DEFAULT 0
    );
CREATE TABLE tax_rates (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE COLLATE NOCASE,
      rate_bps INTEGER NOT NULL DEFAULT 0 CHECK(rate_bps>=0 AND rate_bps<=10000),
      treatment TEXT NOT NULL DEFAULT 'exempt' CHECK(treatment IN ('taxable','zero','exempt')),
      active INTEGER NOT NULL DEFAULT 1,
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
CREATE TABLE transactions (
    id TEXT PRIMARY KEY,
    client_id TEXT UNIQUE,
    amount INTEGER NOT NULL CHECK(amount > 0),
    type TEXT NOT NULL CHECK(type IN ('income','expense')),
    category TEXT NOT NULL,
    raw_text TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'text' CHECK(source IN ('voice','text','offline')),
    confidence REAL NOT NULL DEFAULT 1,
    needs_review INTEGER NOT NULL DEFAULT 0,
    confidence_details TEXT NOT NULL DEFAULT '{}',
    review_reasons TEXT NOT NULL DEFAULT '[]',
    review_state TEXT NOT NULL DEFAULT 'ready',
    restored_from TEXT,
    account_id TEXT REFERENCES accounts(id) ON DELETE RESTRICT,
    -- '' یعنی ثبت عادی. 'capital-in' و 'fixed-asset' پول را جابه‌جا می‌کنند ولی
    -- سود و زیان دوره نیستند و از جمع درآمد/هزینه بیرون می‌مانند.
    capital_flow TEXT NOT NULL DEFAULT '' CHECK(capital_flow IN ('','capital-in','fixed-asset')),
    occurred_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  , settlement_choice TEXT NOT NULL DEFAULT '', contact_id TEXT REFERENCES contacts(id) ON DELETE SET NULL, account TEXT NOT NULL DEFAULT 'cash', note TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'confirmed', due_at TEXT, updated_at TEXT, journal_deferred INTEGER NOT NULL DEFAULT 0, accounting_role TEXT NOT NULL DEFAULT '');
CREATE TABLE unidentified_receipt_resolutions (
    id TEXT PRIMARY KEY,
    hold_line_id TEXT NOT NULL REFERENCES journal_lines(id) ON DELETE RESTRICT,
    target TEXT NOT NULL,
    amount INTEGER NOT NULL CHECK(amount>0),
    contact_id TEXT,
    invoice_id TEXT,
    invoice_payment_id TEXT,
    transaction_id TEXT,
    journal_id TEXT NOT NULL REFERENCES journal_entries(id) ON DELETE RESTRICT,
    reason TEXT NOT NULL,
    occurred_at TEXT NOT NULL,
    created_by TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    reversed_at TEXT
  );
CREATE TABLE users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  , role TEXT NOT NULL DEFAULT 'owner', display_name TEXT NOT NULL DEFAULT '', must_change_password INTEGER NOT NULL DEFAULT 0);
CREATE TABLE voice_metrics (
    id TEXT PRIMARY KEY,
    provider TEXT NOT NULL,
    model TEXT NOT NULL DEFAULT '',
    duration_ms INTEGER NOT NULL DEFAULT 0,
    first_transcript_ms INTEGER NOT NULL DEFAULT 0,
    latency_ms INTEGER NOT NULL DEFAULT 0,
    transaction_count INTEGER NOT NULL DEFAULT 0,
    needs_review INTEGER NOT NULL DEFAULT 0,
    succeeded INTEGER NOT NULL DEFAULT 1,
    error_code TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
CREATE TABLE workspace_members (
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK(role IN ('owner','manager','accountant','viewer')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, experience TEXT,
    PRIMARY KEY (workspace_id,user_id)
  );
CREATE TABLE workspace_plans (
      workspace_id TEXT PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
      plan_id TEXT NOT NULL DEFAULT 'free' CHECK(plan_id IN ('free','professional','accountant')),
      provider_budget_microusd INTEGER NOT NULL DEFAULT 0,
      updated_by TEXT,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
CREATE TABLE workspaces (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    profile_type TEXT NOT NULL DEFAULT 'business' CHECK(profile_type IN ('personal','business')),
    created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  , archived_at TEXT);
CREATE INDEX idx_accounting_decisions_event ON accounting_decisions(event_id,created_at);
CREATE INDEX idx_accounting_transfer_batches_period
      ON accounting_transfer_batches(period,target_system,created_at);
CREATE INDEX idx_accounting_transfer_validations_batch
      ON accounting_transfer_validations(batch_id,created_at);
CREATE INDEX idx_auth_attempts_updated ON auth_attempts(updated_at);
CREATE INDEX idx_chart_accounts_parent ON chart_accounts(parent_id,code);
CREATE INDEX idx_chart_accounts_role ON chart_accounts(role) WHERE role<>'';
CREATE INDEX idx_collaboration_requests_status ON collaboration_requests(status,priority,created_at);
CREATE INDEX idx_contacts_canonical_name ON contacts(canonical_name);
CREATE INDEX idx_financial_alert_feedback_active ON financial_alert_feedback(alert_id,snoozed_until);
CREATE INDEX idx_financial_event_audit_event ON financial_event_audit(event_id,created_at);
CREATE INDEX idx_financial_events_status ON financial_events(status,route);
CREATE INDEX idx_invoice_payments_invoice ON invoice_payments(invoice_id,occurred_at);
CREATE INDEX idx_journal_entries_approval ON journal_entries(approval_state,occurred_at);
CREATE UNIQUE INDEX idx_journal_entries_document_number
      ON journal_entries(fiscal_year,document_number) WHERE document_number IS NOT NULL;
CREATE INDEX idx_journal_entries_occurred ON journal_entries(occurred_at,id);
CREATE INDEX idx_journal_entries_source ON journal_entries(source_type,source_id,revision);
CREATE INDEX idx_journal_lines_account ON journal_lines(account_id);
CREATE INDEX idx_journal_lines_analytic ON journal_lines(analytic_id) WHERE analytic_id IS NOT NULL;
CREATE INDEX idx_journal_lines_cost_center ON journal_lines(cost_center_id) WHERE cost_center_id IS NOT NULL;
CREATE INDEX idx_journal_lines_entry ON journal_lines(entry_id);
CREATE INDEX idx_ledger_accounts_chart ON ledger_accounts(chart_account_id);
CREATE INDEX idx_obligations_due ON obligations(status,due_at);
CREATE INDEX idx_provider_usage_attempt ON provider_usage(attempt_id) WHERE attempt_id IS NOT NULL;
CREATE INDEX idx_provider_usage_month ON provider_usage(created_at,capability,status);
CREATE INDEX idx_receipts_statement_line ON receipts(statement_line_id);
CREATE INDEX idx_receipts_status ON receipts(status,created_at);
CREATE INDEX idx_receipts_transaction ON receipts(transaction_id);
CREATE INDEX idx_recognition_schedule_event ON recognition_schedule_items(event_id,period_key);
CREATE INDEX idx_sessions_expires ON sessions(expires_at);
CREATE INDEX idx_statement_lines_import ON bank_statement_lines(import_id,status,occurred_at);
CREATE UNIQUE INDEX idx_statement_lines_transaction_unique
      ON bank_statement_lines(transaction_id) WHERE transaction_id IS NOT NULL;
CREATE INDEX idx_stock_movements_product_date ON stock_movements(product_id,occurred_at,created_at);
CREATE UNIQUE INDEX idx_stock_movements_source_unique
      ON stock_movements(source_type,source_id,product_id,movement_type) WHERE source_id IS NOT NULL;
CREATE INDEX idx_tax_assistant_status ON tax_assistant_questions(status,created_at);
CREATE INDEX idx_tax_documents_class ON tax_documents(document_class,authority_tier);
CREATE INDEX idx_tax_knowledge_validity ON tax_knowledge_sources(status,effective_from,effective_to);
CREATE INDEX idx_tax_provisions_version ON tax_provisions(version_id,ordinal);
CREATE INDEX idx_tax_relations_target ON tax_document_relations(target_version_id,relation);
CREATE INDEX idx_tax_versions_validity
      ON tax_document_versions(status,effective_from,effective_to);
CREATE INDEX idx_transactions_occurred ON transactions(occurred_at);
CREATE INDEX idx_transactions_restored_from ON transactions(restored_from);
CREATE INDEX idx_transactions_type ON transactions(type);
CREATE INDEX idx_unidentified_resolution_hold ON unidentified_receipt_resolutions(hold_line_id);
CREATE INDEX idx_workspace_members_user ON workspace_members(user_id,workspace_id);
INSERT INTO "accounts" ("id","name","kind","opening_balance","active","sort_order","created_at","updated_at","bank_id","allow_negative") VALUES ('cash','صندوق نقدی','cash',0,1,1,'2026-11-13 08:29:07','2026-11-13 08:29:07',NULL,0);
INSERT INTO "audit_log" ("id","action","entity_type","entity_id","payload","created_at") VALUES ('ce6dc300-5f2d-4e19-9a8d-32f4932bac6e','create','transaction','250eafe7-2d50-4f25-b79c-32a0b7c7c6ca','{"amount":2500000,"type":"income","category":"فروش"}','2026-11-13 08:29:07');
INSERT INTO "audit_log" ("id","action","entity_type","entity_id","payload","created_at") VALUES ('2e781df2-a974-4840-9b8a-639e03ddec86','create','transaction','ba2bc3ae-c21c-4a04-bc9e-c81cf6894164','{"amount":700000,"type":"expense","category":"حمل‌ونقل"}','2026-11-13 08:29:07');
INSERT INTO "audit_log" ("id","action","entity_type","entity_id","payload","created_at") VALUES ('f9f0988e-c1fe-4465-8080-5b345f7370cd','create','transaction','51d71202-5ed4-400a-9e7f-6f7d6f70a343','{"amount":1200000,"type":"expense","category":"اجاره"}','2026-11-13 08:29:07');
INSERT INTO "categories" ("id","name","type","sort_order") VALUES ('inc-sale','فروش','income',1);
INSERT INTO "categories" ("id","name","type","sort_order") VALUES ('inc-service','خدمات','income',2);
INSERT INTO "categories" ("id","name","type","sort_order") VALUES ('inc-project','پروژه و دستمزد','income',3);
INSERT INTO "categories" ("id","name","type","sort_order") VALUES ('inc-rent','درآمد اجاره','income',4);
INSERT INTO "categories" ("id","name","type","sort_order") VALUES ('inc-other','سایر درآمدها','income',99);
INSERT INTO "categories" ("id","name","type","sort_order") VALUES ('exp-material','مواد و کالا','expense',6);
INSERT INTO "categories" ("id","name","type","sort_order") VALUES ('exp-cogs','بهای تمام‌شدهٔ فروش','expense',7);
INSERT INTO "categories" ("id","name","type","sort_order") VALUES ('exp-salary','حقوق و دستمزد','expense',8);
INSERT INTO "categories" ("id","name","type","sort_order") VALUES ('exp-insurance','بیمه','expense',9);
INSERT INTO "categories" ("id","name","type","sort_order") VALUES ('exp-tax-penalty','جرایم مالیاتی','expense',10);
INSERT INTO "categories" ("id","name","type","sort_order") VALUES ('exp-tax','مالیات و عوارض','expense',11);
INSERT INTO "categories" ("id","name","type","sort_order") VALUES ('exp-rent','اجاره','expense',12);
INSERT INTO "categories" ("id","name","type","sort_order") VALUES ('exp-delivery','حمل‌ونقل','expense',13);
INSERT INTO "categories" ("id","name","type","sort_order") VALUES ('exp-fuel','سوخت و ایاب‌وذهاب','expense',14);
INSERT INTO "categories" ("id","name","type","sort_order") VALUES ('exp-bill','قبوض','expense',15);
INSERT INTO "categories" ("id","name","type","sort_order") VALUES ('exp-office','ملزومات اداری','expense',16);
INSERT INTO "categories" ("id","name","type","sort_order") VALUES ('exp-marketing','تبلیغات و بازاریابی','expense',17);
INSERT INTO "categories" ("id","name","type","sort_order") VALUES ('exp-software','نرم‌افزار و اشتراک','expense',18);
INSERT INTO "categories" ("id","name","type","sort_order") VALUES ('exp-bank','کارمزد بانکی','expense',19);
INSERT INTO "categories" ("id","name","type","sort_order") VALUES ('exp-repair','تعمیر و نگهداری','expense',20);
INSERT INTO "categories" ("id","name","type","sort_order") VALUES ('exp-contractor','پیمانکار و خدمات بیرونی','expense',21);
INSERT INTO "categories" ("id","name","type","sort_order") VALUES ('exp-food','خوراک','expense',22);
INSERT INTO "categories" ("id","name","type","sort_order") VALUES ('exp-training','آموزش','expense',23);
INSERT INTO "categories" ("id","name","type","sort_order") VALUES ('exp-shrinkage','کسری و ضایعات موجودی','expense',24);
INSERT INTO "categories" ("id","name","type","sort_order") VALUES ('exp-other','سایر هزینه‌ها','expense',99);
INSERT INTO "financial_event_audit" ("id","event_id","stage","actor","detail","created_at") VALUES ('030310a1-75e3-40fc-a4b1-44cf87af906d','cc149c75-1b0c-4066-b13a-99d873414327','captured','659cdf89-dc0b-4b2b-b3d9-1eb206c09beb','{"rawInput":"دادهٔ ساختگی پایه","transcript":"دادهٔ ساختگی پایه","event":{"kind":"cash-income","amount":2500000,"occurredAt":"2026-10-01T08:00:00.000Z","dueAt":null,"category":"فروش","counterparty":null,"counterpartyId":null,"accountId":"cash","reference":null,"settlementDirection":null,"payerName":null,"payerId":null,"fundedBy":null,"description":"فروش","source":"text","evidence":"دادهٔ ساختگی پایه","amountReferenceOnly":false,"utterance":"دادهٔ ساختگی پایه","servicePeriodStart":null,"servicePeriodEnd":null,"refundable":null,"intendedUse":null,"contractReference":null,"destinationAccountId":null,"deliveryDate":null,"estimateBasis":null,"eventNature":"new","prepaymentSignal":false,"amountScaleAmbiguous":false,"chequeAgainst":null,"counterpartyRole":null,"receiptPurpose":null,"needsJudgment":null,"paymentPurpose":null},"confidence":{"route":"auto","score":1,"percent":100,"components":{"amountCertainty":{"score":1,"reason":"مبلغ مشخص است."},"moneyDirectionCertainty":{"score":1,"reason":"جهت پول مشخص است."},"completeness":{"score":1,"reason":"دسته انتخاب شده است."},"accountCertainty":{"score":1,"reason":"حساب مشخص است."}},"reasons":[],"summary":"دریافت بابت فروش — ۲٬۵۰۰٬۰۰۰ تومان","policy":{"autoThreshold":0.95,"confirmThreshold":0.8,"neverAutomatic":["sales-invoice","purchase-invoice","capital-contribution","fixed-asset-purchase","depreciation"],"allowAiOnlyAutoPost":false,"minimumAmountCertainty":0.9,"manualOnly":false,"engineV2":false,"shadowMode":false,"capitalizationThreshold":null,"understandingMode":"off","understandingScope":"composite"}},"rule":"cash-income","journalPlan":{"kind":"cash-income","lines":[{"role":"cash","key":"cash","debit":2500000,"credit":0},{"role":"income-category","key":"فروش","debit":0,"credit":2500000}],"memoHint":"فروش"},"decision":null,"guards":null,"guardContext":null}','2026-11-13 08:29:07');
INSERT INTO "financial_event_audit" ("id","event_id","stage","actor","detail","created_at") VALUES ('32b7f2bd-d521-4c0c-94ec-6613c8e06091','cc149c75-1b0c-4066-b13a-99d873414327','posted','659cdf89-dc0b-4b2b-b3d9-1eb206c09beb','{"journalEntryId":"fad09d6e-7698-4b7c-9269-2e317a810cb7","documentNumber":1,"lines":[{"role":"cash","key":"cash","debit":2500000,"credit":0},{"role":"income-category","key":"فروش","debit":0,"credit":2500000}]}','2026-11-13 08:29:07');
INSERT INTO "financial_event_audit" ("id","event_id","stage","actor","detail","created_at") VALUES ('d51c16bc-770a-4384-a5ad-4fd843373508','062e3d35-0199-4ea0-939e-27f1e4c1138e','captured','659cdf89-dc0b-4b2b-b3d9-1eb206c09beb','{"rawInput":"دادهٔ ساختگی پایه","transcript":"دادهٔ ساختگی پایه","event":{"kind":"cash-expense","amount":700000,"occurredAt":"2026-10-02T08:00:00.000Z","dueAt":null,"category":"حمل‌ونقل","counterparty":null,"counterpartyId":null,"accountId":"cash","reference":null,"settlementDirection":null,"payerName":null,"payerId":null,"fundedBy":null,"description":"حمل‌ونقل","source":"text","evidence":"دادهٔ ساختگی پایه","amountReferenceOnly":false,"utterance":"دادهٔ ساختگی پایه","servicePeriodStart":null,"servicePeriodEnd":null,"refundable":null,"intendedUse":null,"contractReference":null,"destinationAccountId":null,"deliveryDate":null,"estimateBasis":null,"eventNature":"new","prepaymentSignal":false,"amountScaleAmbiguous":false,"chequeAgainst":null,"counterpartyRole":null,"receiptPurpose":null,"needsJudgment":null,"paymentPurpose":null},"confidence":{"route":"auto","score":1,"percent":100,"components":{"amountCertainty":{"score":1,"reason":"مبلغ مشخص است."},"moneyDirectionCertainty":{"score":1,"reason":"جهت پول مشخص است."},"completeness":{"score":1,"reason":"دسته انتخاب شده است."},"accountCertainty":{"score":1,"reason":"حساب مشخص است."}},"reasons":[],"summary":"پرداخت بابت حمل‌ونقل — ۷۰۰٬۰۰۰ تومان","policy":{"autoThreshold":0.95,"confirmThreshold":0.8,"neverAutomatic":["sales-invoice","purchase-invoice","capital-contribution","fixed-asset-purchase","depreciation"],"allowAiOnlyAutoPost":false,"minimumAmountCertainty":0.9,"manualOnly":false,"engineV2":false,"shadowMode":false,"capitalizationThreshold":null,"understandingMode":"off","understandingScope":"composite"}},"rule":"cash-expense","journalPlan":{"kind":"cash-expense","lines":[{"role":"expense-category","key":"حمل‌ونقل","debit":700000,"credit":0},{"role":"cash","key":"cash","debit":0,"credit":700000}],"memoHint":"حمل‌ونقل"},"decision":null,"guards":null,"guardContext":null}','2026-11-13 08:29:07');
INSERT INTO "financial_event_audit" ("id","event_id","stage","actor","detail","created_at") VALUES ('fce4799e-42c6-473b-8441-64cef0767534','062e3d35-0199-4ea0-939e-27f1e4c1138e','posted','659cdf89-dc0b-4b2b-b3d9-1eb206c09beb','{"journalEntryId":"395b5675-3e81-4c12-81d3-a2d53800eae5","documentNumber":2,"lines":[{"role":"expense-category","key":"حمل‌ونقل","debit":700000,"credit":0},{"role":"cash","key":"cash","debit":0,"credit":700000}]}','2026-11-13 08:29:07');
INSERT INTO "financial_event_audit" ("id","event_id","stage","actor","detail","created_at") VALUES ('3067b942-fc40-41f6-9f3f-23174b59c124','033c2fef-a481-44d8-8aff-fee20b9a1a23','captured','659cdf89-dc0b-4b2b-b3d9-1eb206c09beb','{"rawInput":"دادهٔ ساختگی پایه","transcript":"دادهٔ ساختگی پایه","event":{"kind":"cash-expense","amount":1200000,"occurredAt":"2026-10-03T08:00:00.000Z","dueAt":null,"category":"اجاره","counterparty":null,"counterpartyId":null,"accountId":"cash","reference":null,"settlementDirection":null,"payerName":null,"payerId":null,"fundedBy":null,"description":"اجاره","source":"text","evidence":"دادهٔ ساختگی پایه","amountReferenceOnly":false,"utterance":"دادهٔ ساختگی پایه","servicePeriodStart":null,"servicePeriodEnd":null,"refundable":null,"intendedUse":null,"contractReference":null,"destinationAccountId":null,"deliveryDate":null,"estimateBasis":null,"eventNature":"new","prepaymentSignal":false,"amountScaleAmbiguous":false,"chequeAgainst":null,"counterpartyRole":null,"receiptPurpose":null,"needsJudgment":null,"paymentPurpose":null},"confidence":{"route":"auto","score":1,"percent":100,"components":{"amountCertainty":{"score":1,"reason":"مبلغ مشخص است."},"moneyDirectionCertainty":{"score":1,"reason":"جهت پول مشخص است."},"completeness":{"score":1,"reason":"دسته انتخاب شده است."},"accountCertainty":{"score":1,"reason":"حساب مشخص است."}},"reasons":[],"summary":"پرداخت بابت اجاره — ۱٬۲۰۰٬۰۰۰ تومان","policy":{"autoThreshold":0.95,"confirmThreshold":0.8,"neverAutomatic":["sales-invoice","purchase-invoice","capital-contribution","fixed-asset-purchase","depreciation"],"allowAiOnlyAutoPost":false,"minimumAmountCertainty":0.9,"manualOnly":false,"engineV2":false,"shadowMode":false,"capitalizationThreshold":null,"understandingMode":"off","understandingScope":"composite"}},"rule":"cash-expense","journalPlan":{"kind":"cash-expense","lines":[{"role":"expense-category","key":"اجاره","debit":1200000,"credit":0},{"role":"cash","key":"cash","debit":0,"credit":1200000}],"memoHint":"اجاره"},"decision":null,"guards":null,"guardContext":null}','2026-11-13 08:29:07');
INSERT INTO "financial_event_audit" ("id","event_id","stage","actor","detail","created_at") VALUES ('391fe2ff-cc92-4640-b03f-f4b0a0f89e1d','033c2fef-a481-44d8-8aff-fee20b9a1a23','posted','659cdf89-dc0b-4b2b-b3d9-1eb206c09beb','{"journalEntryId":"71c05e46-bd63-472b-9a70-8ac55b412566","documentNumber":3,"lines":[{"role":"expense-category","key":"اجاره","debit":1200000,"credit":0},{"role":"cash","key":"cash","debit":0,"credit":1200000}]}','2026-11-13 08:29:07');
INSERT INTO "financial_events" ("id","source_event_id","kind","amount","occurred_at","due_at","payload","confidence","route","status","journal_entry_id","created_by","created_at","updated_at","decision_id","posting_plan","fingerprint","journal_source") VALUES ('cc149c75-1b0c-4066-b13a-99d873414327','transaction:250eafe7-2d50-4f25-b79c-32a0b7c7c6ca','cash-income',2500000,'2026-10-01T08:00:00.000Z',NULL,'{"kind":"cash-income","amount":2500000,"occurredAt":"2026-10-01T08:00:00.000Z","dueAt":null,"category":"فروش","counterparty":null,"counterpartyId":null,"accountId":"cash","reference":null,"settlementDirection":null,"payerName":null,"payerId":null,"fundedBy":null,"description":"فروش","source":"text","evidence":"دادهٔ ساختگی پایه","amountReferenceOnly":false,"utterance":"دادهٔ ساختگی پایه","servicePeriodStart":null,"servicePeriodEnd":null,"refundable":null,"intendedUse":null,"contractReference":null,"destinationAccountId":null,"deliveryDate":null,"estimateBasis":null,"eventNature":"new","prepaymentSignal":false,"amountScaleAmbiguous":false,"chequeAgainst":null,"counterpartyRole":null,"receiptPurpose":null,"needsJudgment":null,"paymentPurpose":null}','{"route":"auto","score":1,"percent":100,"components":{"amountCertainty":{"score":1,"reason":"مبلغ مشخص است."},"moneyDirectionCertainty":{"score":1,"reason":"جهت پول مشخص است."},"completeness":{"score":1,"reason":"دسته انتخاب شده است."},"accountCertainty":{"score":1,"reason":"حساب مشخص است."}},"reasons":[],"summary":"دریافت بابت فروش — ۲٬۵۰۰٬۰۰۰ تومان","policy":{"autoThreshold":0.95,"confirmThreshold":0.8,"neverAutomatic":["sales-invoice","purchase-invoice","capital-contribution","fixed-asset-purchase","depreciation"],"allowAiOnlyAutoPost":false,"minimumAmountCertainty":0.9,"manualOnly":false,"engineV2":false,"shadowMode":false,"capitalizationThreshold":null,"understandingMode":"off","understandingScope":"composite"}}','auto','posted','fad09d6e-7698-4b7c-9269-2e317a810cb7','659cdf89-dc0b-4b2b-b3d9-1eb206c09beb','2026-11-13 08:29:07','2026-11-13 08:29:07',NULL,'{"kind":"cash-income","lines":[{"role":"cash","key":"cash","debit":2500000,"credit":0},{"role":"income-category","key":"فروش","debit":0,"credit":2500000}],"memoHint":"فروش"}','cash-income|2500000|2026-10-01|فروش||cash','{"type":"transaction","id":"250eafe7-2d50-4f25-b79c-32a0b7c7c6ca"}');
INSERT INTO "financial_events" ("id","source_event_id","kind","amount","occurred_at","due_at","payload","confidence","route","status","journal_entry_id","created_by","created_at","updated_at","decision_id","posting_plan","fingerprint","journal_source") VALUES ('062e3d35-0199-4ea0-939e-27f1e4c1138e','transaction:ba2bc3ae-c21c-4a04-bc9e-c81cf6894164','cash-expense',700000,'2026-10-02T08:00:00.000Z',NULL,'{"kind":"cash-expense","amount":700000,"occurredAt":"2026-10-02T08:00:00.000Z","dueAt":null,"category":"حمل‌ونقل","counterparty":null,"counterpartyId":null,"accountId":"cash","reference":null,"settlementDirection":null,"payerName":null,"payerId":null,"fundedBy":null,"description":"حمل‌ونقل","source":"text","evidence":"دادهٔ ساختگی پایه","amountReferenceOnly":false,"utterance":"دادهٔ ساختگی پایه","servicePeriodStart":null,"servicePeriodEnd":null,"refundable":null,"intendedUse":null,"contractReference":null,"destinationAccountId":null,"deliveryDate":null,"estimateBasis":null,"eventNature":"new","prepaymentSignal":false,"amountScaleAmbiguous":false,"chequeAgainst":null,"counterpartyRole":null,"receiptPurpose":null,"needsJudgment":null,"paymentPurpose":null}','{"route":"auto","score":1,"percent":100,"components":{"amountCertainty":{"score":1,"reason":"مبلغ مشخص است."},"moneyDirectionCertainty":{"score":1,"reason":"جهت پول مشخص است."},"completeness":{"score":1,"reason":"دسته انتخاب شده است."},"accountCertainty":{"score":1,"reason":"حساب مشخص است."}},"reasons":[],"summary":"پرداخت بابت حمل‌ونقل — ۷۰۰٬۰۰۰ تومان","policy":{"autoThreshold":0.95,"confirmThreshold":0.8,"neverAutomatic":["sales-invoice","purchase-invoice","capital-contribution","fixed-asset-purchase","depreciation"],"allowAiOnlyAutoPost":false,"minimumAmountCertainty":0.9,"manualOnly":false,"engineV2":false,"shadowMode":false,"capitalizationThreshold":null,"understandingMode":"off","understandingScope":"composite"}}','auto','posted','395b5675-3e81-4c12-81d3-a2d53800eae5','659cdf89-dc0b-4b2b-b3d9-1eb206c09beb','2026-11-13 08:29:07','2026-11-13 08:29:07',NULL,'{"kind":"cash-expense","lines":[{"role":"expense-category","key":"حمل‌ونقل","debit":700000,"credit":0},{"role":"cash","key":"cash","debit":0,"credit":700000}],"memoHint":"حمل‌ونقل"}','cash-expense|700000|2026-10-02|حمل ونقل||cash','{"type":"transaction","id":"ba2bc3ae-c21c-4a04-bc9e-c81cf6894164"}');
INSERT INTO "financial_events" ("id","source_event_id","kind","amount","occurred_at","due_at","payload","confidence","route","status","journal_entry_id","created_by","created_at","updated_at","decision_id","posting_plan","fingerprint","journal_source") VALUES ('033c2fef-a481-44d8-8aff-fee20b9a1a23','transaction:51d71202-5ed4-400a-9e7f-6f7d6f70a343','cash-expense',1200000,'2026-10-03T08:00:00.000Z',NULL,'{"kind":"cash-expense","amount":1200000,"occurredAt":"2026-10-03T08:00:00.000Z","dueAt":null,"category":"اجاره","counterparty":null,"counterpartyId":null,"accountId":"cash","reference":null,"settlementDirection":null,"payerName":null,"payerId":null,"fundedBy":null,"description":"اجاره","source":"text","evidence":"دادهٔ ساختگی پایه","amountReferenceOnly":false,"utterance":"دادهٔ ساختگی پایه","servicePeriodStart":null,"servicePeriodEnd":null,"refundable":null,"intendedUse":null,"contractReference":null,"destinationAccountId":null,"deliveryDate":null,"estimateBasis":null,"eventNature":"new","prepaymentSignal":false,"amountScaleAmbiguous":false,"chequeAgainst":null,"counterpartyRole":null,"receiptPurpose":null,"needsJudgment":null,"paymentPurpose":null}','{"route":"auto","score":1,"percent":100,"components":{"amountCertainty":{"score":1,"reason":"مبلغ مشخص است."},"moneyDirectionCertainty":{"score":1,"reason":"جهت پول مشخص است."},"completeness":{"score":1,"reason":"دسته انتخاب شده است."},"accountCertainty":{"score":1,"reason":"حساب مشخص است."}},"reasons":[],"summary":"پرداخت بابت اجاره — ۱٬۲۰۰٬۰۰۰ تومان","policy":{"autoThreshold":0.95,"confirmThreshold":0.8,"neverAutomatic":["sales-invoice","purchase-invoice","capital-contribution","fixed-asset-purchase","depreciation"],"allowAiOnlyAutoPost":false,"minimumAmountCertainty":0.9,"manualOnly":false,"engineV2":false,"shadowMode":false,"capitalizationThreshold":null,"understandingMode":"off","understandingScope":"composite"}}','auto','posted','71c05e46-bd63-472b-9a70-8ac55b412566','659cdf89-dc0b-4b2b-b3d9-1eb206c09beb','2026-11-13 08:29:07','2026-11-13 08:29:07',NULL,'{"kind":"cash-expense","lines":[{"role":"expense-category","key":"اجاره","debit":1200000,"credit":0},{"role":"cash","key":"cash","debit":0,"credit":1200000}],"memoHint":"اجاره"}','cash-expense|1200000|2026-10-03|اجاره||cash','{"type":"transaction","id":"51d71202-5ed4-400a-9e7f-6f7d6f70a343"}');
INSERT INTO "journal_entries" ("id","source_type","source_id","revision","entry_kind","occurred_at","memo","reverses_entry_id","created_by","created_at","document_number","fiscal_year","approval_state","submitted_by","submitted_at","reviewed_by","reviewed_at","return_reason") VALUES ('fad09d6e-7698-4b7c-9269-2e317a810cb7','transaction','250eafe7-2d50-4f25-b79c-32a0b7c7c6ca',1,'normal','2026-10-01T08:00:00.000Z','دادهٔ ساختگی پایه',NULL,'659cdf89-dc0b-4b2b-b3d9-1eb206c09beb','2026-11-13 08:29:07',1,'1405','approved',NULL,NULL,NULL,NULL,'');
INSERT INTO "journal_entries" ("id","source_type","source_id","revision","entry_kind","occurred_at","memo","reverses_entry_id","created_by","created_at","document_number","fiscal_year","approval_state","submitted_by","submitted_at","reviewed_by","reviewed_at","return_reason") VALUES ('395b5675-3e81-4c12-81d3-a2d53800eae5','transaction','ba2bc3ae-c21c-4a04-bc9e-c81cf6894164',1,'normal','2026-10-02T08:00:00.000Z','دادهٔ ساختگی پایه',NULL,'659cdf89-dc0b-4b2b-b3d9-1eb206c09beb','2026-11-13 08:29:07',2,'1405','approved',NULL,NULL,NULL,NULL,'');
INSERT INTO "journal_entries" ("id","source_type","source_id","revision","entry_kind","occurred_at","memo","reverses_entry_id","created_by","created_at","document_number","fiscal_year","approval_state","submitted_by","submitted_at","reviewed_by","reviewed_at","return_reason") VALUES ('71c05e46-bd63-472b-9a70-8ac55b412566','transaction','51d71202-5ed4-400a-9e7f-6f7d6f70a343',1,'normal','2026-10-03T08:00:00.000Z','دادهٔ ساختگی پایه',NULL,'659cdf89-dc0b-4b2b-b3d9-1eb206c09beb','2026-11-13 08:29:07',3,'1405','approved',NULL,NULL,NULL,NULL,'');
INSERT INTO "journal_lines" ("id","entry_id","account_id","debit","credit","description","analytic_id","cost_center_id") VALUES ('3b76cfbe-3e12-454d-961c-3330c6c7e98c','fad09d6e-7698-4b7c-9269-2e317a810cb7','07b4bb36-fafc-4088-8128-ed30804e41f5',2500000,0,'',NULL,NULL);
INSERT INTO "journal_lines" ("id","entry_id","account_id","debit","credit","description","analytic_id","cost_center_id") VALUES ('c093df39-cdfb-4f16-8ba0-ecd7ff4c03c9','fad09d6e-7698-4b7c-9269-2e317a810cb7','942c0823-a9af-481a-a7e4-829eedb7e74b',0,2500000,'',NULL,NULL);
INSERT INTO "journal_lines" ("id","entry_id","account_id","debit","credit","description","analytic_id","cost_center_id") VALUES ('c7ebf1f3-c9dd-43ed-ade0-ece77f4d336a','395b5675-3e81-4c12-81d3-a2d53800eae5','2e97b12a-72d4-408c-80a7-bfa488d5c779',700000,0,'',NULL,NULL);
INSERT INTO "journal_lines" ("id","entry_id","account_id","debit","credit","description","analytic_id","cost_center_id") VALUES ('fe1b3f2e-56ef-4e14-ab37-d0db2c9c0b66','395b5675-3e81-4c12-81d3-a2d53800eae5','07b4bb36-fafc-4088-8128-ed30804e41f5',0,700000,'',NULL,NULL);
INSERT INTO "journal_lines" ("id","entry_id","account_id","debit","credit","description","analytic_id","cost_center_id") VALUES ('bfbbaa43-edb7-42a8-8fa3-a9e46318a6fb','71c05e46-bd63-472b-9a70-8ac55b412566','73016869-b6f2-42f3-8e04-c5297d641add',1200000,0,'',NULL,NULL);
INSERT INTO "journal_lines" ("id","entry_id","account_id","debit","credit","description","analytic_id","cost_center_id") VALUES ('8cd135f0-a781-4b7e-9018-6c4fcc3f4fb9','71c05e46-bd63-472b-9a70-8ac55b412566','07b4bb36-fafc-4088-8128-ed30804e41f5',0,1200000,'',NULL,NULL);
INSERT INTO "ledger_accounts" ("id","code","name","type","normal_side","source_kind","source_key","active","created_at","chart_account_id") VALUES ('ledger-opening-equity','3000','سرمایه و ماندهٔ افتتاحیه','equity','credit','system','opening-equity',1,'2026-11-13 08:29:07',NULL);
INSERT INTO "ledger_accounts" ("id","code","name","type","normal_side","source_kind","source_key","active","created_at","chart_account_id") VALUES ('07b4bb36-fafc-4088-8128-ed30804e41f5','1100','صندوق نقدی','asset','debit','operational-account','cash',1,'2026-11-13 08:29:07',NULL);
INSERT INTO "ledger_accounts" ("id","code","name","type","normal_side","source_kind","source_key","active","created_at","chart_account_id") VALUES ('942c0823-a9af-481a-a7e4-829eedb7e74b','4100','فروش','income','credit','income-category','فروش',1,'2026-11-13 08:29:07',NULL);
INSERT INTO "ledger_accounts" ("id","code","name","type","normal_side","source_kind","source_key","active","created_at","chart_account_id") VALUES ('2e97b12a-72d4-408c-80a7-bfa488d5c779','5100','حمل‌ونقل','expense','debit','expense-category','حمل‌ونقل',1,'2026-11-13 08:29:07',NULL);
INSERT INTO "ledger_accounts" ("id","code","name","type","normal_side","source_kind","source_key","active","created_at","chart_account_id") VALUES ('73016869-b6f2-42f3-8e04-c5297d641add','5101','اجاره','expense','debit','expense-category','اجاره',1,'2026-11-13 08:29:07',NULL);
INSERT INTO "settings" ("key","value") VALUES ('businessName','دفتر نمونه');
INSERT INTO "settings" ("key","value") VALUES ('currency','تومان');
INSERT INTO "settings" ("key","value") VALUES ('timezone','Asia/Tehran');
INSERT INTO "settings" ("key","value") VALUES ('profileType','business');
INSERT INTO "settings" ("key","value") VALUES ('onboardingDone','false');
INSERT INTO "settings" ("key","value") VALUES ('openingBalance','0');
INSERT INTO "settings" ("key","value") VALUES ('ownerName','');
INSERT INTO "settings" ("key","value") VALUES ('lowBalanceThreshold','2000000');
INSERT INTO "settings" ("key","value") VALUES ('alertSensitivity','balanced');
INSERT INTO "settings" ("key","value") VALUES ('accountOpeningMigrated','true');
INSERT INTO "tax_rates" ("id","name","rate_bps","treatment","active","is_default","created_at","updated_at") VALUES ('tax-none','بدون مالیات / معاف',0,'exempt',1,1,'2026-11-13 08:29:07','2026-11-13 08:29:07');
INSERT INTO "transactions" ("id","client_id","amount","type","category","raw_text","source","confidence","needs_review","confidence_details","review_reasons","review_state","restored_from","account_id","capital_flow","occurred_at","created_at","settlement_choice","contact_id","account","note","status","due_at","updated_at","journal_deferred","accounting_role") VALUES ('250eafe7-2d50-4f25-b79c-32a0b7c7c6ca',NULL,2500000,'income','فروش','دادهٔ ساختگی پایه','text',1,0,'{}','[]','ready',NULL,'cash','','2026-10-01T08:00:00.000Z','2026-11-13 08:29:07','',NULL,'cash','','confirmed',NULL,'2026-10-01T08:00:00.000Z',0,'');
INSERT INTO "transactions" ("id","client_id","amount","type","category","raw_text","source","confidence","needs_review","confidence_details","review_reasons","review_state","restored_from","account_id","capital_flow","occurred_at","created_at","settlement_choice","contact_id","account","note","status","due_at","updated_at","journal_deferred","accounting_role") VALUES ('ba2bc3ae-c21c-4a04-bc9e-c81cf6894164',NULL,700000,'expense','حمل‌ونقل','دادهٔ ساختگی پایه','text',1,0,'{}','[]','ready',NULL,'cash','','2026-10-02T08:00:00.000Z','2026-11-13 08:29:07','',NULL,'cash','','confirmed',NULL,'2026-10-02T08:00:00.000Z',0,'');
INSERT INTO "transactions" ("id","client_id","amount","type","category","raw_text","source","confidence","needs_review","confidence_details","review_reasons","review_state","restored_from","account_id","capital_flow","occurred_at","created_at","settlement_choice","contact_id","account","note","status","due_at","updated_at","journal_deferred","accounting_role") VALUES ('51d71202-5ed4-400a-9e7f-6f7d6f70a343',NULL,1200000,'expense','اجاره','دادهٔ ساختگی پایه','text',1,0,'{}','[]','ready',NULL,'cash','','2026-10-03T08:00:00.000Z','2026-11-13 08:29:07','',NULL,'cash','','confirmed',NULL,'2026-10-03T08:00:00.000Z',0,'');
