import { isValidCalendarDate } from "./dates";
import type { TransactionSource, TransactionType } from "./types";

export interface TransactionDraftInput {
  id?: string;
  type: TransactionType;
  accountId: string;
  toAccountId: string | null;
  categoryId: string | null;
  amountMinor: number;
  taxMinor: number;
  feeMinor: number;
  currency: string;
  occurredAt: string;
  merchantNormalized: string | null;
  comment: string | null;
  attachmentUri: string | null;
  slipSha256: string | null;
  source: TransactionSource;
}

export type ValidationResult =
  | { ok: true }
  | { ok: false; error: string };

export function validateTransactionDraft(
  draft: TransactionDraftInput,
): ValidationResult {
  if (!draft.accountId) {
    return { ok: false, error: "Please choose an account." };
  }
  if (!Number.isInteger(draft.amountMinor) || draft.amountMinor <= 0) {
    return { ok: false, error: "Amount must be greater than zero." };
  }
  if (!Number.isInteger(draft.taxMinor) || draft.taxMinor < 0) {
    return { ok: false, error: "Tax cannot be negative." };
  }
  if (!Number.isInteger(draft.feeMinor) || draft.feeMinor < 0) {
    return { ok: false, error: "Fee cannot be negative." };
  }
  if (!isValidCalendarDate(draft.occurredAt)) {
    return { ok: false, error: "Date must be a valid YYYY-MM-DD local date." };
  }
  if (draft.type === "transfer") {
    if (!draft.toAccountId) {
      return { ok: false, error: "Please choose a destination account for transfer." };
    }
    if (draft.toAccountId === draft.accountId) {
      return { ok: false, error: "Transfer source and destination accounts must differ." };
    }
    if (draft.categoryId !== null) {
      return { ok: false, error: "Transfers must not have a category." };
    }
  } else {
    if (draft.toAccountId !== null) {
      return { ok: false, error: "Non-transfer entries cannot have a destination account." };
    }
    if (!draft.categoryId) {
      return { ok: false, error: "Please choose a category." };
    }
  }
  return { ok: true };
}
