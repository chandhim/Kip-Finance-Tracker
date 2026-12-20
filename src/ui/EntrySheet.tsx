import { MaterialCommunityIcons } from "@expo/vector-icons";
import BottomSheet, { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import * as Haptics from "expo-haptics";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  BackHandler,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { addDays, formatDisplayDate, todayLocalDate } from "../domain/dates";
import { evaluateExpression } from "../domain/expressionParser";
import { appendKeypadInput } from "../domain/keypad";
import { formatMoney, parseMajorInput, toMinorUnits } from "../domain/money";
import {
  FALLBACK_EXPENSE_CATEGORY,
  FALLBACK_INCOME_CATEGORY,
  type Category,
  type TransactionType,
} from "../domain/types";
import { useLedgerStore, type EntrySheetDraft } from "../store/useLedgerStore";
import { AccountPickerSheet } from "./AccountPickerSheet";
import { CalendarPickerModal } from "./CalendarPickerModal";
import { useTheme } from "./theme";
import { useSlipScanner } from "./useSlipScanner";

const KEYPAD_TOP_ROWS: readonly (readonly string[])[] = [
  ["÷", "7", "8", "9", "⌫"],
  ["×", "4", "5", "6", "•••"],
];

const KEYPAD_BOTTOM_LEFT_ROWS: readonly (readonly string[])[] = [
  ["−", "1", "2", "3"],
  ["+", "CURR", "0", "."],
];

export function EntrySheet() {
  const { colors, themeVars } = useTheme();
  const insets = useSafeAreaInsets();
  const open = useLedgerStore((s) => s.entrySheetOpen);
  const initialDraft = useLedgerStore((s) => s.entryDraft);
  const accounts = useLedgerStore((s) => s.accounts);
  const categories = useLedgerStore((s) => s.categories);
  const hideBalances = useLedgerStore((s) => s.settings.hideBalances);
  const closeEntrySheet = useLedgerStore((s) => s.closeEntrySheet);
  const saveEntryDraft = useLedgerStore((s) => s.saveEntryDraft);
  const deleteTransactionWithUndo = useLedgerStore((s) => s.deleteTransactionWithUndo);
  const showToast = useLedgerStore((s) => s.showToast);

  const { promptScanSource } = useSlipScanner();
  const sheetRef = useRef<BottomSheet>(null);
  const snapPoints = useMemo(() => ["92%"], []);

  const [draft, setDraft] = useState<EntrySheetDraft | null>(null);
  const [accountPickerMode, setAccountPickerMode] = useState<"from" | "to" | null>(null);
  const [categoryPickerOpen, setCategoryPickerOpen] = useState(false);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [slipPreviewOpen, setSlipPreviewOpen] = useState(false);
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
      setDatePickerOpen(false);
      setSlipPreviewOpen(false);
    }
  }, [open, initialDraft]);

  // Handle Android hardware Back button cleanly so it closes the sheet instead of exiting
  useEffect(() => {
    if (!open) {
      return;
    }
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (slipPreviewOpen) {
        setSlipPreviewOpen(false);
        return true;
      }
      if (datePickerOpen) {
        setDatePickerOpen(false);
        return true;
      }
      if (additionallyOpen) {
        setAdditionallyOpen(false);
        return true;
      }
      if (categoryPickerOpen) {
        setCategoryPickerOpen(false);
        return true;
      }
      if (accountPickerMode !== null) {
        setAccountPickerMode(null);
        return true;
      }
      closeEntrySheet();
      return true;
    });
    return () => sub.remove();
  }, [
    open,
    slipPreviewOpen,
    datePickerOpen,
    additionallyOpen,
    categoryPickerOpen,
    accountPickerMode,
    closeEntrySheet,
  ]);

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
      : categories.filter((c) => c.kind === draft.type && !c.parentId);
  const selectedCategory =
    draft.categoryId
      ? categories.find((c) => c.id === draft.categoryId) ?? null
      : null;
  const activeParentCategory =
    selectedCategory?.parentId
      ? categories.find((c) => c.id === selectedCategory.parentId) ?? selectedCategory
      : selectedCategory;
  const activeSubcategories =
    draft.type !== "transfer" && activeParentCategory
      ? categories.filter((c) => c.parentId === activeParentCategory.id)
      : [];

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

  const fromAccent = fromAccount?.color ?? colors.income;
  const rightAccent =
    draft.type === "transfer"
      ? (toAccount?.color ?? colors.accent)
      : (selectedCategory?.color ?? "#A78BFA");

  const handleTypeChange = (nextType: TransactionType) => {
    if (nextType === draft.type) {
      return;
    }
    void Haptics.selectionAsync();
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
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      showToast(res.error, "error");
      return;
    }
    if (res.value <= 0) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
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
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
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

  const handleDeleteEntry = () => {
    if (!draft.id) {
      return;
    }
    const txId = draft.id;
    Alert.alert("Delete transaction?", "You can undo this right after deleting.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          closeEntrySheet();
          deleteTransactionWithUndo(txId);
        },
      },
    ]);
  };

  const handleKeyPress = (key: string) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (key === "⌫") {
      setDraft({
        ...draft,
        amountExpression: draft.amountExpression.slice(0, -1),
      });
      return;
    }
    if (key === "•••") {
      setAdditionallyOpen(true);
      return;
    }
    if (key === "CURR") {
      const currencies = ["LKR", "USD", "EUR", "GBP", "INR", "AUD", "SGD"];
      const idx = currencies.indexOf(draft.currency);
      const nextCurr = currencies[(idx + 1) % currencies.length];
      setDraft({ ...draft, currency: nextCurr });
      return;
    }
    if (key === "✓") {
      handleConfirm();
      return;
    }
    const next = appendKeypadInput(draft.amountExpression, key);
    if (next !== draft.amountExpression) {
      setDraft({ ...draft, amountExpression: next });
    }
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
        backgroundStyle={{ backgroundColor: colors.surface }}
        handleIndicatorStyle={{ backgroundColor: colors.border, width: 42 }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          className="flex-1"
        >
          <BottomSheetScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              paddingHorizontal: 16,
              paddingBottom: Math.max(insets.bottom, 16) + 20,
            }}
          >
            {/* Date Stepper Bar — tapping center opens real CalendarPickerModal */}
            <View
              className={`flex-row items-center justify-between py-2 px-1 mb-2.5 rounded-xl ${
                lowDate ? "border border-warning bg-warning/10" : ""
              }`}
            >
              <Pressable
                onPress={() => {
                  void Haptics.selectionAsync();
                  setDraft({ ...draft, occurredAt: addDays(draft.occurredAt, -1) });
                }}
                className="p-2"
                accessibilityLabel="Previous day"
              >
                <MaterialCommunityIcons name="chevron-left" size={22} color={colors.textMuted} />
              </Pressable>

              <Pressable
                onPress={() => setDatePickerOpen(true)}
                className="flex-row items-center gap-2 px-3 py-1.5 rounded-xl"
                accessibilityLabel="Pick date from calendar"
              >
                <MaterialCommunityIcons
                  name="calendar-blank-outline"
                  size={17}
                  color={lowDate ? colors.warning : colors.accent}
                />
                <Text className="text-text text-sm font-medium">{dateLabel}</Text>
                <MaterialCommunityIcons name="menu-down" size={16} color={colors.textMuted} />
                {lowDate ? (
                  <Text className="text-warning text-[10px] font-bold uppercase bg-warning/20 px-1.5 py-0.5 rounded">
                    Check
                  </Text>
                ) : null}
              </Pressable>

              <Pressable
                onPress={() => {
                  void Haptics.selectionAsync();
                  setDraft({ ...draft, occurredAt: addDays(draft.occurredAt, 1) });
                }}
                className="p-2"
                accessibilityLabel="Next day"
              >
                <MaterialCommunityIcons name="chevron-right" size={22} color={colors.textMuted} />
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
                <MaterialCommunityIcons name="alert-outline" size={20} color={colors.warning} />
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

            {/* Side-by-side Color-Tinted Account & Category Cards */}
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
                    backgroundColor: `${lowCategory ? colors.warning : rightAccent}16`,
                    borderColor: lowCategory ? colors.warning : `${rightAccent}70`,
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
                      name={(activeParentCategory?.icon ?? "shape-outline") as keyof typeof MaterialCommunityIcons.glyphMap}
                      size={20}
                      color={rightAccent}
                    />
                    <Text className="text-text text-base font-medium flex-1" numberOfLines={1}>
                      {activeParentCategory?.name ?? "Category"}
                    </Text>
                  </View>
                </Pressable>
              )}
            </View>

            {/* Subcategory Pill Chips (Screenshot 2: e.g. FUEL, MAINTENANCE under BIKE) */}
            {activeSubcategories.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{
                  flexGrow: 1,
                  justifyContent: "center",
                  gap: 10,
                  paddingVertical: 2,
                }}
                className="mb-3"
              >
                {activeSubcategories.map((sub) => {
                  const isSubSelected = draft.categoryId === sub.id;
                  return (
                    <Pressable
                      key={sub.id}
                      onPress={() => {
                        void Haptics.selectionAsync();
                        setDraft({
                          ...draft,
                          categoryId: isSubSelected
                            ? (activeParentCategory?.id ?? sub.id)
                            : sub.id,
                        });
                      }}
                      className="px-4 py-2 rounded-full border"
                      style={{
                        backgroundColor: isSubSelected
                          ? `${rightAccent}2E`
                          : `${rightAccent}0D`,
                        borderColor: isSubSelected
                          ? rightAccent
                          : `${rightAccent}70`,
                      }}
                    >
                      <Text
                        className="text-xs font-semibold tracking-wide"
                        style={{ color: rightAccent }}
                      >
                        {sub.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}

            {/* Slip Attachment & AI Telemetry Strip — tap to zoom slip */}
            {draft.attachmentUri ? (
              <Pressable
                onPress={() => setSlipPreviewOpen(true)}
                className="flex-row items-center gap-3 bg-bg rounded-2xl p-2.5 border border-border mb-2"
              >
                <Image
                  source={{ uri: draft.attachmentUri }}
                  className="w-11 h-11 rounded-xl bg-surface-elevated"
                />
                <View className="flex-1">
                  <Text className="text-text text-xs font-semibold">
                    Slip Attached {draft.prefill?.cacheHit ? "• Cached" : ""} • Tap to view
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
                ) : (
                  <MaterialCommunityIcons name="magnify-plus-outline" size={18} color={colors.accent} />
                )}
              </Pressable>
            ) : null}

            {/* Big Centered Amount Display */}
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

            {/* 3-Icon Action Strip matching Screenshots 5 & 8 */}
            <View className="flex-row items-center border-y border-border py-1 mb-3">
              <Pressable
                onPress={promptScanSource}
                className="flex-1 py-2.5 items-center justify-center flex-row gap-1.5"
                accessibilityLabel="Scan receipt or bank slip"
              >
                <MaterialCommunityIcons
                  name="paperclip"
                  size={22}
                  color={draft.attachmentUri ? colors.accent : colors.textMuted}
                />
              </Pressable>

              <Pressable
                onPress={() => setShowCommentInput((v) => !v)}
                className="flex-1 py-2.5 items-center justify-center"
                accessibilityLabel="Add comment"
              >
                <MaterialCommunityIcons
                  name="comment-text-outline"
                  size={21}
                  color={
                    showCommentInput || draft.comment ? colors.accent : colors.textMuted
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
                    name="tag-outline"
                    size={21}
                    color={
                      lowMerchant
                        ? colors.warning
                        : showMerchantInput || draft.merchantRaw
                          ? colors.accent
                          : colors.textMuted
                    }
                  />
                </Pressable>
              ) : (
                <Pressable
                  onPress={() => setAdditionallyOpen(true)}
                  className="flex-1 py-2.5 items-center justify-center"
                  accessibilityLabel="Additional options"
                >
                  <MaterialCommunityIcons
                    name="dots-horizontal-circle-outline"
                    size={21}
                    color={hasExtras ? colors.accent : colors.textMuted}
                  />
                </Pressable>
              )}
            </View>

            {showMerchantInput && draft.type !== "transfer" ? (
              <View
                className={`flex-row items-center bg-bg rounded-xl px-3 py-2 mb-2.5 border ${
                  lowMerchant ? "border-warning" : "border-border"
                }`}
              >
                <MaterialCommunityIcons name="storefront-outline" size={17} color={colors.textMuted} />
                <TextInput
                  value={draft.merchantRaw}
                  onChangeText={(text) => setDraft({ ...draft, merchantRaw: text })}
                  placeholder="Merchant / Payee"
                  placeholderTextColor={colors.textMuted}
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
                placeholderTextColor={colors.textMuted}
                className="bg-bg text-text text-sm rounded-xl px-3.5 py-2.5 border border-border mb-2.5"
              />
            ) : null}

            {/* 5-Column Calculator Keypad with 2-Row Tall Blue ✓ Button (exact Screenshots 5 & 8) */}
            <View className="gap-2 mb-3">
              {KEYPAD_TOP_ROWS.map((row, rIdx) => (
                <View key={rIdx} className="flex-row gap-2">
                  {row.map((key) => {
                    const isOp = key === "÷" || key === "×";
                    return (
                      <Pressable
                        key={key}
                        onPress={() => handleKeyPress(key)}
                        onLongPress={() => {
                          if (key === "⌫") {
                            setDraft({ ...draft, amountExpression: "" });
                          }
                        }}
                        className="flex-1 h-14 rounded-2xl bg-bg items-center justify-center"
                      >
                        {key === "⌫" ? (
                          <MaterialCommunityIcons
                            name="backspace-outline"
                            size={22}
                            color={colors.text}
                          />
                        ) : key === "•••" ? (
                          <MaterialCommunityIcons
                            name="dots-horizontal-circle-outline"
                            size={24}
                            color={hasExtras ? colors.accent : colors.text}
                          />
                        ) : (
                          <Text
                            className={`font-medium ${
                              isOp ? "text-text text-2xl" : "text-text text-2xl"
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

              {/* Bottom 2 rows: left 4 cols (2x4) + right 1 col tall blue ✓ button */}
              <View className="flex-row gap-2">
                <View className="flex-[4] gap-2">
                  {KEYPAD_BOTTOM_LEFT_ROWS.map((row, rIdx) => (
                    <View key={rIdx} className="flex-row gap-2">
                      {row.map((key) => {
                        const isCurr = key === "CURR";
                        return (
                          <Pressable
                            key={key}
                            onPress={() => handleKeyPress(key)}
                            className="flex-1 h-14 rounded-2xl bg-bg items-center justify-center"
                          >
                            <Text
                              className={
                                isCurr
                                  ? "text-text text-base font-medium"
                                  : "text-text text-2xl font-medium"
                              }
                            >
                              {isCurr ? draft.currency : key}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  ))}
                </View>

                <Pressable
                  onPress={() => handleKeyPress("✓")}
                  onLongPress={handleEvaluateInline}
                  className="flex-1 rounded-2xl items-center justify-center"
                  style={{ backgroundColor: colors.confirmBg }}
                  accessibilityLabel={draft.id ? "Save entry" : "Confirm entry"}
                >
                  <MaterialCommunityIcons name="check" size={28} color={colors.confirmText} />
                </Pressable>
              </View>
            </View>

            {draft.id ? (
              <Pressable
                onPress={handleDeleteEntry}
                className="w-full py-3.5 rounded-full bg-expense/20 border border-expense/50 items-center justify-center mt-1"
              >
                <Text className="text-expense font-bold text-base">Delete</Text>
              </Pressable>
            ) : null}
          </BottomSheetScrollView>
        </KeyboardAvoidingView>
      </BottomSheet>

      {/* Interactive Calendar Picker for Transaction Date */}
      <CalendarPickerModal
        mode="single"
        visible={datePickerOpen}
        title="Transaction date"
        selectedDate={draft.occurredAt}
        onSelectDate={(iso) => setDraft({ ...draft, occurredAt: iso })}
        onClose={() => setDatePickerOpen(false)}
      />

      {/* Full-Screen Slip Image Preview Modal */}
      <Modal
        visible={slipPreviewOpen && Boolean(draft.attachmentUri)}
        transparent
        animationType="fade"
        onRequestClose={() => setSlipPreviewOpen(false)}
      >
        <View style={themeVars} className="flex-1 bg-black/95 justify-center items-center p-4">
          <Pressable
            onPress={() => setSlipPreviewOpen(false)}
            className="absolute top-12 right-5 z-10 w-10 h-10 rounded-full bg-surface items-center justify-center border border-border"
            accessibilityLabel="Close slip preview"
          >
            <MaterialCommunityIcons name="close" size={22} color={colors.text} />
          </Pressable>
          {draft.attachmentUri ? (
            <Image
              source={{ uri: draft.attachmentUri }}
              resizeMode="contain"
              className="w-full h-[80%] rounded-2xl"
            />
          ) : null}
        </View>
      </Modal>

      {/* Account Picker Sheet */}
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
          style={themeVars}
          className="flex-1 bg-black/70 justify-end"
          onPress={() => setCategoryPickerOpen(false)}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={{ paddingBottom: Math.max(insets.bottom, 16) + 16 }}
            className="bg-surface rounded-t-3xl border-t border-border p-5 max-h-[75%]"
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

      {/* "Additionally" Sub-Sheet */}
      <Modal
        visible={additionallyOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setAdditionallyOpen(false)}
      >
        <Pressable
          style={themeVars}
          className="flex-1 bg-black/70 justify-end"
          onPress={() => setAdditionallyOpen(false)}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={{ paddingBottom: Math.max(insets.bottom, 16) + 16 }}
            className="bg-surface rounded-t-3xl border-t border-border px-5 pt-3"
          >
            <View className="w-10 h-1 rounded-full bg-border self-center mb-4" />
            <Text className="text-text text-xl font-semibold text-center mb-5">
              Additionally
            </Text>

            <View className="gap-3">
              <Pressable
                onPress={handleFillMax}
                className="flex-row items-center gap-3.5 bg-bg rounded-2xl p-4 border border-border"
              >
                <MaterialCommunityIcons
                  name="credit-card-off-outline"
                  size={22}
                  color={colors.text}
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
                  color={colors.textMuted}
                />
              </Pressable>

              <View className="bg-bg rounded-2xl p-4 border border-border">
                <View className="flex-row items-center gap-3.5 mb-2">
                  <MaterialCommunityIcons name="bank-outline" size={22} color={colors.text} />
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
                  placeholderTextColor={colors.textMuted}
                  className="bg-surface text-text text-sm rounded-xl px-3.5 py-2.5 border border-border"
                />
              </View>

              <View className="bg-bg rounded-2xl p-4 border border-border">
                <View className="flex-row items-center gap-3.5 mb-2">
                  <MaterialCommunityIcons name="percent-outline" size={22} color={colors.text} />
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
                  placeholderTextColor={colors.textMuted}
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
