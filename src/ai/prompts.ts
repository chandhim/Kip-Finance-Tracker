import type { PromptVersion } from "./config";

export interface FewShotTextExample {
  merchantNormalized: string | null;
  categoryName: string | null;
  extractedSummary: string;
  confirmedSummary: string;
}

export interface BuildPromptParams {
  promptVersion: PromptVersion;
  categoryNames: readonly string[];
  fewShotExamples?: readonly FewShotTextExample[];
  defaultCurrency?: string;
}

const PROMPT_INSTRUCTIONS: Record<PromptVersion, string> = {
  v1: [
    "Extract structured fields from this receipt or bank slip image.",
    "Return JSON strictly matching the response schema.",
    "Use null for fields that are missing or unreadable.",
  ].join("\n"),

  v2: [
    "You are an accurate receipt and bank slip data extractor for Sri Lankan and international slips.",
    "Rules:",
    "- Return JSON strictly matching the response schema.",
    "- total_amount must be the final grand total paid or received (positive number in major units, or null if unreadable).",
    "- subtotal, tax, and fee must be non-negative numbers or null. Verify subtotal + tax + fee = total_amount when printed.",
    "- transaction_date must be YYYY-MM-DD (convert DD/MM/YYYY or DD-MM-YY carefully). Use null if unreadable.",
    "- currency must be a 3-letter ISO 4217 code ONLY if explicitly printed on the slip (e.g. LKR, Rs -> LKR, USD); otherwise null.",
    "- suggested_category MUST be chosen strictly from the allowed category list or 'unknown'.",
    "- Never invent fields; use null when uncertain.",
  ].join("\n"),

  v3: [
    "You are a precision financial slip extractor supporting English, Sinhala, and Tamil receipts and Sri Lankan bank deposit/transfer slips.",
    "Strict extraction rules:",
    "1. Amounts: Read the FINAL payable/settled amount as total_amount (ignore tendered cash and balance/change). Keep subtotal, tax (VAT/SSCL/NBT), and fee (service charge/bank commission) non-negative or null.",
    "2. Arithmetic check: Double-check that subtotal + tax + fee ≈ total_amount and that line_items sum to subtotal or total_amount.",
    "3. Date: Convert printed dates (often DD/MM/YYYY or DD-MM-YY in Sri Lanka) to ISO YYYY-MM-DD. Do not confuse print timestamp, invoice number, or expiry date with transaction_date. Use null if absent.",
    "4. Currency: Map 'Rs.', 'Rs', 'LKR', 'රු.' to 'LKR' ONLY when explicitly printed; otherwise set currency to null.",
    "5. Merchant: Extract the store, restaurant, utility provider, or payee name (transliterate Sinhala/Tamil brand names if recognisable). Omit branch numbers if obvious.",
    "6. Direction: 'expense' for purchases/bills/debits/withdrawals; 'income' for salary/refunds/deposits received; 'unknown' if ambiguous.",
    "7. Category: Choose suggested_category strictly from the allowed enum below, or 'unknown' if unclear.",
    "8. Privacy: Never copy card numbers or full bank account numbers into notes.",
  ].join("\n"),
};

export function buildExtractionPrompt(params: BuildPromptParams): string {
  const base = PROMPT_INSTRUCTIONS[params.promptVersion];
  const categoryList = params.categoryNames.join(", ");
  const sections: string[] = [
    base,
    `\nAllowed categories (plus "unknown"): ${categoryList}`,
  ];

  const examples = (params.fewShotExamples ?? []).slice(0, 3);
  if (examples.length > 0) {
    const formatted = examples
      .map(
        (ex, idx) =>
          `Example ${idx + 1}:\n  Extracted: ${ex.extractedSummary}\n  User corrected to: ${ex.confirmedSummary}`,
      )
      .join("\n");
    sections.push(
      `\nRecent user-verified corrections (redacted text only — follow these merchant-to-category preferences when relevant):\n${formatted}`,
    );
  }

  return sections.join("\n");
}
