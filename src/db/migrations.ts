/**
 * Exact SQLite DDL matching SRS v2.2 Section 7.
 * Executed on database initialization so every CHECK constraint, foreign key,
 * WAL pragma, and index is strictly enforced at the SQLite engine level.
 */
export const SCHEMA_V1_STATEMENTS: readonly string[] = [
  `PRAGMA journal_mode = WAL;`,
  `PRAGMA foreign_keys = ON;`,
  `CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    group_type TEXT NOT NULL CHECK (group_type IN ('account','savings')),
    opening_balance_minor INTEGER NOT NULL DEFAULT 0,
    currency TEXT NOT NULL DEFAULT 'LKR',
    icon TEXT,
    color TEXT,
    archived INTEGER NOT NULL DEFAULT 0,
    description TEXT,
    credit_limit_minor INTEGER NOT NULL DEFAULT 0,
    include_in_overall INTEGER NOT NULL DEFAULT 1,
    is_default INTEGER NOT NULL DEFAULT 0
  );`,
  `CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    kind TEXT NOT NULL CHECK (kind IN ('expense','income')),
    icon TEXT NOT NULL,
    color TEXT NOT NULL,
    parent_id TEXT REFERENCES categories(id) ON DELETE CASCADE
  );`,
  `CREATE TABLE IF NOT EXISTS transactions (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL CHECK (type IN ('expense','income','transfer')),
    account_id TEXT NOT NULL REFERENCES accounts(id),
    to_account_id TEXT REFERENCES accounts(id),
    category_id TEXT REFERENCES categories(id),
    amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
    tax_minor INTEGER NOT NULL DEFAULT 0,
    fee_minor INTEGER NOT NULL DEFAULT 0,
    currency TEXT NOT NULL DEFAULT 'LKR',
    occurred_at TEXT NOT NULL CHECK (occurred_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    merchant_normalized TEXT,
    comment TEXT,
    attachment_uri TEXT,
    slip_sha256 TEXT,
    source TEXT NOT NULL CHECK (source IN ('manual','gemini','cache','queue')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CHECK ((type = 'transfer') = (to_account_id IS NOT NULL)),
    CHECK (to_account_id IS NULL OR to_account_id <> account_id),
    CHECK (tax_minor >= 0 AND fee_minor >= 0),
    CHECK (type = 'transfer' OR category_id IS NOT NULL)
  );`,
  `CREATE INDEX IF NOT EXISTS idx_tx_dup ON transactions (occurred_at, amount_minor);`,
  `CREATE INDEX IF NOT EXISTS idx_tx_hash ON transactions (slip_sha256);`,
  `CREATE TABLE IF NOT EXISTS merchant_aliases (
    merchant_normalized TEXT PRIMARY KEY,
    category_id TEXT NOT NULL REFERENCES categories(id),
    confirmations INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS extraction_cache (
    slip_sha256 TEXT NOT NULL,
    prompt_version TEXT NOT NULL,
    model TEXT NOT NULL,
    validated_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (slip_sha256, prompt_version, model)
  );`,
  `CREATE TABLE IF NOT EXISTS scan_queue (
    id TEXT PRIMARY KEY,
    image_uri TEXT NOT NULL,
    slip_sha256 TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending','processing','ready','done','discarded','failed')),
    validated_json TEXT,
    attempts INTEGER NOT NULL DEFAULT 0,
    last_error TEXT,
    created_at TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS ai_extractions (
    id TEXT PRIMARY KEY,
    slip_sha256 TEXT NOT NULL,
    transaction_id TEXT REFERENCES transactions(id),
    model TEXT NOT NULL,
    prompt_version TEXT NOT NULL,
    confidence_version TEXT NOT NULL,
    latency_ms INTEGER,
    input_tokens INTEGER,
    output_tokens INTEGER,
    retries INTEGER NOT NULL DEFAULT 0,
    outcome TEXT NOT NULL CHECK (outcome IN ('ok','schema_invalid','timeout','rate_limited','error')),
    math_valid INTEGER,
    items_valid INTEGER,
    field_confidence TEXT,
    extracted_redacted TEXT,
    confirmed_redacted TEXT,
    edited_fields TEXT,
    fewshot_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS budgets (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    period TEXT NOT NULL CHECK (period IN ('weekly','monthly','yearly')),
    amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
    currency TEXT NOT NULL DEFAULT 'LKR',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS budget_categories (
    budget_id TEXT NOT NULL REFERENCES budgets(id) ON DELETE CASCADE,
    category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
    PRIMARY KEY (budget_id, category_id)
  );`,
];
