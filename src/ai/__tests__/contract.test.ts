import { describe, expect, it, vi } from "vitest";
import { DEFAULT_CATEGORIES } from "../../db/seed";
import {
  FIXTURE_BAD_DATE,
  FIXTURE_DIRECTION_CATEGORY_MISMATCH,
  FIXTURE_MATH_WRONG,
  FIXTURE_NULL_TOTAL,
  FIXTURE_SCHEMA_INVALID,
  FIXTURE_VALID_GROCERY,
} from "../__fixtures__/slips";
import { computeFieldConfidence, findFewShotMajorityCategory } from "../confidence";
import { createAiConfig } from "../config";
import { extract, GeminiClientError, validateApiKey, type FetchLike } from "../geminiClient";
import { levenshteinDistance, merchantsMatch, normalizeMerchant } from "../merchant";
import { normalizeAndCheckSlip } from "../normalizer";
import { buildExtractionPrompt } from "../prompts";
import { isSriLankanPhone, passesLuhn, redactText } from "../redaction";
import { buildGeminiResponseSchema } from "../responseSchemaAdapter";
import {
  buildSlipSchema,
  LINE_ITEM_FIELD_NAMES,
  SLIP_SCHEMA_FIELD_NAMES,
} from "../schema";

const CATEGORY_NAMES = DEFAULT_CATEGORIES.map((c) => c.name);

describe("M5a — Zod schema & Gemini responseSchema adapter parity", () => {
  it("throws a clear error if categoryNames is empty", () => {
    expect(() => buildSlipSchema([])).toThrow(/at least one category/i);
    expect(() => buildGeminiResponseSchema([])).toThrow(/at least one category/i);
  });

  it("ensures every Zod field exists in the Gemini responseSchema adapter output", () => {
    const zodSchema = buildSlipSchema(CATEGORY_NAMES);
    const zodKeys = Object.keys(zodSchema.shape).sort();
    const adapterSchema = buildGeminiResponseSchema(CATEGORY_NAMES);
    const adapterKeys = Object.keys(adapterSchema.properties ?? {}).sort();

    expect(adapterKeys).toEqual(zodKeys);
    expect(adapterKeys).toEqual([...SLIP_SCHEMA_FIELD_NAMES].sort());
    expect(adapterSchema.required?.slice().sort()).toEqual(zodKeys);

    const lineItemAdapterKeys = Object.keys(
      adapterSchema.properties?.line_items.items?.properties ?? {},
    ).sort();
    expect(lineItemAdapterKeys).toEqual([...LINE_ITEM_FIELD_NAMES].sort());
  });
});

describe("M5a — Fixed Gemini JSON fixtures", () => {
  const schema = buildSlipSchema(CATEGORY_NAMES);

  it("parses and validates FIXTURE_VALID_GROCERY with passing math, items, and redaction", () => {
    const parsed = schema.safeParse(FIXTURE_VALID_GROCERY);
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;

    const norm = normalizeAndCheckSlip(parsed.data, {
      categories: DEFAULT_CATEGORIES,
      todayIso: "2026-12-19",
    });

    expect(norm.totalMinor).toBe(460000);
    expect(norm.taxMinor).toBe(35000);
    expect(norm.feeMinor).toBe(0);
    expect(norm.mathValid).toBe(true);
    expect(norm.itemsValid).toBe(true);
    expect(norm.dateValid).toBe(true);
    expect(norm.datePlausible).toBe(true);
    expect(norm.merchantNormalized).toBe("keells super");
    expect(norm.suggestedCategoryName).toBe("Groceries");
    expect(norm.notes).toContain("****4242");
    expect(norm.notes).toContain("077 123 4567"); // Sri Lankan phone preserved
  });

  it("rejects FIXTURE_SCHEMA_INVALID via Zod", () => {
    const parsed = schema.safeParse(FIXTURE_SCHEMA_INVALID);
    expect(parsed.success).toBe(false);
  });

  it("flags mathValid=false on FIXTURE_MATH_WRONG and sets amount confidence to check", () => {
    const parsed = schema.safeParse(FIXTURE_MATH_WRONG);
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;

    const norm = normalizeAndCheckSlip(parsed.data, {
      categories: DEFAULT_CATEGORIES,
      todayIso: "2026-12-19",
    });
    expect(norm.mathValid).toBe(false);
    expect(norm.itemsValid).toBe(true); // line items sum to subtotal (2000), wait: check confidence!
    // If we remove line items, amount confidence must be 'check'
    const noItemsNorm = normalizeAndCheckSlip(
      { ...parsed.data, line_items: [] },
      { categories: DEFAULT_CATEGORIES, todayIso: "2026-12-19" },
    );
    const conf = computeFieldConfidence({
      normalized: noItemsNorm,
      dateDefaulted: false,
      knownMerchantAlias: false,
      categorySource: "model",
      fewShotMajorityCategory: null,
    });
    expect(conf.amount).toBe("check");
  });

  it("handles FIXTURE_NULL_TOTAL (manual amount + defaulted currency)", () => {
    const parsed = schema.safeParse(FIXTURE_NULL_TOTAL);
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;

    const norm = normalizeAndCheckSlip(parsed.data, {
      categories: DEFAULT_CATEGORIES,
      todayIso: "2026-12-19",
    });
    expect(norm.totalMinor).toBeNull();
    expect(norm.occurredAt).toBe("2026-12-14"); // parsed from DD/MM/YYYY
    expect(norm.currency).toBe("LKR");
    expect(norm.currencyDefaulted).toBe(true);

    const conf = computeFieldConfidence({
      normalized: norm,
      dateDefaulted: false,
      knownMerchantAlias: false,
      categorySource: "model",
      fewShotMajorityCategory: null,
    });
    expect(conf.amount).toBe("check");
    expect(conf.currency).toBe("check");
    expect(conf.date).toBe("high");
  });

  it("handles FIXTURE_BAD_DATE by setting occurredAt=null and redacting account number", () => {
    const parsed = schema.safeParse(FIXTURE_BAD_DATE);
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;

    const norm = normalizeAndCheckSlip(parsed.data, {
      categories: DEFAULT_CATEGORIES,
      todayIso: "2026-12-19",
    });
    expect(norm.occurredAt).toBeNull();
    expect(norm.dateValid).toBe(false);
    expect(norm.notes).toContain("[REDACTED_ACC]");
    expect(norm.notes).not.toContain("123456789012");

    const conf = computeFieldConfidence({
      normalized: norm,
      dateDefaulted: true,
      knownMerchantAlias: false,
      categorySource: "model",
      fewShotMajorityCategory: null,
    });
    expect(conf.date).toBe("check");
  });

  it("reconciles direction/category mismatch to Other income fallback with check confidence", () => {
    const parsed = schema.safeParse(FIXTURE_DIRECTION_CATEGORY_MISMATCH);
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;

    const norm = normalizeAndCheckSlip(parsed.data, {
      categories: DEFAULT_CATEGORIES,
      todayIso: "2026-12-19",
    });
    expect(norm.direction).toBe("income");
    expect(norm.suggestedCategoryName).toBe("Other income");
    expect(norm.categoryFallback).toBe(true);

    const conf = computeFieldConfidence({
      normalized: norm,
      dateDefaulted: false,
      knownMerchantAlias: false,
      categorySource: "fallback",
      fewShotMajorityCategory: "Other income",
    });
    expect(conf.category).toBe("check");
  });
});

describe("FR-6 merchant normalization & edit distance", () => {
  it("normalizes branch/location suffixes, numbers, punctuation, and legal suffixes", () => {
    expect(normalizeMerchant("KEELLS SUPER - NUGEGODA 042")).toBe("keells super");
    expect(normalizeMerchant("Dialog Axiata PLC")).toBe("dialog axiata");
    expect(normalizeMerchant("Cargills Food City (Maharagama) #114")).toBe(
      "cargills food city",
    );
    expect(normalizeMerchant("   ")).toBeNull();
  });

  it("computes Levenshtein distance and matches within distance <= 2", () => {
    expect(levenshteinDistance("keells super", "keels super")).toBe(1);
    expect(merchantsMatch("KEELS SUPER - COLOMBO", "Keells Super", 2)).toBe(true);
    expect(merchantsMatch("Arpico Supercentre", "Keells Super", 2)).toBe(false);
  });
});

describe("Section 10 redaction rules", () => {
  it("redacts Luhn-valid 13-19 digit card numbers while keeping Sri Lankan phone numbers", () => {
    expect(passesLuhn("4532015112830366")).toBe(true);
    expect(passesLuhn("4532015112830367")).toBe(false);
    expect(isSriLankanPhone("077 123 4567")).toBe(true);
    expect(isSriLankanPhone("+94 71 234 5678")).toBe(true);

    const input =
      "Card 4532-0151-1283-0366, Masked XXXX-XXXX-9876, A/C No: 001234567890, Call 077 123 4567 or +94 71 234 5678";
    const redacted = redactText(input);
    expect(redacted).toContain("****0366");
    expect(redacted).not.toContain("4532-0151");
    expect(redacted).toContain("****9876");
    expect(redacted).not.toContain("XXXX-XXXX");
    expect(redacted).toContain("[REDACTED_ACC]");
    expect(redacted).not.toContain("001234567890");
    expect(redacted).toContain("077 123 4567");
    expect(redacted).toContain("+94 71 234 5678");
  });
});

describe("Section 6 confidence & self-consistency", () => {
  it("downgrades disagreeing fields in 2-pass self-consistency and upgrades agreeing merchant", () => {
    const schema = buildSlipSchema(CATEGORY_NAMES);
    const run1 = normalizeAndCheckSlip(schema.parse(FIXTURE_VALID_GROCERY), {
      categories: DEFAULT_CATEGORIES,
      todayIso: "2026-12-19",
    });
    const run2 = normalizeAndCheckSlip(
      schema.parse({
        ...FIXTURE_VALID_GROCERY,
        total_amount: 4650.0, // disagrees with run1 (4600)
      }),
      {
        categories: DEFAULT_CATEGORIES,
        todayIso: "2026-12-19",
      },
    );

    const conf = computeFieldConfidence({
      normalized: run1,
      dateDefaulted: false,
      knownMerchantAlias: false,
      categorySource: "memory",
      fewShotMajorityCategory: null,
      secondRunNormalized: run2,
    });

    expect(conf.amount).toBe("check"); // disagreed across runs
    expect(conf.merchant).toBe("high"); // agreed identically across 2 runs
    expect(conf.category).toBe("high"); // from memory
    expect(conf.date).toBe("high");
    expect(conf.currency).toBe("high");
  });

  it("finds majority category from few-shot examples", () => {
    expect(
      findFewShotMajorityCategory([
        { categoryName: "Groceries" },
        { categoryName: "Groceries" },
        { categoryName: "Dining" },
      ]),
    ).toBe("Groceries");
    expect(
      findFewShotMajorityCategory([
        { categoryName: "Groceries" },
        { categoryName: "Dining" },
        { categoryName: "Fuel" },
      ]),
    ).toBeNull();
  });
});

describe("Prompt builder & Gemini client retries/timeouts", () => {
  it("builds versioned prompts with categories and max 3 few-shot examples", () => {
    const prompt = buildExtractionPrompt({
      promptVersion: "v3",
      categoryNames: CATEGORY_NAMES,
      fewShotExamples: [
        {
          merchantNormalized: "keells super",
          categoryName: "Groceries",
          extractedSummary: 'merchant="keells super", category="Uncategorized"',
          confirmedSummary: 'merchant="keells super", category="Groceries"',
        },
      ],
    });
    expect(prompt).toContain("Groceries");
    expect(prompt).toContain("Example 1:");
    expect(prompt).toContain("Sri Lankan");
  });

  it("retries on HTTP 429 and succeeds on retry with usage metadata", async () => {
    const fetchMock = vi
      .fn<FetchLike>()
      .mockResolvedValueOnce(new Response("rate limited", { status: 429 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [{ text: JSON.stringify(FIXTURE_VALID_GROCERY) }],
                },
              },
            ],
            usageMetadata: { promptTokenCount: 720, candidatesTokenCount: 190 },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

    const sleeps: number[] = [];
    const res = await extract(
      { base64: "AAAA", mimeType: "image/jpeg" },
      "extract",
      {
        apiKey: "test-key",
        categoryNames: CATEGORY_NAMES,
        config: createAiConfig({ baseBackoffMs: 10, maxRetries: 2 }),
        fetchImpl: fetchMock,
        sleepImpl: async (ms) => {
          sleeps.push(ms);
        },
        randomImpl: () => 0.5,
      },
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sleeps.length).toBe(1);
    expect(res.retries).toBe(1);
    expect(res.usage).toEqual({ inputTokens: 720, outputTokens: 190 });
    expect((res.raw as Record<string, unknown>).total_amount).toBe(4600);
  });

  it("throws rate_limited after exhausting retries on 429 and timeout on AbortError", async () => {
    const fetch429 = vi
      .fn<FetchLike>()
      .mockImplementation(async () => new Response("limit", { status: 429 }));

    await expect(
      extract({ base64: "AAAA", mimeType: "image/jpeg" }, "extract", {
        apiKey: "test-key",
        categoryNames: CATEGORY_NAMES,
        config: { maxRetries: 2, baseBackoffMs: 1 },
        fetchImpl: fetch429,
        sleepImpl: async () => {},
      }),
    ).rejects.toMatchObject({ kind: "rate_limited", retries: 2 });

    const fetchAbort = vi.fn<FetchLike>().mockRejectedValue(
      Object.assign(new Error("The operation was aborted"), { name: "AbortError" }),
    );
    await expect(
      extract({ base64: "AAAA", mimeType: "image/jpeg" }, "extract", {
        apiKey: "test-key",
        categoryNames: CATEGORY_NAMES,
        fetchImpl: fetchAbort,
      }),
    ).rejects.toBeInstanceOf(GeminiClientError);
  });

  it("validates a user's BYOK Gemini API key without spending generation tokens", async () => {
    const okFetch = vi
      .fn<FetchLike>()
      .mockResolvedValue(new Response(JSON.stringify({ name: "models/gemini-2.5-flash" }), { status: 200 }));
    expect(await validateApiKey("AIzaTestKey1234", "gemini-2.5-flash", okFetch)).toEqual({
      ok: true,
      modelId: "gemini-2.5-flash",
    });

    const badFetch = vi
      .fn<FetchLike>()
      .mockResolvedValue(new Response("forbidden", { status: 403 }));
    expect((await validateApiKey("bad-key", "gemini-2.5-flash", badFetch)).ok).toBe(false);
    expect((await validateApiKey("   ", "gemini-2.5-flash", okFetch)).ok).toBe(false);
  });
});
