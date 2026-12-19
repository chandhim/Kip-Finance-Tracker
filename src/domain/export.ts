import { fromMinorUnits } from "./money";
import type { AiExtractionRow, TransactionWithDetails } from "./types";

function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) {
    return "";
  }
  const str = String(value);
  if (str.includes(",") || str.includes('"') || str.includes("\n") || str.includes("\r")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function transactionsToCsv(rows: readonly TransactionWithDetails[]): string {
  const headers = [
    "id",
    "occurred_at",
    "type",
    "account",
    "to_account",
    "category",
    "amount",
    "tax",
    "fee",
    "currency",
    "merchant",
    "comment",
    "source",
    "created_at",
  ];
  const lines = [headers.join(",")];
  for (const tx of rows) {
    lines.push(
      [
        tx.id,
        tx.occurredAt,
        tx.type,
        tx.accountName,
        tx.toAccountName,
        tx.categoryName,
        fromMinorUnits(tx.amountMinor).toFixed(2),
        fromMinorUnits(tx.taxMinor).toFixed(2),
        fromMinorUnits(tx.feeMinor).toFixed(2),
        tx.currency,
        tx.merchantNormalized,
        tx.comment,
        tx.source,
        tx.createdAt,
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }
  return lines.join("\n");
}

export function transactionsToJson(rows: readonly TransactionWithDetails[]): string {
  return JSON.stringify(
    rows.map((tx) => ({
      id: tx.id,
      occurred_at: tx.occurredAt,
      type: tx.type,
      account: tx.accountName,
      to_account: tx.toAccountName,
      category: tx.categoryName,
      amount_minor: tx.amountMinor,
      tax_minor: tx.taxMinor,
      fee_minor: tx.feeMinor,
      currency: tx.currency,
      merchant_normalized: tx.merchantNormalized,
      comment: tx.comment,
      source: tx.source,
      created_at: tx.createdAt,
    })),
    null,
    2,
  );
}

export interface AnonymisedCorrectionRecord {
  id: string;
  model: string;
  prompt_version: string;
  confidence_version: string;
  outcome: string;
  math_valid: boolean | null;
  items_valid: boolean | null;
  field_confidence: unknown;
  extracted_redacted: unknown;
  confirmed_redacted: unknown;
  edited_fields: unknown;
  fewshot_count: number;
  latency_ms: number | null;
  input_tokens: number | null;
  output_tokens: number | null;
  created_at: string;
}

function safeJsonParse(raw: string | null): unknown {
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

export function correctionsToDatasetJson(rows: readonly AiExtractionRow[]): string {
  const dataset: AnonymisedCorrectionRecord[] = rows.map((row) => ({
    id: row.id,
    model: row.model,
    prompt_version: row.promptVersion,
    confidence_version: row.confidenceVersion,
    outcome: row.outcome,
    math_valid: row.mathValid === null ? null : row.mathValid === 1,
    items_valid: row.itemsValid === null ? null : row.itemsValid === 1,
    field_confidence: safeJsonParse(row.fieldConfidence),
    extracted_redacted: safeJsonParse(row.extractedRedacted),
    confirmed_redacted: safeJsonParse(row.confirmedRedacted),
    edited_fields: safeJsonParse(row.editedFields),
    fewshot_count: row.fewshotCount,
    latency_ms: row.latencyMs,
    input_tokens: row.inputTokens,
    output_tokens: row.outputTokens,
    created_at: row.createdAt,
  }));
  return JSON.stringify(dataset, null, 2);
}
