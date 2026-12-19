export type AccountGroupType = "account" | "savings";
export type CategoryKind = "expense" | "income";
export type TransactionType = "expense" | "income" | "transfer";
export type TransactionSource = "manual" | "gemini" | "cache" | "queue";
export type ScanQueueStatus =
  | "pending"
  | "processing"
  | "ready"
  | "done"
  | "discarded"
  | "failed";
export type ExtractionOutcome =
  | "ok"
  | "schema_invalid"
  | "timeout"
  | "rate_limited"
  | "error";
export type ConfidenceLevel = "high" | "check";
export type CategorySuggestionSource =
  | "memory"
  | "fewshot"
  | "model"
  | "fallback";

export const FALLBACK_EXPENSE_CATEGORY = "Uncategorized";
export const FALLBACK_INCOME_CATEGORY = "Other income";

export interface FieldConfidenceMap {
  amount: ConfidenceLevel;
  date: ConfidenceLevel;
  merchant: ConfidenceLevel;
  category: ConfidenceLevel;
  currency: ConfidenceLevel;
}

export interface Account {
  id: string;
  name: string;
  groupType: AccountGroupType;
  openingBalanceMinor: number;
  currency: string;
  icon: string | null;
  color: string | null;
  archived: number;
  description?: string | null;
  creditLimitMinor?: number;
  includeInOverall?: number;
  isDefault?: number;
}

export interface AccountWithBalance extends Account {
  balanceMinor: number;
}

export interface Category {
  id: string;
  name: string;
  kind: CategoryKind;
  icon: string;
  color: string;
  parentId?: string | null;
}

export interface Transaction {
  id: string;
  type: TransactionType;
  accountId: string;
  toAccountId: string | null;
  categoryId: string | null;
  amountMinor: number;
  taxMinor: number;
  feeMinor: number;
  currency: string;
  occurredAt: string; // YYYY-MM-DD local date
  merchantNormalized: string | null;
  comment: string | null;
  attachmentUri: string | null;
  slipSha256: string | null;
  source: TransactionSource;
  createdAt: string;
  updatedAt: string;
}

export interface TransactionWithDetails extends Transaction {
  accountName: string;
  toAccountName: string | null;
  categoryName: string | null;
  categoryIcon: string | null;
  categoryColor: string | null;
  parentCategoryName?: string | null;
}

export interface MerchantAlias {
  merchantNormalized: string;
  categoryId: string;
  confirmations: number;
  updatedAt: string;
}

export interface ExtractionCacheRow {
  slipSha256: string;
  promptVersion: string;
  model: string;
  validatedJson: string;
  createdAt: string;
}

export interface ScanQueueRow {
  id: string;
  imageUri: string;
  slipSha256: string;
  status: ScanQueueStatus;
  validatedJson: string | null;
  attempts: number;
  lastError: string | null;
  createdAt: string;
}

export interface AiExtractionRow {
  id: string;
  slipSha256: string;
  transactionId: string | null;
  model: string;
  promptVersion: string;
  confidenceVersion: string;
  latencyMs: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  retries: number;
  outcome: ExtractionOutcome;
  mathValid: number | null;
  itemsValid: number | null;
  fieldConfidence: string | null;
  extractedRedacted: string | null;
  confirmedRedacted: string | null;
  editedFields: string | null;
  fewshotCount: number;
  createdAt: string;
}

export type IntervalPreset =
  | "today"
  | "day"
  | "week"
  | "month"
  | "year"
  | "all"
  | "range";

export interface DateInterval {
  preset: IntervalPreset;
  anchorDate: string; // YYYY-MM-DD
  customStart: string | null;
  customEnd: string | null;
}

export interface IntervalBounds {
  start: string | null; // inclusive YYYY-MM-DD
  end: string | null; // inclusive YYYY-MM-DD
  label: string;
}

export interface CategoryStatRow {
  categoryId: string;
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  kind: CategoryKind;
  totalMinor: number;
  txCount: number;
  percentage: number;
  subcategories?: CategoryStatRow[];
}

export interface DuplicateMatch {
  kind: "exact" | "fuzzy";
  transactionId: string;
  occurredAt: string;
  amountMinor: number;
  merchantNormalized: string | null;
  reason: string;
}

export type ThemeMode = "dark" | "light" | "system";

export interface AppSettings {
  currency: string;
  paydayStartDay: number; // 1..28
  modelId: string;
  promptVersion: string;
  fewShotEnabled: boolean;
  selfConsistencyEnabled: boolean;
  amountSanityLimitLkr: number;
  consentAccepted: boolean;
  consentAcceptedAt: string | null;
  hideBalances: boolean;
  themeMode: ThemeMode;
}

export type BudgetPeriod = "weekly" | "monthly" | "yearly";

export interface Budget {
  id: string;
  title: string;
  period: BudgetPeriod;
  amountMinor: number;
  currency: string;
  categoryIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface BudgetWithProgress extends Budget {
  categories: Category[];
  spentMinor: number;
  remainingMinor: number;
  percentage: number;
  periodLabel: string;
  isOverBudget: boolean;
}
