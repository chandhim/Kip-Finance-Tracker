import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";

export const accounts = sqliteTable(
  "accounts",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    groupType: text("group_type", { enum: ["account", "savings"] }).notNull(),
    openingBalanceMinor: integer("opening_balance_minor").notNull().default(0),
    currency: text("currency").notNull().default("LKR"),
    icon: text("icon"),
    color: text("color"),
    archived: integer("archived").notNull().default(0),
    description: text("description"),
    creditLimitMinor: integer("credit_limit_minor").notNull().default(0),
    includeInOverall: integer("include_in_overall").notNull().default(1),
    isDefault: integer("is_default").notNull().default(0),
  },
  (table) => [
    check(
      "accounts_group_type_check",
      sql`${table.groupType} IN ('account','savings')`,
    ),
  ],
);

export const categories = sqliteTable(
  "categories",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull().unique(),
    kind: text("kind", { enum: ["expense", "income"] }).notNull(),
    icon: text("icon").notNull(),
    color: text("color").notNull(),
    parentId: text("parent_id"),
  },
  (table) => [
    check("categories_kind_check", sql`${table.kind} IN ('expense','income')`),
  ],
);

export const transactions = sqliteTable(
  "transactions",
  {
    id: text("id").primaryKey(),
    type: text("type", { enum: ["expense", "income", "transfer"] }).notNull(),
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id),
    toAccountId: text("to_account_id").references(() => accounts.id),
    categoryId: text("category_id").references(() => categories.id),
    amountMinor: integer("amount_minor").notNull(),
    taxMinor: integer("tax_minor").notNull().default(0),
    feeMinor: integer("fee_minor").notNull().default(0),
    currency: text("currency").notNull().default("LKR"),
    occurredAt: text("occurred_at").notNull(),
    merchantNormalized: text("merchant_normalized"),
    comment: text("comment"),
    attachmentUri: text("attachment_uri"),
    slipSha256: text("slip_sha256"),
    source: text("source", {
      enum: ["manual", "gemini", "cache", "queue"],
    }).notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_tx_dup").on(table.occurredAt, table.amountMinor),
    index("idx_tx_hash").on(table.slipSha256),
    check("tx_amount_pos", sql`${table.amountMinor} > 0`),
    check(
      "tx_occurred_at_fmt",
      sql`${table.occurredAt} GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'`,
    ),
    check(
      "tx_transfer_to_acc",
      sql`(${table.type} = 'transfer') = (${table.toAccountId} IS NOT NULL)`,
    ),
    check(
      "tx_transfer_diff_acc",
      sql`${table.toAccountId} IS NULL OR ${table.toAccountId} <> ${table.accountId}`,
    ),
    check("tx_tax_fee_nonneg", sql`${table.taxMinor} >= 0 AND ${table.feeMinor} >= 0`),
    check(
      "tx_category_req",
      sql`${table.type} = 'transfer' OR ${table.categoryId} IS NOT NULL`,
    ),
  ],
);

export const merchantAliases = sqliteTable("merchant_aliases", {
  merchantNormalized: text("merchant_normalized").primaryKey(),
  categoryId: text("category_id")
    .notNull()
    .references(() => categories.id),
  confirmations: integer("confirmations").notNull().default(1),
  updatedAt: text("updated_at").notNull(),
});

export const extractionCache = sqliteTable(
  "extraction_cache",
  {
    slipSha256: text("slip_sha256").notNull(),
    promptVersion: text("prompt_version").notNull(),
    model: text("model").notNull(),
    validatedJson: text("validated_json").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.slipSha256, table.promptVersion, table.model],
    }),
  ],
);

export const scanQueue = sqliteTable(
  "scan_queue",
  {
    id: text("id").primaryKey(),
    imageUri: text("image_uri").notNull(),
    slipSha256: text("slip_sha256").notNull(),
    status: text("status", {
      enum: ["pending", "processing", "ready", "done", "discarded", "failed"],
    }).notNull(),
    validatedJson: text("validated_json"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    check(
      "scan_queue_status_check",
      sql`${table.status} IN ('pending','processing','ready','done','discarded','failed')`,
    ),
  ],
);

export const aiExtractions = sqliteTable(
  "ai_extractions",
  {
    id: text("id").primaryKey(),
    slipSha256: text("slip_sha256").notNull(),
    transactionId: text("transaction_id").references(() => transactions.id),
    model: text("model").notNull(),
    promptVersion: text("prompt_version").notNull(),
    confidenceVersion: text("confidence_version").notNull(),
    latencyMs: integer("latency_ms"),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    retries: integer("retries").notNull().default(0),
    outcome: text("outcome", {
      enum: ["ok", "schema_invalid", "timeout", "rate_limited", "error"],
    }).notNull(),
    mathValid: integer("math_valid"),
    itemsValid: integer("items_valid"),
    fieldConfidence: text("field_confidence"),
    extractedRedacted: text("extracted_redacted"),
    confirmedRedacted: text("confirmed_redacted"),
    editedFields: text("edited_fields"),
    fewshotCount: integer("fewshot_count").notNull().default(0),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    check(
      "ai_extractions_outcome_check",
      sql`${table.outcome} IN ('ok','schema_invalid','timeout','rate_limited','error')`,
    ),
  ],
);

export const budgets = sqliteTable(
  "budgets",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    period: text("period", { enum: ["weekly", "monthly", "yearly"] }).notNull(),
    amountMinor: integer("amount_minor").notNull(),
    currency: text("currency").notNull().default("LKR"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    check("budgets_period_check", sql`${table.period} IN ('weekly','monthly','yearly')`),
    check("budgets_amount_pos", sql`${table.amountMinor} > 0`),
  ],
);

export const budgetCategories = sqliteTable(
  "budget_categories",
  {
    budgetId: text("budget_id")
      .notNull()
      .references(() => budgets.id, { onDelete: "cascade" }),
    categoryId: text("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.budgetId, table.categoryId] })],
);
