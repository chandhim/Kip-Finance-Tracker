import { DIRECTIONS, PAYMENT_METHODS } from "./schema";

export interface GeminiSchemaNode {
  type: "OBJECT" | "STRING" | "NUMBER" | "ARRAY";
  nullable?: boolean;
  enum?: string[];
  properties?: Record<string, GeminiSchemaNode>;
  required?: string[];
  items?: GeminiSchemaNode;
  description?: string;
}

/**
 * Builds a Gemini-compatible `responseSchema` (subset of OpenAPI 3.0 / JSON Schema)
 * from the exact same field definitions as `buildSlipSchema` in `src/ai/schema.ts`.
 * Zod remains the runtime source of truth.
 */
export function buildGeminiResponseSchema(
  categoryNames: readonly string[],
): GeminiSchemaNode {
  const uniqueCategories = Array.from(
    new Set(categoryNames.map((c) => c.trim()).filter((c) => c.length > 0)),
  );
  if (uniqueCategories.length === 0) {
    throw new Error(
      "buildGeminiResponseSchema requires at least one category name.",
    );
  }

  return {
    type: "OBJECT",
    properties: {
      merchant_name: {
        type: "STRING",
        nullable: true,
        description: "Merchant or payee name printed on the receipt/slip, or null.",
      },
      transaction_date: {
        type: "STRING",
        nullable: true,
        description: "Transaction calendar date in YYYY-MM-DD format, or null if unreadable.",
      },
      currency: {
        type: "STRING",
        nullable: true,
        description: "3-letter ISO 4217 currency code if explicitly printed (e.g. LKR, USD), else null.",
      },
      subtotal: {
        type: "NUMBER",
        nullable: true,
        description: "Pre-tax subtotal in major currency units, or null.",
      },
      tax: {
        type: "NUMBER",
        nullable: true,
        description: "Tax/VAT/SSCL amount in major currency units (>= 0), or null.",
      },
      fee: {
        type: "NUMBER",
        nullable: true,
        description: "Service charge, delivery fee, or bank commission (>= 0), or null.",
      },
      total_amount: {
        type: "NUMBER",
        nullable: true,
        description: "Final grand total paid or received (> 0), or null if unreadable.",
      },
      payment_method_hint: {
        type: "STRING",
        enum: [...PAYMENT_METHODS],
      },
      direction: {
        type: "STRING",
        enum: [...DIRECTIONS],
      },
      suggested_category: {
        type: "STRING",
        enum: [...uniqueCategories, "unknown"],
      },
      line_items: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            description: { type: "STRING" },
            quantity: { type: "NUMBER", nullable: true },
            amount: { type: "NUMBER" },
          },
          required: ["description", "quantity", "amount"],
        },
      },
      notes: {
        type: "STRING",
        nullable: true,
        description: "Short note (<= 300 chars) without card or bank account numbers.",
      },
    },
    required: [
      "merchant_name",
      "transaction_date",
      "currency",
      "subtotal",
      "tax",
      "fee",
      "total_amount",
      "payment_method_hint",
      "direction",
      "suggested_category",
      "line_items",
      "notes",
    ],
  };
}
