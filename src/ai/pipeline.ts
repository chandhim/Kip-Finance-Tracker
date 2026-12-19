import type { SlipLedgerRepository } from "../db/repository";
import { todayLocalDate } from "../domain/dates";
import type {
  Category,
  CategorySuggestionSource,
  DuplicateMatch,
  ExtractionOutcome,
  FieldConfidenceMap,
  ScanQueueRow,
  TransactionSource,
} from "../domain/types";
import { computeFieldConfidence, findFewShotMajorityCategory } from "./confidence";
import { createAiConfig, type AiConfig } from "./config";
import {
  extract as defaultGeminiExtract,
  GeminiClientError,
  type GeminiExtractOptions,
  type GeminiExtractResult,
  type GeminiImageInput,
} from "./geminiClient";
import { normalizeAndCheckSlip, type NormalizedSlipResult } from "./normalizer";
import { buildExtractionPrompt, type FewShotTextExample } from "./prompts";
import { buildSlipSchema, type SlipExtraction } from "./schema";

export type GeminiExtractFn = (
  image: GeminiImageInput,
  prompt: string,
  options: GeminiExtractOptions,
) => Promise<GeminiExtractResult>;

export interface PipelinePreFill {
  extractionId: string;
  source: Exclude<TransactionSource, "manual">;
  cacheHit: boolean;
  slipSha256: string;
  imageUri: string;
  model: string;
  promptVersion: string;
  confidenceVersion: string;
  latencyMs: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  retries: number;
  fewshotCount: number;
  normalized: NormalizedSlipResult;
  resolvedCategoryId: string;
  resolvedCategoryName: string;
  categorySource: CategorySuggestionSource;
  occurredAt: string;
  dateDefaulted: boolean;
  fieldConfidence: FieldConfidenceMap;
  duplicate: DuplicateMatch | null;
  extractedRedactedJson: string;
}

export type PipelineRunResult =
  | { ok: true; prefill: PipelinePreFill }
  | {
      ok: false;
      outcome: Exclude<ExtractionOutcome, "ok">;
      message: string;
      extractionId: string;
      slipSha256: string;
      imageUri: string;
    };

export interface RunSlipPipelineParams {
  repository: SlipLedgerRepository;
  image: GeminiImageInput;
  imageUri: string;
  slipSha256: string;
  apiKey: string;
  config?: Partial<AiConfig>;
  todayIso?: string;
  sourceOverride?: Exclude<TransactionSource, "manual">;
  extractFn?: GeminiExtractFn;
}

export interface RedactedTelemetrySnapshot {
  direction: string;
  amount_minor: number | null;
  tax_minor: number;
  fee_minor: number;
  currency: string;
  occurred_at: string | null;
  merchant_normalized: string | null;
  category: string;
  category_source?: CategorySuggestionSource;
}

function summarizeForFewShot(jsonStr: string): string {
  try {
    const obj = JSON.parse(jsonStr) as Record<string, unknown>;
    const merchant = typeof obj.merchant_normalized === "string" ? obj.merchant_normalized : "unknown";
    const category = typeof obj.category === "string" ? obj.category : "unknown";
    const amountMinor = typeof obj.amount_minor === "number" ? (obj.amount_minor / 100).toFixed(2) : "null";
    const direction = typeof obj.direction === "string" ? obj.direction : "expense";
    return `merchant="${merchant}", direction="${direction}", amount=${amountMinor}, category="${category}"`;
  } catch {
    return jsonStr;
  }
}

export function buildRedactedSnapshot(params: {
  direction: string;
  amountMinor: number | null;
  taxMinor: number;
  feeMinor: number;
  currency: string;
  occurredAt: string | null;
  merchantNormalized: string | null;
  categoryName: string;
  categorySource?: CategorySuggestionSource;
}): RedactedTelemetrySnapshot {
  const snap: RedactedTelemetrySnapshot = {
    direction: params.direction,
    amount_minor: params.amountMinor,
    tax_minor: params.taxMinor,
    fee_minor: params.feeMinor,
    currency: params.currency,
    occurred_at: params.occurredAt,
    merchant_normalized: params.merchantNormalized,
    category: params.categoryName,
  };
  if (params.categorySource) {
    snap.category_source = params.categorySource;
  }
  return snap;
}

/**
 * FR-6: Compare extracted fields against user-confirmed fields to record edited_fields.
 */
export function diffEditedFields(
  extracted: {
    amountMinor: number | null;
    occurredAt: string | null;
    merchantNormalized: string | null;
    categoryName: string;
    currency: string;
    direction?: string;
  },
  confirmed: {
    amountMinor: number;
    occurredAt: string;
    merchantNormalized: string | null;
    categoryName: string;
    currency: string;
    direction?: string;
  },
): string[] {
  const edited: string[] = [];
  if (extracted.amountMinor !== confirmed.amountMinor) {
    edited.push("amount");
  }
  if (extracted.occurredAt !== confirmed.occurredAt) {
    edited.push("date");
  }
  if ((extracted.merchantNormalized ?? null) !== (confirmed.merchantNormalized ?? null)) {
    edited.push("merchant");
  }
  if (extracted.categoryName !== confirmed.categoryName) {
    edited.push("category");
  }
  if (extracted.currency !== confirmed.currency) {
    edited.push("currency");
  }
  if (
    extracted.direction &&
    confirmed.direction &&
    extracted.direction !== confirmed.direction
  ) {
    edited.push("direction");
  }
  return edited;
}

function resolveCategoryWithMemory(
  normalized: NormalizedSlipResult,
  categories: readonly Category[],
  repository: SlipLedgerRepository,
  fewShotExamples: readonly { categoryName: string | null }[],
): {
  categoryId: string;
  categoryName: string;
  categorySource: CategorySuggestionSource;
  knownMerchantAlias: boolean;
  fewShotMajorityCategory: string | null;
} {
  const fewShotMajorityCategory = findFewShotMajorityCategory(fewShotExamples);
  const categoryById = new Map<string, Category>(categories.map((c) => [c.id, c]));

  if (normalized.merchantNormalized) {
    const alias = repository.getMerchantAlias(normalized.merchantNormalized);
    if (alias) {
      const aliasedCat = categoryById.get(alias.categoryId);
      if (aliasedCat && aliasedCat.kind === normalized.direction) {
        return {
          categoryId: aliasedCat.id,
          categoryName: aliasedCat.name,
          categorySource: "memory",
          knownMerchantAlias: true,
          fewShotMajorityCategory,
        };
      }
      // Merchant is still known even if direction differs
      if (aliasedCat) {
        return {
          categoryId: normalized.suggestedCategoryId,
          categoryName: normalized.suggestedCategoryName,
          categorySource: normalized.categoryFallback ? "fallback" : "model",
          knownMerchantAlias: true,
          fewShotMajorityCategory,
        };
      }
    }
  }

  if (normalized.categoryFallback) {
    return {
      categoryId: normalized.suggestedCategoryId,
      categoryName: normalized.suggestedCategoryName,
      categorySource: "fallback",
      knownMerchantAlias: false,
      fewShotMajorityCategory,
    };
  }

  const categorySource: CategorySuggestionSource =
    fewShotMajorityCategory !== null &&
    fewShotMajorityCategory === normalized.suggestedCategoryName
      ? "fewshot"
      : "model";

  return {
    categoryId: normalized.suggestedCategoryId,
    categoryName: normalized.suggestedCategoryName,
    categorySource,
    knownMerchantAlias: false,
    fewShotMajorityCategory,
  };
}

/**
 * Post-extraction stage (ALWAYS runs on both cache hits and live Gemini calls, per v2.2):
 * confidence scoring + merchant memory + duplicate check + pre-fill construction.
 */
export function buildPreFillFromValidatedExtraction(params: {
  repository: SlipLedgerRepository;
  validatedExtraction: SlipExtraction;
  secondValidatedExtraction?: SlipExtraction | null;
  categories: readonly Category[];
  slipSha256: string;
  imageUri: string;
  source: Exclude<TransactionSource, "manual">;
  cacheHit: boolean;
  config: AiConfig;
  latencyMs: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  retries: number;
  fewshotCount: number;
  fewShotExamples: readonly { categoryName: string | null }[];
  todayIso?: string;
}): PipelinePreFill {
  const today = params.todayIso ?? todayLocalDate();
  const normalized = normalizeAndCheckSlip(params.validatedExtraction, {
    categories: params.categories,
    defaultCurrency: params.config.defaultCurrency,
    amountSanityLimitLkr: params.config.amountSanityLimitLkr,
    todayIso: today,
  });

  const secondNormalized = params.secondValidatedExtraction
    ? normalizeAndCheckSlip(params.secondValidatedExtraction, {
        categories: params.categories,
        defaultCurrency: params.config.defaultCurrency,
        amountSanityLimitLkr: params.config.amountSanityLimitLkr,
        todayIso: today,
      })
    : null;

  const memoryRes = resolveCategoryWithMemory(
    normalized,
    params.categories,
    params.repository,
    params.fewShotExamples,
  );

  const dateDefaulted = normalized.occurredAt === null;
  const occurredAt = normalized.occurredAt ?? today;

  const fieldConfidence = computeFieldConfidence({
    normalized,
    dateDefaulted,
    knownMerchantAlias: memoryRes.knownMerchantAlias,
    categorySource: memoryRes.categorySource,
    fewShotMajorityCategory: memoryRes.fewShotMajorityCategory,
    secondRunNormalized: secondNormalized,
  });

  const duplicate = params.repository.findDuplicate({
    type: normalized.direction,
    amountMinor: normalized.totalMinor,
    occurredAt,
    merchantNormalized: normalized.merchantNormalized,
    slipSha256: params.slipSha256,
  });

  const extractedSnap = buildRedactedSnapshot({
    direction: normalized.direction,
    amountMinor: normalized.totalMinor,
    taxMinor: normalized.taxMinor,
    feeMinor: normalized.feeMinor,
    currency: normalized.currency,
    occurredAt: normalized.occurredAt,
    merchantNormalized: normalized.merchantNormalized,
    categoryName: memoryRes.categoryName,
    categorySource: memoryRes.categorySource,
  });
  const extractedRedactedJson = JSON.stringify(extractedSnap);

  const extractionId = params.repository.logAiExtraction({
    slipSha256: params.slipSha256,
    transactionId: null,
    model: params.config.modelId,
    promptVersion: params.config.promptVersion,
    confidenceVersion: params.config.confidenceVersion,
    latencyMs: params.latencyMs,
    inputTokens: params.inputTokens,
    outputTokens: params.outputTokens,
    retries: params.retries,
    outcome: "ok",
    mathValid: normalized.mathValid,
    itemsValid: normalized.itemsValid,
    fieldConfidence,
    extractedRedactedJson,
    fewshotCount: params.fewshotCount,
  });

  return {
    extractionId,
    source: params.source,
    cacheHit: params.cacheHit,
    slipSha256: params.slipSha256,
    imageUri: params.imageUri,
    model: params.config.modelId,
    promptVersion: params.config.promptVersion,
    confidenceVersion: params.config.confidenceVersion,
    latencyMs: params.latencyMs,
    inputTokens: params.inputTokens,
    outputTokens: params.outputTokens,
    retries: params.retries,
    fewshotCount: params.fewshotCount,
    normalized,
    resolvedCategoryId: memoryRes.categoryId,
    resolvedCategoryName: memoryRes.categoryName,
    categorySource: memoryRes.categorySource,
    occurredAt,
    dateDefaulted,
    fieldConfidence,
    duplicate,
    extractedRedactedJson,
  };
}

/**
 * FR-4 End-to-End Slip Extraction Pipeline:
 * cache lookup -> (if miss: prompt + few-shot -> Gemini -> Zod -> cache write)
 * -> confidence scoring + merchant memory -> duplicate check -> telemetry log.
 */
export async function runSlipExtractionPipeline(
  params: RunSlipPipelineParams,
): Promise<PipelineRunResult> {
  const cfg = createAiConfig(params.config);
  const extractFn = params.extractFn ?? defaultGeminiExtract;
  const categories = params.repository.listCategories();
  const categoryNames = categories.map((c) => c.name);
  const schema = buildSlipSchema(categoryNames);

  // Past corrections for few-shot retrieval (used both for prompt & confidence signals)
  const pastCorrections = cfg.fewShotEnabled
    ? params.repository.getFewShotExamples(cfg.maxFewShotExamples)
    : [];

  // 1. Check extraction_cache keyed by (slip_sha256, prompt_version, model)
  const cached = params.repository.getCacheEntry(
    params.slipSha256,
    cfg.promptVersion,
    cfg.modelId,
  );
  if (cached) {
    try {
      const parsedRaw: unknown = JSON.parse(cached.validatedJson);
      const zodRes = schema.safeParse(parsedRaw);
      if (zodRes.success) {
        const prefill = buildPreFillFromValidatedExtraction({
          repository: params.repository,
          validatedExtraction: zodRes.data,
          categories,
          slipSha256: params.slipSha256,
          imageUri: params.imageUri,
          source: params.sourceOverride ?? "cache",
          cacheHit: true,
          config: cfg,
          latencyMs: 0,
          inputTokens: 0,
          outputTokens: 0,
          retries: 0,
          fewshotCount: 0,
          fewShotExamples: pastCorrections,
          todayIso: params.todayIso,
        });
        return { ok: true, prefill };
      }
    } catch {
      // Cache row invalid against updated categories -> fall through to live extraction
    }
  }

  // 2. Assemble prompt with category enum + up to 3 redacted past corrections
  const fewShotForPrompt: FewShotTextExample[] = pastCorrections.map((ex) => ({
    merchantNormalized: ex.merchantNormalized,
    categoryName: ex.categoryName,
    extractedSummary: summarizeForFewShot(ex.extractedRedactedJson),
    confirmedSummary: summarizeForFewShot(ex.confirmedRedactedJson),
  }));

  const prompt = buildExtractionPrompt({
    promptVersion: cfg.promptVersion,
    categoryNames,
    fewShotExamples: fewShotForPrompt,
    defaultCurrency: cfg.defaultCurrency,
  });

  // 3. Call Gemini via isolated geminiClient
  let primaryResult: GeminiExtractResult;
  try {
    primaryResult = await extractFn(params.image, prompt, {
      apiKey: params.apiKey,
      categoryNames,
      config: cfg,
      temperatureOverride: cfg.selfConsistencyEnabled ? 0.4 : cfg.temperature,
    });
  } catch (err) {
    const outcome: Exclude<ExtractionOutcome, "ok"> =
      err instanceof GeminiClientError ? err.kind : "error";
    const latencyMs = err instanceof GeminiClientError ? err.latencyMs : null;
    const retries = err instanceof GeminiClientError ? err.retries : 0;
    const message =
      err instanceof Error ? err.message : "Failed to extract slip with Gemini.";

    const extractionId = params.repository.logAiExtraction({
      slipSha256: params.slipSha256,
      transactionId: null,
      model: cfg.modelId,
      promptVersion: cfg.promptVersion,
      confidenceVersion: cfg.confidenceVersion,
      latencyMs,
      inputTokens: null,
      outputTokens: null,
      retries,
      outcome,
      mathValid: null,
      itemsValid: null,
      fieldConfidence: null,
      extractedRedactedJson: null,
      fewshotCount: fewShotForPrompt.length,
    });

    return {
      ok: false,
      outcome,
      message,
      extractionId,
      slipSha256: params.slipSha256,
      imageUri: params.imageUri,
    };
  }

  // 4. Zod validation (source of truth)
  const parsedPrimary = schema.safeParse(primaryResult.raw);
  if (!parsedPrimary.success) {
    const extractionId = params.repository.logAiExtraction({
      slipSha256: params.slipSha256,
      transactionId: null,
      model: cfg.modelId,
      promptVersion: cfg.promptVersion,
      confidenceVersion: cfg.confidenceVersion,
      latencyMs: primaryResult.latencyMs,
      inputTokens: primaryResult.usage.inputTokens,
      outputTokens: primaryResult.usage.outputTokens,
      retries: primaryResult.retries,
      outcome: "schema_invalid",
      mathValid: null,
      itemsValid: null,
      fieldConfidence: null,
      extractedRedactedJson: null,
      fewshotCount: fewShotForPrompt.length,
    });
    return {
      ok: false,
      outcome: "schema_invalid",
      message: "Gemini response did not match the expected receipt schema.",
      extractionId,
      slipSha256: params.slipSha256,
      imageUri: params.imageUri,
    };
  }

  // Optional self-consistency second pass at temp 0.4 (Section 6)
  let secondValidated: SlipExtraction | null = null;
  let totalLatencyMs = primaryResult.latencyMs;
  let totalInputTokens = primaryResult.usage.inputTokens;
  let totalOutputTokens = primaryResult.usage.outputTokens;
  let totalRetries = primaryResult.retries;

  if (cfg.selfConsistencyEnabled) {
    try {
      const secondRes = await extractFn(params.image, prompt, {
        apiKey: params.apiKey,
        categoryNames,
        config: cfg,
        temperatureOverride: 0.4,
      });
      totalLatencyMs += secondRes.latencyMs;
      totalRetries += secondRes.retries;
      if (totalInputTokens !== null && secondRes.usage.inputTokens !== null) {
        totalInputTokens += secondRes.usage.inputTokens;
      }
      if (totalOutputTokens !== null && secondRes.usage.outputTokens !== null) {
        totalOutputTokens += secondRes.usage.outputTokens;
      }
      const parsedSecond = schema.safeParse(secondRes.raw);
      if (parsedSecond.success) {
        secondValidated = parsedSecond.data;
      }
    } catch {
      // If second pass fails, fall back gracefully to single-pass confidence
    }
  }

  // 5. Normalize & redact, then write redacted post-Zod JSON to extraction_cache
  const normalizedForCache = normalizeAndCheckSlip(parsedPrimary.data, {
    categories,
    defaultCurrency: cfg.defaultCurrency,
    amountSanityLimitLkr: cfg.amountSanityLimitLkr,
    todayIso: params.todayIso,
  });

  params.repository.putCacheEntry({
    slipSha256: params.slipSha256,
    promptVersion: cfg.promptVersion,
    model: cfg.modelId,
    validatedJson: JSON.stringify(normalizedForCache.redactedExtraction),
  });

  // 6. Confidence scoring + merchant memory + duplicate check + telemetry
  const prefill = buildPreFillFromValidatedExtraction({
    repository: params.repository,
    validatedExtraction: normalizedForCache.redactedExtraction,
    secondValidatedExtraction: secondValidated,
    categories,
    slipSha256: params.slipSha256,
    imageUri: params.imageUri,
    source: params.sourceOverride ?? "gemini",
    cacheHit: false,
    config: cfg,
    latencyMs: totalLatencyMs,
    inputTokens: totalInputTokens,
    outputTokens: totalOutputTokens,
    retries: totalRetries,
    fewshotCount: fewShotForPrompt.length,
    fewShotExamples: pastCorrections,
    todayIso: params.todayIso,
  });

  return { ok: true, prefill };
}

export interface ProcessQueueParams {
  repository: SlipLedgerRepository;
  apiKey: string;
  config?: Partial<AiConfig>;
  readBase64Fn: (uri: string) => Promise<string>;
  extractFn?: GeminiExtractFn;
  todayIso?: string;
}

export interface ProcessQueueSummary {
  processed: number;
  ready: number;
  failed: number;
}

/**
 * FR-7 Scan Queue processor:
 * Processes pending/failed (< 3 attempts) rows when online + key present.
 * Moves successful rows to `ready` with validated_json — NEVER inserts into `transactions`.
 */
export async function processScanQueue(
  params: ProcessQueueParams,
): Promise<ProcessQueueSummary> {
  if (!params.apiKey.trim()) {
    return { processed: 0, ready: 0, failed: 0 };
  }

  const pending: ScanQueueRow[] = params.repository
    .listScanQueue(["pending", "failed"])
    .filter((row) => row.attempts < 3);

  let processed = 0;
  let ready = 0;
  let failed = 0;

  for (const row of pending) {
    processed += 1;
    const nextAttempts = row.attempts + 1;
    params.repository.updateScanQueueItem(row.id, {
      status: "processing",
      attempts: nextAttempts,
      lastError: null,
    });

    try {
      const base64 = await params.readBase64Fn(row.imageUri);
      const res = await runSlipExtractionPipeline({
        repository: params.repository,
        image: { base64, mimeType: "image/jpeg" },
        imageUri: row.imageUri,
        slipSha256: row.slipSha256,
        apiKey: params.apiKey,
        config: params.config,
        todayIso: params.todayIso,
        sourceOverride: "queue",
        extractFn: params.extractFn,
      });

      if (res.ok) {
        params.repository.updateScanQueueItem(row.id, {
          status: "ready",
          validatedJson: JSON.stringify(res.prefill.normalized.redactedExtraction),
          lastError: null,
        });
        ready += 1;
      } else {
        params.repository.updateScanQueueItem(row.id, {
          status: "failed",
          lastError: res.message,
        });
        failed += 1;
      }
    } catch (err) {
      params.repository.updateScanQueueItem(row.id, {
        status: "failed",
        lastError: err instanceof Error ? err.message : "Queue processing failed",
      });
      failed += 1;
    }
  }

  return { processed, ready, failed };
}
