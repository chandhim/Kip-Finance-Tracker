import { MaterialCommunityIcons } from "@expo/vector-icons";
import React, { useMemo, useState } from "react";
import { Alert, Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { PROTECTED_CATEGORY_NAMES } from "../../db/seed";
import { formatMoney } from "../../domain/money";
import type { CategoryKind } from "../../domain/types";
import { useLedgerStore } from "../../store/useLedgerStore";
import { OverallBalanceHeader } from "../../ui/OverallBalanceHeader";
import { useTheme } from "../../ui/theme";
import { TimeIntervalBar } from "../../ui/TimeIntervalPicker";
import { useSlipScanner } from "../../ui/useSlipScanner";

const COLOR_SWATCHES = [
  "#818CF8",
  "#F472B6",
  "#38BDF8",
  "#34D399",
  "#FBBF24",
  "#FB923C",
  "#F87171",
  "#A78BFA",
];

const ICON_OPTIONS = [
  "tag-outline",
  "cart",
  "silverware-fork-knife",
  "gas-station",
  "bus",
  "flash",
  "cellphone",
  "shopping",
  "medical-bag",
  "home-outline",
  "briefcase-outline",
  "gift-outline",
];

export default function CategoriesScreen() {
  const { colors, themeVars } = useTheme();
  const categories = useLedgerStore((s) => s.categories);
  const expenseStats = useLedgerStore((s) => s.expenseStats);
  const incomeStats = useLedgerStore((s) => s.incomeStats);
  const periodExpenseMinor = useLedgerStore((s) => s.periodExpenseMinor);
  const periodIncomeMinor = useLedgerStore((s) => s.periodIncomeMinor);
  const settings = useLedgerStore((s) => s.settings);
  const openNewEntry = useLedgerStore((s) => s.openNewEntry);
  const createCategory = useLedgerStore((s) => s.createCategory);
  const deleteCategory = useLedgerStore((s) => s.deleteCategory);
  const showToast = useLedgerStore((s) => s.showToast);

  const { promptScanSource } = useSlipScanner();

  const [kind, setKind] = useState<CategoryKind>("expense");
  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newIcon, setNewIcon] = useState("tag-outline");
  const [newColor, setNewColor] = useState(COLOR_SWATCHES[0]);

  const filtered = categories.filter((c) => c.kind === kind);

  const totalsByCategoryId = useMemo(() => {
    const map = new Map<string, number>();
    const activeStats = kind === "expense" ? expenseStats : incomeStats;
    for (const s of activeStats) {
      map.set(s.categoryId, s.totalMinor);
    }
    return map;
  }, [kind, expenseStats, incomeStats]);

  const formatAmount = (minor: number) =>
    formatMoney(minor, settings.currency, {
      hideValue: settings.hideBalances,
      showDecimals: false,
    });

  const handleAdd = () => {
    if (!newName.trim()) {
      showToast("Category name is required.", "error");
      return;
    }
    try {
      createCategory({
        name: newName.trim(),
        kind,
        icon: newIcon,
        color: newColor,
      });
      setNewName("");
      setAddOpen(false);
    } catch {
      showToast("Category name already exists.", "error");
    }
  };

  const handleLongPress = (id: string, name: string) => {
    if (PROTECTED_CATEGORY_NAMES.has(name)) {
      showToast(`"${name}" is a protected fallback category.`, "info");
      return;
    }
    Alert.alert("Delete Category", `Delete "${name}"?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => deleteCategory(id),
      },
    ]);
  };

  return (
    <SafeAreaView className="flex-1 bg-bg" edges={["top"]}>
      <OverallBalanceHeader
        rightIcon="camera-outline"
        onRightPress={promptScanSource}
        rightAccessibilityLabel="Scan slip"
      />

      <TimeIntervalBar />

      {/* Segmented Expenses / Incomes Switcher with Live Totals (exact Screenshot 12) */}
      <View className="px-4 mt-2 mb-4">
        <View className="flex-row bg-surface rounded-2xl p-1.5 border border-border/60">
          <Pressable
            onPress={() => setKind("expense")}
            className={`flex-1 py-3 px-2 rounded-xl items-center ${
              kind === "expense" ? "bg-bg" : ""
            }`}
          >
            <Text
              className={`text-xs font-medium mb-1 ${
                kind === "expense" ? "text-text" : "text-text-muted"
              }`}
            >
              Expenses
            </Text>
            <Text className="text-expense text-lg font-semibold" numberOfLines={1}>
              {formatAmount(periodExpenseMinor)}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setKind("income")}
            className={`flex-1 py-3 px-2 rounded-xl items-center ${
              kind === "income" ? "bg-bg" : ""
            }`}
          >
            <Text
              className={`text-xs font-medium mb-1 ${
                kind === "income" ? "text-text" : "text-text-muted"
              }`}
            >
              Incomes
            </Text>
            <Text className="text-income text-lg font-semibold" numberOfLines={1}>
              {formatAmount(periodIncomeMinor)}
            </Text>
          </Pressable>
        </View>
      </View>

      {/* 2-Column Category Grid Cards (exact Screenshot 12 layout) */}
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 96 }}
        showsVerticalScrollIndicator={false}
      >
        <View className="flex-row flex-wrap justify-between gap-y-3">
          {filtered.map((cat) => {
            const spentMinor = totalsByCategoryId.get(cat.id) ?? 0;
            return (
              <Pressable
                key={cat.id}
                onPress={() => openNewEntry({ type: kind, categoryId: cat.id })}
                onLongPress={() => handleLongPress(cat.id, cat.name)}
                className="w-[48.5%] flex-row items-center gap-3 bg-bg rounded-2xl p-3 border border-border"
              >
                <View
                  className="w-11 h-11 rounded-xl items-center justify-center"
                  style={{ backgroundColor: `${cat.color}1E` }}
                >
                  <MaterialCommunityIcons
                    name={cat.icon as keyof typeof MaterialCommunityIcons.glyphMap}
                    size={21}
                    color={cat.color}
                  />
                </View>
                <View className="flex-1">
                  <Text className="text-text text-sm font-medium" numberOfLines={1}>
                    {cat.name}
                  </Text>
                  <Text
                    className="text-sm font-semibold mt-0.5"
                    style={{
                      color: spentMinor > 0 ? cat.color : colors.textMuted,
                    }}
                    numberOfLines={1}
                  >
                    {formatAmount(spentMinor)}
                  </Text>
                </View>
              </Pressable>
            );
          })}

          {/* Dashed "+ Add" tile matching Screenshot 12 */}
          <Pressable
            onPress={() => setAddOpen(true)}
            className="w-[48.5%] flex-row items-center gap-3 rounded-2xl p-3 border border-dashed border-border"
          >
            <View className="w-11 h-11 rounded-xl bg-surface items-center justify-center">
              <MaterialCommunityIcons name="plus" size={21} color={colors.textMuted} />
            </View>
            <Text className="text-text-muted text-sm font-medium">Add</Text>
          </Pressable>
        </View>
      </ScrollView>

      {/* Add Category Modal */}
      <Modal
        visible={addOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setAddOpen(false)}
      >
        <View style={themeVars} className="flex-1 bg-black/75 items-center justify-center px-5">
          <View className="w-full max-w-md bg-surface rounded-3xl border border-border p-5">
            <Text className="text-text text-xl font-semibold mb-4">
              New {kind === "expense" ? "Expense" : "Income"} Category
            </Text>
            <TextInput
              value={newName}
              onChangeText={setNewName}
              placeholder="Category name"
              placeholderTextColor={colors.textMuted}
              className="bg-bg text-text rounded-2xl px-4 py-3 border border-border mb-4"
            />
            <Text className="text-text-muted text-xs mb-2">Color</Text>
            <View className="flex-row flex-wrap gap-2.5 mb-4">
              {COLOR_SWATCHES.map((c) => (
                <Pressable
                  key={c}
                  onPress={() => setNewColor(c)}
                  className="w-8 h-8 rounded-full"
                  style={{
                    backgroundColor: c,
                    borderWidth: newColor === c ? 3 : 0,
                    borderColor: colors.text,
                  }}
                />
              ))}
            </View>
            <Text className="text-text-muted text-xs mb-2">Icon</Text>
            <View className="flex-row flex-wrap gap-2 mb-5">
              {ICON_OPTIONS.map((ic) => (
                <Pressable
                  key={ic}
                  onPress={() => setNewIcon(ic)}
                  className={`w-10 h-10 rounded-xl items-center justify-center border ${
                    newIcon === ic
                      ? "bg-surface-active border-accent"
                      : "bg-bg border-border"
                  }`}
                >
                  <MaterialCommunityIcons
                    name={ic as keyof typeof MaterialCommunityIcons.glyphMap}
                    size={20}
                    color={newIcon === ic ? colors.accent : colors.textMuted}
                  />
                </Pressable>
              ))}
            </View>
            <View className="flex-row gap-3">
              <Pressable
                onPress={() => setAddOpen(false)}
                className="flex-1 py-3.5 rounded-full bg-surface-elevated items-center"
              >
                <Text className="text-text-muted font-semibold">Cancel</Text>
              </Pressable>
              <Pressable
                onPress={handleAdd}
                className="flex-1 py-3.5 rounded-full bg-accent items-center"
              >
                <Text className="text-bg font-bold">Save</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
