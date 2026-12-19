import type { SlipExtraction } from "./schema";

/**
 * Section 10 Redaction rules before storing comments and telemetry JSON:
 * 1. Card numbers: 13-19 digits (with spaces/dashes) passing the Luhn check
 *    (Sri Lankan phone numbers 07X XXX XXXX and +94 patterns excluded).
 * 2. Masked cards/accounts: XXXX1234, ****1234, xxxx-xxxx-1234 -> ****1234 (last 4 only).
 * 3. Account numbers: 8+ digit sequences labelled A/C, Acc, Account.
 */

export function passesLuhn(digitsOnly: string): boolean {
  if (!/^\d{13,19}$/.test(digitsOnly)) {
    return false;
  }
  let sum = 0;
  let shouldDouble = false;
  for (let i = digitsOnly.length - 1; i >= 0; i -= 1) {
    let digit = digitsOnly.charCodeAt(i) - 48;
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) {
        digit -= 9;
      }
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

const SL_PHONE_RE = /^(?:\+?94[\s-]?0?7\d|07\d)[\s-]?\d{3}[\s-]?\d{4}$/;

export function isSriLankanPhone(raw: string): boolean {
  const trimmed = raw.trim();
  if (SL_PHONE_RE.test(trimmed)) {
    return true;
  }
  const digits = trimmed.replace(/\D/g, "");
  // 07XXXXXXXX (10 digits) or 947XXXXXXXX (11 digits)
  return /^07\d{8}$/.test(digits) || /^947\d{8}$/.test(digits);
}

// Masked patterns like XXXX1234, ****1234, xxxx-xxxx-xxxx-1234, XXXX XXXX 1234
const MASKED_CARD_RE =
  /(?:[xX*]{4}[\s-]?){1,3}(\d{4})\b/g;

// Account numbers: 8+ digits labelled A/C, Acc, Account (with optional No./Number, #/:/-)
const ACCOUNT_NUMBER_RE =
  /\b((?:a\/c|acc(?:ount)?)\s*(?:(?:no\.?|number)\s*)?(?:[#:\-]\s*)?)(\d[\d\s-]{6,}\d)\b/gi;

// Potential 13-19 digit card numbers with optional spaces or hyphens
const CARD_CANDIDATE_RE = /(?<!\d)(\+?\d(?:[\s-]?\d){12,18})(?!\d)/g;

export function redactText(input: string | null | undefined): string | null {
  if (input === null || input === undefined) {
    return null;
  }

  let output = input;

  // 1. Account numbers labelled A/C, Acc, Account (8+ digits)
  output = output.replace(
    ACCOUNT_NUMBER_RE,
    (fullMatch, label: string, numPart: string) => {
      const digits = numPart.replace(/\D/g, "");
      if (digits.length >= 8 && !isSriLankanPhone(numPart)) {
        return `${label}[REDACTED_ACC]`;
      }
      return fullMatch;
    },
  );

  // 2. Masked cards/accounts -> keep only last 4 as ****1234
  output = output.replace(MASKED_CARD_RE, (_match, last4: string) => {
    return `****${last4}`;
  });

  // 3. Full card numbers passing Luhn (13-19 digits, excluding Sri Lankan phones)
  output = output.replace(CARD_CANDIDATE_RE, (candidate) => {
    if (isSriLankanPhone(candidate)) {
      return candidate;
    }
    const digits = candidate.replace(/\D/g, "");
    if (digits.length >= 13 && digits.length <= 19 && passesLuhn(digits)) {
      return `****${digits.slice(-4)}`;
    }
    return candidate;
  });

  return output;
}

export function redactSlipExtraction(extraction: SlipExtraction): SlipExtraction {
  return {
    ...extraction,
    merchant_name: redactText(extraction.merchant_name),
    notes: redactText(extraction.notes),
    line_items: extraction.line_items.map((item) => ({
      ...item,
      description: redactText(item.description) ?? "",
    })),
  };
}
