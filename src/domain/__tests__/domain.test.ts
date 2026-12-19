import { describe, expect, it } from "vitest";
import {
  addDays,
  computeIntervalRange,
  daysBetween,
  formatDisplayDate,
  isValidCalendarDate,
  parseFlexibleDate,
  stepIntervalAnchor,
} from "../dates";
import { detectDuplicate, type DuplicateCandidate } from "../duplicates";
import { evaluateExpression } from "../expressionParser";
import {
  correctionsToDatasetJson,
  transactionsToCsv,
  transactionsToJson,
} from "../export";
import { formatMoney, fromMinorUnits, parseMajorInput, toMinorUnits } from "../money";
import { validateTransactionDraft } from "../validation";

describe("money utilities", () => {
  it("converts major units to integer minor units accurately", () => {
    expect(toMinorUnits(1500)).toBe(150000);
    expect(toMinorUnits(19.99)).toBe(1999);
    expect(toMinorUnits(0.1 + 0.2)).toBe(30);
    expect(fromMinorUnits(150050)).toBe(1500.5);
  });

  it("throws on non-finite values", () => {
    expect(() => toMinorUnits(Number.NaN)).toThrow();
    expect(() => fromMinorUnits(Number.POSITIVE_INFINITY)).toThrow();
  });

  it("formats money with sign, privacy mask, and currency", () => {
    expect(formatMoney(460000, "LKR")).toBe("LKR 4,600.00");
    expect(formatMoney(-12550, "LKR")).toBe("-LKR 125.50");
    expect(formatMoney(50000, "LKR", { signed: true })).toBe("+LKR 500.00");
    expect(formatMoney(50000, "LKR", { hideValue: true })).toBe("LKR ••••••");
  });

  it("parses major string inputs safely", () => {
    expect(parseMajorInput("1,250.50")).toBe(125050);
    expect(parseMajorInput("0")).toBe(0);
    expect(parseMajorInput("")).toBeNull();
    expect(parseMajorInput("12.345")).toBeNull();
    expect(parseMajorInput("abc")).toBeNull();
  });
});

describe("date utilities & time interval picker", () => {
  it("validates real calendar dates and rejects impossible ones", () => {
    expect(isValidCalendarDate("2026-12-19")).toBe(true);
    expect(isValidCalendarDate("2024-02-29")).toBe(true);
    expect(isValidCalendarDate("2026-02-29")).toBe(false);
    expect(isValidCalendarDate("2026-02-30")).toBe(false);
    expect(isValidCalendarDate("2026-13-01")).toBe(false);
  });

  it("parses flexible receipt date formats", () => {
    expect(parseFlexibleDate("2026-12-10")).toBe("2026-12-10");
    expect(parseFlexibleDate("2026-12-10T14:30:00Z")).toBe("2026-12-10");
    expect(parseFlexibleDate("14/12/2026")).toBe("2026-12-14");
    expect(parseFlexibleDate("05-03-26")).toBe("2026-03-05");
    expect(parseFlexibleDate("30/02/2026")).toBeNull();
    expect(parseFlexibleDate("not-a-date")).toBeNull();
    expect(parseFlexibleDate(null)).toBeNull();
  });

  it("computes date deltas and formatted dates", () => {
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
    expect(daysBetween("2026-12-10", "2026-12-12")).toBe(2);
    expect(formatDisplayDate("2026-12-19")).toBe("19 Dec 2026");
  });

  it("computes interval ranges including payday-aligned months", () => {
    expect(computeIntervalRange("all", "2026-12-19", 1)).toEqual({
      start: null,
      end: null,
      label: "All time",
    });

    const stdMonth = computeIntervalRange("month", "2026-12-19", 1);
    expect(stdMonth.start).toBe("2026-12-01");
    expect(stdMonth.end).toBe("2026-12-31");

    // Payday = 25th; on Dec 19 we are in Nov 25 -> Dec 24 cycle
    const paydayMonth = computeIntervalRange("month", "2026-12-19", 25);
    expect(paydayMonth.start).toBe("2026-11-25");
    expect(paydayMonth.end).toBe("2026-12-24");

    // On Dec 26 we are in Dec 25 -> Jan 24 cycle
    const paydayNext = computeIntervalRange("month", "2026-12-26", 25);
    expect(paydayNext.start).toBe("2026-12-25");
    expect(paydayNext.end).toBe("2027-01-24");

    const week = computeIntervalRange("week", "2026-12-19", 1); // Saturday
    expect(week.start).toBe("2026-12-14");
    expect(week.end).toBe("2026-12-20");

    const year = computeIntervalRange("year", "2026-12-19", 1);
    expect(year.start).toBe("2026-01-01");
    expect(year.end).toBe("2026-12-31");

    const range = computeIntervalRange("range", "2026-12-19", 1, "2026-12-20", "2026-12-01");
    expect(range.start).toBe("2026-12-01");
    expect(range.end).toBe("2026-12-20");
  });

  it("steps interval anchors correctly", () => {
    expect(stepIntervalAnchor("day", "2026-12-19", -1)).toBe("2026-12-18");
    expect(stepIntervalAnchor("week", "2026-12-19", 1)).toBe("2026-12-26");
    expect(stepIntervalAnchor("month", "2026-01-31", 1)).toBe("2026-02-28");
    expect(stepIntervalAnchor("year", "2026-12-19", -1)).toBe("2025-12-19");
  });
});

describe("safe calculator expression parser (no eval)", () => {
  it("evaluates standard and unicode arithmetic with precedence", () => {
    expect(evaluateExpression("1500 + 250 × 2")).toEqual({ ok: true, value: 2000 });
    expect(evaluateExpression("(1200 + 300) ÷ 3")).toEqual({ ok: true, value: 500 });
    expect(evaluateExpression("4500.50 − 500.25")).toEqual({ ok: true, value: 4000.25 });
    expect(evaluateExpression("-50 + 200")).toEqual({ ok: true, value: 150 });
  });

  it("rejects division by zero and malformed input safely", () => {
    expect(evaluateExpression("100 / 0").ok).toBe(false);
    expect(evaluateExpression("").ok).toBe(false);
    expect(evaluateExpression("12..3").ok).toBe(false);
    expect(evaluateExpression("(10 + 5").ok).toBe(false);
    expect(evaluateExpression("process.exit(1)").ok).toBe(false);
  });
});

describe("FR-5 duplicate detection", () => {
  const existing: DuplicateCandidate[] = [
    {
      id: "tx_1",
      type: "expense",
      amountMinor: 460000,
      occurredAt: "2026-12-10",
      merchantNormalized: "keells super",
      slipSha256: "hash_abc",
    },
  ];

  it("flags exact SHA-256 hash matches", () => {
    const match = detectDuplicate(
      {
        type: "expense",
        amountMinor: 100,
        occurredAt: "2026-12-19",
        merchantNormalized: "other",
        slipSha256: "hash_abc",
      },
      existing,
    );
    expect(match?.kind).toBe("exact");
    expect(match?.transactionId).toBe("tx_1");
  });

  it("flags fuzzy match within +/- 1% amount and +/- 1 day and matching merchant", () => {
    const match = detectDuplicate(
      {
        type: "expense",
        amountMinor: 464000, // +0.87%
        occurredAt: "2026-12-11", // +1 day
        merchantNormalized: "keells super",
        slipSha256: "different_hash",
      },
      existing,
    );
    expect(match?.kind).toBe("fuzzy");
  });

  it("does not flag fuzzy match if merchant differs, type differs, or delta > 1%", () => {
    expect(
      detectDuplicate(
        {
          type: "expense",
          amountMinor: 460000,
          occurredAt: "2026-12-10",
          merchantNormalized: "cargills food city",
          slipSha256: null,
        },
        existing,
      ),
    ).toBeNull();

    expect(
      detectDuplicate(
        {
          type: "income",
          amountMinor: 460000,
          occurredAt: "2026-12-10",
          merchantNormalized: "keells super",
          slipSha256: null,
        },
        existing,
      ),
    ).toBeNull();

    expect(
      detectDuplicate(
        {
          type: "expense",
          amountMinor: 480000, // > 1%
          occurredAt: "2026-12-10",
          merchantNormalized: "keells super",
          slipSha256: null,
        },
        existing,
      ),
    ).toBeNull();

    expect(
      detectDuplicate(
        {
          type: "expense",
          amountMinor: 460000,
          occurredAt: "2026-12-12", // 2 days apart
          merchantNormalized: "keells super",
          slipSha256: null,
        },
        existing,
      ),
    ).toBeNull();
  });
});

describe("domain validation & export helpers", () => {
  it("validates transfer and expense constraints", () => {
    expect(
      validateTransactionDraft({
        type: "transfer",
        accountId: "acc_card",
        toAccountId: "acc_card",
        categoryId: null,
        amountMinor: 10000,
        taxMinor: 0,
        feeMinor: 0,
        currency: "LKR",
        occurredAt: "2026-12-10",
        merchantNormalized: null,
        comment: null,
        attachmentUri: null,
        slipSha256: null,
        source: "manual",
      }).ok,
    ).toBe(false);

    expect(
      validateTransactionDraft({
        type: "expense",
        accountId: "acc_card",
        toAccountId: null,
        categoryId: "cat_groceries",
        amountMinor: 5000,
        taxMinor: -10,
        feeMinor: 0,
        currency: "LKR",
        occurredAt: "2026-12-10",
        merchantNormalized: null,
        comment: null,
        attachmentUri: null,
        slipSha256: null,
        source: "manual",
      }).ok,
    ).toBe(false);

    expect(
      validateTransactionDraft({
        type: "transfer",
        accountId: "acc_card",
        toAccountId: "acc_dream",
        categoryId: null,
        amountMinor: 50000,
        taxMinor: 0,
        feeMinor: 0,
        currency: "LKR",
        occurredAt: "2026-12-10",
        merchantNormalized: null,
        comment: null,
        attachmentUri: null,
        slipSha256: null,
        source: "manual",
      }).ok,
    ).toBe(true);
  });

  it("exports transactions to CSV/JSON and corrections to anonymised JSON", () => {
    const csv = transactionsToCsv([
      {
        id: "tx_1",
        type: "expense",
        accountId: "acc_card",
        toAccountId: null,
        categoryId: "cat_groceries",
        amountMinor: 460000,
        taxMinor: 35000,
        feeMinor: 0,
        currency: "LKR",
        occurredAt: "2026-12-10",
        merchantNormalized: "keells super",
        comment: 'Milk, "fresh"',
        attachmentUri: null,
        slipSha256: null,
        source: "gemini",
        createdAt: "2026-12-10T10:00:00Z",
        updatedAt: "2026-12-10T10:00:00Z",
        accountName: "Card",
        toAccountName: null,
        categoryName: "Groceries",
        categoryIcon: "cart",
        categoryColor: "#34D399",
      },
    ]);
    expect(csv).toContain("occurred_at,type,account");
    expect(csv).toContain('"Milk, ""fresh"""');
    expect(csv).toContain("4600.00");

    const json = JSON.parse(
      transactionsToJson([
        {
          id: "tx_1",
          type: "expense",
          accountId: "acc_card",
          toAccountId: null,
          categoryId: "cat_groceries",
          amountMinor: 460000,
          taxMinor: 0,
          feeMinor: 0,
          currency: "LKR",
          occurredAt: "2026-12-10",
          merchantNormalized: "keells super",
          comment: null,
          attachmentUri: null,
          slipSha256: null,
          source: "manual",
          createdAt: "2026-12-10T10:00:00Z",
          updatedAt: "2026-12-10T10:00:00Z",
          accountName: "Card",
          toAccountName: null,
          categoryName: "Groceries",
          categoryIcon: "cart",
          categoryColor: "#34D399",
        },
      ]),
    ) as Array<Record<string, unknown>>;
    expect(json[0].amount_minor).toBe(460000);

    const corrJson = JSON.parse(
      correctionsToDatasetJson([
        {
          id: "ext_1",
          slipSha256: "abc",
          transactionId: "tx_1",
          model: "gemini-2.5-flash",
          promptVersion: "v3",
          confidenceVersion: "c1",
          latencyMs: 1200,
          inputTokens: 500,
          outputTokens: 150,
          retries: 0,
          outcome: "ok",
          mathValid: 1,
          itemsValid: 1,
          fieldConfidence: '{"amount":"high"}',
          extractedRedacted: '{"category":"Uncategorized"}',
          confirmedRedacted: '{"category":"Groceries"}',
          editedFields: '["category"]',
          fewshotCount: 1,
          createdAt: "2026-12-10T10:00:00Z",
        },
      ]),
    ) as Array<Record<string, unknown>>;
    expect(corrJson[0].math_valid).toBe(true);
    expect(corrJson[0].edited_fields).toEqual(["category"]);
  });
});
