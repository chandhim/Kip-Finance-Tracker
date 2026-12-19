import { merchantsMatch } from "../src/ai/merchant";
import type { NormalizedSlipResult } from "../src/ai/normalizer";
import { parseFlexibleDate } from "../src/domain/dates";
import { toMinorUnits } from "../src/domain/money";
import type { FieldConfidenceMap } from "../src/domain/types";
import type {
  CalibrationMetricBucket,
  EvalAggregateMetrics,
  EvalLabel,
  EvalRunReport,
  EvalSampleResult,
} from "./types";

function percentile(values: number[], p: number): number | null {
  if (values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1),
  );
  return sorted[idx];
}

function emptyBucket(): CalibrationMetricBucket {
  return {
    highTotal: 0,
    highErrors: 0,
    highErrorRate: null,
    checkTotal: 0,
    checkErrors: 0,
    checkErrorRate: null,
  };
}

function finalizeBucket(b: CalibrationMetricBucket): CalibrationMetricBucket {
  return {
    ...b,
    highErrorRate: b.highTotal > 0 ? b.highErrors / b.highTotal : null,
    checkErrorRate: b.checkTotal > 0 ? b.checkErrors / b.checkTotal : null,
  };
}

export function evaluateSample(params: {
  label: EvalLabel;
  normalized: NormalizedSlipResult | null;
  fieldConfidence: FieldConfidenceMap | null;
  schemaValid: boolean;
  latencyMs: number;
  inputTokens: number | null;
  outputTokens: number | null;
  cacheHit: boolean;
  error?: string;
}): EvalSampleResult {
  const { label, normalized } = params;
  if (!params.schemaValid || !normalized) {
    return {
      id: label.id,
      slipType: label.slip_type,
      language: label.language,
      schemaValid: false,
      amountMatch: false,
      dateMatch: false,
      merchantMatch: false,
      categoryMatch: false,
      mathValid: null,
      fieldConfidence: null,
      latencyMs: params.latencyMs,
      inputTokens: params.inputTokens,
      outputTokens: params.outputTokens,
      cacheHit: params.cacheHit,
      error: params.error,
    };
  }

  const expectedTotalMinor =
    label.total_amount !== null ? toMinorUnits(label.total_amount) : null;
  const amountMatch = normalized.totalMinor === expectedTotalMinor;

  const expectedDate = parseFlexibleDate(label.transaction_date);
  const dateMatch = normalized.occurredAt === expectedDate;

  const merchantMatch = merchantsMatch(
    normalized.merchantNormalized,
    label.merchant_name,
    2,
  );

  const categoryMatch =
    normalized.suggestedCategoryName === label.suggested_category;

  return {
    id: label.id,
    slipType: label.slip_type,
    language: label.language,
    schemaValid: true,
    amountMatch,
    dateMatch,
    merchantMatch,
    categoryMatch,
    mathValid: normalized.mathValid,
    fieldConfidence: params.fieldConfidence,
    latencyMs: params.latencyMs,
    inputTokens: params.inputTokens,
    outputTokens: params.outputTokens,
    cacheHit: params.cacheHit,
  };
}

export function aggregateEvalMetrics(
  samples: readonly EvalSampleResult[],
): EvalAggregateMetrics {
  const n = samples.length;
  const schemaValidCount = samples.filter((s) => s.schemaValid).length;
  const amountMatches = samples.filter((s) => s.amountMatch).length;
  const dateMatches = samples.filter((s) => s.dateMatch).length;
  const merchantMatches = samples.filter((s) => s.merchantMatch).length;
  const categoryMatches = samples.filter((s) => s.categoryMatch).length;

  const mathFlagged = samples.filter((s) => s.mathValid === false);
  const mathFlaggedActuallyWrong = mathFlagged.filter((s) => !s.amountMatch);

  const fields: Array<keyof FieldConfidenceMap> = [
    "amount",
    "date",
    "merchant",
    "category",
    "currency",
  ];
  const byField: Record<keyof FieldConfidenceMap, CalibrationMetricBucket> = {
    amount: emptyBucket(),
    date: emptyBucket(),
    merchant: emptyBucket(),
    category: emptyBucket(),
    currency: emptyBucket(),
  };
  const overall = emptyBucket();

  for (const s of samples) {
    if (!s.schemaValid || !s.fieldConfidence) {
      continue;
    }
    const fieldCorrect: Record<keyof FieldConfidenceMap, boolean> = {
      amount: s.amountMatch,
      date: s.dateMatch,
      merchant: s.merchantMatch,
      category: s.categoryMatch,
      currency: true,
    };

    for (const f of fields) {
      const level = s.fieldConfidence[f];
      const isError = !fieldCorrect[f];
      if (level === "high") {
        byField[f].highTotal += 1;
        overall.highTotal += 1;
        if (isError) {
          byField[f].highErrors += 1;
          overall.highErrors += 1;
        }
      } else {
        byField[f].checkTotal += 1;
        overall.checkTotal += 1;
        if (isError) {
          byField[f].checkErrors += 1;
          overall.checkErrors += 1;
        }
      }
    }
  }

  for (const f of fields) {
    byField[f] = finalizeBucket(byField[f]);
  }

  const latencies = samples.map((s) => s.latencyMs).filter((v) => v >= 0);
  const inTokens = samples
    .map((s) => s.inputTokens)
    .filter((v): v is number => v !== null);
  const outTokens = samples
    .map((s) => s.outputTokens)
    .filter((v): v is number => v !== null);

  return {
    sampleCount: n,
    schemaValidRate: n > 0 ? schemaValidCount / n : 0,
    amountExactMatchRate: n > 0 ? amountMatches / n : 0,
    dateExactMatchRate: n > 0 ? dateMatches / n : 0,
    merchantMatchRate: n > 0 ? merchantMatches / n : 0,
    categoryAccuracy: n > 0 ? categoryMatches / n : 0,
    mathCheckFlaggedCount: mathFlagged.length,
    mathCheckPrecision:
      mathFlagged.length > 0
        ? mathFlaggedActuallyWrong.length / mathFlagged.length
        : null,
    calibrationByField: byField,
    overallCalibration: finalizeBucket(overall),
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
  };
}

function fmtPct(rate: number | null): string {
  return rate === null ? "—" : `${(rate * 100).toFixed(1)}%`;
}

export function formatEvalMarkdownTable(report: EvalRunReport): string {
  const m = report.metrics;
  return [
    `# Evaluation Report: \`${report.runId}\``,
    "",
    `- **Split:** \`${report.split}\` (n=${m.sampleCount})`,
    `- **Model:** \`${report.model}\``,
    `- **Prompt:** \`${report.promptVersion}\` | **Confidence:** \`${report.confidenceVersion}\` | **Few-shot:** ${report.fewShotCount} | **Width:** ${report.imageWidth}px`,
    "",
    "| Metric | Value |",
    "| :--- | ---: |",
    `| Schema valid rate | ${fmtPct(m.schemaValidRate)} |`,
    `| Amount exact match | ${fmtPct(m.amountExactMatchRate)} |`,
    `| Date exact match | ${fmtPct(m.dateExactMatchRate)} |`,
    `| Merchant match (edit dist ≤ 2) | ${fmtPct(m.merchantMatchRate)} |`,
    `| Category accuracy | ${fmtPct(m.categoryAccuracy)} |`,
    `| Math check precision (n=${m.mathCheckFlaggedCount}) | ${fmtPct(m.mathCheckPrecision)} |`,
    `| High-confidence error rate (n=${m.overallCalibration.highTotal}) | ${fmtPct(m.overallCalibration.highErrorRate)} |`,
    `| Check-confidence error rate (n=${m.overallCalibration.checkTotal}) | ${fmtPct(m.overallCalibration.checkErrorRate)} |`,
    `| Latency p50 / p95 | ${m.p50LatencyMs ?? "—"} ms / ${m.p95LatencyMs ?? "—"} ms |`,
    `| Mean tokens (in / out) | ${m.meanInputTokens ?? "—"} / ${m.meanOutputTokens ?? "—"} |`,
    "",
  ].join("\n");
}
