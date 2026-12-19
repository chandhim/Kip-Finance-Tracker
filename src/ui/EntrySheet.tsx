import { MaterialCommunityIcons } from "@expo/vector-icons";
import BottomSheet, { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Image, Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { addDays, formatDisplayDate } from "../domain/dates";
import { evaluateExpression } from "../domain/expressionParser";
import { parseMajorInput, toMinorUnits } from "../domain/money";
import {
  FALLBACK_EXPENSE_CATEGORY,
  FALLBACK_INCOME_CATEGORY,
  type Category,
  type TransactionType,
} from "../domain/types";
import { useLedgerStore, type EntrySheetDraft } from "../store/useLedgerStore";
import { AccountPickerSheet } from "./AccountPickerSheet";
import { COLORS } from "./theme";
import { useSlipScanner } from "./useSlipScanner";

const KEYPAD_ROWS: readonly (readonly string[])[] = [
  ["7", "8", "9", "÷"],
  ["4", "5", "6", "×"],
  ["1", "2", "3", "−"],
  [".", "0", "⌫", "+"],
];

export function EntrySheet() {
  const open = useLedgerStore((s) => s.entrySheetOpen);
  const initialDraft = useLedgerStore((s) => s.entryDraft);
  const accounts = useLedgerStore((s) => s.accounts);
  const categories = useLedgerStore((s) => s.categories);
  const hideBalances = useLedgerStore((s) => s.settings.hideBalances);
  const closeEntrySheet = useLedgerStore((s) => s.closeEntrySheet);
  const saveEntryDraft = useLedgerStore((s) => s.saveEntryDraft);
  const showToast = useLedgerStore((s) => s.showToast);

  const { promptScanSource } = useSlipScanner();
  const sheetRef = useRef<BottomSheet>(null);
  const snapPoints = useMemo(() => ["92%"], []);

  const [draft, setDraft] = useState<EntrySheetDraft | null>(null);
  const [accountPickerMode, setAccountPickerMode] = useState<"from" | "to" | null>(null);
  const [categoryPickerOpen, setCategoryPickerOpen] = useState(false);
  const [showCommentInput, setShowCommentInput] = useState(false);
  const [showAdditional, setShowAdditional] = useState(false);
  const [taxText, setTaxText] = useState("");
  const [feeText, setFeeText] = useState("");

  useEffect(() => {
    if (open && initialDraft) {
      setDraft(initialDraft);
      setShowCommentInput(Boolean(initialDraft.comment));
      setShowAdditional(initialDraft.taxMinor > 0 || initialDraft.feeMinor > 0);
      setTaxText(initialDraft.taxMinor > 0 ? (initialDraft.taxMinor / 100).toFixed(2) : "");
      setFeeText(initialDraft.feeMinor > 0 ? (initialDraft.feeMinor / 100).toFixed(2) : "");
    } else if (!open) {
      setDraft(null);
    }
  }, [open, initialDraft]);

  if (!open || !draft) {
    return null;
  }

  const fromAccount = accounts.find((a) => a.id === draft.accountId) ?? accounts[0];
  const toAccount = draft.toAccountId
    ? accounts.find((a) => a.id === draft.toAccountId) ?? null
    : null;
  const visibleCategories: Category[] =
    draft.type === "transfer"
      ? []
      : categories.filter((c) => c.kind === draft.type);
  const selectedCategory =
    draft.categoryId
      ? categories.find((c) => c.id === draft.categoryId) ?? null
      : null;

  const evalResult = draft.amountExpression
    ? evaluateExpression(draft.amountExpression)
    : null;

  const fc = draft.fieldConfidence;
  const lowAmount = fc?.amount === "check";
  const lowDate = fc?.date === "check";
  const lowMerchant = fc?.merchant === "check";
  const lowCategory = fc?.category === "check";
  const lowCurrency = fc?.currency === "check";

  const handleTypeChange = (nextType: TransactionType) => {
    if (nextType === draft.type) {
      return;
    }
    if (nextType === "transfer") {
      const otherAcc = accounts.find((a) => a.id !== draft.accountId) ?? null;
      setDraft({
        ...draft,
        type: "transfer",
        toAccountId: draft.toAccountId ?? otherAcc?.id ?? null,
        categoryId: null,
      });
    } else {
      const fallbackName =
        nextType === "income"
          ? FALLBACK_INCOME_CATEGORY
          : FALLBACK_EXPENSE_CATEGORY;
      const matchingCat =
        categories.find((c) => c.id === draft.categoryId && c.kind === nextType) ??
        categories.find((c) => c.name === fallbackName) ??
        categories.find((c) => c.kind === nextType) ??
        null;
      setDraft({
        ...draft,
        type: nextType,
        toAccountId: null,
        categoryId: matchingCat?.id ?? null,
      });
    }
  };

  const handleKeyPress = (key: string) => {
    if (key === "⌫") {
      setDraft({
        ...draft,
        amountExpression: draft.amountExpression.slice(0, -1),
      });
      return;
    }
    setDraft({
      ...draft,
      amountExpression: `${draft.amountExpression}${key}`,
    });
  };

  const handleEvaluateInline = () => {
    if (!draft.amountExpression) {
      return;
    }
    const res = evaluateExpression(draft.amountExpression);
    if (res.ok && res.value > 0) {
      setDraft({
        ...draft,
        amountExpression: res.value.toFixed(2).replace(/\.00$/, ""),
      });
    }
  };

  const handleConfirm = () => {
    const res = evaluateExpression(draft.amountExpression);
    if (!res.ok) {
      showToast(res.error, "error");
      return;
    }
    if (res.value <= 0) {
      showToast("Amount must be greater than zero.", "error");
      return;
    }
    const amountMinor = toMinorUnits(res.value);

    const parsedTax = taxText.trim() ? parseMajorInput(taxText) : 0;
    const parsedFee = feeText.trim() ? parseMajorInput(feeText) : 0;
    if (parsedTax === null || parsedTax < 0) {
      showToast("Tax must be a valid non-negative number.", "error");
      return;
    }
    if (parsedFee === null || parsedFee < 0) {
      showToast("Commission/fee must be a valid non-negative number.", "error");
      return;
    }

    if (draft.type === "transfer") {
      if (!draft.toAccountId || draft.toAccountId === draft.accountId) {
        showToast("Choose two different accounts for a transfer.", "error");
        return;
      }
    } else if (!draft.categoryId) {
      showToast("Please choose a category.", "error");
      return;
    }

    try {
      saveEntryDraft(
        {
          ...draft,
          taxMinor: parsedTax,
          feeMinor: parsedFee,
        },
        amountMinor,
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not save transaction.",
        "error",
      );
    }
  };

  return (
    <View className="absolute inset-0 bg-black/60 z-40">
      <BottomSheet
        ref={sheetRef}
        index={0}
        snapPoints={snapPoints}
        enablePanDownToClose
        onClose={closeEntrySheet}
        backgroundStyle={{ backgroundColor: COLORS.surface }}
        handleIndicatorStyle={{ backgroundColor: COLORS.border, width: 42 }}
      >
        <BottomSheetScrollView
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32 }}
        >
          {/* Header Row: Type Toggle & Close */}
          <View className="flex-row items-center justify-between mb-3">
            <View className="flex-row bg-bg rounded-xl p-1 border border-border flex-1 mr-3">
              {(["expense", "income", "transfer"] as const).map((t) => {
                const active = draft.type === t;
                const activeBg =
                  t === "expense"
                    ? "bg-expense/20"
                    : t === "income"
                      ? "bg-income/20"
                      : "bg-accent/20";
                const activeText =
                  t === "expense"
                    ? "text-expense"
                    : t === "income"
                      ? "text-income"
                      : "text-accent";
                return (
                  <Pressable
                    key={t}
                    onPress={() => handleTypeChange(t)}
                    className={`flex-1 py-2 rounded-lg items-center ${active ? activeBg : ""}`}
                  >
                    <Text
                      className={`text-xs font-semibold capitalize ${
                        active ? activeText : "text-text-muted"
                      }`}
                    >
                      {t}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Pressable
              onPress={closeEntrySheet}
              className="w-9 h-9 rounded-full bg-surface-elevated items-center justify-center"
            >
              <MaterialCommunityIcons name="close" size={18} color={COLORS.textMuted} />
            </Pressable>
          </View>

          {/* Duplicate Warning Banner (FR-5) */}
          {draft.duplicate ? (
            <View className="flex-row items-center gap-2.5 bg-warning/15 border border-warning rounded-xl px-3.5 py-2.5 mb-3">
              <MaterialCommunityIcons name="alert-outline" size={20} color={COLORS.warning} />
              <View className="flex-1">
                <Text className="text-warning text-xs font-semibold">
                  {draft.duplicate.kind === "exact"
                    ? "Duplicate Slip Detected"
                    : "Possible Duplicate Entry"}
                </Text>
                <Text className="text-text text-xs">{draft.duplicate.reason}</Text>
              </View>
            </View>
          ) : null}

          {/* Slip Thumbnail & Scan Metadata */}
          {draft.attachmentUri ? (
            <View className="flex-row items-center gap-3 bg-bg rounded-xl p-2.5 border border-border mb-3">
              <Image
                source={{ uri: draft.attachmentUri }}
                className="w-12 h-12 rounded-lg bg-surface-elevated"
              />
              <View className="flex-1">
                <Text className="text-text text-xs font-semibold">
                  Slip Attached {draft.prefill?.cacheHit ? "(Cached)" : ""}
                </Text>
                <Text className="text-text-muted text-[11px]">
                  {draft.prefill
                    ? `Category via ${draft.prefill.categorySource} • ${draft.prefill.model}`
                    : "Manual entry with slip attachment"}
                </Text>
              </View>
              {draft.prefill && draft.prefill.normalized.mathValid === false ? (
                <View className="px-2 py-1 rounded-md bg-warning/20 border border-warning">
                  <Text className="text-warning text-[10px] font-semibold">Math mismatch</Text>
                </View>
              ) : null}
            </View>
          ) : null}

          {/* Date Stepper */}
          <View
            className={`flex-row items-center justify-between bg-bg rounded-xl px-2 py-1.5 mb-3 border ${
              lowDate ? "border-warning" : "border-border"
            }`}
          >
            <Pressable
              onPress={() =>
                setDraft({ ...draft, occurredAt: addDays(draft.occurredAt, -1) })
              }
              className="p-1.5"
            >
              <MaterialCommunityIcons name="chevron-left" size={20} color={COLORS.text} />
            </Pressable>
            <View className="flex-row items-center gap-2">
              <Text className="text-text text-sm font-medium">
                {formatDisplayDate(draft.occurredAt)}
              </Text>
              {lowDate ? (
                <Text className="text-warning text-[10px] font-bold uppercase bg-warning/15 px-1.5 py-0.5 rounded">
                  Check
                </Text>
              ) : null}
            </View>
            <Pressable
              onPress={() =>
                setDraft({ ...draft, occurredAt: addDays(draft.occurredAt, 1) })
              }
              className="p-1.5"
            >
              <MaterialCommunityIcons name="chevron-right" size={20} color={COLORS.text} />
            </Pressable>
          </View>

          {/* Account & Category / Transfer Selectors */}
          <View className="flex-row gap-2.5 mb-3">
            <Pressable
              onPress={() => setAccountPickerMode("from")}
              className="flex-1 bg-surface-elevated rounded-xl p-3 border border-border"
            >
              <Text className="text-text-muted text-[11px] mb-1">
                {draft.type === "transfer" ? "From Account" : "Account"}
              </Text>
              <Text className="text-text text-sm font-semibold" numberOfLines={1}>
                {fromAccount?.name ?? "Select account"}
              </Text>
            </Pressable>

            {draft.type === "transfer" ? (
              <Pressable
                onPress={() => setAccountPickerMode("to")}
                className="flex-1 bg-surface-elevated rounded-xl p-3 border border-border"
              >
                <Text className="text-text-muted text-[11px] mb-1">To Account</Text>
                <Text className="text-text text-sm font-semibold" numberOfLines={1}>
                  {toAccount?.name ?? "Select target"}
                </Text>
              </Pressable>
            ) : (
              <Pressable
                onPress={() => setCategoryPickerOpen(true)}
                className={`flex-1 bg-surface-elevated rounded-xl p-3 border ${
                  lowCategory ? "border-warning" : "border-border"
                }`}
              >
                <View className="flex-row items-center justify-between mb-1">
                  <Text className="text-text-muted text-[11px]">Category</Text>
                  {lowCategory ? (
                    <Text className="text-warning text-[10px] font-bold uppercase">
                      Check
                    </Text>
                  ) : null}
                </View>
                <Text className="text-text text-sm font-semibold" numberOfLines={1}>
                  {selectedCategory?.name ?? "Choose category"}
                </Text>
              </Pressable>
            )}
          </View>

          {/* Merchant Input (for non-transfer) */}
          {draft.type !== "transfer" ? (
            <View
              className={`flex-row items-center bg-bg rounded-xl px-3 py-2 mb-3 border ${
                lowMerchant ? "border-warning" : "border-border"
              }`}
            >
              <MaterialCommunityIcons name="store-outline" size={18} color={COLORS.textMuted} />
              <TextInput
                value={draft.merchantRaw}
                onChangeText={(text) => setDraft({ ...draft, merchantRaw: text })}
                placeholder="Merchant / Payee (optional)"
                placeholderTextColor={COLORS.textMuted}
                className="flex-1 text-text text-sm ml-2 py-0.5"
              />
              {lowMerchant ? (
                <Text className="text-warning text-[10px] font-bold uppercase bg-warning/15 px-1.5 py-0.5 rounded">
                  Check
                </Text>
              ) : null}
            </View>
          ) : null}

          {/* Amount Display with Inline Arithmetic Preview */}
          <View
            className={`bg-bg rounded-2xl px-4 py-3 mb-3 border ${
              lowAmount ? "border-warning" : "border-border"
            }`}
          >
            <View className="flex-row items-center justify-between mb-1">
              <View className="flex-row items-center gap-2">
                <Text
                  className={`text-xs font-semibold px-2 py-0.5 rounded ${
                    lowCurrency
                      ? "bg-warning/20 text-warning border border-warning"
                      : "bg-surface-elevated text-text-muted"
                  }`}
                >
                  {draft.currency} {lowCurrency ? "• Check" : ""}
                </Text>
                {lowAmount ? (
                  <Text className="text-warning text-[10px] font-bold uppercase bg-warning/15 px-1.5 py-0.5 rounded">
                    Check amount
                  </Text>
                ) : null}
              </View>
              {draft.amountExpression.length > 0 ? (
                <Pressable onPress={() => setDraft({ ...draft, amountExpression: "" })}>
                  <Text className="text-text-muted text-xs">Clear</Text>
                </Pressable>
              ) : null}
            </View>

            <Text
              className="text-text text-3xl font-bold text-right"
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {draft.amountExpression || "0"}
            </Text>

            {evalResult &&
            evalResult.ok &&
            /[+\-×÷*/−]/.test(draft.amountExpression) ? (
              <Text className="text-accent text-xs text-right mt-0.5">
                = {evalResult.value.toFixed(2)}
              </Text>
            ) : null}
          </View>

          {/* Action Strip: Scan Slip, Comment, Additionally (Tax / Commission) */}
          <View className="flex-row gap-2 mb-3">
            <Pressable
              onPress={promptScanSource}
              className="flex-1 flex-row items-center justify-center gap-1.5 py-2.5 rounded-xl bg-accent/15 border border-accent/40"
            >
              <MaterialCommunityIcons name="paperclip" size={16} color={COLORS.accent} />
              <Text className="text-accent text-xs font-semibold">Scan slip</Text>
            </Pressable>
            <Pressable
              onPress={() => setShowCommentInput((v) => !v)}
              className={`flex-1 flex-row items-center justify-center gap-1.5 py-2.5 rounded-xl border ${
                showCommentInput
                  ? "bg-surface-elevated border-accent"
                  : "bg-surface-elevated border-border"
              }`}
            >
              <MaterialCommunityIcons
                name="comment-text-outline"
                size={16}
                color={COLORS.text}
              />
              <Text className="text-text text-xs font-medium">Comment</Text>
            </Pressable>
            <Pressable
              onPress={() => setShowAdditional((v) => !v)}
              className={`flex-1 flex-row items-center justify-center gap-1.5 py-2.5 rounded-xl border ${
                showAdditional
                  ? "bg-surface-elevated border-accent"
                  : "bg-surface-elevated border-border"
              }`}
            >
              <MaterialCommunityIcons name="dots-horizontal" size={16} color={COLORS.text} />
              <Text className="text-text text-xs font-medium">Additionally</Text>
            </Pressable>
          </View>

          {showCommentInput ? (
            <TextInput
              value={draft.comment}
              onChangeText={(text) => setDraft({ ...draft, comment: text })}
              placeholder="Add comment (card/account numbers auto-redacted)"
              placeholderTextColor={COLORS.textMuted}
              className="bg-bg text-text text-sm rounded-xl px-3.5 py-2.5 border border-border mb-3"
            />
          ) : null}

          {showAdditional ? (
            <View className="flex-row gap-2.5 mb-3">
              <View className="flex-1">
                <Text className="text-text-muted text-xs mb-1">Tax ({draft.currency})</Text>
                <TextInput
                  value={taxText}
                  onChangeText={setTaxText}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  placeholderTextColor={COLORS.textMuted}
                  className="bg-bg text-text text-sm rounded-xl px-3 py-2 border border-border"
                />
              </View>
              <View className="flex-1">
                <Text className="text-text-muted text-xs mb-1">
                  Commission / Fee ({draft.currency})
                </Text>
                <TextInput
                  value={feeText}
                  onChangeText={setFeeText}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  placeholderTextColor={COLORS.textMuted}
                  className="bg-bg text-text text-sm rounded-xl px-3 py-2 border border-border"
                />
              </View>
            </View>
          ) : null}

          {/* Calculator Keypad */}
          <View className="gap-2 mb-3">
            {KEYPAD_ROWS.map((row, rIdx) => (
              <View key={rIdx} className="flex-row gap-2">
                {row.map((key) => {
                  const isOp = ["÷", "×", "−", "+"].includes(key);
                  return (
                    <Pressable
                      key={key}
                      onPress={() => handleKeyPress(key)}
                      className={`flex-1 h-12 rounded-xl items-center justify-center border ${
                        isOp
                          ? "bg-surface-elevated border-border"
                          : "bg-bg border-border"
                      }`}
                    >
                      <Text
                        className={`text-lg font-semibold ${
                          isOp ? "text-accent" : "text-text"
                        }`}
                      >
                        {key}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>

          {/* Bottom Confirm Bar */}
          <View className="flex-row gap-2">
            <Pressable
              onPress={handleEvaluateInline}
              className="w-16 h-12 rounded-xl bg-surface-elevated border border-border items-center justify-center"
            >
              <Text className="text-accent text-xl font-bold">=</Text>
            </Pressable>
            <Pressable
              onPress={handleConfirm}
              className="flex-1 h-12 rounded-xl bg-accent items-center justify-center flex-row gap-2"
            >
              <MaterialCommunityIcons name="check" size={20} color={COLORS.bg} />
              <Text className="text-bg font-bold text-base">
                {draft.id ? "Update Entry" : "Confirm Entry"}
              </Text>
            </Pressable>
          </View>
        </BottomSheetScrollView>
      </BottomSheet>

      {/* Account Picker Sheet */}
      <AccountPickerSheet
        visible={accountPickerMode !== null}
        title={accountPickerMode === "to" ? "Select Destination Account" : "Select Account"}
        accounts={accounts}
        selectedId={accountPickerMode === "to" ? draft.toAccountId : draft.accountId}
        excludeId={accountPickerMode === "to" ? draft.accountId : null}
        hideBalances={hideBalances}
        onSelect={(accountId) => {
          if (accountPickerMode === "to") {
            setDraft({ ...draft, toAccountId: accountId });
          } else {
            setDraft({
              ...draft,
              accountId,
              toAccountId:
                draft.type === "transfer" && draft.toAccountId === accountId
                  ? accounts.find((a) => a.id !== accountId)?.id ?? null
                  : draft.toAccountId,
            });
          }
        }}
        onClose={() => setAccountPickerMode(null)}
      />

      {/* Category Picker Modal */}
      <Modal
        visible={categoryPickerOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setCategoryPickerOpen(false)}
      >
        <Pressable
          className="flex-1 bg-black/65 justify-end"
          onPress={() => setCategoryPickerOpen(false)}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            className="bg-surface rounded-t-3xl border-t border-border p-5 pb-8 max-h-[70%]"
          >
            <View className="w-10 h-1 rounded-full bg-border self-center mb-4" />
            <Text className="text-text text-base font-semibold mb-3">
              Select {draft.type === "income" ? "Income" : "Expense"} Category
            </Text>
            <ScrollView>
              <View className="flex-row flex-wrap gap-2.5">
                {visibleCategories.map((cat) => {
                  const active = cat.id === draft.categoryId;
                  return (
                    <Pressable
                      key={cat.id}
                      onPress={() => {
                        setDraft({ ...draft, categoryId: cat.id });
                        setCategoryPickerOpen(false);
                      }}
                      className={`w-[31%] rounded-2xl p-3 items-center border ${
                        active
                          ? "bg-accent/15 border-accent"
                          : "bg-surface-elevated border-border"
                      }`}
                    >
                      <View
                        className="w-10 h-10 rounded-xl items-center justify-center mb-1.5"
                        style={{ backgroundColor: `${cat.color}25` }}
                      >
                        <MaterialCommunityIcons
                          name={cat.icon as keyof typeof MaterialCommunityIcons.glyphMap}
                          size={20}
                          color={cat.color}
                        />
                      </View>
                      <Text
                        className="text-text text-xs font-medium text-center"
                        numberOfLines={1}
                      >
                        {cat.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}
