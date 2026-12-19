import { z } from "zod";

export const PAYMENT_METHODS = [
  "cash",
  "card",
  "bank_transfer",
  "unknown",
] as const;

export const DIRECTIONS = ["expense", "income", "unknown"] as const;

export const SLIP_SCHEMA_FIELD_NAMES = [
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
] as const;

export const LINE_ITEM_FIELD_NAMES = [
  "description",
  "quantity",
  "amount",
] as const;

export function buildSlipSchema(categoryNames: readonly string[]) {
  const uniqueCategories = Array.from(
    new Set(categoryNames.map((c) => c.trim()).filter((c) => c.length > 0)),
  );
  if (uniqueCategories.length === 0) {
    throw new Error(
      "buildSlipSchema requires at least one category name (fallback categories must be seeded).",
    );
  }

  const categoryEnumValues: [string, ...string[]] = [
    uniqueCategories[0],
    ...uniqueCategories.slice(1),
    "unknown",
  ];

  return z.object({
    merchant_name: z.string().min(1).nullable(),
    transaction_date: z.string().nullable(),
    currency: z.string().length(3).nullable(),
    subtotal: z.number().nonnegative().nullable(),
    tax: z.number().nonnegative().nullable(),
    fee: z.number().nonnegative().nullable(),
    total_amount: z.number().positive().nullable(),
    payment_method_hint: z.enum(PAYMENT_METHODS),
    direction: z.enum(DIRECTIONS),
    suggested_category: z.enum(categoryEnumValues),
    line_items: z
      .array(
        z.object({
          description: z.string(),
          quantity: z.number().positive().nullable(),
          amount: z.number(),
        }),
      )
      .max(100),
    notes: z.string().max(300).nullable(),
  });
}

export type SlipExtraction = z.infer<ReturnType<typeof buildSlipSchema>>;
export type SlipLineItem = SlipExtraction["line_items"][number];
