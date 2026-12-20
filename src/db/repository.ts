import { computeIntervalRange, todayLocalDate } from "../domain/dates";
import { detectDuplicate, type DuplicateCandidate, type DuplicateProbe } from "../domain/duplicates";
import { validateTransactionDraft, type TransactionDraftInput } from "../domain/validation";
import type {
  Account,
  AccountGroupType,
  AccountWithBalance,
  AiExtractionRow,
  Budget,
  BudgetPeriod,
  BudgetWithProgress,
  Category,
  CategoryKind,
  CategoryStatRow,
  ConfidenceLevel,
  DuplicateMatch,
  ExtractionCacheRow,
  ExtractionOutcome,
  FieldConfidenceMap,
  MerchantAlias,
  ScanQueueRow,
  ScanQueueStatus,
  Transaction,
  TransactionSource,
  TransactionType,
  TransactionWithDetails,
} from "../domain/types";
import type { SqlDriver, SqlParam } from "./driver";
import { SCHEMA_V1_STATEMENTS } from "./migrations";
import { DEFAULT_ACCOUNTS, DEFAULT_CATEGORIES, PROTECTED_CATEGORY_NAMES } from "./seed";

function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`;
}

export interface ConfirmExtractionLink {
  extractionId?: string;
  slipSha256: string;
  model: string;
  promptVersion: string;
  confidenceVersion: string;
  latencyMs: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  retries: number;
  outcome: ExtractionOutcome;
  mathValid: boolean | null;
  itemsValid: boolean | null;
  fieldConfidence: FieldConfidenceMap | null;
  extractedRedactedJson: string | null;
  confirmedRedactedJson: string;
  editedFields: string[];
  fewshotCount: number;
}

export interface ConfirmTransactionParams {
  draft: TransactionDraftInput;
  extraction?: ConfirmExtractionLink | null;
  queueItemId?: string | null;
  nowIso?: string;
}

export interface FieldCalibrationBucket {
  highTotal: number;
  highEdited: number;
  highEditRate: number | null;
  checkTotal: number;
  checkEdited: number;
  checkEditRate: number | null;
}

export interface AiQualitySummary {
  totalScans: number;
  schemaValidCount: number;
  schemaValidRate: number | null;
  fallbackCount: number;
  fallbackRate: number | null;
  p50LatencyMs: number | null;
  p95LatencyMs: number | null;
  meanInputTokens: number | null;
  meanOutputTokens: number | null;
  confirmedCount: number;
  perFieldEditRate: Record<string, { edited: number; total: number; rate: number | null }>;
  calibration: Record<keyof FieldConfidenceMap, FieldCalibrationBucket>;
  categorySources: {
    memory: number;
    fewshot: number;
    model: number;
    fallback: number;
  };
}

export interface PastCorrectionExample {
  extractedRedactedJson: string;
  confirmedRedactedJson: string;
  merchantNormalized: string | null;
  categoryName: string | null;
  createdAt: string;
}

function percentile(values: number[], p: number): number | null {
  if (values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

function parseJsonObject(raw: string | null): Record<string, unknown> | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

function parseJsonStringArray(raw: string | null): string[] {
  if (!raw) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((item): item is string => typeof item === "string");
    }
    return [];
  } catch {
    return [];
  }
}

export class SlipLedgerRepository {
  constructor(private readonly driver: SqlDriver) {}

  public initialize(): void {
    for (const stmt of SCHEMA_V1_STATEMENTS) {
      this.driver.exec(stmt);
    }
    this.ensureAccountUpgradeColumns();
    this.ensureCategoryUpgradeColumns();
    this.seedDefaults();
  }

  private ensureCategoryUpgradeColumns(): void {
    const cols = this.driver.getAll<{ name: string }>(`PRAGMA table_info(categories)`);
    const existing = new Set(cols.map((c) => c.name));
    if (!existing.has("parent_id")) {
      this.driver.exec(
        `ALTER TABLE categories ADD COLUMN parent_id TEXT REFERENCES categories(id) ON DELETE CASCADE;`,
      );
    }
  }

  private ensureAccountUpgradeColumns(): void {
    const cols = this.driver.getAll<{ name: string }>(`PRAGMA table_info(accounts)`);
    const existing = new Set(cols.map((c) => c.name));
    if (!existing.has("description")) {
      this.driver.exec(`ALTER TABLE accounts ADD COLUMN description TEXT;`);
    }
    if (!existing.has("credit_limit_minor")) {
      this.driver.exec(
        `ALTER TABLE accounts ADD COLUMN credit_limit_minor INTEGER NOT NULL DEFAULT 0;`,
      );
    }
    if (!existing.has("include_in_overall")) {
      this.driver.exec(
        `ALTER TABLE accounts ADD COLUMN include_in_overall INTEGER NOT NULL DEFAULT 1;`,
      );
    }
    if (!existing.has("is_default")) {
      this.driver.exec(
        `ALTER TABLE accounts ADD COLUMN is_default INTEGER NOT NULL DEFAULT 0;`,
      );
    }
  }

  public seedDefaults(): void {
    this.driver.transaction(() => {
      for (const acc of DEFAULT_ACCOUNTS) {
        this.driver.run(
          `INSERT OR IGNORE INTO accounts
            (id, name, group_type, opening_balance_minor, currency, icon, color, archived)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            acc.id,
            acc.name,
            acc.groupType,
            acc.openingBalanceMinor,
            acc.currency,
            acc.icon,
            acc.color,
            acc.archived,
          ],
        );
      }

      for (const cat of DEFAULT_CATEGORIES) {
        this.driver.run(
          `INSERT OR IGNORE INTO categories (id, name, kind, icon, color)
           VALUES (?, ?, ?, ?, ?)`,
          [cat.id, cat.name, cat.kind, cat.icon, cat.color],
        );
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Accounts & Derived Balances
  // ---------------------------------------------------------------------------

  public getAccountsWithBalances(includeArchived: boolean = false): AccountWithBalance[] {
    const whereClause = includeArchived ? "" : "WHERE a.archived = 0";
    const rows = this.driver.getAll<{
      id: string;
      name: string;
      group_type: AccountGroupType;
      opening_balance_minor: number;
      currency: string;
      icon: string | null;
      color: string | null;
      archived: number;
      description: string | null;
      credit_limit_minor: number;
      include_in_overall: number;
      is_default: number;
      balance_minor: number;
    }>(
      `SELECT
        a.id,
        a.name,
        a.group_type,
        a.opening_balance_minor,
        a.currency,
        a.icon,
        a.color,
        a.archived,
        a.description,
        a.credit_limit_minor,
        a.include_in_overall,
        a.is_default,
        a.opening_balance_minor
          + COALESCE((SELECT SUM(t.amount_minor) FROM transactions t WHERE t.account_id = a.id AND t.type = 'income'), 0)
          - COALESCE((SELECT SUM(t.amount_minor) FROM transactions t WHERE t.account_id = a.id AND t.type = 'expense'), 0)
          - COALESCE((SELECT SUM(t.amount_minor) FROM transactions t WHERE t.account_id = a.id AND t.type = 'transfer'), 0)
          + COALESCE((SELECT SUM(t.amount_minor) FROM transactions t WHERE t.to_account_id = a.id AND t.type = 'transfer'), 0)
          AS balance_minor
      FROM accounts a
      ${whereClause}
      ORDER BY a.group_type ASC, a.is_default DESC, a.name ASC`,
    );

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      groupType: r.group_type,
      openingBalanceMinor: r.opening_balance_minor,
      currency: r.currency,
      icon: r.icon,
      color: r.color,
      archived: r.archived,
      description: r.description ?? null,
      creditLimitMinor: r.credit_limit_minor ?? 0,
      includeInOverall: r.include_in_overall ?? 1,
      isDefault: r.is_default ?? 0,
      balanceMinor: r.balance_minor,
    }));
  }

  public getNetBalanceMinor(): number {
    const accounts = this.getAccountsWithBalances(false);
    return accounts
      .filter((a) => (a.includeInOverall ?? 1) === 1)
      .reduce((sum, a) => sum + a.balanceMinor, 0);
  }

  public getAccountPeriodSummary(
    accountId: string,
    bounds?: { start: string | null; end: string | null },
  ): {
    openingBalanceMinor: number;
    closingBalanceMinor: number;
    periodDeltaMinor: number;
    operationCount: number;
  } {
    const acc = this.driver.getFirst<{ opening_balance_minor: number }>(
      `SELECT opening_balance_minor FROM accounts WHERE id = ?`,
      [accountId],
    );
    const baseOpening = acc?.opening_balance_minor ?? 0;

    const deltaBefore = (dateLimit: string | null): number => {
      if (!dateLimit) return 0;
      const r = this.driver.getFirst<{ delta: number | null }>(
        `SELECT
          SUM(CASE
            WHEN account_id = ? AND type = 'income' THEN amount_minor
            WHEN account_id = ? AND type = 'expense' THEN -amount_minor
            WHEN account_id = ? AND type = 'transfer' THEN -amount_minor
            WHEN to_account_id = ? AND type = 'transfer' THEN amount_minor
            ELSE 0
          END) AS delta
         FROM transactions
         WHERE (account_id = ? OR to_account_id = ?) AND occurred_at < ?`,
        [accountId, accountId, accountId, accountId, accountId, accountId, dateLimit],
      );
      return r?.delta ?? 0;
    };

    const openingBalanceMinor = baseOpening + deltaBefore(bounds?.start ?? null);

    const where: string[] = ["(account_id = ? OR to_account_id = ?)"];
    const params: SqlParam[] = [
      accountId,
      accountId,
      accountId,
      accountId,
      accountId,
      accountId,
    ];
    if (bounds?.start) {
      where.push("occurred_at >= ?");
      params.push(bounds.start);
    }
    if (bounds?.end) {
      where.push("occurred_at <= ?");
      params.push(bounds.end);
    }

    const periodRow = this.driver.getFirst<{
      delta: number | null;
      cnt: number;
    }>(
      `SELECT
        SUM(CASE
          WHEN account_id = ? AND type = 'income' THEN amount_minor
          WHEN account_id = ? AND type = 'expense' THEN -amount_minor
          WHEN account_id = ? AND type = 'transfer' THEN -amount_minor
          WHEN to_account_id = ? AND type = 'transfer' THEN amount_minor
          ELSE 0
        END) AS delta,
        COUNT(id) AS cnt
       FROM transactions
       WHERE ${where.join(" AND ")}`,
      params,
    );

    const periodDeltaMinor = periodRow?.delta ?? 0;
    return {
      openingBalanceMinor,
      closingBalanceMinor: openingBalanceMinor + periodDeltaMinor,
      periodDeltaMinor,
      operationCount: periodRow?.cnt ?? 0,
    };
  }

  public createAccount(input: {
    id?: string;
    name: string;
    groupType: AccountGroupType;
    openingBalanceMinor?: number;
    currency?: string;
    icon?: string | null;
    color?: string | null;
    description?: string | null;
    creditLimitMinor?: number;
    includeInOverall?: number;
    isDefault?: number;
  }): Account {
    const id = input.id ?? generateId("acc");
    const account: Account = {
      id,
      name: input.name.trim(),
      groupType: input.groupType,
      openingBalanceMinor: input.openingBalanceMinor ?? 0,
      currency: input.currency ?? "LKR",
      icon: input.icon ?? "wallet-outline",
      color: input.color ?? "#A8C7FA",
      archived: 0,
      description: input.description ?? null,
      creditLimitMinor: Math.max(0, input.creditLimitMinor ?? 0),
      includeInOverall: input.includeInOverall ?? 1,
      isDefault: input.isDefault ?? 0,
    };
    this.driver.run(
      `INSERT INTO accounts (
        id, name, group_type, opening_balance_minor, currency, icon, color, archived,
        description, credit_limit_minor, include_in_overall, is_default
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`,
      [
        account.id,
        account.name,
        account.groupType,
        account.openingBalanceMinor,
        account.currency,
        account.icon,
        account.color,
        account.description ?? null,
        account.creditLimitMinor ?? 0,
        account.includeInOverall ?? 1,
        account.isDefault ?? 0,
      ],
    );
    return account;
  }

  public updateAccount(
    id: string,
    patch: Partial<
      Pick<
        Account,
        | "name"
        | "groupType"
        | "openingBalanceMinor"
        | "currency"
        | "icon"
        | "color"
        | "archived"
        | "description"
        | "creditLimitMinor"
        | "includeInOverall"
        | "isDefault"
      >
    >,
  ): void {
    const sets: string[] = [];
    const params: SqlParam[] = [];
    if (patch.name !== undefined) {
      sets.push("name = ?");
      params.push(patch.name.trim());
    }
    if (patch.groupType !== undefined) {
      sets.push("group_type = ?");
      params.push(patch.groupType);
    }
    if (patch.openingBalanceMinor !== undefined) {
      sets.push("opening_balance_minor = ?");
      params.push(patch.openingBalanceMinor);
    }
    if (patch.currency !== undefined) {
      sets.push("currency = ?");
      params.push(patch.currency);
    }
    if (patch.icon !== undefined) {
      sets.push("icon = ?");
      params.push(patch.icon);
    }
    if (patch.color !== undefined) {
      sets.push("color = ?");
      params.push(patch.color);
    }
    if (patch.archived !== undefined) {
      sets.push("archived = ?");
      params.push(patch.archived);
    }
    if (patch.description !== undefined) {
      sets.push("description = ?");
      params.push(patch.description ? patch.description.trim() : null);
    }
    if (patch.creditLimitMinor !== undefined) {
      sets.push("credit_limit_minor = ?");
      params.push(Math.max(0, patch.creditLimitMinor));
    }
    if (patch.includeInOverall !== undefined) {
      sets.push("include_in_overall = ?");
      params.push(patch.includeInOverall);
    }
    if (patch.isDefault !== undefined) {
      sets.push("is_default = ?");
      params.push(patch.isDefault);
    }
    if (sets.length === 0) {
      return;
    }
    params.push(id);
    this.driver.run(`UPDATE accounts SET ${sets.join(", ")} WHERE id = ?`, params);
  }

  public deleteAccount(id: string): void {
    const linked = this.driver.getFirst<{ cnt: number }>(
      `SELECT COUNT(id) AS cnt FROM transactions WHERE account_id = ? OR to_account_id = ?`,
      [id, id],
    );
    if ((linked?.cnt ?? 0) > 0) {
      throw new Error(
        "This account has transactions. Move it to archive instead, or delete its transactions first.",
      );
    }
    this.driver.run(`DELETE FROM accounts WHERE id = ?`, [id]);
  }

  // ---------------------------------------------------------------------------
  // Categories
  // ---------------------------------------------------------------------------

  public listCategories(kind?: CategoryKind): Category[] {
    const rows = kind
      ? this.driver.getAll<{
          id: string;
          name: string;
          kind: CategoryKind;
          icon: string;
          color: string;
          parent_id: string | null;
        }>(
          `SELECT id, name, kind, icon, color, parent_id FROM categories WHERE kind = ? ORDER BY name ASC`,
          [kind],
        )
      : this.driver.getAll<{
          id: string;
          name: string;
          kind: CategoryKind;
          icon: string;
          color: string;
          parent_id: string | null;
        }>(
          `SELECT id, name, kind, icon, color, parent_id FROM categories ORDER BY kind ASC, name ASC`,
        );

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      kind: r.kind,
      icon: r.icon,
      color: r.color,
      parentId: r.parent_id ?? null,
    }));
  }

  public createCategory(input: {
    id?: string;
    name: string;
    kind: CategoryKind;
    icon: string;
    color: string;
    parentId?: string | null;
  }): Category {
    const cat: Category = {
      id: input.id ?? generateId("cat"),
      name: input.name.trim(),
      kind: input.kind,
      icon: input.icon,
      color: input.color,
      parentId: input.parentId ?? null,
    };
    this.driver.run(
      `INSERT INTO categories (id, name, kind, icon, color, parent_id) VALUES (?, ?, ?, ?, ?, ?)`,
      [cat.id, cat.name, cat.kind, cat.icon, cat.color, cat.parentId ?? null],
    );
    return cat;
  }

  public updateCategory(
    id: string,
    patch: Partial<Pick<Category, "name" | "icon" | "color" | "parentId">>,
  ): void {
    const existing = this.driver.getFirst<{ name: string }>(
      `SELECT name FROM categories WHERE id = ?`,
      [id],
    );
    if (!existing) {
      return;
    }
    if (
      patch.name !== undefined &&
      PROTECTED_CATEGORY_NAMES.has(existing.name) &&
      patch.name.trim() !== existing.name
    ) {
      throw new Error(`Fallback category "${existing.name}" cannot be renamed.`);
    }
    const sets: string[] = [];
    const params: SqlParam[] = [];
    if (patch.name !== undefined) {
      sets.push("name = ?");
      params.push(patch.name.trim());
    }
    if (patch.icon !== undefined) {
      sets.push("icon = ?");
      params.push(patch.icon);
    }
    if (patch.color !== undefined) {
      sets.push("color = ?");
      params.push(patch.color);
    }
    if (patch.parentId !== undefined) {
      sets.push("parent_id = ?");
      params.push(patch.parentId ?? null);
    }
    if (sets.length === 0) {
      return;
    }
    params.push(id);
    this.driver.run(`UPDATE categories SET ${sets.join(", ")} WHERE id = ?`, params);
  }

  public deleteCategory(id: string): void {
    const existing = this.driver.getFirst<{
      name: string;
      kind: CategoryKind;
      parent_id: string | null;
    }>(`SELECT name, kind, parent_id FROM categories WHERE id = ?`, [id]);
    if (!existing) {
      return;
    }
    if (PROTECTED_CATEGORY_NAMES.has(existing.name)) {
      throw new Error(`Fallback category "${existing.name}" cannot be deleted.`);
    }
    const fallbackName =
      existing.kind === "income" ? "Other income" : "Uncategorized";
    const fallback = this.driver.getFirst<{ id: string }>(
      `SELECT id FROM categories WHERE name = ?`,
      [fallbackName],
    );
    const reassignId = existing.parent_id ?? fallback?.id ?? null;

    this.driver.transaction(() => {
      const children = this.driver.getAll<{ id: string }>(
        `SELECT id FROM categories WHERE parent_id = ?`,
        [id],
      );
      const idsToReassign = [id, ...children.map((c) => c.id)];
      if (reassignId) {
        for (const targetId of idsToReassign) {
          this.driver.run(
            `UPDATE transactions SET category_id = ? WHERE category_id = ?`,
            [reassignId, targetId],
          );
          this.driver.run(
            `UPDATE merchant_aliases SET category_id = ? WHERE category_id = ?`,
            [reassignId, targetId],
          );
        }
      }
      this.driver.run(`DELETE FROM categories WHERE parent_id = ?`, [id]);
      this.driver.run(`DELETE FROM categories WHERE id = ?`, [id]);
    });
  }

  // ---------------------------------------------------------------------------
  // Transactions & Single-Transaction Confirm (NFR-4)
  // ---------------------------------------------------------------------------

  public confirmTransaction(params: ConfirmTransactionParams): Transaction {
    const validation = validateTransactionDraft(params.draft);
    if (!validation.ok) {
      throw new Error(validation.error);
    }

    const nowIso = params.nowIso ?? new Date().toISOString();
    const isEdit = Boolean(params.draft.id);
    const txId = params.draft.id ?? generateId("tx");

    return this.driver.transaction(() => {
      let createdAt = nowIso;
      if (isEdit) {
        const existing = this.driver.getFirst<{ created_at: string }>(
          `SELECT created_at FROM transactions WHERE id = ?`,
          [txId],
        );
        if (existing) {
          createdAt = existing.created_at;
          this.driver.run(
            `UPDATE transactions SET
              type = ?,
              account_id = ?,
              to_account_id = ?,
              category_id = ?,
              amount_minor = ?,
              tax_minor = ?,
              fee_minor = ?,
              currency = ?,
              occurred_at = ?,
              merchant_normalized = ?,
              comment = ?,
              attachment_uri = ?,
              slip_sha256 = ?,
              source = ?,
              updated_at = ?
            WHERE id = ?`,
            [
              params.draft.type,
              params.draft.accountId,
              params.draft.toAccountId,
              params.draft.categoryId,
              params.draft.amountMinor,
              params.draft.taxMinor,
              params.draft.feeMinor,
              params.draft.currency,
              params.draft.occurredAt,
              params.draft.merchantNormalized,
              params.draft.comment,
              params.draft.attachmentUri,
              params.draft.slipSha256,
              params.draft.source,
              nowIso,
              txId,
            ],
          );
        } else {
          this.insertTransactionRow(txId, params.draft, createdAt, nowIso);
        }
      } else {
        this.insertTransactionRow(txId, params.draft, createdAt, nowIso);
      }

      // Record extraction telemetry & user corrections
      if (params.extraction) {
        const ext = params.extraction;
        const extId = ext.extractionId ?? generateId("ext");
        const existingExt = this.driver.getFirst<{ id: string }>(
          `SELECT id FROM ai_extractions WHERE id = ?`,
          [extId],
        );
        if (existingExt) {
          this.driver.run(
            `UPDATE ai_extractions SET
              transaction_id = ?,
              confirmed_redacted = ?,
              edited_fields = ?
            WHERE id = ?`,
            [
              txId,
              ext.confirmedRedactedJson,
              JSON.stringify(ext.editedFields),
              extId,
            ],
          );
        } else {
          this.driver.run(
            `INSERT INTO ai_extractions (
              id, slip_sha256, transaction_id, model, prompt_version, confidence_version,
              latency_ms, input_tokens, output_tokens, retries, outcome,
              math_valid, items_valid, field_confidence,
              extracted_redacted, confirmed_redacted, edited_fields, fewshot_count, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              extId,
              ext.slipSha256,
              txId,
              ext.model,
              ext.promptVersion,
              ext.confidenceVersion,
              ext.latencyMs,
              ext.inputTokens,
              ext.outputTokens,
              ext.retries,
              ext.outcome,
              ext.mathValid === null ? null : ext.mathValid ? 1 : 0,
              ext.itemsValid === null ? null : ext.itemsValid ? 1 : 0,
              ext.fieldConfidence ? JSON.stringify(ext.fieldConfidence) : null,
              ext.extractedRedactedJson,
              ext.confirmedRedactedJson,
              JSON.stringify(ext.editedFields),
              ext.fewshotCount,
              nowIso,
            ],
          );
        }
      }

      // Merchant -> category memory (FR-6)
      if (
        params.draft.type !== "transfer" &&
        params.draft.merchantNormalized &&
        params.draft.categoryId
      ) {
        this.upsertMerchantAliasInternal(
          params.draft.merchantNormalized,
          params.draft.categoryId,
          nowIso,
        );
      }

      // Mark queue item done if this confirmation came from scan_queue (FR-7)
      if (params.queueItemId) {
        this.driver.run(
          `UPDATE scan_queue SET status = 'done' WHERE id = ?`,
          [params.queueItemId],
        );
      }

      return {
        id: txId,
        type: params.draft.type,
        accountId: params.draft.accountId,
        toAccountId: params.draft.toAccountId,
        categoryId: params.draft.categoryId,
        amountMinor: params.draft.amountMinor,
        taxMinor: params.draft.taxMinor,
        feeMinor: params.draft.feeMinor,
        currency: params.draft.currency,
        occurredAt: params.draft.occurredAt,
        merchantNormalized: params.draft.merchantNormalized,
        comment: params.draft.comment,
        attachmentUri: params.draft.attachmentUri,
        slipSha256: params.draft.slipSha256,
        source: params.draft.source,
        createdAt,
        updatedAt: nowIso,
      };
    });
  }

  private insertTransactionRow(
    id: string,
    draft: TransactionDraftInput,
    createdAt: string,
    updatedAt: string,
  ): void {
    this.driver.run(
      `INSERT INTO transactions (
        id, type, account_id, to_account_id, category_id,
        amount_minor, tax_minor, fee_minor, currency, occurred_at,
        merchant_normalized, comment, attachment_uri, slip_sha256,
        source, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        draft.type,
        draft.accountId,
        draft.toAccountId,
        draft.categoryId,
        draft.amountMinor,
        draft.taxMinor,
        draft.feeMinor,
        draft.currency,
        draft.occurredAt,
        draft.merchantNormalized,
        draft.comment,
        draft.attachmentUri,
        draft.slipSha256,
        draft.source,
        createdAt,
        updatedAt,
      ],
    );
  }

  public getTransactionById(id: string): Transaction | null {
    const r = this.driver.getFirst<{
      id: string;
      type: TransactionType;
      account_id: string;
      to_account_id: string | null;
      category_id: string | null;
      amount_minor: number;
      tax_minor: number;
      fee_minor: number;
      currency: string;
      occurred_at: string;
      merchant_normalized: string | null;
      comment: string | null;
      attachment_uri: string | null;
      slip_sha256: string | null;
      source: TransactionSource;
      created_at: string;
      updated_at: string;
    }>(`SELECT * FROM transactions WHERE id = ?`, [id]);

    if (!r) {
      return null;
    }

    return {
      id: r.id,
      type: r.type,
      accountId: r.account_id,
      toAccountId: r.to_account_id,
      categoryId: r.category_id,
      amountMinor: r.amount_minor,
      taxMinor: r.tax_minor,
      feeMinor: r.fee_minor,
      currency: r.currency,
      occurredAt: r.occurred_at,
      merchantNormalized: r.merchant_normalized,
      comment: r.comment,
      attachmentUri: r.attachment_uri,
      slipSha256: r.slip_sha256,
      source: r.source,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  public listTransactions(bounds?: {
    start: string | null;
    end: string | null;
    accountId?: string;
    categoryId?: string;
  }): TransactionWithDetails[] {
    const where: string[] = [];
    const params: SqlParam[] = [];
    if (bounds?.start) {
      where.push("t.occurred_at >= ?");
      params.push(bounds.start);
    }
    if (bounds?.end) {
      where.push("t.occurred_at <= ?");
      params.push(bounds.end);
    }
    if (bounds?.accountId) {
      where.push("(t.account_id = ? OR t.to_account_id = ?)");
      params.push(bounds.accountId, bounds.accountId);
    }
    if (bounds?.categoryId) {
      where.push("(t.category_id = ? OR c.parent_id = ?)");
      params.push(bounds.categoryId, bounds.categoryId);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
    const rows = this.driver.getAll<{
      id: string;
      type: TransactionType;
      account_id: string;
      to_account_id: string | null;
      category_id: string | null;
      amount_minor: number;
      tax_minor: number;
      fee_minor: number;
      currency: string;
      occurred_at: string;
      merchant_normalized: string | null;
      comment: string | null;
      attachment_uri: string | null;
      slip_sha256: string | null;
      source: TransactionSource;
      created_at: string;
      updated_at: string;
      account_name: string;
      to_account_name: string | null;
      category_name: string | null;
      category_icon: string | null;
      category_color: string | null;
      parent_category_name: string | null;
    }>(
      `SELECT
        t.*,
        a.name AS account_name,
        ta.name AS to_account_name,
        c.name AS category_name,
        c.icon AS category_icon,
        c.color AS category_color,
        pc.name AS parent_category_name
      FROM transactions t
      JOIN accounts a ON a.id = t.account_id
      LEFT JOIN accounts ta ON ta.id = t.to_account_id
      LEFT JOIN categories c ON c.id = t.category_id
      LEFT JOIN categories pc ON pc.id = c.parent_id
      ${whereSql}
      ORDER BY t.occurred_at DESC, t.created_at DESC`,
      params,
    );

    return rows.map((r) => ({
      id: r.id,
      type: r.type,
      accountId: r.account_id,
      toAccountId: r.to_account_id,
      categoryId: r.category_id,
      amountMinor: r.amount_minor,
      taxMinor: r.tax_minor,
      feeMinor: r.fee_minor,
      currency: r.currency,
      occurredAt: r.occurred_at,
      merchantNormalized: r.merchant_normalized,
      comment: r.comment,
      attachmentUri: r.attachment_uri,
      slipSha256: r.slip_sha256,
      source: r.source,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      accountName: r.account_name,
      toAccountName: r.to_account_name,
      categoryName: r.category_name,
      categoryIcon: r.category_icon,
      categoryColor: r.category_color,
      parentCategoryName: r.parent_category_name ?? null,
    }));
  }

  public deleteTransaction(id: string): Transaction | null {
    const existing = this.getTransactionById(id);
    if (!existing) {
      return null;
    }
    this.driver.transaction(() => {
      // Detach telemetry FK before deleting the transaction so telemetry persists
      this.driver.run(
        `UPDATE ai_extractions SET transaction_id = NULL WHERE transaction_id = ?`,
        [id],
      );
      this.driver.run(`DELETE FROM transactions WHERE id = ?`, [id]);
    });
    return existing;
  }

  public restoreTransaction(tx: Transaction): void {
    this.driver.run(
      `INSERT INTO transactions (
        id, type, account_id, to_account_id, category_id,
        amount_minor, tax_minor, fee_minor, currency, occurred_at,
        merchant_normalized, comment, attachment_uri, slip_sha256,
        source, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        tx.id,
        tx.type,
        tx.accountId,
        tx.toAccountId,
        tx.categoryId,
        tx.amountMinor,
        tx.taxMinor,
        tx.feeMinor,
        tx.currency,
        tx.occurredAt,
        tx.merchantNormalized,
        tx.comment,
        tx.attachmentUri,
        tx.slipSha256,
        tx.source,
        tx.createdAt,
        tx.updatedAt,
      ],
    );
  }

  // ---------------------------------------------------------------------------
  // Statistics SQL Aggregates (NFR-3)
  // ---------------------------------------------------------------------------

  public getPeriodTotals(bounds?: { start: string | null; end: string | null }): {
    incomeMinor: number;
    expenseMinor: number;
  } {
    const where: string[] = ["type IN ('income', 'expense')"];
    const params: SqlParam[] = [];
    if (bounds?.start) {
      where.push("occurred_at >= ?");
      params.push(bounds.start);
    }
    if (bounds?.end) {
      where.push("occurred_at <= ?");
      params.push(bounds.end);
    }

    const row = this.driver.getFirst<{
      income_minor: number | null;
      expense_minor: number | null;
    }>(
      `SELECT
        SUM(CASE WHEN type = 'income' THEN amount_minor ELSE 0 END) AS income_minor,
        SUM(CASE WHEN type = 'expense' THEN amount_minor ELSE 0 END) AS expense_minor
      FROM transactions
      WHERE ${where.join(" AND ")}`,
      params,
    );

    return {
      incomeMinor: row?.income_minor ?? 0,
      expenseMinor: row?.expense_minor ?? 0,
    };
  }

  public getCashFlowSeries(bounds?: { start: string | null; end: string | null }): Array<{
    bucket: string;
    incomeMinor: number;
    expenseMinor: number;
  }> {
    const where: string[] = ["type IN ('income', 'expense')"];
    const params: SqlParam[] = [];
    if (bounds?.start) {
      where.push("occurred_at >= ?");
      params.push(bounds.start);
    }
    if (bounds?.end) {
      where.push("occurred_at <= ?");
      params.push(bounds.end);
    }

    // Use monthly buckets for year / all-time / >45-day ranges, daily otherwise
    let useMonthly = !bounds?.start || !bounds?.end;
    if (bounds?.start && bounds?.end) {
      const startMs = Date.parse(`${bounds.start}T00:00:00Z`);
      const endMs = Date.parse(`${bounds.end}T00:00:00Z`);
      if (Number.isFinite(startMs) && Number.isFinite(endMs)) {
        useMonthly = (endMs - startMs) / 86_400_000 > 45;
      }
    }

    const bucketExpr = useMonthly ? "substr(occurred_at, 1, 7)" : "occurred_at";
    const rows = this.driver.getAll<{
      bucket: string;
      income_minor: number;
      expense_minor: number;
    }>(
      `SELECT
        ${bucketExpr} AS bucket,
        SUM(CASE WHEN type = 'income' THEN amount_minor ELSE 0 END) AS income_minor,
        SUM(CASE WHEN type = 'expense' THEN amount_minor ELSE 0 END) AS expense_minor
      FROM transactions
      WHERE ${where.join(" AND ")}
      GROUP BY bucket
      ORDER BY bucket ASC
      LIMIT 12`,
      params,
    );

    return rows.map((r) => ({
      bucket: r.bucket,
      incomeMinor: r.income_minor ?? 0,
      expenseMinor: r.expense_minor ?? 0,
    }));
  }

  public getTopMerchants(
    kind: CategoryKind,
    bounds?: { start: string | null; end: string | null },
    limit: number = 8,
  ): Array<{ merchantNormalized: string; totalMinor: number; txCount: number }> {
    const where: string[] = [
      "type = ?",
      "merchant_normalized IS NOT NULL",
      "merchant_normalized <> ''",
    ];
    const params: SqlParam[] = [kind];
    if (bounds?.start) {
      where.push("occurred_at >= ?");
      params.push(bounds.start);
    }
    if (bounds?.end) {
      where.push("occurred_at <= ?");
      params.push(bounds.end);
    }
    params.push(limit);

    const rows = this.driver.getAll<{
      merchant_normalized: string;
      total_minor: number;
      tx_count: number;
    }>(
      `SELECT
        merchant_normalized,
        SUM(amount_minor) AS total_minor,
        COUNT(id) AS tx_count
      FROM transactions
      WHERE ${where.join(" AND ")}
      GROUP BY merchant_normalized
      ORDER BY total_minor DESC
      LIMIT ?`,
      params,
    );

    return rows.map((r) => ({
      merchantNormalized: r.merchant_normalized,
      totalMinor: r.total_minor,
      txCount: r.tx_count,
    }));
  }

  public getCategoryStats(
    kind: CategoryKind,
    bounds?: { start: string | null; end: string | null },
  ): CategoryStatRow[] {
    const where: string[] = ["t.type = ?"];
    const params: SqlParam[] = [kind];
    if (bounds?.start) {
      where.push("t.occurred_at >= ?");
      params.push(bounds.start);
    }
    if (bounds?.end) {
      where.push("t.occurred_at <= ?");
      params.push(bounds.end);
    }

    const rows = this.driver.getAll<{
      category_id: string;
      category_name: string;
      category_icon: string;
      category_color: string;
      parent_id: string | null;
      total_minor: number;
      tx_count: number;
    }>(
      `SELECT
        c.id AS category_id,
        c.name AS category_name,
        c.icon AS category_icon,
        c.color AS category_color,
        c.parent_id AS parent_id,
        SUM(t.amount_minor) AS total_minor,
        COUNT(t.id) AS tx_count
      FROM transactions t
      JOIN categories c ON c.id = t.category_id
      WHERE ${where.join(" AND ")}
      GROUP BY c.id, c.name, c.icon, c.color, c.parent_id
      ORDER BY total_minor DESC`,
      params,
    );

    const allCats = this.listCategories(kind);
    const catById = new Map<string, Category>(allCats.map((c) => [c.id, c]));

    type Bucket = {
      categoryId: string;
      categoryName: string;
      categoryIcon: string;
      categoryColor: string;
      totalMinor: number;
      txCount: number;
      subs: Array<{
        categoryId: string;
        categoryName: string;
        categoryIcon: string;
        categoryColor: string;
        totalMinor: number;
        txCount: number;
      }>;
    };

    const buckets = new Map<string, Bucket>();

    for (const r of rows) {
      const parentCat = r.parent_id ? catById.get(r.parent_id) : undefined;
      const topId = parentCat ? parentCat.id : r.category_id;
      const topName = parentCat ? parentCat.name : r.category_name;
      const topIcon = parentCat ? parentCat.icon : r.category_icon;
      const topColor = parentCat ? parentCat.color : r.category_color;

      let bucket = buckets.get(topId);
      if (!bucket) {
        bucket = {
          categoryId: topId,
          categoryName: topName,
          categoryIcon: topIcon,
          categoryColor: topColor,
          totalMinor: 0,
          txCount: 0,
          subs: [],
        };
        buckets.set(topId, bucket);
      }

      bucket.totalMinor += r.total_minor;
      bucket.txCount += r.tx_count;

      if (parentCat) {
        bucket.subs.push({
          categoryId: r.category_id,
          categoryName: r.category_name,
          categoryIcon: r.category_icon,
          categoryColor: r.category_color,
          totalMinor: r.total_minor,
          txCount: r.tx_count,
        });
      }
    }

    const sortedBuckets = Array.from(buckets.values()).sort(
      (a, b) => b.totalMinor - a.totalMinor,
    );
    const grandTotal = sortedBuckets.reduce((sum, b) => sum + b.totalMinor, 0);

    return sortedBuckets.map((b) => {
      const subSum = b.subs.reduce((s, x) => s + x.totalMinor, 0);
      const subDenom = subSum > 0 ? subSum : b.totalMinor;
      const subcategories: CategoryStatRow[] = b.subs
        .sort((a, c) => c.totalMinor - a.totalMinor)
        .map((sub) => ({
          categoryId: sub.categoryId,
          categoryName: sub.categoryName,
          categoryIcon: sub.categoryIcon,
          categoryColor: sub.categoryColor,
          kind,
          totalMinor: sub.totalMinor,
          txCount: sub.txCount,
          percentage: subDenom > 0 ? (sub.totalMinor / subDenom) * 100 : 0,
        }));

      return {
        categoryId: b.categoryId,
        categoryName: b.categoryName,
        categoryIcon: b.categoryIcon,
        categoryColor: b.categoryColor,
        kind,
        totalMinor: b.totalMinor,
        txCount: b.txCount,
        percentage: grandTotal > 0 ? (b.totalMinor / grandTotal) * 100 : 0,
        subcategories: subcategories.length > 0 ? subcategories : undefined,
      };
    });
  }

  // ---------------------------------------------------------------------------
  // Duplicate Detection Query (FR-5)
  // ---------------------------------------------------------------------------

  public findDuplicate(probe: DuplicateProbe): DuplicateMatch | null {
    const candidates: DuplicateCandidate[] = [];

    if (probe.slipSha256) {
      const exactRows = this.driver.getAll<{
        id: string;
        type: TransactionType;
        amount_minor: number;
        occurred_at: string;
        merchant_normalized: string | null;
        slip_sha256: string | null;
      }>(
        `SELECT id, type, amount_minor, occurred_at, merchant_normalized, slip_sha256
         FROM transactions WHERE slip_sha256 = ? LIMIT 5`,
        [probe.slipSha256],
      );
      for (const r of exactRows) {
        candidates.push({
          id: r.id,
          type: r.type,
          amountMinor: r.amount_minor,
          occurredAt: r.occurred_at,
          merchantNormalized: r.merchant_normalized,
          slipSha256: r.slip_sha256,
        });
      }
    }

    if (probe.amountMinor && probe.amountMinor > 0 && probe.occurredAt) {
      const tolerance = Math.max(1, Math.round(probe.amountMinor * 0.01));
      const minAmt = probe.amountMinor - tolerance;
      const maxAmt = probe.amountMinor + tolerance;

      const fuzzyRows = this.driver.getAll<{
        id: string;
        type: TransactionType;
        amount_minor: number;
        occurred_at: string;
        merchant_normalized: string | null;
        slip_sha256: string | null;
      }>(
        `SELECT id, type, amount_minor, occurred_at, merchant_normalized, slip_sha256
         FROM transactions
         WHERE type = ?
           AND amount_minor BETWEEN ? AND ?
           AND occurred_at BETWEEN date(?, '-1 day') AND date(?, '+1 day')
         LIMIT 20`,
        [probe.type, minAmt, maxAmt, probe.occurredAt, probe.occurredAt],
      );

      for (const r of fuzzyRows) {
        if (!candidates.some((c) => c.id === r.id)) {
          candidates.push({
            id: r.id,
            type: r.type,
            amountMinor: r.amount_minor,
            occurredAt: r.occurred_at,
            merchantNormalized: r.merchant_normalized,
            slipSha256: r.slip_sha256,
          });
        }
      }
    }

    return detectDuplicate(probe, candidates);
  }

  // ---------------------------------------------------------------------------
  // Extraction Cache (FR-4)
  // ---------------------------------------------------------------------------

  public getCacheEntry(
    slipSha256: string,
    promptVersion: string,
    model: string,
  ): ExtractionCacheRow | null {
    const r = this.driver.getFirst<{
      slip_sha256: string;
      prompt_version: string;
      model: string;
      validated_json: string;
      created_at: string;
    }>(
      `SELECT slip_sha256, prompt_version, model, validated_json, created_at
       FROM extraction_cache
       WHERE slip_sha256 = ? AND prompt_version = ? AND model = ?`,
      [slipSha256, promptVersion, model],
    );
    if (!r) {
      return null;
    }
    return {
      slipSha256: r.slip_sha256,
      promptVersion: r.prompt_version,
      model: r.model,
      validatedJson: r.validated_json,
      createdAt: r.created_at,
    };
  }

  public putCacheEntry(entry: {
    slipSha256: string;
    promptVersion: string;
    model: string;
    validatedJson: string;
    createdAt?: string;
  }): void {
    const nowIso = entry.createdAt ?? new Date().toISOString();
    this.driver.run(
      `INSERT OR REPLACE INTO extraction_cache
        (slip_sha256, prompt_version, model, validated_json, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [entry.slipSha256, entry.promptVersion, entry.model, entry.validatedJson, nowIso],
    );
  }

  // ---------------------------------------------------------------------------
  // Merchant Aliases (FR-6)
  // ---------------------------------------------------------------------------

  public getMerchantAlias(merchantNormalized: string): MerchantAlias | null {
    const r = this.driver.getFirst<{
      merchant_normalized: string;
      category_id: string;
      confirmations: number;
      updated_at: string;
    }>(
      `SELECT merchant_normalized, category_id, confirmations, updated_at
       FROM merchant_aliases
       WHERE merchant_normalized = ?`,
      [merchantNormalized],
    );
    if (!r) {
      return null;
    }
    return {
      merchantNormalized: r.merchant_normalized,
      categoryId: r.category_id,
      confirmations: r.confirmations,
      updatedAt: r.updated_at,
    };
  }

  public upsertMerchantAlias(
    merchantNormalized: string,
    categoryId: string,
    nowIso: string = new Date().toISOString(),
  ): void {
    this.upsertMerchantAliasInternal(merchantNormalized, categoryId, nowIso);
  }

  private upsertMerchantAliasInternal(
    merchantNormalized: string,
    categoryId: string,
    nowIso: string,
  ): void {
    const existing = this.getMerchantAlias(merchantNormalized);
    if (!existing) {
      this.driver.run(
        `INSERT INTO merchant_aliases (merchant_normalized, category_id, confirmations, updated_at)
         VALUES (?, ?, 1, ?)`,
        [merchantNormalized, categoryId, nowIso],
      );
      return;
    }
    const nextConfirmations =
      existing.categoryId === categoryId ? existing.confirmations + 1 : 1;
    this.driver.run(
      `UPDATE merchant_aliases
       SET category_id = ?, confirmations = ?, updated_at = ?
       WHERE merchant_normalized = ?`,
      [categoryId, nextConfirmations, nowIso, merchantNormalized],
    );
  }

  public listMerchantAliases(): MerchantAlias[] {
    const rows = this.driver.getAll<{
      merchant_normalized: string;
      category_id: string;
      confirmations: number;
      updated_at: string;
    }>(
      `SELECT merchant_normalized, category_id, confirmations, updated_at
       FROM merchant_aliases
       ORDER BY confirmations DESC, updated_at DESC`,
    );
    return rows.map((r) => ({
      merchantNormalized: r.merchant_normalized,
      categoryId: r.category_id,
      confirmations: r.confirmations,
      updatedAt: r.updated_at,
    }));
  }

  // ---------------------------------------------------------------------------
  // Few-Shot Retrieval (FR-6)
  // ---------------------------------------------------------------------------

  public getFewShotExamples(
    limit: number = 3,
    hintMerchantNormalized?: string | null,
    hintCategoryName?: string | null,
  ): PastCorrectionExample[] {
    const rows = this.driver.getAll<{
      extracted_redacted: string | null;
      confirmed_redacted: string | null;
      created_at: string;
    }>(
      `SELECT extracted_redacted, confirmed_redacted, created_at
       FROM ai_extractions
       WHERE outcome = 'ok'
         AND extracted_redacted IS NOT NULL
         AND confirmed_redacted IS NOT NULL
       ORDER BY created_at DESC
       LIMIT 100`,
    );

    const parsed: Array<PastCorrectionExample & { score: number }> = [];
    for (const r of rows) {
      if (!r.extracted_redacted || !r.confirmed_redacted) {
        continue;
      }
      const confirmed = parseJsonObject(r.confirmed_redacted);
      const merchant =
        typeof confirmed?.merchant_normalized === "string"
          ? confirmed.merchant_normalized
          : null;
      const category =
        typeof confirmed?.category === "string" ? confirmed.category : null;

      let score = 0;
      if (hintMerchantNormalized && merchant) {
        if (merchant === hintMerchantNormalized) {
          score += 10;
        } else if (
          merchant.includes(hintMerchantNormalized) ||
          hintMerchantNormalized.includes(merchant)
        ) {
          score += 5;
        }
      }
      if (hintCategoryName && category && category === hintCategoryName) {
        score += 3;
      }
      parsed.push({
        extractedRedactedJson: r.extracted_redacted,
        confirmedRedactedJson: r.confirmed_redacted,
        merchantNormalized: merchant,
        categoryName: category,
        createdAt: r.created_at,
        score,
      });
    }

    parsed.sort((a, b) => b.score - a.score || b.createdAt.localeCompare(a.createdAt));
    return parsed.slice(0, limit).map(({ score: _s, ...rest }) => rest);
  }

  // ---------------------------------------------------------------------------
  // Scan Queue (FR-7)
  // ---------------------------------------------------------------------------

  public enqueueScan(input: {
    id?: string;
    imageUri: string;
    slipSha256: string;
    createdAt?: string;
  }): ScanQueueRow {
    const id = input.id ?? generateId("sq");
    const createdAt = input.createdAt ?? new Date().toISOString();
    this.driver.run(
      `INSERT INTO scan_queue (id, image_uri, slip_sha256, status, validated_json, attempts, last_error, created_at)
       VALUES (?, ?, ?, 'pending', NULL, 0, NULL, ?)`,
      [id, input.imageUri, input.slipSha256, createdAt],
    );
    return {
      id,
      imageUri: input.imageUri,
      slipSha256: input.slipSha256,
      status: "pending",
      validatedJson: null,
      attempts: 0,
      lastError: null,
      createdAt,
    };
  }

  public listScanQueue(statuses?: readonly ScanQueueStatus[]): ScanQueueRow[] {
    const params: SqlParam[] = [];
    let whereSql = "";
    if (statuses && statuses.length > 0) {
      whereSql = `WHERE status IN (${statuses.map(() => "?").join(", ")})`;
      params.push(...statuses);
    }
    const rows = this.driver.getAll<{
      id: string;
      image_uri: string;
      slip_sha256: string;
      status: ScanQueueStatus;
      validated_json: string | null;
      attempts: number;
      last_error: string | null;
      created_at: string;
    }>(
      `SELECT id, image_uri, slip_sha256, status, validated_json, attempts, last_error, created_at
       FROM scan_queue ${whereSql} ORDER BY created_at DESC`,
      params,
    );
    return rows.map((r) => ({
      id: r.id,
      imageUri: r.image_uri,
      slipSha256: r.slip_sha256,
      status: r.status,
      validatedJson: r.validated_json,
      attempts: r.attempts,
      lastError: r.last_error,
      createdAt: r.created_at,
    }));
  }

  public updateScanQueueItem(
    id: string,
    patch: {
      status?: ScanQueueStatus;
      validatedJson?: string | null;
      attempts?: number;
      lastError?: string | null;
    },
  ): void {
    const sets: string[] = [];
    const params: SqlParam[] = [];
    if (patch.status !== undefined) {
      sets.push("status = ?");
      params.push(patch.status);
    }
    if (patch.validatedJson !== undefined) {
      sets.push("validated_json = ?");
      params.push(patch.validatedJson);
    }
    if (patch.attempts !== undefined) {
      sets.push("attempts = ?");
      params.push(patch.attempts);
    }
    if (patch.lastError !== undefined) {
      sets.push("last_error = ?");
      params.push(patch.lastError);
    }
    if (sets.length === 0) {
      return;
    }
    params.push(id);
    this.driver.run(`UPDATE scan_queue SET ${sets.join(", ")} WHERE id = ?`, params);
  }

  // ---------------------------------------------------------------------------
  // AI Extractions Telemetry & AI Quality Dashboard (Section 8 & 9.5)
  // ---------------------------------------------------------------------------

  public logAiExtraction(input: {
    id?: string;
    slipSha256: string;
    transactionId?: string | null;
    model: string;
    promptVersion: string;
    confidenceVersion: string;
    latencyMs: number | null;
    inputTokens: number | null;
    outputTokens: number | null;
    retries: number;
    outcome: ExtractionOutcome;
    mathValid: boolean | null;
    itemsValid: boolean | null;
    fieldConfidence: FieldConfidenceMap | null;
    extractedRedactedJson: string | null;
    confirmedRedactedJson?: string | null;
    editedFields?: string[] | null;
    fewshotCount: number;
    createdAt?: string;
  }): string {
    const id = input.id ?? generateId("ext");
    const createdAt = input.createdAt ?? new Date().toISOString();
    this.driver.run(
      `INSERT INTO ai_extractions (
        id, slip_sha256, transaction_id, model, prompt_version, confidence_version,
        latency_ms, input_tokens, output_tokens, retries, outcome,
        math_valid, items_valid, field_confidence,
        extracted_redacted, confirmed_redacted, edited_fields, fewshot_count, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.slipSha256,
        input.transactionId ?? null,
        input.model,
        input.promptVersion,
        input.confidenceVersion,
        input.latencyMs,
        input.inputTokens,
        input.outputTokens,
        input.retries,
        input.outcome,
        input.mathValid === null ? null : input.mathValid ? 1 : 0,
        input.itemsValid === null ? null : input.itemsValid ? 1 : 0,
        input.fieldConfidence ? JSON.stringify(input.fieldConfidence) : null,
        input.extractedRedactedJson,
        input.confirmedRedactedJson ?? null,
        input.editedFields ? JSON.stringify(input.editedFields) : null,
        input.fewshotCount,
        createdAt,
      ],
    );
    return id;
  }

  public listAiExtractions(): AiExtractionRow[] {
    const rows = this.driver.getAll<{
      id: string;
      slip_sha256: string;
      transaction_id: string | null;
      model: string;
      prompt_version: string;
      confidence_version: string;
      latency_ms: number | null;
      input_tokens: number | null;
      output_tokens: number | null;
      retries: number;
      outcome: ExtractionOutcome;
      math_valid: number | null;
      items_valid: number | null;
      field_confidence: string | null;
      extracted_redacted: string | null;
      confirmed_redacted: string | null;
      edited_fields: string | null;
      fewshot_count: number;
      created_at: string;
    }>(`SELECT * FROM ai_extractions ORDER BY created_at DESC`);

    return rows.map((r) => ({
      id: r.id,
      slipSha256: r.slip_sha256,
      transactionId: r.transaction_id,
      model: r.model,
      promptVersion: r.prompt_version,
      confidenceVersion: r.confidence_version,
      latencyMs: r.latency_ms,
      inputTokens: r.input_tokens,
      outputTokens: r.output_tokens,
      retries: r.retries,
      outcome: r.outcome,
      mathValid: r.math_valid,
      itemsValid: r.items_valid,
      fieldConfidence: r.field_confidence,
      extractedRedacted: r.extracted_redacted,
      confirmedRedacted: r.confirmed_redacted,
      editedFields: r.edited_fields,
      fewshotCount: r.fewshot_count,
      createdAt: r.created_at,
    }));
  }

  public getAiQualitySummary(): AiQualitySummary {
    const rows = this.listAiExtractions();
    const totalScans = rows.length;
    const schemaValidCount = rows.filter((r) => r.outcome === "ok").length;
    const fallbackCount = rows.filter((r) => r.outcome !== "ok").length;

    const latencies = rows
      .map((r) => r.latencyMs)
      .filter((v): v is number => typeof v === "number" && v >= 0);
    const inTokens = rows
      .map((r) => r.inputTokens)
      .filter((v): v is number => typeof v === "number" && v >= 0);
    const outTokens = rows
      .map((r) => r.outputTokens)
      .filter((v): v is number => typeof v === "number" && v >= 0);

    const fields: Array<keyof FieldConfidenceMap> = [
      "amount",
      "date",
      "merchant",
      "category",
      "currency",
    ];

    const perFieldEditRate: Record<
      string,
      { edited: number; total: number; rate: number | null }
    > = {};
    const calibration = {} as Record<keyof FieldConfidenceMap, FieldCalibrationBucket>;
    for (const f of fields) {
      perFieldEditRate[f] = { edited: 0, total: 0, rate: null };
      calibration[f] = {
        highTotal: 0,
        highEdited: 0,
        highEditRate: null,
        checkTotal: 0,
        checkEdited: 0,
        checkEditRate: null,
      };
    }

    const categorySources = { memory: 0, fewshot: 0, model: 0, fallback: 0 };
    let confirmedCount = 0;

    for (const row of rows) {
      const extractedObj = parseJsonObject(row.extractedRedacted);
      const src = extractedObj?.category_source;
      if (
        src === "memory" ||
        src === "fewshot" ||
        src === "model" ||
        src === "fallback"
      ) {
        categorySources[src] += 1;
      }

      if (!row.confirmedRedacted) {
        continue;
      }
      confirmedCount += 1;
      const editedSet = new Set(parseJsonStringArray(row.editedFields));
      const confObj = parseJsonObject(row.fieldConfidence);

      for (const f of fields) {
        const wasEdited = editedSet.has(f);
        perFieldEditRate[f].total += 1;
        if (wasEdited) {
          perFieldEditRate[f].edited += 1;
        }
        const level = confObj?.[f] as ConfidenceLevel | undefined;
        if (level === "high") {
          calibration[f].highTotal += 1;
          if (wasEdited) {
            calibration[f].highEdited += 1;
          }
        } else if (level === "check") {
          calibration[f].checkTotal += 1;
          if (wasEdited) {
            calibration[f].checkEdited += 1;
          }
        }
      }
    }

    for (const f of fields) {
      const entry = perFieldEditRate[f];
      entry.rate = entry.total > 0 ? entry.edited / entry.total : null;
      const cal = calibration[f];
      cal.highEditRate = cal.highTotal > 0 ? cal.highEdited / cal.highTotal : null;
      cal.checkEditRate = cal.checkTotal > 0 ? cal.checkEdited / cal.checkTotal : null;
    }

    return {
      totalScans,
      schemaValidCount,
      schemaValidRate: totalScans > 0 ? schemaValidCount / totalScans : null,
      fallbackCount,
      fallbackRate: totalScans > 0 ? fallbackCount / totalScans : null,
      p50LatencyMs: percentile(latencies, 50),
      p95LatencyMs: percentile(latencies, 95),
      meanInputTokens:
        inTokens.length > 0
          ? Math.round(inTokens.reduce((a, b) => a + b, 0) / inTokens.length)
          : null,
      meanOutputTokens:
        outTokens.length > 0
          ? Math.round(outTokens.reduce((a, b) => a + b, 0) / outTokens.length)
          : null,
      confirmedCount,
      perFieldEditRate,
      calibration,
      categorySources,
    };
  }

  // ---------------------------------------------------------------------------
  // Budgets
  // ---------------------------------------------------------------------------

  public createBudget(input: {
    id?: string;
    title: string;
    period: BudgetPeriod;
    amountMinor: number;
    currency: string;
    categoryIds: readonly string[];
    nowIso?: string;
  }): Budget {
    const title = input.title.trim();
    if (!title) {
      throw new Error("Budget title is required.");
    }
    if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0) {
      throw new Error("Budget limit must be greater than zero.");
    }
    const uniqueCatIds = Array.from(new Set(input.categoryIds));
    if (uniqueCatIds.length === 0) {
      throw new Error("Select at least one category for the budget.");
    }

    const id = input.id ?? generateId("bdg");
    const nowIso = input.nowIso ?? new Date().toISOString();

    this.driver.transaction(() => {
      this.driver.run(
        `INSERT INTO budgets (id, title, period, amount_minor, currency, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [id, title, input.period, input.amountMinor, input.currency, nowIso, nowIso],
      );
      for (const catId of uniqueCatIds) {
        this.driver.run(
          `INSERT INTO budget_categories (budget_id, category_id) VALUES (?, ?)`,
          [id, catId],
        );
      }
    });

    return {
      id,
      title,
      period: input.period,
      amountMinor: input.amountMinor,
      currency: input.currency,
      categoryIds: uniqueCatIds,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  }

  public updateBudget(
    id: string,
    input: {
      title: string;
      period: BudgetPeriod;
      amountMinor: number;
      currency: string;
      categoryIds: readonly string[];
      nowIso?: string;
    },
  ): void {
    const title = input.title.trim();
    if (!title) {
      throw new Error("Budget title is required.");
    }
    if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0) {
      throw new Error("Budget limit must be greater than zero.");
    }
    const uniqueCatIds = Array.from(new Set(input.categoryIds));
    if (uniqueCatIds.length === 0) {
      throw new Error("Select at least one category for the budget.");
    }

    const nowIso = input.nowIso ?? new Date().toISOString();
    this.driver.transaction(() => {
      this.driver.run(
        `UPDATE budgets
         SET title = ?, period = ?, amount_minor = ?, currency = ?, updated_at = ?
         WHERE id = ?`,
        [title, input.period, input.amountMinor, input.currency, nowIso, id],
      );
      this.driver.run(`DELETE FROM budget_categories WHERE budget_id = ?`, [id]);
      for (const catId of uniqueCatIds) {
        this.driver.run(
          `INSERT INTO budget_categories (budget_id, category_id) VALUES (?, ?)`,
          [id, catId],
        );
      }
    });
  }

  public deleteBudget(id: string): void {
    this.driver.transaction(() => {
      this.driver.run(`DELETE FROM budget_categories WHERE budget_id = ?`, [id]);
      this.driver.run(`DELETE FROM budgets WHERE id = ?`, [id]);
    });
  }

  public listBudgetsWithProgress(
    anchorDate: string = todayLocalDate(),
    paydayStartDay: number = 1,
  ): BudgetWithProgress[] {
    const budgetRows = this.driver.getAll<{
      id: string;
      title: string;
      period: BudgetPeriod;
      amount_minor: number;
      currency: string;
      created_at: string;
      updated_at: string;
    }>(`SELECT * FROM budgets ORDER BY period ASC, created_at DESC`);

    if (budgetRows.length === 0) {
      return [];
    }

    const allCategories = this.listCategories();
    const catById = new Map<string, Category>(allCategories.map((c) => [c.id, c]));

    const linkRows = this.driver.getAll<{
      budget_id: string;
      category_id: string;
    }>(`SELECT budget_id, category_id FROM budget_categories`);

    const linksByBudget = new Map<string, string[]>();
    for (const lr of linkRows) {
      const list = linksByBudget.get(lr.budget_id) ?? [];
      list.push(lr.category_id);
      linksByBudget.set(lr.budget_id, list);
    }

    return budgetRows.map((b) => {
      const preset =
        b.period === "weekly" ? "week" : b.period === "yearly" ? "year" : "month";
      const bounds = computeIntervalRange(preset, anchorDate, paydayStartDay);
      const categoryIds = linksByBudget.get(b.id) ?? [];
      const categories = categoryIds
        .map((cid) => catById.get(cid))
        .filter((c): c is Category => Boolean(c));

      let spentMinor = 0;
      if (categoryIds.length > 0) {
        const effectiveIds = new Set<string>(categoryIds);
        for (const cat of allCategories) {
          if (cat.parentId && effectiveIds.has(cat.parentId)) {
            effectiveIds.add(cat.id);
          }
        }
        const effectiveList = Array.from(effectiveIds);
        const placeholders = effectiveList.map(() => "?").join(", ");
        const params: SqlParam[] = [...effectiveList];
        const where: string[] = [
          "type = 'expense'",
          `category_id IN (${placeholders})`,
        ];
        if (bounds.start) {
          where.push("occurred_at >= ?");
          params.push(bounds.start);
        }
        if (bounds.end) {
          where.push("occurred_at <= ?");
          params.push(bounds.end);
        }
        const row = this.driver.getFirst<{ spent_minor: number | null }>(
          `SELECT SUM(amount_minor) AS spent_minor FROM transactions WHERE ${where.join(" AND ")}`,
          params,
        );
        spentMinor = row?.spent_minor ?? 0;
      }

      const remainingMinor = b.amount_minor - spentMinor;
      const percentage =
        b.amount_minor > 0 ? (spentMinor / b.amount_minor) * 100 : 0;

      return {
        id: b.id,
        title: b.title,
        period: b.period,
        amountMinor: b.amount_minor,
        currency: b.currency,
        categoryIds,
        categories,
        spentMinor,
        remainingMinor,
        percentage,
        periodLabel: bounds.label,
        isOverBudget: spentMinor > b.amount_minor,
        createdAt: b.created_at,
        updatedAt: b.updated_at,
      };
    });
  }

  // ---------------------------------------------------------------------------
  // Attachment Retention & Reset (Section 10)
  // ---------------------------------------------------------------------------

  public getReferencedAttachmentUris(): Set<string> {
    const uris = new Set<string>();
    const txRows = this.driver.getAll<{ attachment_uri: string }>(
      `SELECT attachment_uri FROM transactions WHERE attachment_uri IS NOT NULL`,
    );
    for (const r of txRows) {
      uris.add(r.attachment_uri);
    }
    const qRows = this.driver.getAll<{ image_uri: string }>(
      `SELECT image_uri FROM scan_queue WHERE status IN ('pending', 'processing', 'ready')`,
    );
    for (const r of qRows) {
      uris.add(r.image_uri);
    }
    return uris;
  }

  public clearAttachmentsOlderThan(cutoffIsoDate: string): string[] {
    const rows = this.driver.getAll<{ id: string; attachment_uri: string }>(
      `SELECT id, attachment_uri FROM transactions
       WHERE attachment_uri IS NOT NULL AND occurred_at < ?`,
      [cutoffIsoDate],
    );
    if (rows.length === 0) {
      return [];
    }
    this.driver.run(
      `UPDATE transactions SET attachment_uri = NULL
       WHERE attachment_uri IS NOT NULL AND occurred_at < ?`,
      [cutoffIsoDate],
    );
    return rows.map((r) => r.attachment_uri);
  }

  public resetAllData(): string[] {
    const uris = Array.from(this.getReferencedAttachmentUris());
    this.driver.transaction(() => {
      this.driver.run(`DELETE FROM budget_categories`);
      this.driver.run(`DELETE FROM budgets`);
      this.driver.run(`DELETE FROM ai_extractions`);
      this.driver.run(`DELETE FROM transactions`);
      this.driver.run(`DELETE FROM merchant_aliases`);
      this.driver.run(`DELETE FROM extraction_cache`);
      this.driver.run(`DELETE FROM scan_queue`);
      this.driver.run(`DELETE FROM categories`);
      this.driver.run(`DELETE FROM accounts`);
    });
    this.seedDefaults();
    return uris;
  }
}
