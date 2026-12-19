import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { computeFieldConfidence } from "../../src/ai/confidence";
import { normalizeAndCheckSlip } from "../../src/ai/normalizer";
import { DEFAULT_CATEGORIES } from "../../src/db/seed";
import {
  aggregateEvalMetrics,
  evaluateSample,
  formatEvalMarkdownTable,
} from "../metrics";
import { buildStratifiedSplit } from "../scripts/createSplit";
import type { EvalLabel, EvalRunReport } from "../types";

function loadStarterLabels(): EvalLabel[] {
  const labelsDir = path.resolve(__dirname, "..", "labels");
  return fs
    .readdirSync(labelsDir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map(
      (f) =>
        JSON.parse(
          fs.readFileSync(path.join(labelsDir, f), "utf8"),
        ) as EvalLabel,
    );
}

describe("M7 — Evaluation split & metrics harness", () => {
  it("produces deterministic stratified dev/test splits with fixed seed", () => {
    const labels = loadStarterLabels();
    expect(labels.length).toBeGreaterThanOrEqual(10);

    const splitA = buildStratifiedSplit(labels, 42, 0.3);
    const splitB = buildStratifiedSplit(labels, 42, 0.3);

    expect(splitA.dev).toEqual(splitB.dev);
    expect(splitA.test).toEqual(splitB.test);
    expect(splitA.dev.length + splitA.test.length).toBe(labels.length);
    // Disjoint
    const overlap = splitA.dev.filter((id) => splitA.test.includes(id));
    expect(overlap).toHaveLength(0);
  });

  it("computes field accuracy, math check precision, calibration, and Markdown report", () => {
    const labels = loadStarterLabels();
    const label0 = labels[0];
    const label1 = labels[1];

    // Perfect extraction for label0
    const norm0 = normalizeAndCheckSlip(label0, {
      categories: DEFAULT_CATEGORIES,
      todayIso: "2026-12-19",
    });
    const conf0 = computeFieldConfidence({
      normalized: norm0,
      dateDefaulted: false,
      knownMerchantAlias: true,
      categorySource: "memory",
      fewShotMajorityCategory: null,
    });
    const res0 = evaluateSample({
      label: label0,
      normalized: norm0,
      fieldConfidence: conf0,
      schemaValid: true,
      latencyMs: 900,
      inputTokens: 600,
      outputTokens: 180,
      cacheHit: false,
    });

    // Wrong total (math mismatch) for label1
    const norm1 = normalizeAndCheckSlip(
      { ...label1, total_amount: 9999.0, line_items: [] },
      { categories: DEFAULT_CATEGORIES, todayIso: "2026-12-19" },
    );
    const conf1 = computeFieldConfidence({
      normalized: norm1,
      dateDefaulted: false,
      knownMerchantAlias: false,
      categorySource: "model",
      fewShotMajorityCategory: null,
    });
    const res1 = evaluateSample({
      label: label1,
      normalized: norm1,
      fieldConfidence: conf1,
      schemaValid: true,
      latencyMs: 1400,
      inputTokens: 700,
      outputTokens: 200,
      cacheHit: false,
    });

    const metrics = aggregateEvalMetrics([res0, res1]);
    expect(metrics.schemaValidRate).toBe(1);
    expect(metrics.amountExactMatchRate).toBe(0.5);
    expect(metrics.mathCheckFlaggedCount).toBe(1);
    expect(metrics.mathCheckPrecision).toBe(1); // The 1 flagged slip was indeed wrong!
    expect(metrics.calibrationByField.amount.highErrorRate).toBe(0);
    expect(metrics.calibrationByField.amount.checkErrorRate).toBe(1);

    const report: EvalRunReport = {
      runId: "test_run",
      createdAt: "2026-12-19T00:00:00Z",
      split: "test",
      model: "gemini-2.5-flash",
      promptVersion: "v3",
      confidenceVersion: "c1",
      fewShotCount: 0,
      imageWidth: 1280,
      metrics,
      samples: [res0, res1],
    };
    const md = formatEvalMarkdownTable(report);
    expect(md).toContain("| Schema valid rate | 100.0% |");
    expect(md).toContain("| Math check precision (n=1) | 100.0% |");
  });
});
