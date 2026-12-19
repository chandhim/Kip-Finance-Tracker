import type { SlipExtraction } from "../src/ai/schema";
import type { ConfidenceLevel, FieldConfidenceMap } from "../src/domain/types";

export type SlipType =
  | "supermarket"
  | "restaurant"
  | "fuel"
  | "bank_slip"
  | "utility"
  | "telecom";

export type SlipLanguage = "en" | "si" | "ta" | "mixed";

export interface EvalLabel extends SlipExtraction {
  id: string;
  slip_type: SlipType;
  language: SlipLanguage;
  image_file: string;
}

export interface EvalSplitFile {
  seed: number;
  devRatio: number;
  createdAt: string;
  dev: string[];
  test: string[];
}

export interface EvalSampleResult {
  id: string;
  slipType: SlipType;
  language: SlipLanguage;
  schemaValid: boolean;
  amountMatch: boolean;
  dateMatch: boolean;
  merchantMatch: boolean;
  categoryMatch: boolean;
  mathValid: boolean | null;
  fieldConfidence: FieldConfidenceMap | null;
  latencyMs: number;
  inputTokens: number | null;
  outputTokens: number | null;
  cacheHit: boolean;
  error?: string;
}

export interface CalibrationMetricBucket {
  highTotal: number;
  highErrors: number;
  highErrorRate: number | null;
  checkTotal: number;
  checkErrors: number;
  checkErrorRate: number | null;
}

export interface EvalAggregateMetrics {
  sampleCount: number;
  schemaValidRate: number;
  amountExactMatchRate: number;
  dateExactMatchRate: number;
  merchantMatchRate: number;
  categoryAccuracy: number;
  mathCheckFlaggedCount: number;
  mathCheckPrecision: number | null;
  calibrationByField: Record<keyof FieldConfidenceMap, CalibrationMetricBucket>;
  overallCalibration: CalibrationMetricBucket;
  p50LatencyMs: number | null;
  p95LatencyMs: number | null;
  meanInputTokens: number | null;
  meanOutputTokens: number | null;
}

export interface EvalRunReport {
  runId: string;
  createdAt: string;
  split: "dev" | "test" | "all";
  model: string;
  promptVersion: string;
  confidenceVersion: string;
  fewShotCount: number;
  imageWidth: number;
  metrics: EvalAggregateMetrics;
  samples: EvalSampleResult[];
}

export type EvalConfidenceField = keyof FieldConfidenceMap;
export type EvalConfidenceLevel = ConfidenceLevel;
