import { daysBetween, isValidCalendarDate } from "./dates";
import type { DuplicateMatch, TransactionType } from "./types";

export interface DuplicateCandidate {
  id: string;
  type: TransactionType;
  amountMinor: number;
  occurredAt: string;
  merchantNormalized: string | null;
  slipSha256: string | null;
}

export interface DuplicateProbe {
  type: TransactionType;
  amountMinor: number | null;
  occurredAt: string | null;
  merchantNormalized: string | null;
  slipSha256: string | null;
}

/**
 * FR-5 Duplicate Detection:
 * - Exact: same slip_sha256 already linked to a transaction
 * - Fuzzy: same type, amount_minor within +/- 1%, occurred_at within +/- 1 calendar day,
 *   and (if both present) normalised merchant match. Account is NOT used.
 */
export function detectDuplicate(
  probe: DuplicateProbe,
  existing: readonly DuplicateCandidate[],
): DuplicateMatch | null {
  // 1. Exact SHA-256 match
  if (probe.slipSha256) {
    const exact = existing.find(
      (tx) => tx.slipSha256 !== null && tx.slipSha256 === probe.slipSha256,
    );
    if (exact) {
      return {
        kind: "exact",
        transactionId: exact.id,
        occurredAt: exact.occurredAt,
        amountMinor: exact.amountMinor,
        merchantNormalized: exact.merchantNormalized,
        reason: "This slip was already scanned and saved.",
      };
    }
  }

  // 2. Fuzzy match
  if (
    probe.amountMinor === null ||
    probe.amountMinor <= 0 ||
    !probe.occurredAt ||
    !isValidCalendarDate(probe.occurredAt)
  ) {
    return null;
  }

  for (const tx of existing) {
    if (tx.type !== probe.type) {
      continue;
    }
    if (!isValidCalendarDate(tx.occurredAt)) {
      continue;
    }

    const dayDiff = Math.abs(daysBetween(tx.occurredAt, probe.occurredAt));
    if (dayDiff > 1) {
      continue;
    }

    const tolerance = Math.max(1, Math.round(probe.amountMinor * 0.01));
    const amountDiff = Math.abs(tx.amountMinor - probe.amountMinor);
    if (amountDiff > tolerance) {
      continue;
    }

    // If both merchants are present, they must match
    if (probe.merchantNormalized && tx.merchantNormalized) {
      if (probe.merchantNormalized !== tx.merchantNormalized) {
        continue;
      }
    }

    return {
      kind: "fuzzy",
      transactionId: tx.id,
      occurredAt: tx.occurredAt,
      amountMinor: tx.amountMinor,
      merchantNormalized: tx.merchantNormalized,
      reason: `Possible duplicate of ${tx.merchantNormalized ?? "entry"} on ${tx.occurredAt}.`,
    };
  }

  return null;
}
