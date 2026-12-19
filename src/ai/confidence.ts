import type {
  CategorySuggestionSource,
  ConfidenceLevel,
  FieldConfidenceMap,
} from "../domain/types";
import type { NormalizedSlipResult } from "./normalizer";

export interface ConfidenceSignals {
  normalized: NormalizedSlipResult;
  dateDefaulted: boolean;
  knownMerchantAlias: boolean;
  categorySource: CategorySuggestionSource;
  fewShotMajorityCategory: string | null;
  secondRunNormalized?: NormalizedSlipResult | null;
}

/**
 * Section 6 — Signal-Based Confidence (v1 / c1)
 *
 * Field    | High when                                                                 | Otherwise
 * Amount   | Total present AND amount sane AND (math check passes OR line items pass)  | Check
 * Date     | Valid AND plausible AND not defaulted                                     | Check
 * Merchant | Present AND (matches known alias OR appears identically in >= 2 runs)     | Check
 * Category | From merchant memory OR model category equals memory/few-shot majority    | Check
 * Currency | Printed on slip (not defaulted)                                           | Check
 *
 * Self-consistency (when secondRunNormalized is provided):
 * Any field where Run 1 and Run 2 disagree is downgraded to Check.
 */
export function computeFieldConfidence(
  signals: ConfidenceSignals,
): FieldConfidenceMap {
  const { normalized, secondRunNormalized } = signals;

  const amountHigh =
    normalized.totalMinor !== null &&
    normalized.amountSane &&
    (normalized.mathValid === true || normalized.itemsValid === true);

  const dateHigh =
    normalized.dateValid &&
    normalized.datePlausible &&
    !signals.dateDefaulted;

  const merchantAgreedAcrossRuns =
    secondRunNormalized !== undefined &&
    secondRunNormalized !== null &&
    normalized.merchantNormalized !== null &&
    normalized.merchantNormalized === secondRunNormalized.merchantNormalized;

  const merchantHigh =
    normalized.merchantNormalized !== null &&
    (signals.knownMerchantAlias || merchantAgreedAcrossRuns);

  const categoryMatchesFewShot =
    signals.fewShotMajorityCategory !== null &&
    signals.fewShotMajorityCategory === normalized.suggestedCategoryName;

  const categoryHigh =
    !normalized.categoryFallback &&
    (signals.categorySource === "memory" || categoryMatchesFewShot);

  const currencyHigh = !normalized.currencyDefaulted;

  const confidence: FieldConfidenceMap = {
    amount: amountHigh ? "high" : "check",
    date: dateHigh ? "high" : "check",
    merchant: merchantHigh ? "high" : "check",
    category: categoryHigh ? "high" : "check",
    currency: currencyHigh ? "high" : "check",
  };

  if (secondRunNormalized) {
    if (normalized.totalMinor !== secondRunNormalized.totalMinor) {
      confidence.amount = "check";
    }
    if (normalized.occurredAt !== secondRunNormalized.occurredAt) {
      confidence.date = "check";
    }
    if (normalized.merchantNormalized !== secondRunNormalized.merchantNormalized) {
      confidence.merchant = "check";
    }
    if (
      signals.categorySource !== "memory" &&
      normalized.suggestedCategoryName !== secondRunNormalized.suggestedCategoryName
    ) {
      confidence.category = "check";
    }
    if (normalized.currency !== secondRunNormalized.currency) {
      confidence.currency = "check";
    }
  }

  return confidence;
}

export function findFewShotMajorityCategory(
  examples: readonly { categoryName: string | null }[],
): string | null {
  const counts = new Map<string, number>();
  for (const ex of examples) {
    if (!ex.categoryName) {
      continue;
    }
    counts.set(ex.categoryName, (counts.get(ex.categoryName) ?? 0) + 1);
  }
  let best: string | null = null;
  let bestCount = 0;
  for (const [cat, count] of counts.entries()) {
    if (count > bestCount) {
      best = cat;
      bestCount = count;
    }
  }
  // Require majority (> half of non-null examples, or at least 2 when 3 examples exist)
  const totalWithCat = Array.from(counts.values()).reduce((a, b) => a + b, 0);
  if (totalWithCat === 0 || best === null) {
    return null;
  }
  if (bestCount >= Math.ceil(totalWithCat / 2) && (totalWithCat === 1 || bestCount >= 2)) {
    return best;
  }
  return null;
}

export function isLowConfidence(level: ConfidenceLevel | undefined): boolean {
  return level === "check";
}
