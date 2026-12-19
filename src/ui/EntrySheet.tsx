import { MaterialCommunityIcons } from "@expo/vector-icons";
import BottomSheet, { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Image, Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { addDays, formatDisplayDate, todayLocalDate } from "../domain/dates";
import { evaluateExpression } from "../domain/expressionParser";
import { formatMoney, parseMajorInput, toMinorUnits } from "../domain/money";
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
  ["÷", "7", "8", "9", "⌫"],
  ["×", "4", "5", "6", "="],
  ["−", "1", "2", "3", "C"],
  ["+", "0", ".", "00", "✓"],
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
  const snapPoints = useMemo(() => ["90%"], []);

  const [draft, setDraft] = useState<EntrySheetDraft | null>(null);
  const [accountPickerMode, setAccountPickerMode] = useState<"from" | "to" | null>(null);
  const [categoryPickerOpen, setCategoryPickerOpen] = useState(false);
  const [showCommentInput, setShowCommentInput] = useState(false);
  const [showMerchantInput, setShowMerchantInput] = useState(false);
  const [additionallyOpen, setAdditionallyOpen] = useState(false);
  const [taxText, setTaxText] = useState("");
  const [feeText, setFeeText] = useState("");

  useEffect(() => {
    if (open && initialDraft) {
      setDraft(initialDraft);
      setShowCommentInput(Boolean(initialDraft.comment));
      setShowMerchantInput(
        Boolean(initialDraft.merchantRaw) ||
          initialDraft.fieldConfidence?.merchant === "check",
      );
      setTaxText(initialDraft.taxMinor > 0 ? (initialDraft.taxMinor / 100).toFixed(2) : "");
      setFeeText(initialDraft.feeMinor > 0 ? (initialDraft.feeMinor / 100).toFixed(2) : "");
    } else if (!open) {
      setDraft(null);
      setAdditionallyOpen(false);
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

  const today = todayLocalDate();
  const dateLabel =
    draft.occurredAt === today
      ? `Today, ${formatDisplayDate(draft.occurredAt)}`
      : formatDisplayDate(draft.occurredAt);

  const fromAccent = fromAccount?.color ?? COLORS.income;
  const rightAccent =
    draft.type === "transfer"
      ? (toAccount?.color ?? COLORS.accent)
      : (selectedCategory?.color ?? "#A78BFA");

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

  const handleKeyPress = (key: string) => {
    if (key === "⌫") {
      setDraft({
        ...draft,
        amountExpression: draft.amountExpression.slice(0, -1),
      });
      return;
    }
    if (key === "C") {
      setDraft({ ...draft, amountExpression: "" });
      return;
    }
    if (key === "=") {
      handleEvaluateInline();
      return;
    }
    if (key === "✓") {
      handleConfirm();
      return;
    }
    setDraft({
      ...draft,
      amountExpression: `${draft.amountExpression}${key}`,
    });
  };

  const handleFillMax = () => {
    if (!fromAccount || fromAccount.balanceMinor <= 0) {
      showToast("Sender account has no positive balance to fill.", "info");
      return;
    }
    setDraft({
      ...draft,
      amountExpression: (fromAccount.balanceMinor / 100)
        .toFixed(2)
        .replace(/\.00$/, ""),
    });
    setAdditionallyOpen(false);
  };

  const hasExtras =
    (taxText.trim().length > 0 && Number(taxText) > 0) ||
    (feeText.trim().length > 0 && Number(feeText) > 0);

  return (
    <View className="absolute inset-0 bg-black/65 z-40">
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
          {/* Date Stepper Bar matching reference screenshot */}
          <View
            className={`flex-row items-center justify-between py-2 px-1 mb-2.5 rounded-xl ${
              lowDate ? "border border-warning bg-warning/10" : ""
            }`}
          >
            <Pressable
              onPress={() =>
                setDraft({ ...draft, occurredAt: addDays(draft.occurredAt, -1) })
              }
              className="p-2"
            >
              <MaterialCommunityIcons name="chevron-left" size={22} color={COLORS.textMuted} />
            </Pressable>

            <View className="flex-row items-center gap-2">
              <MaterialCommunityIcons
                name="calendar-blank-outline"
                size={17}
                color={lowDate ? COLORS.warning : COLORS.textMuted}
              />
              <Text className="text-text text-sm font-medium">{dateLabel}</Text>
              {lowDate ? (
                <Text className="text-warning text-[10px] font-bold uppercase bg-warning/20 px-1.5 py-0.5 rounded">
                  Check
                </Text>
              ) : null}
            </View>

            <Pressable
              onPress={() =>
                setDraft({ ...draft, occurredAt: addDays(draft.occurredAt, 1) })
              }
              className="p-2"
            >
              <MaterialCommunityIcons name="chevron-right" size={22} color={COLORS.textMuted} />
            </Pressable>
          </View>

          {/* Compact Type Toggle Pill */}
          <View className="flex-row bg-bg rounded-xl p-1 border border-border mb-3">
            {(["expense", "income", "transfer"] as const).map((t) => {
              const active = draft.type === t;
              return (
                <Pressable
                  key={t}
                  onPress={() => handleTypeChange(t)}
                  className={`flex-1 py-1.5 rounded-lg items-center ${
                    active ? "bg-surface-elevated" : ""
                  }`}
                >
                  <Text
                    className={`text-xs font-semibold capitalize ${
                      active
                        ? t === "expense"
                          ? "text-expense"
                          : t === "income"
                            ? "text-income"
                            : "text-accent"
                        : "text-text-muted"
                    }`}
                  >
                    {t}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Duplicate Warning Banner (FR-5) */}
          {draft.duplicate ? (
            <View className="flex-row items-center gap-2.5 bg-warning/15 border border-warning rounded-2xl px-3.5 py-2.5 mb-3">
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

          {/* Side-by-side Color-Tinted Account & Category Cards (exact Screenshot 1 look) */}
          <View className="flex-row gap-3 mb-3">
            <Pressable
              onPress={() => setAccountPickerMode("from")}
              className="flex-1 rounded-2xl p-3.5 border"
              style={{
                backgroundColor: `${fromAccent}16`,
                borderColor: `${fromAccent}70`,
              }}
            >
              <Text className="text-text-muted text-xs mb-2">
                {draft.type === "transfer" ? "From" : "Account"}
              </Text>
              <View className="flex-row items-center gap-2">
                <MaterialCommunityIcons
                  name={(fromAccount?.icon ?? "wallet-outline") as keyof typeof MaterialCommunityIcons.glyphMap}
                  size={20}
                  color={fromAccent}
                />
                <Text className="text-text text-base font-medium flex-1" numberOfLines={1}>
                  {fromAccount?.name ?? "Account"}
                </Text>
              </View>
            </Pressable>

            {draft.type === "transfer" ? (
              <Pressable
                onPress={() => setAccountPickerMode("to")}
                className="flex-1 rounded-2xl p-3.5 border"
                style={{
                  backgroundColor: `${rightAccent}16`,
                  borderColor: `${rightAccent}70`,
                }}
              >
                <Text className="text-text-muted text-xs mb-2">To</Text>
                <View className="flex-row items-center gap-2">
                  <MaterialCommunityIcons
                    name={(toAccount?.icon ?? "bank-transfer-in") as keyof typeof MaterialCommunityIcons.glyphMap}
                    size={20}
                    color={rightAccent}
                  />
                  <Text className="text-text text-base font-medium flex-1" numberOfLines={1}>
                    {toAccount?.name ?? "Select"}
                  </Text>
                </View>
              </Pressable>
            ) : (
              <Pressable
                onPress={() => setCategoryPickerOpen(true)}
                className="flex-1 rounded-2xl p-3.5 border"
                style={{
                  backgroundColor: `${lowCategory ? COLORS.warning : rightAccent}16`,
                  borderColor: lowCategory ? COLORS.warning : `${rightAccent}70`,
                }}
              >
                <View className="flex-row items-center justify-between mb-2">
                  <Text className="text-text-muted text-xs">Category</Text>
                  {lowCategory ? (
                    <Text className="text-warning text-[10px] font-bold uppercase">
                      Check
                    </Text>
                  ) : null}
                </View>
                <View className="flex-row items-center gap-2">
                  <MaterialCommunityIcons
                    name={(selectedCategory?.icon ?? "shape-outline") as keyof typeof MaterialCommunityIcons.glyphMap}
                    size={20}
                    color={rightAccent}
                  />
                  <Text className="text-text text-base font-medium flex-1" numberOfLines={1}>
                    {selectedCategory?.name ?? "Category"}
                  </Text>
                </View>
              </Pressable>
            )}
          </View>

          {/* Slip Attachment & AI Telemetry Strip */}
          {draft.attachmentUri ? (
            <View className="flex-row items-center gap-3 bg-bg rounded-2xl p-2.5 border border-border mb-2">
              <Image
                source={{ uri: draft.attachmentUri }}
                className="w-11 h-11 rounded-xl bg-surface-elevated"
              />
              <View className="flex-1">
                <Text className="text-text text-xs font-semibold">
                  Slip Attached {draft.prefill?.cacheHit ? "• Cached" : ""}
                </Text>
                <Text className="text-text-muted text-[11px]" numberOfLines={1}>
                  {draft.prefill
                    ? `Category: ${draft.prefill.categorySource} • ${draft.prefill.model}`
                    : "Manual entry with receipt photo"}
                </Text>
              </View>
              {draft.prefill && draft.prefill.normalized.mathValid === false ? (
                <View className="px-2 py-1 rounded-lg bg-warning/20 border border-warning">
                  <Text className="text-warning text-[10px] font-bold">Math check</Text>
                </View>
              ) : null}
            </View>
          ) : null}

          {/* Big Centered Amount Display (matching Screenshot 1) */}
          <View
            className={`py-4 px-3 items-center justify-center rounded-2xl mb-1 ${
              lowAmount || lowCurrency ? "border border-warning bg-warning/10" : ""
            }`}
          >
            <View className="flex-row items-baseline gap-2">
              <Text
                className="text-text text-4xl font-semibold tracking-tight"
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {draft.amountExpression || "0"}
              </Text>
              <Text
                className={`text-2xl font-medium ${
                  lowCurrency ? "text-warning" : "text-text-muted"
                }`}
              >
                {draft.currency}
              </Text>
            </View>

            {evalResult &&
            evalResult.ok &&
            /[+\-×÷*/−]/.test(draft.amountExpression) ? (
              <Text className="text-accent text-xs font-medium mt-1">
                = {evalResult.value.toFixed(2)} {draft.currency}
              </Text>
            ) : null}

            {lowAmount || lowCurrency ? (
              <Text className="text-warning text-[10px] font-bold uppercase mt-1">
                {lowAmount ? "Check amount" : "Check currency"}
              </Text>
            ) : null}
          </View>

          {/* Horizontal Icon Action Strip with hairline borders (Screenshot 1) */}
          <View className="flex-row items-center border-y border-border py-1 mb-3">
            <Pressable
              onPress={promptScanSource}
              className="flex-1 py-2.5 items-center justify-center flex-row gap-1.5"
              accessibilityLabel="Scan receipt or bank slip"
            >
              <MaterialCommunityIcons
                name="paperclip"
                size={21}
                color={draft.attachmentUri ? COLORS.accent : COLORS.textMuted}
              />
              <Text
                className={`text-xs font-medium ${
                  draft.attachmentUri ? "text-accent" : "text-text-muted"
                }`}
              >
                Scan
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setShowCommentInput((v) => !v)}
              className="flex-1 py-2.5 items-center justify-center"
              accessibilityLabel="Add comment"
            >
              <MaterialCommunityIcons
                name="comment-text-outline"
                size={20}
                color={
                  showCommentInput || draft.comment ? COLORS.accent : COLORS.textMuted
                }
              />
            </Pressable>

            {draft.type !== "transfer" ? (
              <Pressable
                onPress={() => setShowMerchantInput((v) => !v)}
                className="flex-1 py-2.5 items-center justify-center"
                accessibilityLabel="Merchant name"
              >
                <MaterialCommunityIcons
                  name="storefront-outline"
                  size={20}
                  color={
                    lowMerchant
                      ? COLORS.warning
                      : showMerchantInput || draft.merchantRaw
                        ? COLORS.accent
                        : COLORS.textMuted
                  }
                />
              </Pressable>
            ) : null}

            <Pressable
              onPress={() => setAdditionallyOpen(true)}
              className="flex-1 py-2.5 items-center justify-center"
              accessibilityLabel="Additional options"
            >
              <MaterialCommunityIcons
                name="dots-horizontal"
                size={22}
                color={hasExtras ? COLORS.accent : COLORS.textMuted}
              />
            </Pressable>
          </View>

          {showMerchantInput && draft.type !== "transfer" ? (
            <View
              className={`flex-row items-center bg-bg rounded-xl px-3 py-2 mb-2.5 border ${
                lowMerchant ? "border-warning" : "border-border"
              }`}
            >
              <MaterialCommunityIcons name="storefront-outline" size={17} color={COLORS.textMuted} />
              <TextInput
                value={draft.merchantRaw}
                onChangeText={(text) => setDraft({ ...draft, merchantRaw: text })}
                placeholder="Merchant / Payee"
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

          {showCommentInput ? (
            <TextInput
              value={draft.comment}
              onChangeText={(text) => setDraft({ ...draft, comment: text })}
              placeholder="Comment (card & account numbers auto-redacted)"
              placeholderTextColor={COLORS.textMuted}
              className="bg-bg text-text text-sm rounded-xl px-3.5 py-2.5 border border-border mb-2.5"
            />
          ) : null}

          {/* 5-Column Dark Calculator Keypad matching Screenshot 1 */}
          <View className="gap-2 mb-4">
            {KEYPAD_ROWS.map((row, rIdx) => (
              <View key={rIdx} className="flex-row gap-2">
                {row.map((key) => {
                  const isOp = ["÷", "×", "−", "+", "="].includes(key);
                  const isConfirmKey = key === "✓";
                  const isClearKey = key === "C" || key === "⌫";
                  return (
                    <Pressable
                      key={key}
                      onPress={() => handleKeyPress(key)}
                      className={`flex-1 h-14 rounded-2xl items-center justify-center ${
                        isConfirmKey
                          ? "bg-accent/20 border border-accent/60"
                          : "bg-bg"
                      }`}
                    >
                      {key === "⌫" ? (
                        <MaterialCommunityIcons
                          name="backspace-outline"
                          size={21}
                          color={COLORS.text}
                        />
                      ) : (
                        <Text
                          className={`text-xl font-medium ${
                            isConfirmKey
                              ? "text-accent font-bold"
                              : isOp
                                ? "text-text-muted text-2xl"
                                : isClearKey
                                  ? "text-text-muted text-base"
                                  : "text-text"
                          }`}
                        >
                          {key}
                        </Text>
                      )}
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>

          {/* Soft Sky-Blue Pill Primary CTA Button matching Screenshots 1 & 7 */}
          <Pressable
            onPress={handleConfirm}
            className="w-full py-4 rounded-full bg-accent items-center justify-center"
          >
            <Text className="text-bg font-bold text-base">
              {draft.id ? "Save" : "Complete"}
            </Text>
          </Pressable>
        </BottomSheetScrollView>
      </BottomSheet>

      {/* Account Picker Sheet ("Take from" / "Transfer to") */}
      <AccountPickerSheet
        visible={accountPickerMode !== null}
        title={accountPickerMode === "to" ? "Transfer to" : "Take from"}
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
          className="flex-1 bg-black/70 justify-end"
          onPress={() => setCategoryPickerOpen(false)}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            className="bg-surface rounded-t-3xl border-t border-border p-5 pb-8 max-h-[75%]"
          >
            <View className="w-10 h-1 rounded-full bg-border self-center mb-4" />
            <Text className="text-text text-xl font-semibold text-center mb-4">
              {draft.type === "income" ? "Income category" : "Expense category"}
            </Text>
            <ScrollView showsVerticalScrollIndicator={false}>
              <View className="flex-row flex-wrap justify-between gap-y-2.5">
                {visibleCategories.map((cat) => {
                  const active = cat.id === draft.categoryId;
                  return (
                    <Pressable
                      key={cat.id}
                      onPress={() => {
                        setDraft({ ...draft, categoryId: cat.id });
                        setCategoryPickerOpen(false);
                      }}
                      className={`w-[48.5%] flex-row items-center gap-3 p-3 rounded-2xl border ${
                        active
                          ? "bg-surface-active/40 border-accent"
                          : "bg-bg border-border"
                      }`}
                    >
                      <View
                        className="w-10 h-10 rounded-xl items-center justify-center"
                        style={{ backgroundColor: `${cat.color}22` }}
                      >
                        <MaterialCommunityIcons
                          name={cat.icon as keyof typeof MaterialCommunityIcons.glyphMap}
                          size={20}
                          color={cat.color}
                        />
                      </View>
                      <Text
                        className="text-text text-sm font-medium flex-1"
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

      {/* "Additionally" Sub-Sheet matching Screenshot 3 */}
      <Modal
        visible={additionallyOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setAdditionallyOpen(false)}
      >
        <Pressable
          className="flex-1 bg-black/70 justify-end"
          onPress={() => setAdditionallyOpen(false)}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            className="bg-surface rounded-t-3xl border-t border-border px-5 pt-3 pb-8"
          >
            <View className="w-10 h-1 rounded-full bg-border self-center mb-4" />
            <Text className="text-text text-xl font-semibold text-center mb-5">
              Additionally
            </Text>

            <View className="gap-3">
              {/* Fill max */}
              <Pressable
                onPress={handleFillMax}
                className="flex-row items-center gap-3.5 bg-bg rounded-2xl p-4 border border-border"
              >
                <MaterialCommunityIcons
                  name="credit-card-off-outline"
                  size={22}
                  color={COLORS.text}
                />
                <View className="flex-1">
                  <Text className="text-text text-base font-medium">Fill max</Text>
                  <Text className="text-text-muted text-xs mt-0.5">
                    Use full sender account balance (
                    {fromAccount
                      ? formatMoney(fromAccount.balanceMinor, fromAccount.currency, {
                          hideValue: hideBalances,
                          showDecimals: false,
                        })
                      : "0"}
                    )
                  </Text>
                </View>
                <MaterialCommunityIcons
                  name="chevron-right"
                  size={20}
                  color={COLORS.textMuted}
                />
              </Pressable>

              {/* Tax */}
              <View className="bg-bg rounded-2xl p-4 border border-border">
                <View className="flex-row items-center gap-3.5 mb-2">
                  <MaterialCommunityIcons name="bank-outline" size={22} color={COLORS.text} />
                  <View className="flex-1">
                    <Text className="text-text text-base font-medium">Tax</Text>
                    <Text className="text-text-muted text-xs">
                      {taxText.trim() && Number(taxText) > 0
                        ? `${taxText} ${draft.currency}`
                        : "Turned off"}
                    </Text>
                  </View>
                </View>
                <TextInput
                  value={taxText}
                  onChangeText={setTaxText}
                  keyboardType="decimal-pad"
                  placeholder={`Enter tax amount (${draft.currency})`}
                  placeholderTextColor={COLORS.textMuted}
                  className="bg-surface text-text text-sm rounded-xl px-3.5 py-2.5 border border-border"
                />
              </View>

              {/* Commission */}
              <View className="bg-bg rounded-2xl p-4 border border-border">
                <View className="flex-row items-center gap-3.5 mb-2">
                  <MaterialCommunityIcons name="percent-outline" size={22} color={COLORS.text} />
                  <View className="flex-1">
                    <Text className="text-text text-base font-medium">Commission</Text>
                    <Text className="text-text-muted text-xs">
                      {feeText.trim() && Number(feeText) > 0
                        ? `${feeText} ${draft.currency}`
                        : "Turned off"}
                    </Text>
                  </View>
                </View>
                <TextInput
                  value={feeText}
                  onChangeText={setFeeText}
                  keyboardType="decimal-pad"
                  placeholder={`Enter commission / fee (${draft.currency})`}
                  placeholderTextColor={COLORS.textMuted}
                  className="bg-surface text-text text-sm rounded-xl px-3.5 py-2.5 border border-border"
                />
              </View>
            </View>

            <Pressable
              onPress={() => setAdditionallyOpen(false)}
              className="mt-5 w-full py-3.5 rounded-full bg-accent items-center"
            >
              <Text className="text-bg font-bold text-base">Done</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}
