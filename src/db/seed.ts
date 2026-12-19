import type { Account, Category } from "../domain/types";
import {
  FALLBACK_EXPENSE_CATEGORY,
  FALLBACK_INCOME_CATEGORY,
} from "../domain/types";

export const DEFAULT_ACCOUNTS: readonly Account[] = [
  {
    id: "acc_card",
    name: "Card",
    groupType: "account",
    openingBalanceMinor: 0,
    currency: "LKR",
    icon: "credit-card",
    color: "#A8C7FA",
    archived: 0,
  },
  {
    id: "acc_cash",
    name: "Cash",
    groupType: "account",
    openingBalanceMinor: 0,
    currency: "LKR",
    icon: "cash",
    color: "#34D399",
    archived: 0,
  },
  {
    id: "acc_dream",
    name: "For a dream",
    groupType: "savings",
    openingBalanceMinor: 0,
    currency: "LKR",
    icon: "piggy-bank",
    color: "#FBBF24",
    archived: 0,
  },
];

export const DEFAULT_CATEGORIES: readonly Category[] = [
  // Expense categories
  {
    id: "cat_groceries",
    name: "Groceries",
    kind: "expense",
    icon: "cart",
    color: "#34D399",
  },
  {
    id: "cat_dining",
    name: "Dining",
    kind: "expense",
    icon: "silverware-fork-knife",
    color: "#FB923C",
  },
  {
    id: "cat_fuel",
    name: "Fuel",
    kind: "expense",
    icon: "gas-station",
    color: "#F87171",
  },
  {
    id: "cat_transport",
    name: "Transport",
    kind: "expense",
    icon: "bus",
    color: "#60A5FA",
  },
  {
    id: "cat_utilities",
    name: "Utilities",
    kind: "expense",
    icon: "flash",
    color: "#FBBF24",
  },
  {
    id: "cat_telecom",
    name: "Telecom",
    kind: "expense",
    icon: "cellphone",
    color: "#A78BFA",
  },
  {
    id: "cat_shopping",
    name: "Shopping",
    kind: "expense",
    icon: "shopping",
    color: "#F472B6",
  },
  {
    id: "cat_health",
    name: "Health",
    kind: "expense",
    icon: "medical-bag",
    color: "#2DD4BF",
  },
  {
    id: "cat_uncategorized",
    name: FALLBACK_EXPENSE_CATEGORY,
    kind: "expense",
    icon: "tag-outline",
    color: "#94A3B8",
  },
  // Income categories
  {
    id: "cat_salary",
    name: "Salary",
    kind: "income",
    icon: "briefcase",
    color: "#34D399",
  },
  {
    id: "cat_freelance",
    name: "Freelance",
    kind: "income",
    icon: "laptop",
    color: "#38BDF8",
  },
  {
    id: "cat_refund",
    name: "Refund",
    kind: "income",
    icon: "cash-refund",
    color: "#A78BFA",
  },
  {
    id: "cat_other_income",
    name: FALLBACK_INCOME_CATEGORY,
    kind: "income",
    icon: "dots-horizontal-circle-outline",
    color: "#94A3B8",
  },
];

export const PROTECTED_CATEGORY_NAMES = new Set<string>([
  FALLBACK_EXPENSE_CATEGORY,
  FALLBACK_INCOME_CATEGORY,
]);
