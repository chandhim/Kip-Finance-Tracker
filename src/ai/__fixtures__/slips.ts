/**
 * Fixed Gemini JSON fixtures for M5a offline contract testing:
 * - valid
 * - schema-invalid
 * - math-wrong
 * - null-total
 * - bad-date
 */

export const FIXTURE_VALID_GROCERY = {
  merchant_name: "KEELLS SUPER - NUGEGODA 042",
  transaction_date: "2026-12-10",
  currency: "LKR",
  subtotal: 4250.0,
  tax: 350.0,
  fee: 0,
  total_amount: 4600.0,
  payment_method_hint: "card",
  direction: "expense",
  suggested_category: "Groceries",
  line_items: [
    { description: "Red Rice 5kg", quantity: 1, amount: 1450.0 },
    { description: "Fresh Milk 1L", quantity: 2, amount: 1100.0 },
    { description: "Vegetables Assorted", quantity: 1, amount: 1700.0 },
  ],
  notes: "Paid via Visa XXXX-XXXX-XXXX-4242, Loyalty 077 123 4567",
};

export const FIXTURE_SCHEMA_INVALID = {
  merchant_name: "Cargills Food City",
  transaction_date: "2026-12-10",
  currency: "RUPEES", // invalid length !== 3
  subtotal: -50, // invalid negative
  tax: 0,
  fee: 0,
  total_amount: 0, // invalid must be > 0
  payment_method_hint: "crypto", // invalid enum
  direction: "expense",
  suggested_category: "InventedCategory", // invalid not in enum
  line_items: [],
  notes: null,
};

export const FIXTURE_MATH_WRONG = {
  merchant_name: "The Fab Bakery - Borella",
  transaction_date: "2026-12-12",
  currency: "LKR",
  subtotal: 2000.0,
  tax: 200.0,
  fee: 100.0,
  total_amount: 3150.0, // subtotal + tax + fee = 2300 != 3150
  payment_method_hint: "cash",
  direction: "expense",
  suggested_category: "Dining",
  line_items: [
    { description: "Chicken Roll", quantity: 2, amount: 800.0 },
    { description: "Iced Coffee", quantity: 2, amount: 1200.0 },
  ],
  notes: null,
};

export const FIXTURE_NULL_TOTAL = {
  merchant_name: "Lanka IOC Fuel Station",
  transaction_date: "14/12/2026",
  currency: null,
  subtotal: null,
  tax: null,
  fee: null,
  total_amount: null,
  payment_method_hint: "cash",
  direction: "expense",
  suggested_category: "Fuel",
  line_items: [],
  notes: "Torn bottom of thermal receipt",
};

export const FIXTURE_BAD_DATE = {
  merchant_name: "Dialog Axiata PLC",
  transaction_date: "2026-02-30", // impossible calendar date
  currency: "LKR",
  subtotal: 1500.0,
  tax: 0,
  fee: 0,
  total_amount: 1500.0,
  payment_method_hint: "bank_transfer",
  direction: "expense",
  suggested_category: "Telecom",
  line_items: [],
  notes: "Account No: 123456789012 reload",
};

export const FIXTURE_DIRECTION_CATEGORY_MISMATCH = {
  merchant_name: "ACME SOFTWARE LANKA",
  transaction_date: "2026-12-01",
  currency: "LKR",
  subtotal: null,
  tax: 0,
  fee: 0,
  total_amount: 150000.0,
  payment_method_hint: "bank_transfer",
  direction: "income",
  suggested_category: "Groceries", // expense category on income slip!
  line_items: [],
  notes: "Monthly credit",
};
