import NetInfo from "@react-native-community/netinfo";
import { create } from "zustand";
import { createAiConfig, type PromptVersion } from "../ai/config";
import { normalizeMerchant } from "../ai/merchant";
import {
  buildPreFillFromValidatedExtraction,
  buildRedactedSnapshot,
  diffEditedFields,
  processScanQueue,
  runSlipExtractionPipeline,
  type PipelinePreFill,
} from "../ai/pipeline";
import {
  cleanupOrphanedSlipImages,
  deleteSlipFiles,
  preprocessSlipImage,
  readSlipBase64,
} from "../ai/preprocess";
import { redactText } from "../ai/redaction";
import { buildSlipSchema } from "../ai/schema";
import { getRepository } from "../db/client";
import type { AiQualitySummary, ConfirmExtractionLink } from "../db/repository";
import { computeIntervalRange, stepIntervalAnchor, todayLocalDate } from "../domain/dates";
import {
  FALLBACK_EXPENSE_CATEGORY,
  FALLBACK_INCOME_CATEGORY,
  type AccountGroupType,
  type AccountWithBalance,
  type AppSettings,
  type BudgetPeriod,
  type BudgetWithProgress,
  type Category,
  type CategoryKind,
  type CategoryStatRow,
  type DateInterval,
  type DuplicateMatch,
  type FieldConfidenceMap,
  type IntervalPreset,
  type ScanQueueRow,
  type Transaction,
  type TransactionSource,
  type TransactionType,
  type TransactionWithDetails,
} from "../domain/types";
import { clearGeminiApiKey, getApiKeySource, getGeminiApiKey, maskApiKey, setGeminiApiKey } from "./secureKey";
import { DEFAULT_SETTINGS, loadAppSettings, saveAppSettings } from "./settingsStorage";

export interface EntrySheetDraft {
  id?: string;
  type: TransactionType;
  accountId: string;
  toAccountId: string | null;
  categoryId: string | null;
  amountExpression: string;
  taxMinor: number;
  feeMinor: number;
  currency: string;
  occurredAt: string;
  merchantRaw: string;
  comment: string;
  attachmentUri: string | null;
  slipSha256: string | null;
  source: TransactionSource;
  fieldConfidence: FieldConfidenceMap | null;
  duplicate: DuplicateMatch | null;
  prefill: PipelinePreFill | null;
  queueItemId: string | null;
}

export interface ToastNotice {
  id: number;
  message: string;
  tone: "info" | "success" | "warning" | "error";
}

interface LedgerState {
  initialized: boolean;
  loadingScan: boolean;
  isOnline: boolean;
  hasApiKey: boolean;
  apiKeySource: "device" | "dev_env" | "none";
  maskedApiKey: string | null;
  settings: AppSettings;

  accounts: AccountWithBalance[];
  categories: Category[];
  transactions: TransactionWithDetails[];
  netBalanceMinor: number;
  periodIncomeMinor: number;
  periodExpenseMinor: number;
  expenseStats: CategoryStatRow[];
  incomeStats: CategoryStatRow[];
  cashFlowSeries: Array<{
    bucket: string;
    incomeMinor: number;
    expenseMinor: number;
  }>;
  topExpenseMerchants: Array<{
    merchantNormalized: string;
    totalMinor: number;
    txCount: number;
  }>;
  readyQueueItems: ScanQueueRow[];
  pendingQueueCount: number;
  aiQuality: AiQualitySummary | null;
  budgets: BudgetWithProgress[];

  interval: DateInterval;

  entrySheetOpen: boolean;
  entryDraft: EntrySheetDraft | null;

  consentModalOpen: boolean;
  pendingScanOrigin: "camera" | "gallery" | null;

  undoDeletedTx: Transaction | null;
  toast: ToastNotice | null;

  initialize: () => Promise<void>;
  refreshData: () => void;
  setIntervalPreset: (preset: IntervalPreset) => void;
  setIntervalDay: (isoDate: string) => void;
  setCustomRange: (start: string, end: string) => void;
  stepInterval: (direction: -1 | 1) => void;

  openNewEntry: (opts?: {
    type?: TransactionType;
    categoryId?: string;
    accountId?: string;
  }) => void;
  openEditEntry: (tx: TransactionWithDetails) => void;
  openQueueItemForReview: (item: ScanQueueRow) => void;
  closeEntrySheet: () => void;
  saveEntryDraft: (draft: EntrySheetDraft, evaluatedAmountMinor: number) => void;

  deleteTransactionWithUndo: (id: string) => void;
  undoDeleteTransaction: () => void;
  dismissUndo: () => void;

  createAccount: (input: {
    name: string;
    groupType: AccountGroupType;
    openingBalanceMinor: number;
    currency?: string;
    icon?: string;
    color?: string;
    description?: string | null;
    creditLimitMinor?: number;
    includeInOverall?: number;
  }) => void;
  updateAccount: (
    id: string,
    patch: {
      name?: string;
      groupType?: AccountGroupType;
      openingBalanceMinor?: number;
      currency?: string;
      icon?: string;
      color?: string;
      archived?: number;
      description?: string | null;
      creditLimitMinor?: number;
      includeInOverall?: number;
      isDefault?: number;
    },
  ) => void;
  deleteAccount: (id: string) => boolean;
  createCategory: (input: {
    name: string;
    kind: CategoryKind;
    icon: string;
    color: string;
    parentId?: string | null;
  }) => void;
  updateCategory: (
    id: string,
    patch: Partial<Pick<Category, "name" | "icon" | "color" | "parentId">>,
  ) => void;
  deleteCategory: (id: string) => void;

  createBudget: (input: {
    title: string;
    period: BudgetPeriod;
    amountMinor: number;
    currency: string;
    categoryIds: readonly string[];
  }) => void;
  updateBudget: (
    id: string,
    input: {
      title: string;
      period: BudgetPeriod;
      amountMinor: number;
      currency: string;
      categoryIds: readonly string[];
    },
  ) => void;
  deleteBudget: (id: string) => void;

  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  saveApiKey: (key: string) => Promise<void>;
  removeApiKey: () => Promise<void>;

  requestScanWithConsent: (origin: "camera" | "gallery") => boolean;
  acceptConsent: () => Promise<"camera" | "gallery" | null>;
  cancelConsent: () => void;

  handlePickedSlipImage: (localUri: string) => Promise<void>;
  discardQueueItem: (item: ScanQueueRow) => void;
  processOfflineQueue: () => Promise<void>;

  cleanupOldAttachments: (olderThanMonths: number) => number;
  resetAllData: () => Promise<void>;
  showToast: (message: string, tone?: ToastNotice["tone"]) => void;
  clearToast: () => void;
}

function getDefaultAccountId(accounts: readonly AccountWithBalance[]): string {
  return accounts[0]?.id ?? "acc_card";
}

function getFallbackCategoryId(
  categories: readonly Category[],
  kind: CategoryKind,
): string | null {
  const targetName =
    kind === "income" ? FALLBACK_INCOME_CATEGORY : FALLBACK_EXPENSE_CATEGORY;
  return (
    categories.find((c) => c.name === targetName)?.id ??
    categories.find((c) => c.kind === kind)?.id ??
    null
  );
}

export const useLedgerStore = create<LedgerState>((set, get) => ({
  initialized: false,
  loadingScan: false,
  isOnline: true,
  hasApiKey: false,
  apiKeySource: "none",
  maskedApiKey: null,
  settings: { ...DEFAULT_SETTINGS },

  accounts: [],
  categories: [],
  transactions: [],
  netBalanceMinor: 0,
  periodIncomeMinor: 0,
  periodExpenseMinor: 0,
  expenseStats: [],
  incomeStats: [],
  cashFlowSeries: [],
  topExpenseMerchants: [],
  readyQueueItems: [],
  pendingQueueCount: 0,
  aiQuality: null,
  budgets: [],

  interval: {
    preset: "month",
    anchorDate: todayLocalDate(),
    customStart: null,
    customEnd: null,
  },

  entrySheetOpen: false,
  entryDraft: null,
  consentModalOpen: false,
  pendingScanOrigin: null,
  undoDeletedTx: null,
  toast: null,

  showToast: (message, tone = "info") => {
    set({ toast: { id: Date.now(), message, tone } });
  },

  clearToast: () => set({ toast: null }),

  initialize: async () => {
    if (get().initialized) {
      return;
    }
    const repo = getRepository();
    const [settings, apiKey, apiKeySource, netState] = await Promise.all([
      loadAppSettings(),
      getGeminiApiKey(),
      getApiKeySource(),
      NetInfo.fetch(),
    ]);

    const isOnline = Boolean(netState.isConnected && netState.isInternetReachable !== false);

    set({
      settings,
      hasApiKey: Boolean(apiKey),
      apiKeySource,
      maskedApiKey: maskApiKey(apiKey),
      isOnline,
      initialized: true,
    });

    get().refreshData();

    // Section 10: clean up orphaned/cancelled slip images older than 7 days
    try {
      cleanupOrphanedSlipImages(repo.getReferencedAttachmentUris(), 7);
    } catch {
      // Non-fatal
    }

    // Listen for connectivity changes and process offline queue when back online (FR-7)
    NetInfo.addEventListener((state) => {
      const onlineNow = Boolean(state.isConnected && state.isInternetReachable !== false);
      const wasOnline = get().isOnline;
      set({ isOnline: onlineNow });
      if (onlineNow && !wasOnline) {
        void get().processOfflineQueue();
      }
    });

    if (isOnline && apiKey) {
      void get().processOfflineQueue();
    }
  },

  refreshData: () => {
    const repo = getRepository();
    const { interval, settings } = get();
    const bounds = computeIntervalRange(
      interval.preset,
      interval.anchorDate,
      settings.paydayStartDay,
      interval.customStart,
      interval.customEnd,
    );

    const accounts = repo.getAccountsWithBalances(false);
    const categories = repo.listCategories();
    const transactions = repo.listTransactions({
      start: bounds.start,
      end: bounds.end,
    });
    const netBalanceMinor = accounts
      .filter((a) => (a.includeInOverall ?? 1) === 1)
      .reduce((sum, a) => sum + a.balanceMinor, 0);
    const periodTotals = repo.getPeriodTotals({
      start: bounds.start,
      end: bounds.end,
    });
    const expenseStats = repo.getCategoryStats("expense", {
      start: bounds.start,
      end: bounds.end,
    });
    const incomeStats = repo.getCategoryStats("income", {
      start: bounds.start,
      end: bounds.end,
    });
    const cashFlowSeries = repo.getCashFlowSeries({
      start: bounds.start,
      end: bounds.end,
    });
    const topExpenseMerchants = repo.getTopMerchants("expense", {
      start: bounds.start,
      end: bounds.end,
    });
    const readyQueueItems = repo.listScanQueue(["ready"]);
    const pendingQueueCount = repo.listScanQueue(["pending", "processing"]).length;
    const aiQuality = repo.getAiQualitySummary();
    const budgets = repo.listBudgetsWithProgress(
      interval.anchorDate,
      settings.paydayStartDay,
    );

    set({
      accounts,
      categories,
      transactions,
      netBalanceMinor,
      periodIncomeMinor: periodTotals.incomeMinor,
      periodExpenseMinor: periodTotals.expenseMinor,
      expenseStats,
      incomeStats,
      cashFlowSeries,
      topExpenseMerchants,
      readyQueueItems,
      pendingQueueCount,
      aiQuality,
      budgets,
    });
  },

  setIntervalPreset: (preset) => {
    set((s) => ({
      interval: {
        ...s.interval,
        preset,
        anchorDate: preset === "today" ? todayLocalDate() : s.interval.anchorDate,
      },
    }));
    get().refreshData();
  },

  setIntervalDay: (isoDate) => {
    set((s) => ({
      interval: {
        ...s.interval,
        preset: "day",
        anchorDate: isoDate,
      },
    }));
    get().refreshData();
  },

  setCustomRange: (start, end) => {
    set((s) => ({
      interval: {
        ...s.interval,
        preset: "range",
        customStart: start,
        customEnd: end,
      },
    }));
    get().refreshData();
  },

  stepInterval: (direction) => {
    set((s) => ({
      interval: {
        ...s.interval,
        preset: s.interval.preset === "today" ? "day" : s.interval.preset,
        anchorDate: stepIntervalAnchor(s.interval.preset, s.interval.anchorDate, direction),
      },
    }));
    get().refreshData();
  },

  openNewEntry: (opts) => {
    const { accounts, categories, settings } = get();
    const type: TransactionType = opts?.type ?? "expense";
    const accountId = opts?.accountId ?? getDefaultAccountId(accounts);
    const toAccountId =
      type === "transfer"
        ? accounts.find((a) => a.id !== accountId)?.id ?? null
        : null;
    const categoryId =
      type === "transfer"
        ? null
        : opts?.categoryId ?? getFallbackCategoryId(categories, type);

    set({
      entrySheetOpen: true,
      entryDraft: {
        type,
        accountId,
        toAccountId,
        categoryId,
        amountExpression: "",
        taxMinor: 0,
        feeMinor: 0,
        currency: settings.currency,
        occurredAt: todayLocalDate(),
        merchantRaw: "",
        comment: "",
        attachmentUri: null,
        slipSha256: null,
        source: "manual",
        fieldConfidence: null,
        duplicate: null,
        prefill: null,
        queueItemId: null,
      },
    });
  },

  openEditEntry: (tx) => {
    set({
      entrySheetOpen: true,
      entryDraft: {
        id: tx.id,
        type: tx.type,
        accountId: tx.accountId,
        toAccountId: tx.toAccountId,
        categoryId: tx.categoryId,
        amountExpression: (tx.amountMinor / 100).toFixed(2).replace(/\.00$/, ""),
        taxMinor: tx.taxMinor,
        feeMinor: tx.feeMinor,
        currency: tx.currency,
        occurredAt: tx.occurredAt,
        merchantRaw: tx.merchantNormalized ?? "",
        comment: tx.comment ?? "",
        attachmentUri: tx.attachmentUri,
        slipSha256: tx.slipSha256,
        source: tx.source,
        fieldConfidence: null,
        duplicate: null,
        prefill: null,
        queueItemId: null,
      },
    });
  },

  openQueueItemForReview: (item) => {
    const repo = getRepository();
    const { accounts, categories, settings } = get();
    const categoryNames = categories.map((c) => c.name);
    const schema = buildSlipSchema(categoryNames);

    if (!item.validatedJson) {
      get().openNewEntry();
      set((s) =>
        s.entryDraft
          ? {
              entryDraft: {
                ...s.entryDraft,
                attachmentUri: item.imageUri,
                slipSha256: item.slipSha256,
                source: "queue",
                queueItemId: item.id,
              },
            }
          : {},
      );
      return;
    }

    try {
      const parsed = schema.safeParse(JSON.parse(item.validatedJson));
      if (!parsed.success) {
        throw new Error("Queued extraction no longer matches current categories.");
      }

      const cfg = createAiConfig({
        modelId: settings.modelId,
        promptVersion: settings.promptVersion as PromptVersion,
        defaultCurrency: settings.currency,
        amountSanityLimitLkr: settings.amountSanityLimitLkr,
        fewShotEnabled: settings.fewShotEnabled,
        selfConsistencyEnabled: settings.selfConsistencyEnabled,
      });

      const fewShotExamples = settings.fewShotEnabled
        ? repo.getFewShotExamples(cfg.maxFewShotExamples)
        : [];

      const prefill = buildPreFillFromValidatedExtraction({
        repository: repo,
        validatedExtraction: parsed.data,
        categories,
        slipSha256: item.slipSha256,
        imageUri: item.imageUri,
        source: "queue",
        cacheHit: true,
        config: cfg,
        latencyMs: 0,
        inputTokens: 0,
        outputTokens: 0,
        retries: 0,
        fewshotCount: 0,
        fewShotExamples,
      });

      set({
        entrySheetOpen: true,
        entryDraft: {
          type: prefill.normalized.direction,
          accountId: getDefaultAccountId(accounts),
          toAccountId: null,
          categoryId: prefill.resolvedCategoryId,
          amountExpression:
            prefill.normalized.totalMinor !== null
              ? (prefill.normalized.totalMinor / 100).toFixed(2).replace(/\.00$/, "")
              : "",
          taxMinor: prefill.normalized.taxMinor,
          feeMinor: prefill.normalized.feeMinor,
          currency: prefill.normalized.currency,
          occurredAt: prefill.occurredAt,
          merchantRaw: prefill.normalized.merchantRaw ?? "",
          comment: prefill.normalized.notes ?? "",
          attachmentUri: item.imageUri,
          slipSha256: item.slipSha256,
          source: "queue",
          fieldConfidence: prefill.fieldConfidence,
          duplicate: prefill.duplicate,
          prefill,
          queueItemId: item.id,
        },
      });
    } catch {
      get().showToast("Queued scan could not be loaded; opened manual entry.", "warning");
      get().openNewEntry();
    }
  },

  closeEntrySheet: () => set({ entrySheetOpen: false, entryDraft: null }),

  saveEntryDraft: (draft, evaluatedAmountMinor) => {
    const repo = getRepository();
    const { categories } = get();
    const merchantNormalized = normalizeMerchant(draft.merchantRaw);
    const redactedComment = redactText(draft.comment.trim() || null);
    const selectedCategory = draft.categoryId
      ? categories.find((c) => c.id === draft.categoryId) ?? null
      : null;

    let extractionLink: ConfirmExtractionLink | null = null;
    if (draft.prefill) {
      const pf = draft.prefill;
      const confirmedCategoryName = selectedCategory?.name ?? pf.resolvedCategoryName;
      const editedFields = diffEditedFields(
        {
          amountMinor: pf.normalized.totalMinor,
          occurredAt: pf.occurredAt,
          merchantNormalized: pf.normalized.merchantNormalized,
          categoryName: pf.resolvedCategoryName,
          currency: pf.normalized.currency,
          direction: pf.normalized.direction,
        },
        {
          amountMinor: evaluatedAmountMinor,
          occurredAt: draft.occurredAt,
          merchantNormalized,
          categoryName: confirmedCategoryName,
          currency: draft.currency,
          direction: draft.type,
        },
      );

      const confirmedSnap = buildRedactedSnapshot({
        direction: draft.type,
        amountMinor: evaluatedAmountMinor,
        taxMinor: draft.taxMinor,
        feeMinor: draft.feeMinor,
        currency: draft.currency,
        occurredAt: draft.occurredAt,
        merchantNormalized,
        categoryName: confirmedCategoryName,
      });

      extractionLink = {
        extractionId: pf.extractionId,
        slipSha256: pf.slipSha256,
        model: pf.model,
        promptVersion: pf.promptVersion,
        confidenceVersion: pf.confidenceVersion,
        latencyMs: pf.latencyMs,
        inputTokens: pf.inputTokens,
        outputTokens: pf.outputTokens,
        retries: pf.retries,
        outcome: "ok",
        mathValid: pf.normalized.mathValid,
        itemsValid: pf.normalized.itemsValid,
        fieldConfidence: pf.fieldConfidence,
        extractedRedactedJson: pf.extractedRedactedJson,
        confirmedRedactedJson: JSON.stringify(confirmedSnap),
        editedFields,
        fewshotCount: pf.fewshotCount,
      };
    }

    repo.confirmTransaction({
      draft: {
        id: draft.id,
        type: draft.type,
        accountId: draft.accountId,
        toAccountId: draft.type === "transfer" ? draft.toAccountId : null,
        categoryId: draft.type === "transfer" ? null : draft.categoryId,
        amountMinor: evaluatedAmountMinor,
        taxMinor: draft.taxMinor,
        feeMinor: draft.feeMinor,
        currency: draft.currency,
        occurredAt: draft.occurredAt,
        merchantNormalized,
        comment: redactedComment,
        attachmentUri: draft.attachmentUri,
        slipSha256: draft.slipSha256,
        source: draft.source,
      },
      extraction: extractionLink,
      queueItemId: draft.queueItemId,
    });

    set({ entrySheetOpen: false, entryDraft: null });
    get().refreshData();
    get().showToast(draft.id ? "Transaction updated" : "Transaction saved", "success");
  },

  deleteTransactionWithUndo: (id) => {
    const repo = getRepository();
    const deleted = repo.deleteTransaction(id);
    if (!deleted) {
      return;
    }
    set({ undoDeletedTx: deleted });
    get().refreshData();
  },

  undoDeleteTransaction: () => {
    const tx = get().undoDeletedTx;
    if (!tx) {
      return;
    }
    getRepository().restoreTransaction(tx);
    set({ undoDeletedTx: null });
    get().refreshData();
    get().showToast("Transaction restored", "info");
  },

  dismissUndo: () => set({ undoDeletedTx: null }),

  createAccount: (input) => {
    getRepository().createAccount({
      ...input,
      currency: input.currency ?? get().settings.currency,
    });
    get().refreshData();
    get().showToast(`Account "${input.name}" created`, "success");
  },

  updateAccount: (id, patch) => {
    getRepository().updateAccount(id, patch);
    get().refreshData();
    get().showToast(
      patch.archived === 1 ? "Account moved to archive" : "Account updated",
      "success",
    );
  },

  deleteAccount: (id) => {
    try {
      getRepository().deleteAccount(id);
      get().refreshData();
      get().showToast("Account deleted", "info");
      return true;
    } catch (err) {
      get().showToast(
        err instanceof Error ? err.message : "Could not delete account",
        "warning",
      );
      return false;
    }
  },

  createCategory: (input) => {
    getRepository().createCategory(input);
    get().refreshData();
    get().showToast(
      input.parentId
        ? `Subcategory "${input.name}" added`
        : `Category "${input.name}" added`,
      "success",
    );
  },

  updateCategory: (id, patch) => {
    try {
      getRepository().updateCategory(id, patch);
      get().refreshData();
      get().showToast("Category updated", "success");
    } catch (err) {
      get().showToast(
        err instanceof Error ? err.message : "Cannot update category",
        "error",
      );
    }
  },

  deleteCategory: (id) => {
    try {
      getRepository().deleteCategory(id);
      get().refreshData();
      get().showToast("Category deleted", "info");
    } catch (err) {
      get().showToast(
        err instanceof Error ? err.message : "Cannot delete category",
        "error",
      );
    }
  },

  createBudget: (input) => {
    getRepository().createBudget(input);
    get().refreshData();
    get().showToast(`Budget "${input.title.trim()}" created`, "success");
  },

  updateBudget: (id, input) => {
    getRepository().updateBudget(id, input);
    get().refreshData();
    get().showToast(`Budget "${input.title.trim()}" updated`, "success");
  },

  deleteBudget: (id) => {
    getRepository().deleteBudget(id);
    get().refreshData();
    get().showToast("Budget deleted", "info");
  },

  updateSettings: async (patch) => {
    const next: AppSettings = { ...get().settings, ...patch };
    set({ settings: next });
    await saveAppSettings(next);
    get().refreshData();
  },

  saveApiKey: async (key) => {
    await setGeminiApiKey(key);
    const activeKey = await getGeminiApiKey();
    const apiKeySource = await getApiKeySource();
    set({
      hasApiKey: Boolean(activeKey),
      apiKeySource,
      maskedApiKey: maskApiKey(activeKey),
    });
    get().showToast("Gemini API key saved securely on device", "success");
    if (get().isOnline && activeKey) {
      void get().processOfflineQueue();
    }
  },

  removeApiKey: async () => {
    await clearGeminiApiKey();
    const activeKey = await getGeminiApiKey();
    const apiKeySource = await getApiKeySource();
    set({
      hasApiKey: Boolean(activeKey),
      apiKeySource,
      maskedApiKey: maskApiKey(activeKey),
    });
    get().showToast("Saved device API key removed", "info");
  },

  requestScanWithConsent: (origin) => {
    if (get().settings.consentAccepted) {
      return true;
    }
    set({ consentModalOpen: true, pendingScanOrigin: origin });
    return false;
  },

  acceptConsent: async () => {
    const origin = get().pendingScanOrigin;
    await get().updateSettings({
      consentAccepted: true,
      consentAcceptedAt: new Date().toISOString(),
    });
    set({ consentModalOpen: false, pendingScanOrigin: null });
    return origin;
  },

  cancelConsent: () => set({ consentModalOpen: false, pendingScanOrigin: null }),

  handlePickedSlipImage: async (localUri) => {
    set({ loadingScan: true });
    try {
      const repo = getRepository();
      const { settings, accounts, categories, isOnline } = get();
      const preprocessed = await preprocessSlipImage(localUri, {
        maxWidth: 1280,
        quality: 0.75,
      });

      const apiKey = await getGeminiApiKey();

      // FR-4 step 4: Offline or no API key -> enqueue in scan_queue and open manual entry with image attached
      if (!isOnline || !apiKey) {
        const queued = repo.enqueueScan({
          imageUri: preprocessed.uri,
          slipSha256: preprocessed.sha256,
        });
        const dup = repo.findDuplicate({
          type: "expense",
          amountMinor: null,
          occurredAt: null,
          merchantNormalized: null,
          slipSha256: preprocessed.sha256,
        });
        get().refreshData();
        set({
          loadingScan: false,
          entrySheetOpen: true,
          entryDraft: {
            type: "expense",
            accountId: getDefaultAccountId(accounts),
            toAccountId: null,
            categoryId: getFallbackCategoryId(categories, "expense"),
            amountExpression: "",
            taxMinor: 0,
            feeMinor: 0,
            currency: settings.currency,
            occurredAt: todayLocalDate(),
            merchantRaw: "",
            comment: "",
            attachmentUri: preprocessed.uri,
            slipSha256: preprocessed.sha256,
            source: "manual",
            fieldConfidence: null,
            duplicate: dup,
            prefill: null,
            queueItemId: queued.id,
          },
        });
        get().showToast(
          !apiKey
            ? "No Gemini API key set. Queued for later & opened manual entry."
            : "Offline. Slip queued for extraction & opened manual entry.",
          "warning",
        );
        return;
      }

      const result = await runSlipExtractionPipeline({
        repository: repo,
        image: { base64: preprocessed.base64, mimeType: preprocessed.mimeType },
        imageUri: preprocessed.uri,
        slipSha256: preprocessed.sha256,
        apiKey,
        config: {
          modelId: settings.modelId,
          promptVersion: settings.promptVersion as PromptVersion,
          defaultCurrency: settings.currency,
          amountSanityLimitLkr: settings.amountSanityLimitLkr,
          fewShotEnabled: settings.fewShotEnabled,
          selfConsistencyEnabled: settings.selfConsistencyEnabled,
        },
      });

      get().refreshData();

      if (!result.ok) {
        // FR-4 failure behavior: open manual entry with image attached + toast
        set({
          loadingScan: false,
          entrySheetOpen: true,
          entryDraft: {
            type: "expense",
            accountId: getDefaultAccountId(accounts),
            toAccountId: null,
            categoryId: getFallbackCategoryId(categories, "expense"),
            amountExpression: "",
            taxMinor: 0,
            feeMinor: 0,
            currency: settings.currency,
            occurredAt: todayLocalDate(),
            merchantRaw: "",
            comment: "",
            attachmentUri: preprocessed.uri,
            slipSha256: preprocessed.sha256,
            source: "manual",
            fieldConfidence: null,
            duplicate: null,
            prefill: null,
            queueItemId: null,
          },
        });
        get().showToast(`${result.message} Switched to manual entry.`, "warning");
        return;
      }

      const pf = result.prefill;
      set({
        loadingScan: false,
        entrySheetOpen: true,
        entryDraft: {
          type: pf.normalized.direction,
          accountId: getDefaultAccountId(accounts),
          toAccountId: null,
          categoryId: pf.resolvedCategoryId,
          amountExpression:
            pf.normalized.totalMinor !== null
              ? (pf.normalized.totalMinor / 100).toFixed(2).replace(/\.00$/, "")
              : "",
          taxMinor: pf.normalized.taxMinor,
          feeMinor: pf.normalized.feeMinor,
          currency: pf.normalized.currency,
          occurredAt: pf.occurredAt,
          merchantRaw: pf.normalized.merchantRaw ?? "",
          comment: pf.normalized.notes ?? "",
          attachmentUri: pf.imageUri,
          slipSha256: pf.slipSha256,
          source: pf.source,
          fieldConfidence: pf.fieldConfidence,
          duplicate: pf.duplicate,
          prefill: pf,
          queueItemId: null,
        },
      });

      get().showToast(
        pf.cacheHit
          ? "Loaded slip from local extraction cache"
          : `Extracted via ${pf.model} (${pf.latencyMs ?? 0}ms)`,
        "success",
      );
    } catch (err) {
      set({ loadingScan: false });
      get().showToast(
        err instanceof Error ? err.message : "Failed to process slip image",
        "error",
      );
    }
  },

  discardQueueItem: (item) => {
    const repo = getRepository();
    repo.updateScanQueueItem(item.id, { status: "discarded" });
    const referenced = repo.getReferencedAttachmentUris();
    if (!referenced.has(item.imageUri)) {
      deleteSlipFiles([item.imageUri]);
    }
    get().refreshData();
    get().showToast("Queued scan discarded", "info");
  },

  processOfflineQueue: async () => {
    const apiKey = await getGeminiApiKey();
    if (!apiKey || !get().isOnline) {
      return;
    }
    const { settings } = get();
    const summary = await processScanQueue({
      repository: getRepository(),
      apiKey,
      config: {
        modelId: settings.modelId,
        promptVersion: settings.promptVersion as PromptVersion,
        defaultCurrency: settings.currency,
        amountSanityLimitLkr: settings.amountSanityLimitLkr,
        fewShotEnabled: settings.fewShotEnabled,
        selfConsistencyEnabled: settings.selfConsistencyEnabled,
      },
      readBase64Fn: readSlipBase64,
    });
    if (summary.processed > 0) {
      get().refreshData();
      if (summary.ready > 0) {
        get().showToast(`${summary.ready} queued slip(s) ready to review`, "success");
      }
    }
  },

  cleanupOldAttachments: (olderThanMonths) => {
    const repo = getRepository();
    const d = new Date();
    d.setMonth(d.getMonth() - olderThanMonths);
    const cutoff = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const removedUris = repo.clearAttachmentsOlderThan(cutoff);
    const stillReferenced = repo.getReferencedAttachmentUris();
    const toDelete = removedUris.filter((u) => !stillReferenced.has(u));
    const count = deleteSlipFiles(toDelete);
    get().refreshData();
    get().showToast(`Removed ${count} old slip image(s)`, "info");
    return count;
  },

  resetAllData: async () => {
    const repo = getRepository();
    const oldUris = repo.resetAllData();
    deleteSlipFiles(oldUris);
    cleanupOrphanedSlipImages(new Set(), 0);
    get().refreshData();
    get().showToast("All ledger data, caches, and slip images reset", "info");
  },
}));
