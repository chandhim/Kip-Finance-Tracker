import { daysBetween, parseFlexibleDate, todayLocalDate } from "../domain/dates";
import { toMinorUnits } from "../domain/money";
import {
  FALLBACK_EXPENSE_CATEGORY,
  FALLBACK_INCOME_CATEGORY,
  type Category,
  type CategoryKind,
} from "../domain/types";
import { normalizeMerchant } from "./merchant";
import { redactSlipExtraction } from "./redaction";
import type { SlipExtraction } from "./schema";

export const ISO_4217_CURRENCIES = new Set<string>([
  "LKR",
  "USD",
  "EUR",
  "GBP",
  "INR",
  "AUD",
  "CAD",
  "SGD",
  "JPY",
  "AED",
  "MYR",
  "THB",
  "CNY",
  "CHF",
  "NZD",
  "HKD",
  "KRW",
  "SAR",
  "QAR",
  "KWD",
]);

export interface NormalizationOptions {
  categories: readonly Category[];
  defaultCurrency?: string;
  amountSanityLimitLkr?: number;
  todayIso?: string;
}

export interface NormalizedSlipResult {
  redactedExtraction: SlipExtraction;
  merchantRaw: string | null;
  merchantNormalized: string | null;
  occurredAt: string | null;
  dateValid: boolean;
  datePlausible: boolean;
  currency: string;
  currencyDefaulted: boolean;
  subtotalMinor: number | null;
  taxMinor: number;
  feeMinor: number;
  totalMinor: number | null;
  amountSane: boolean;
  mathValid: boolean | null;
  itemsValid: boolean | null;
  direction: CategoryKind;
  suggestedCategoryName: string;
  suggestedCategoryId: string;
  categoryFallback: boolean;
  paymentMethodHint: SlipExtraction["payment_method_hint"];
  notes: string | null;
  lineItems: Array<{
    description: string;
    quantity: number | null;
    amountMinor: number;
  }>;
}

export function normalizeAndCheckSlip(
  extraction: SlipExtraction,
  options: NormalizationOptions,
): NormalizedSlipResult {
  const redacted = redactSlipExtraction(extraction);
  const today = options.todayIso ?? todayLocalDate();
  const defaultCurrency = (options.defaultCurrency ?? "LKR").toUpperCase();
  const sanityLimitMinor = toMinorUnits(options.amountSanityLimitLkr ?? 10_000_000);

  // 1. Date validation & plausibility (Section 5.3)
  const parsedDate = parseFlexibleDate(redacted.transaction_date);
  const dateValid = parsedDate !== null;
  let datePlausible = false;
  if (parsedDate) {
    const diffFromToday = daysBetween(parsedDate, today); // positive if in past
    datePlausible = diffFromToday >= 0 && diffFromToday <= 365;
  }

  // 2. Money conversion (integer minor units)
  const subtotalMinor =
    redacted.subtotal !== null ? toMinorUnits(redacted.subtotal) : null;
  const taxMinor = redacted.tax !== null ? Math.max(0, toMinorUnits(redacted.tax)) : 0;
  const feeMinor = redacted.fee !== null ? Math.max(0, toMinorUnits(redacted.fee)) : 0;
  const totalMinor =
    redacted.total_amount !== null ? toMinorUnits(redacted.total_amount) : null;

  // 3. Amount sanity
  const amountSane = totalMinor !== null && totalMinor > 0 && totalMinor <= sanityLimitMinor;

  // 4. Totals math check: |subtotal + tax + fee - total| <= max(100 minor, 1% of total)
  let mathValid: boolean | null = null;
  if (subtotalMinor !== null && totalMinor !== null) {
    const expected = subtotalMinor + taxMinor + feeMinor;
    const tolerance = Math.max(100, Math.round(totalMinor * 0.01));
    mathValid = Math.abs(expected - totalMinor) <= tolerance;
  }

  // 5. Line items check: if >= 2 items, |sum(items) - (subtotal ?? total)| <= max(100 minor, 1%)
  const lineItems = redacted.line_items.map((item) => ({
    description: item.description,
    quantity: item.quantity,
    amountMinor: toMinorUnits(item.amount),
  }));
  let itemsValid: boolean | null = null;
  if (lineItems.length >= 2) {
    const target = subtotalMinor ?? totalMinor;
    if (target !== null) {
      const itemsSum = lineItems.reduce((sum, li) => sum + li.amountMinor, 0);
      const tolerance = Math.max(100, Math.round(Math.abs(target) * 0.01));
      itemsValid = Math.abs(itemsSum - target) <= tolerance;
    }
  }

  // 6. Currency ISO 4217 validation
  const rawCurr = redacted.currency ? redacted.currency.trim().toUpperCase() : null;
  const currencyValid = rawCurr !== null && ISO_4217_CURRENCIES.has(rawCurr);
  const currency = currencyValid ? rawCurr : defaultCurrency;
  const currencyDefaulted = !currencyValid;

  // 7. Direction & category reconciliation (Section 5.1 & v2.2)
  const categoryByName = new Map<string, Category>();
  for (const cat of options.categories) {
    categoryByName.set(cat.name, cat);
  }

  const matchedSuggested =
    redacted.suggested_category !== "unknown"
      ? categoryByName.get(redacted.suggested_category) ?? null
      : null;

  let direction: CategoryKind;
  if (redacted.direction === "expense" || redacted.direction === "income") {
    direction = redacted.direction;
  } else if (matchedSuggested) {
    direction = matchedSuggested.kind;
  } else {
    direction = "expense";
  }

  const fallbackName =
    direction === "income" ? FALLBACK_INCOME_CATEGORY : FALLBACK_EXPENSE_CATEGORY;
  const fallbackCategory =
    categoryByName.get(fallbackName) ??
    options.categories.find((c) => c.kind === direction) ??
    options.categories[0];

  if (!fallbackCategory) {
    throw new Error("No categories available for slip normalization.");
  }

  let suggestedCategory: Category;
  let categoryFallback = false;
  if (matchedSuggested && matchedSuggested.kind === direction) {
    suggestedCategory = matchedSuggested;
  } else {
    suggestedCategory = fallbackCategory;
    categoryFallback = true;
  }

  // 8. Merchant normalization
  const merchantNormalized = normalizeMerchant(redacted.merchant_name);

  return {
    redactedExtraction: redacted,
    merchantRaw: redacted.merchant_name,
    merchantNormalized,
    occurredAt: parsedDate,
    dateValid,
    datePlausible,
    currency,
    currencyDefaulted,
    subtotalMinor,
    taxMinor,
    feeMinor,
    totalMinor,
    amountSane,
    mathValid,
    itemsValid,
    direction,
    suggestedCategoryName: suggestedCategory.name,
    suggestedCategoryId: suggestedCategory.id,
    categoryFallback,
    paymentMethodHint: redacted.payment_method_hint,
    notes: redacted.notes,
    lineItems,
  };
}
