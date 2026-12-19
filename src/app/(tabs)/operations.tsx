import { MaterialCommunityIcons } from "@expo/vector-icons";
import { FlashList } from "@shopify/flash-list";
import React, { useMemo, useState } from "react";
import { Image, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import ReanimatedSwipeable from "react-native-gesture-handler/ReanimatedSwipeable";
import { SafeAreaView } from "react-native-safe-area-context";
import { formatDisplayDate } from "../../domain/dates";
import { formatMoney } from "../../domain/money";
import type { ScanQueueRow, TransactionWithDetails } from "../../domain/types";
import { useLedgerStore } from "../../store/useLedgerStore";
import { OverallBalanceHeader } from "../../ui/OverallBalanceHeader";
import { useTheme } from "../../ui/theme";
import { TimeIntervalBar } from "../../ui/TimeIntervalPicker";
import { useSlipScanner } from "../../ui/useSlipScanner";

type ListRow =
  | { kind: "header"; id: string; date: string; netMinor: number }
  | { kind: "tx"; id: string; tx: TransactionWithDetails };

type OperationsFilter = "all" | "expense" | "income" | "transfer" | "scanned";

export default function OperationsScreen() {
  const { colors } = useTheme();
  const transactions = useLedgerStore((s) => s.transactions);
  const readyQueueItems = useLedgerStore((s) => s.readyQueueItems);
  const pendingQueueCount = useLedgerStore((s) => s.pendingQueueCount);
  const settings = useLedgerStore((s) => s.settings);
  const openNewEntry = useLedgerStore((s) => s.openNewEntry);
  const openEditEntry = useLedgerStore((s) => s.openEditEntry);
  const openQueueItemForReview = useLedgerStore((s) => s.openQueueItemForReview);
  const discardQueueItem = useLedgerStore((s) => s.discardQueueItem);
  const deleteTransactionWithUndo = useLedgerStore((s) => s.deleteTransactionWithUndo);

  const { promptScanSource } = useSlipScanner();

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [filter, setFilter] = useState<OperationsFilter>("all");

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (filter === "expense" && tx.type !== "expense") return false;
      if (filter === "income" && tx.type !== "income") return false;
      if (filter === "transfer" && tx.type !== "transfer") return false;
      if (filter === "scanned" && tx.source === "manual" && !tx.attachmentUri) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        tx.merchantNormalized,
        tx.parentCategoryName,
        tx.categoryName,
        tx.accountName,
        tx.toAccountName,
        tx.comment,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [transactions, searchQuery, filter]);

  const rows = useMemo<ListRow[]>(() => {
    const grouped = new Map<string, TransactionWithDetails[]>();
    for (const tx of filteredTransactions) {
      const list = grouped.get(tx.occurredAt) ?? [];
      list.push(tx);
      grouped.set(tx.occurredAt, list);
    }
    const flat: ListRow[] = [];
    for (const [date, items] of grouped.entries()) {
      const netMinor = items.reduce((sum, tx) => {
        if (tx.type === "income") {
          return sum + tx.amountMinor;
        }
        if (tx.type === "expense") {
          return sum - tx.amountMinor;
        }
        return sum;
      }, 0);
      flat.push({ kind: "header", id: `hdr_${date}`, date, netMinor });
      for (const tx of items) {
        flat.push({ kind: "tx", id: tx.id, tx });
      }
    }
    return flat;
  }, [filteredTransactions]);

  const renderQueueCard = (item: ScanQueueRow) => (
    <View
      key={item.id}
      className="flex-row items-center gap-3 bg-surface rounded-2xl p-3.5 border border-warning/60 mb-2.5"
    >
      <Image
        source={{ uri: item.imageUri }}
        className="w-12 h-12 rounded-xl bg-surface-elevated"
      />
      <View className="flex-1">
        <View className="flex-row items-center gap-1.5">
          <View className="w-2 h-2 rounded-full bg-warning" />
          <Text className="text-warning text-xs font-bold uppercase">
            Ready to review
          </Text>
        </View>
        <Text className="text-text-muted text-xs mt-0.5" numberOfLines={1}>
          Extracted from offline queue • tap to confirm
        </Text>
      </View>
      <Pressable
        onPress={() => discardQueueItem(item)}
        className="p-2 rounded-xl bg-bg border border-border"
        accessibilityLabel="Discard queued scan"
      >
        <MaterialCommunityIcons name="delete-outline" size={18} color={colors.textMuted} />
      </Pressable>
      <Pressable
        onPress={() => openQueueItemForReview(item)}
        className="px-3.5 py-2 rounded-full bg-accent"
      >
        <Text className="text-bg text-xs font-bold">Review</Text>
      </Pressable>
    </View>
  );

  const renderItem = ({ item }: { item: ListRow }) => {
    if (item.kind === "header") {
      return (
        <View className="flex-row items-center justify-between pt-4 pb-2 px-1">
          <Text className="text-text-muted text-xs font-semibold uppercase tracking-wider">
            {formatDisplayDate(item.date)}
          </Text>
          <Text
            className="text-xs font-semibold"
            style={{
              color:
                item.netMinor < 0
                  ? colors.expense
                  : item.netMinor > 0
                    ? colors.income
                    : colors.textMuted,
            }}
          >
            {formatMoney(item.netMinor, settings.currency, {
              signed: true,
              hideValue: settings.hideBalances,
              showDecimals: false,
            })}
          </Text>
        </View>
      );
    }

    const tx = item.tx;
    const isTransfer = tx.type === "transfer";
    const amountColor =
      tx.type === "income"
        ? colors.income
        : tx.type === "expense"
          ? colors.expense
          : colors.accent;
    const signPrefix = tx.type === "income" ? "+" : tx.type === "expense" ? "-" : "";

    const renderRightActions = () => (
      <Pressable
        onPress={() => deleteTransactionWithUndo(tx.id)}
        className="bg-expense justify-center items-center px-5 rounded-2xl mb-2.5 ml-2"
      >
        <MaterialCommunityIcons name="trash-can-outline" size={21} color={colors.bg} />
        <Text className="text-bg text-[10px] font-bold mt-0.5">Delete</Text>
      </Pressable>
    );

    return (
      <ReanimatedSwipeable renderRightActions={renderRightActions}>
        <Pressable
          onPress={() => openEditEntry(tx)}
          className="flex-row items-center justify-between bg-bg rounded-2xl p-3.5 border border-border mb-2.5"
        >
          <View className="flex-row items-center gap-3 flex-1 mr-2">
            <View
              className="w-11 h-11 rounded-xl items-center justify-center"
              style={{
                backgroundColor: isTransfer
                  ? `${colors.accent}1E`
                  : `${tx.categoryColor ?? colors.accent}1E`,
              }}
            >
              <MaterialCommunityIcons
                name={
                  isTransfer
                    ? "swap-horizontal"
                    : ((tx.categoryIcon ?? "tag-outline") as keyof typeof MaterialCommunityIcons.glyphMap)
                }
                size={21}
                color={isTransfer ? colors.accent : (tx.categoryColor ?? colors.accent)}
              />
            </View>
            <View className="flex-1">
              <View className="flex-row items-center gap-1.5">
                <Text className="text-text text-sm font-medium" numberOfLines={1}>
                  {isTransfer
                    ? `${tx.accountName} → ${tx.toAccountName ?? ""}`
                    : tx.merchantNormalized || tx.categoryName || "Entry"}
                </Text>
                {tx.attachmentUri || tx.source !== "manual" ? (
                  <Text className="text-xs" accessibilityLabel="Scanned slip attached">
                    📎
                  </Text>
                ) : null}
              </View>
              <Text className="text-text-muted text-xs mt-0.5" numberOfLines={1}>
                {isTransfer
                  ? "Transfer"
                  : `${
                      tx.parentCategoryName
                        ? `${tx.parentCategoryName} / ${tx.categoryName ?? ""}`
                        : (tx.categoryName ?? "Uncategorized")
                    } • ${tx.accountName}`}
                {tx.comment ? ` • ${tx.comment}` : ""}
              </Text>
            </View>
          </View>

          <View className="items-end">
            <Text className="text-sm font-semibold" style={{ color: amountColor }}>
              {signPrefix}
              {formatMoney(tx.amountMinor, tx.currency, {
                hideValue: settings.hideBalances,
                showDecimals: false,
              })}
            </Text>
            {tx.taxMinor > 0 || tx.feeMinor > 0 ? (
              <Text className="text-text-muted text-[10px]">incl. tax/fee</Text>
            ) : null}
          </View>
        </Pressable>
      </ReanimatedSwipeable>
    );
  };

  return (
    <SafeAreaView className="flex-1 bg-bg" edges={["top"]}>
      <OverallBalanceHeader
        leftIcon={searchOpen ? "close" : "magnify"}
        onLeftPress={() => {
          if (searchOpen) {
            setSearchQuery("");
            setFilter("all");
          }
          setSearchOpen((v) => !v);
        }}
        leftAccessibilityLabel="Search and filter operations"
        rightIcon="camera-outline"
        onRightPress={promptScanSource}
        rightAccessibilityLabel="Scan slip"
      />

      <TimeIntervalBar />

      {searchOpen ? (
        <View className="px-4 pt-1 pb-2 gap-2">
          <View className="flex-row items-center bg-surface rounded-2xl px-3.5 py-2 border border-border">
            <MaterialCommunityIcons name="magnify" size={18} color={colors.textMuted} />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search merchant, category, account, note..."
              placeholderTextColor={colors.textMuted}
              className="flex-1 text-text text-sm ml-2 py-0.5"
            />
            {searchQuery.length > 0 ? (
              <Pressable onPress={() => setSearchQuery("")}>
                <MaterialCommunityIcons name="close-circle" size={17} color={colors.textMuted} />
              </Pressable>
            ) : null}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View className="flex-row gap-2">
              {(
                [
                  ["all", "All"],
                  ["expense", "Expenses"],
                  ["income", "Incomes"],
                  ["transfer", "Transfers"],
                  ["scanned", "📎 Scanned"],
                ] as const
              ).map(([key, label]) => {
                const active = filter === key;
                return (
                  <Pressable
                    key={key}
                    onPress={() => setFilter(key)}
                    className={`px-3.5 py-1.5 rounded-full border ${
                      active
                        ? "bg-surface-active border-accent"
                        : "bg-surface border-border"
                    }`}
                  >
                    <Text
                      className={`text-xs font-semibold ${
                        active ? "text-accent" : "text-text-muted"
                      }`}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
        </View>
      ) : null}

      <View className="flex-1 px-4 mt-1">
        <FlashList
          data={rows}
          keyExtractor={(item) => item.id}
          getItemType={(item) => item.kind}
          renderItem={renderItem}
          contentContainerStyle={{ paddingBottom: 100 }}
          ListHeaderComponent={
            readyQueueItems.length > 0 || pendingQueueCount > 0 ? (
              <View className="pt-2">
                {pendingQueueCount > 0 ? (
                  <View className="flex-row items-center gap-2.5 bg-surface rounded-2xl px-4 py-3 border border-border mb-2.5">
                    <MaterialCommunityIcons
                      name="clock-outline"
                      size={18}
                      color={colors.accent}
                    />
                    <Text className="text-text-muted text-xs flex-1">
                      {pendingQueueCount} slip(s) queued for AI extraction when online
                    </Text>
                  </View>
                ) : null}
                {readyQueueItems.map(renderQueueCard)}
              </View>
            ) : null
          }
          ListEmptyComponent={
            <View className="items-center justify-center py-20">
              <View className="w-16 h-16 rounded-2xl bg-surface items-center justify-center border border-border mb-3">
                <MaterialCommunityIcons
                  name="receipt-text-outline"
                  size={32}
                  color={colors.textMuted}
                />
              </View>
              <Text className="text-text text-base font-medium">
                No operations yet
              </Text>
              <Text className="text-text-muted text-xs mt-1 text-center px-8">
                Tap + to add manually or tap the camera icon to scan a receipt or bank slip
              </Text>
            </View>
          }
        />
      </View>

      {/* FAB */}
      <Pressable
        onPress={() => openNewEntry({ type: "expense" })}
        className="absolute bottom-5 right-5 w-14 h-14 rounded-2xl bg-accent items-center justify-center shadow-lg"
        accessibilityLabel="Add transaction"
      >
        <MaterialCommunityIcons name="plus" size={28} color={colors.bg} />
      </Pressable>
    </SafeAreaView>
  );
}
