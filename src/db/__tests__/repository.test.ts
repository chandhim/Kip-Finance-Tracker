import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";
import {
  FIXTURE_SCHEMA_INVALID,
  FIXTURE_VALID_GROCERY,
} from "../../ai/__fixtures__/slips";
import { GeminiClientError, type GeminiExtractResult } from "../../ai/geminiClient";
import {
  diffEditedFields,
  processScanQueue,
  runSlipExtractionPipeline,
  type GeminiExtractFn,
} from "../../ai/pipeline";
import type { SqlDriver, SqlParam } from "../driver";
import { SlipLedgerRepository } from "../repository";

function createInMemoryNodeSqliteDriver(): SqlDriver {
  const db = new DatabaseSync(":memory:");
  return {
    exec(sql: string): void {
      db.exec(sql);
    },
    run(sql: string, params: readonly SqlParam[] = []) {
      const stmt = db.prepare(sql);
      const res = stmt.run(...(params as SQLInputValue[]));
      return { changes: Number(res.changes) };
    },
    getFirst<T extends Record<string, unknown>>(
      sql: string,
      params: readonly SqlParam[] = [],
    ): T | null {
      const stmt = db.prepare(sql);
      const row = stmt.get(...(params as SQLInputValue[])) as T | undefined;
      return row ?? null;
    },
    getAll<T extends Record<string, unknown>>(
      sql: string,
      params: readonly SqlParam[] = [],
    ): T[] {
      const stmt = db.prepare(sql);
      return stmt.all(...(params as SQLInputValue[])) as T[];
    },
    transaction<T>(fn: () => T): T {
      db.exec("BEGIN");
      try {
        const result = fn();
        db.exec("COMMIT");
        return result;
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    },
  };
}

describe("M2 — SQLite schema, constraints, derived balances & transfers", () => {
  it("seeds default accounts and protected fallback categories", () => {
    const repo = new SlipLedgerRepository(createInMemoryNodeSqliteDriver());
    repo.initialize();

    const accounts = repo.getAccountsWithBalances();
    expect(accounts.map((a) => a.name).sort()).toEqual([
      "Card",
      "Cash",
      "For a dream",
    ]);

    const categories = repo.listCategories();
    const uncat = categories.find((c) => c.name === "Uncategorized");
    const otherInc = categories.find((c) => c.name === "Other income");
    expect(uncat?.kind).toBe("expense");
    expect(otherInc?.kind).toBe("income");

    expect(() => repo.deleteCategory(uncat!.id)).toThrow(/cannot be deleted/i);
    expect(() => repo.deleteCategory(otherInc!.id)).toThrow(/cannot be deleted/i);
  });

  it("derives balances accurately across income, expense, and both legs of a transfer", () => {
    const repo = new SlipLedgerRepository(createInMemoryNodeSqliteDriver());
    repo.initialize();

    // Salary income into Card: +100,000 LKR
    repo.confirmTransaction({
      draft: {
        type: "income",
        accountId: "acc_card",
        toAccountId: null,
        categoryId: "cat_salary",
        amountMinor: 10_000_000,
        taxMinor: 0,
        feeMinor: 0,
        currency: "LKR",
        occurredAt: "2026-12-01",
        merchantNormalized: "acme",
        comment: null,
        attachmentUri: null,
        slipSha256: null,
        source: "manual",
      },
    });

    // Grocery expense from Card: -4,600 LKR (zero tax/fee also tested)
    repo.confirmTransaction({
      draft: {
        type: "expense",
        accountId: "acc_card",
        toAccountId: null,
        categoryId: "cat_groceries",
        amountMinor: 460_000,
        taxMinor: 0,
        feeMinor: 0,
        currency: "LKR",
        occurredAt: "2026-12-05",
        merchantNormalized: "keells super",
        comment: null,
        attachmentUri: null,
        slipSha256: null,
        source: "manual",
      },
    });

    // Transfer Card -> For a dream: 20,000 LKR
    repo.confirmTransaction({
      draft: {
        type: "transfer",
        accountId: "acc_card",
        toAccountId: "acc_dream",
        categoryId: null,
        amountMinor: 2_000_000,
        taxMinor: 0,
        feeMinor: 0,
        currency: "LKR",
        occurredAt: "2026-12-06",
        merchantNormalized: null,
        comment: "Monthly savings",
        attachmentUri: null,
        slipSha256: null,
        source: "manual",
      },
    });

    const balances = new Map(
      repo.getAccountsWithBalances().map((a) => [a.id, a.balanceMinor]),
    );

    expect(balances.get("acc_card")).toBe(10_000_000 - 460_000 - 2_000_000);
    expect(balances.get("acc_dream")).toBe(2_000_000);
    expect(balances.get("acc_cash")).toBe(0);
    expect(repo.getNetBalanceMinor()).toBe(10_000_000 - 460_000);
  });

  it("rejects same-account transfers, negative tax/fee, and non-YYYY-MM-DD dates at SQLite CHECK level", () => {
    const driver = createInMemoryNodeSqliteDriver();
    const repo = new SlipLedgerRepository(driver);
    repo.initialize();

    // Domain rejection
    expect(() =>
      repo.confirmTransaction({
        draft: {
          type: "transfer",
          accountId: "acc_card",
          toAccountId: "acc_card",
          categoryId: null,
          amountMinor: 5000,
          taxMinor: 0,
          feeMinor: 0,
          currency: "LKR",
          occurredAt: "2026-12-06",
          merchantNormalized: null,
          comment: null,
          attachmentUri: null,
          slipSha256: null,
          source: "manual",
        },
      }),
    ).toThrow(/must differ/i);

    // Raw SQLite CHECK constraint rejection for same-account transfer
    expect(() =>
      driver.run(
        `INSERT INTO transactions
          (id, type, account_id, to_account_id, category_id, amount_minor, tax_minor, fee_minor, currency, occurred_at, source, created_at, updated_at)
         VALUES ('bad1', 'transfer', 'acc_card', 'acc_card', NULL, 1000, 0, 0, 'LKR', '2026-12-06', 'manual', '2026-12-06T00:00:00Z', '2026-12-06T00:00:00Z')`,
      ),
    ).toThrow();

    // Raw SQLite CHECK constraint rejection for negative tax
    expect(() =>
      driver.run(
        `INSERT INTO transactions
          (id, type, account_id, to_account_id, category_id, amount_minor, tax_minor, fee_minor, currency, occurred_at, source, created_at, updated_at)
         VALUES ('bad2', 'expense', 'acc_card', NULL, 'cat_groceries', 1000, -1, 0, 'LKR', '2026-12-06', 'manual', '2026-12-06T00:00:00Z', '2026-12-06T00:00:00Z')`,
      ),
    ).toThrow();

    // Raw SQLite CHECK constraint rejection for timestamp in occurred_at
    expect(() =>
      driver.run(
        `INSERT INTO transactions
          (id, type, account_id, to_account_id, category_id, amount_minor, tax_minor, fee_minor, currency, occurred_at, source, created_at, updated_at)
         VALUES ('bad3', 'expense', 'acc_card', NULL, 'cat_groceries', 1000, 0, 0, 'LKR', '2026-12-06T12:00:00Z', 'manual', '2026-12-06T00:00:00Z', '2026-12-06T00:00:00Z')`,
      ),
    ).toThrow();
  });

  it("supports delete + undo restore and computes SQL category statistics", () => {
    const repo = new SlipLedgerRepository(createInMemoryNodeSqliteDriver());
    repo.initialize();

    const tx = repo.confirmTransaction({
      draft: {
        type: "expense",
        accountId: "acc_cash",
        toAccountId: null,
        categoryId: "cat_dining",
        amountMinor: 250_000,
        taxMinor: 0,
        feeMinor: 0,
        currency: "LKR",
        occurredAt: "2026-12-12",
        merchantNormalized: "the fab",
        comment: null,
        attachmentUri: null,
        slipSha256: null,
        source: "manual",
      },
    });

    const stats = repo.getCategoryStats("expense", {
      start: "2026-12-01",
      end: "2026-12-31",
    });
    expect(stats).toHaveLength(1);
    expect(stats[0].categoryName).toBe("Dining");
    expect(stats[0].percentage).toBe(100);

    const deleted = repo.deleteTransaction(tx.id);
    expect(deleted?.id).toBe(tx.id);
    expect(repo.listTransactions()).toHaveLength(0);

    repo.restoreTransaction(deleted!);
    expect(repo.listTransactions()).toHaveLength(1);
  });

  it("creates, tracks live spend, updates, and deletes category budgets", () => {
    const repo = new SlipLedgerRepository(createInMemoryNodeSqliteDriver());
    repo.initialize();

    const budget = repo.createBudget({
      title: "Monthly Food & Fuel",
      period: "monthly",
      amountMinor: 800_000, // 8,000 LKR
      currency: "LKR",
      categoryIds: ["cat_groceries", "cat_fuel"],
    });

    // Expense in included category (Groceries): 5,000 LKR
    repo.confirmTransaction({
      draft: {
        type: "expense",
        accountId: "acc_card",
        toAccountId: null,
        categoryId: "cat_groceries",
        amountMinor: 500_000,
        taxMinor: 0,
        feeMinor: 0,
        currency: "LKR",
        occurredAt: "2026-12-10",
        merchantNormalized: "keells super",
        comment: null,
        attachmentUri: null,
        slipSha256: null,
        source: "manual",
      },
    });

    // Expense in excluded category (Dining): should NOT count
    repo.confirmTransaction({
      draft: {
        type: "expense",
        accountId: "acc_cash",
        toAccountId: null,
        categoryId: "cat_dining",
        amountMinor: 200_000,
        taxMinor: 0,
        feeMinor: 0,
        currency: "LKR",
        occurredAt: "2026-12-12",
        merchantNormalized: "the fab",
        comment: null,
        attachmentUri: null,
        slipSha256: null,
        source: "manual",
      },
    });

    const list = repo.listBudgetsWithProgress("2026-12-19", 1);
    expect(list).toHaveLength(1);
    expect(list[0].spentMinor).toBe(500_000);
    expect(list[0].remainingMinor).toBe(300_000);
    expect(list[0].isOverBudget).toBe(false);
    expect(list[0].categories).toHaveLength(2);

    // Update limit lower so budget becomes over-budget and add Dining
    repo.updateBudget(budget.id, {
      title: "Tight Budget",
      period: "monthly",
      amountMinor: 600_000,
      currency: "LKR",
      categoryIds: ["cat_groceries", "cat_dining"],
    });

    const updated = repo.listBudgetsWithProgress("2026-12-19", 1);
    expect(updated[0].title).toBe("Tight Budget");
    expect(updated[0].spentMinor).toBe(700_000);
    expect(updated[0].remainingMinor).toBe(-100_000);
    expect(updated[0].isOverBudget).toBe(true);

    repo.deleteBudget(budget.id);
    expect(repo.listBudgetsWithProgress("2026-12-19", 1)).toHaveLength(0);
  });

  it("supports includeInOverall balance flag, account period opening/closing summary, and safe account deletion", () => {
    const repo = new SlipLedgerRepository(createInMemoryNodeSqliteDriver());
    repo.initialize();

    const extra = repo.createAccount({
      name: "Hidden Stash",
      groupType: "savings",
      openingBalanceMinor: 500_000,
      description: "emergency",
      creditLimitMinor: 100_000,
      includeInOverall: 0,
    });

    // Excluded from net balance
    expect(repo.getNetBalanceMinor()).toBe(0);

    // Add income before period & expense during period on acc_cash
    repo.confirmTransaction({
      draft: {
        type: "income",
        accountId: "acc_cash",
        toAccountId: null,
        categoryId: "cat_salary",
        amountMinor: 100_000,
        taxMinor: 0,
        feeMinor: 0,
        currency: "LKR",
        occurredAt: "2026-11-20",
        merchantNormalized: null,
        comment: null,
        attachmentUri: null,
        slipSha256: null,
        source: "manual",
      },
    });
    repo.confirmTransaction({
      draft: {
        type: "expense",
        accountId: "acc_cash",
        toAccountId: null,
        categoryId: "cat_dining",
        amountMinor: 38_000,
        taxMinor: 0,
        feeMinor: 0,
        currency: "LKR",
        occurredAt: "2026-12-05",
        merchantNormalized: null,
        comment: "breakfast",
        attachmentUri: null,
        slipSha256: null,
        source: "manual",
      },
    });

    const summary = repo.getAccountPeriodSummary("acc_cash", {
      start: "2026-12-01",
      end: "2026-12-31",
    });
    expect(summary.openingBalanceMinor).toBe(100_000);
    expect(summary.periodDeltaMinor).toBe(-38_000);
    expect(summary.closingBalanceMinor).toBe(62_000);
    expect(summary.operationCount).toBe(1);

    // Account with transactions cannot be hard-deleted
    expect(() => repo.deleteAccount("acc_cash")).toThrow(/archive/i);
    // Account without transactions can be deleted
    repo.deleteAccount(extra.id);
    expect(repo.getAccountsWithBalances().some((a) => a.id === extra.id)).toBe(false);
  });
});

describe("M5b & M6 — Live pipeline wiring, extraction cache, merchant memory, few-shot, and scan queue", () => {
  const makeMockExtract = (raw: unknown): GeminiExtractFn =>
    vi.fn<GeminiExtractFn>(
      async (): Promise<GeminiExtractResult> => ({
        raw,
        rawText: JSON.stringify(raw),
        usage: { inputTokens: 600, outputTokens: 160 },
        latencyMs: 850,
        retries: 0,
      }),
    );

  it("calls Gemini once, caches validated output, hits cache on 2nd scan while still applying newer merchant memory & duplicate checks", async () => {
    const repo = new SlipLedgerRepository(createInMemoryNodeSqliteDriver());
    repo.initialize();

    const mockExtract = makeMockExtract(FIXTURE_VALID_GROCERY);

    // 1st scan: cache miss -> calls Gemini
    const first = await runSlipExtractionPipeline({
      repository: repo,
      image: { base64: "imgdata", mimeType: "image/jpeg" },
      imageUri: "file:///slips/hash1.jpg",
      slipSha256: "hash1",
      apiKey: "fake-key",
      todayIso: "2026-12-19",
      extractFn: mockExtract,
    });

    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.prefill.cacheHit).toBe(false);
    expect(first.prefill.source).toBe("gemini");
    expect(first.prefill.categorySource).toBe("model");
    expect(first.prefill.fieldConfidence.merchant).toBe("check"); // not yet in aliases
    expect(mockExtract).toHaveBeenCalledTimes(1);

    // User confirms entry, editing category to Dining (learning!)
    const edited = diffEditedFields(
      {
        amountMinor: first.prefill.normalized.totalMinor,
        occurredAt: first.prefill.occurredAt,
        merchantNormalized: first.prefill.normalized.merchantNormalized,
        categoryName: first.prefill.resolvedCategoryName,
        currency: first.prefill.normalized.currency,
      },
      {
        amountMinor: 460000,
        occurredAt: "2026-12-10",
        merchantNormalized: "keells super",
        categoryName: "Shopping",
        currency: "LKR",
      },
    );
    expect(edited).toEqual(["category"]);

    repo.confirmTransaction({
      draft: {
        type: "expense",
        accountId: "acc_card",
        toAccountId: null,
        categoryId: "cat_shopping",
        amountMinor: 460000,
        taxMinor: 35000,
        feeMinor: 0,
        currency: "LKR",
        occurredAt: "2026-12-10",
        merchantNormalized: "keells super",
        comment: null,
        attachmentUri: "file:///slips/hash1.jpg",
        slipSha256: "hash1",
        source: "gemini",
      },
      extraction: {
        extractionId: first.prefill.extractionId,
        slipSha256: "hash1",
        model: first.prefill.model,
        promptVersion: first.prefill.promptVersion,
        confidenceVersion: first.prefill.confidenceVersion,
        latencyMs: first.prefill.latencyMs,
        inputTokens: first.prefill.inputTokens,
        outputTokens: first.prefill.outputTokens,
        retries: 0,
        outcome: "ok",
        mathValid: true,
        itemsValid: true,
        fieldConfidence: first.prefill.fieldConfidence,
        extractedRedactedJson: first.prefill.extractedRedactedJson,
        confirmedRedactedJson: JSON.stringify({
          merchant_normalized: "keells super",
          category: "Shopping",
          amount_minor: 460000,
          direction: "expense",
        }),
        editedFields: edited,
        fewshotCount: 0,
      },
    });

    // 2nd scan of SAME slip -> hits extraction_cache (NO new Gemini call!)
    // AND applies newer merchant memory ("Shopping") + flags exact duplicate!
    const second = await runSlipExtractionPipeline({
      repository: repo,
      image: { base64: "imgdata", mimeType: "image/jpeg" },
      imageUri: "file:///slips/hash1.jpg",
      slipSha256: "hash1",
      apiKey: "fake-key",
      todayIso: "2026-12-19",
      extractFn: mockExtract,
    });

    expect(mockExtract).toHaveBeenCalledTimes(1); // Cache hit!
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.prefill.cacheHit).toBe(true);
    expect(second.prefill.source).toBe("cache");
    expect(second.prefill.resolvedCategoryName).toBe("Shopping");
    expect(second.prefill.categorySource).toBe("memory");
    expect(second.prefill.fieldConfidence.merchant).toBe("high");
    expect(second.prefill.fieldConfidence.category).toBe("high");
    expect(second.prefill.duplicate?.kind).toBe("exact");

    // Changing promptVersion is a cache miss and passes few-shot examples!
    const third = await runSlipExtractionPipeline({
      repository: repo,
      image: { base64: "imgdata", mimeType: "image/jpeg" },
      imageUri: "file:///slips/hash1.jpg",
      slipSha256: "hash1",
      apiKey: "fake-key",
      config: { promptVersion: "v2" },
      todayIso: "2026-12-19",
      extractFn: mockExtract,
    });
    expect(mockExtract).toHaveBeenCalledTimes(2);
    expect(third.ok).toBe(true);
    if (!third.ok) return;
    expect(third.prefill.fewshotCount).toBe(1);

    // AI Quality Dashboard summary aggregates telemetry & calibration
    const quality = repo.getAiQualitySummary();
    expect(quality.totalScans).toBe(3);
    expect(quality.schemaValidCount).toBe(3);
    expect(quality.confirmedCount).toBe(1);
    expect(quality.perFieldEditRate.category.edited).toBe(1);
    expect(quality.categorySources.memory).toBe(2);
  });

  it("handles schema_invalid and Gemini errors cleanly without writing transactions", async () => {
    const repo = new SlipLedgerRepository(createInMemoryNodeSqliteDriver());
    repo.initialize();

    const invalidRes = await runSlipExtractionPipeline({
      repository: repo,
      image: { base64: "bad", mimeType: "image/jpeg" },
      imageUri: "file:///bad.jpg",
      slipSha256: "hash_bad",
      apiKey: "key",
      extractFn: makeMockExtract(FIXTURE_SCHEMA_INVALID),
    });
    expect(invalidRes.ok).toBe(false);
    if (!invalidRes.ok) {
      expect(invalidRes.outcome).toBe("schema_invalid");
    }

    const timeoutRes = await runSlipExtractionPipeline({
      repository: repo,
      image: { base64: "bad", mimeType: "image/jpeg" },
      imageUri: "file:///timeout.jpg",
      slipSha256: "hash_timeout",
      apiKey: "key",
      extractFn: vi.fn().mockRejectedValue(
        new GeminiClientError("timeout", "Timed out", null, 0, 20000),
      ),
    });
    expect(timeoutRes.ok).toBe(false);
    if (!timeoutRes.ok) {
      expect(timeoutRes.outcome).toBe("timeout");
    }

    expect(repo.listTransactions()).toHaveLength(0);
    expect(repo.getAiQualitySummary().fallbackCount).toBe(2);
  });

  it("processes offline scan_queue into ready status without creating transactions", async () => {
    const repo = new SlipLedgerRepository(createInMemoryNodeSqliteDriver());
    repo.initialize();

    const queued = repo.enqueueScan({
      imageUri: "file:///slips/queued.jpg",
      slipSha256: "hash_q1",
    });
    expect(queued.status).toBe("pending");

    const summary = await processScanQueue({
      repository: repo,
      apiKey: "fake-key",
      readBase64Fn: async () => "base64bytes",
      extractFn: makeMockExtract(FIXTURE_VALID_GROCERY),
      todayIso: "2026-12-19",
    });

    expect(summary).toEqual({ processed: 1, ready: 1, failed: 0 });
    expect(repo.listTransactions()).toHaveLength(0); // Unconfirmed stays in scan_queue!
    const readyRows = repo.listScanQueue(["ready"]);
    expect(readyRows).toHaveLength(1);
    expect(readyRows[0].validatedJson).toContain("KEELLS SUPER");
  });

  it("rolls up subcategory spending into parent categories in stats and budgets, and safely reassigns on delete", () => {
    const repo = new SlipLedgerRepository(createInMemoryNodeSqliteDriver());
    repo.initialize();

    const bike = repo.createCategory({
      name: "BIKE",
      kind: "expense",
      icon: "motorbike",
      color: "#38BDF8",
    });
    const fuel = repo.createCategory({
      name: "BIKE FUEL",
      kind: "expense",
      icon: "motorbike",
      color: "#38BDF8",
      parentId: bike.id,
    });
    const maint = repo.createCategory({
      name: "MAINTENANCE",
      kind: "expense",
      icon: "motorbike",
      color: "#38BDF8",
      parentId: bike.id,
    });

    // Direct parent tx (5,200 LKR) + subcategory txs (5,000 + 8,230 LKR) = 18,430 LKR
    for (const [catId, amount] of [
      [bike.id, 520_000],
      [fuel.id, 500_000],
      [maint.id, 823_000],
    ] as const) {
      repo.confirmTransaction({
        draft: {
          type: "expense",
          accountId: "acc_card",
          toAccountId: null,
          categoryId: catId,
          amountMinor: amount,
          taxMinor: 0,
          feeMinor: 0,
          currency: "LKR",
          occurredAt: "2026-12-19",
          merchantNormalized: null,
          comment: null,
          attachmentUri: null,
          slipSha256: null,
          source: "manual",
        },
      });
    }

    const stats = repo.getCategoryStats("expense");
    expect(stats).toHaveLength(1);
    expect(stats[0].categoryId).toBe(bike.id);
    expect(stats[0].totalMinor).toBe(1_843_000);
    expect(stats[0].txCount).toBe(3);
    expect(stats[0].subcategories).toHaveLength(2);
    expect(stats[0].subcategories?.[0].categoryName).toBe("MAINTENANCE");
    expect(stats[0].subcategories?.[1].categoryName).toBe("BIKE FUEL");

    // Budget on parent category includes subcategory transactions
    repo.createBudget({
      title: "Bike Monthly",
      period: "monthly",
      amountMinor: 2_000_000,
      currency: "LKR",
      categoryIds: [bike.id],
    });
    const budgets = repo.listBudgetsWithProgress("2026-12-19", 1);
    expect(budgets[0].spentMinor).toBe(1_843_000);

    // Deleting subcategory reassigns its transactions to parent BIKE
    repo.deleteCategory(fuel.id);
    const txs = repo.listTransactions({ start: null, end: null, categoryId: bike.id });
    expect(txs).toHaveLength(3);
    expect(txs.every((t) => t.categoryId === bike.id || t.categoryId === maint.id)).toBe(true);
  });
});
