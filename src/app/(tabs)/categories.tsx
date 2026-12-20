import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Rect } from "react-native-svg";
import { PROTECTED_CATEGORY_NAMES } from "../../db/seed";
import { formatMoney } from "../../domain/money";
import type { Category, CategoryKind, CategoryStatRow } from "../../domain/types";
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
  "#2DD4BF",
  "#84CC16",
  "#E879F9",
  "#60A5FA",
] as const;

const ICON_OPTIONS: readonly (keyof typeof MaterialCommunityIcons.glyphMap)[] = [
  // Food & Drink
  "silverware-fork-knife",
  "cart",
  "coffee-outline",
  "food-outline",
  "pizza",
  "glass-cocktail",
  // Transport & Travel
  "car-outline",
  "motorbike",
  "gas-station",
  "bus",
  "train",
  "airplane",
  "taxi",
  "bicycle",
  "map-marker-outline",
  // Home & Bills
  "home-outline",
  "flash",
  "water-outline",
  "wifi",
  "cellphone",
  "television",
  "sofa-outline",
  "wrench-outline",
  // Shopping & Lifestyle
  "shopping",
  "tshirt-crew-outline",
  "shoe-sneaker",
  "laptop",
  "headphones",
  "watch",
  "content-cut",
  "gift-outline",
  // Health & Fitness
  "medical-bag",
  "pill",
  "heart-pulse",
  "dumbbell",
  "run",
  "tooth-outline",
  // Entertainment & Hobbies
  "movie-open-outline",
  "music",
  "gamepad-variant-outline",
  "camera-outline",
  "ticket-outline",
  "paw",
  // Education & Work
  "school-outline",
  "book-open-variant",
  "briefcase-outline",
  // Finance & Income
  "cash-multiple",
  "bank-outline",
  "credit-card-outline",
  "piggy-bank-outline",
  "chart-line",
  "trending-up",
  "shield-check-outline",
  "receipt-text-outline",
  "hand-heart-outline",
  "tag-outline",
];

function SplitProgressBar({
  percentage,
  color,
  trackColor,
}: {
  percentage: number;
  color: string;
  trackColor: string;
}) {
  const pct = Math.min(100, Math.max(0, percentage));
  const totalTrack = 196;
  const fillW = pct > 0 ? Math.max(10, (pct / 100) * totalTrack) : 0;
  const gap = fillW > 0 && fillW < totalTrack - 8 ? 5 : 0;
  const remX = fillW + gap;
  const remW = Math.max(0, totalTrack - remX);

  return (
    <Svg height={10} width="100%" viewBox={`0 0 ${totalTrack} 10`}>
      {fillW > 0 ? (
        <Rect x={0} y={1} width={fillW} height={8} rx={4} fill={color} />
      ) : null}
      {remW > 4 ? (
        <>
          <Rect x={remX} y={1} width={remW} height={8} rx={4} fill={trackColor} />
          <Circle cx={totalTrack - 4} cy={5} r={2} fill={color} />
        </>
      ) : null}
    </Svg>
  );
}

export default function CategoriesScreen() {
  const { colors, themeVars } = useTheme();
  const insets = useSafeAreaInsets();
  const categories = useLedgerStore((s) => s.categories);
  const expenseStats = useLedgerStore((s) => s.expenseStats);
  const incomeStats = useLedgerStore((s) => s.incomeStats);
  const periodExpenseMinor = useLedgerStore((s) => s.periodExpenseMinor);
  const periodIncomeMinor = useLedgerStore((s) => s.periodIncomeMinor);
  const settings = useLedgerStore((s) => s.settings);
  const openNewEntry = useLedgerStore((s) => s.openNewEntry);
  const createCategory = useLedgerStore((s) => s.createCategory);
  const updateCategory = useLedgerStore((s) => s.updateCategory);
  const deleteCategory = useLedgerStore((s) => s.deleteCategory);
  const showToast = useLedgerStore((s) => s.showToast);

  const { promptScanSource } = useSlipScanner();

  const [kind, setKind] = useState<CategoryKind>("expense");

  // Detail bottom sheet (Screenshot 1)
  const [detailCategoryId, setDetailCategoryId] = useState<string | null>(null);

  // Create / Edit modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [formName, setFormName] = useState("");
  const [formIcon, setFormIcon] =
    useState<keyof typeof MaterialCommunityIcons.glyphMap>("tag-outline");
  const [formColor, setFormColor] = useState<string>(COLOR_SWATCHES[0]);
  const [formParentId, setFormParentId] = useState<string | null>(null);
  const [newSubName, setNewSubName] = useState("");

  const topLevelCategories = useMemo(
    () => categories.filter((c) => c.kind === kind && !c.parentId),
    [categories, kind],
  );

  const subcategoriesByParent = useMemo(() => {
    const map = new Map<string, Category[]>();
    for (const c of categories) {
      if (c.parentId) {
        const list = map.get(c.parentId) ?? [];
        list.push(c);
        map.set(c.parentId, list);
      }
    }
    return map;
  }, [categories]);

  const statsByCategoryId = useMemo(() => {
    const map = new Map<string, CategoryStatRow>();
    const activeStats = kind === "expense" ? expenseStats : incomeStats;
    for (const s of activeStats) {
      map.set(s.categoryId, s);
    }
    return map;
  }, [kind, expenseStats, incomeStats]);

  const detailCategory = useMemo(
    () =>
      detailCategoryId
        ? categories.find((c) => c.id === detailCategoryId) ?? null
        : null,
    [categories, detailCategoryId],
  );

  const detailStat = detailCategory
    ? statsByCategoryId.get(detailCategory.id) ?? null
    : null;

  const detailSubcategories = useMemo(() => {
    if (!detailCategory) return [];
    const defs = subcategoriesByParent.get(detailCategory.id) ?? [];
    const statSubs = new Map<string, CategoryStatRow>(
      (detailStat?.subcategories ?? []).map((s) => [s.categoryId, s]),
    );
    return defs
      .map((sub) => {
        const st = statSubs.get(sub.id);
        return {
          category: sub,
          totalMinor: st?.totalMinor ?? 0,
          txCount: st?.txCount ?? 0,
          percentage: st?.percentage ?? 0,
        };
      })
      .sort((a, b) => b.totalMinor - a.totalMinor);
  }, [detailCategory, subcategoriesByParent, detailStat]);

  const editingCategory = useMemo(
    () =>
      editingCategoryId
        ? categories.find((c) => c.id === editingCategoryId) ?? null
        : null,
    [categories, editingCategoryId],
  );

  const editingSubcategories = useMemo(
    () =>
      editingCategory ? subcategoriesByParent.get(editingCategory.id) ?? [] : [],
    [editingCategory, subcategoriesByParent],
  );

  const formatAmount = (minor: number) =>
    formatMoney(minor, settings.currency, {
      hideValue: settings.hideBalances,
      showDecimals: false,
    });

  const openCreateModal = (parentId: string | null = null) => {
    const parent = parentId ? categories.find((c) => c.id === parentId) : null;
    setEditingCategoryId(null);
    setFormName("");
    setFormIcon(
      (parent?.icon as keyof typeof MaterialCommunityIcons.glyphMap) ??
        "tag-outline",
    );
    setFormColor(parent?.color ?? COLOR_SWATCHES[0]);
    setFormParentId(parentId);
    setNewSubName("");
    setEditorOpen(true);
  };

  const openEditModal = (cat: Category) => {
    setDetailCategoryId(null);
    setEditingCategoryId(cat.id);
    setFormName(cat.name);
    setFormIcon(cat.icon as keyof typeof MaterialCommunityIcons.glyphMap);
    setFormColor(cat.color);
    setFormParentId(cat.parentId ?? null);
    setNewSubName("");
    setEditorOpen(true);
  };

  const handleSaveEditor = () => {
    if (!formName.trim()) {
      showToast("Category name is required.", "error");
      return;
    }
    try {
      if (editingCategoryId) {
        updateCategory(editingCategoryId, {
          name: formName.trim(),
          icon: formIcon,
          color: formColor,
        });
      } else {
        createCategory({
          name: formName.trim(),
          kind,
          icon: formIcon,
          color: formColor,
          parentId: formParentId,
        });
      }
      setFormName("");
      setEditingCategoryId(null);
      setEditorOpen(false);
    } catch {
      showToast("Category name already exists.", "error");
    }
  };

  const handleAddInlineSubcategory = () => {
    if (!editingCategory) return;
    const trimmed = newSubName.trim();
    if (!trimmed) {
      showToast("Enter a subcategory name.", "error");
      return;
    }
    try {
      createCategory({
        name: trimmed,
        kind: editingCategory.kind,
        icon: formIcon,
        color: formColor,
        parentId: editingCategory.id,
      });
      setNewSubName("");
    } catch {
      showToast("Subcategory name already exists.", "error");
    }
  };

  const confirmDelete = (id: string, name: string, closeModals = false) => {
    if (PROTECTED_CATEGORY_NAMES.has(name)) {
      showToast(`"${name}" is a protected fallback category.`, "info");
      return;
    }
    Alert.alert(
      "Delete Category",
      `Delete "${name}"? Existing transactions will be safely reassigned.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            deleteCategory(id);
            if (closeModals) {
              setEditorOpen(false);
              setDetailCategoryId(null);
            }
          },
        },
      ],
    );
  };

  return (
    <SafeAreaView className="flex-1 bg-bg" edges={["top"]}>
      <OverallBalanceHeader
        rightIcon="camera-outline"
        onRightPress={promptScanSource}
        rightAccessibilityLabel="Scan slip"
      />

      <TimeIntervalBar />

      {/* Segmented Expenses / Incomes Switcher with Live Totals */}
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

      {/* 2-Column Main Category Grid Cards */}
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 96 }}
        showsVerticalScrollIndicator={false}
      >
        <View className="flex-row flex-wrap justify-between gap-y-3">
          {topLevelCategories.map((cat) => {
            const stat = statsByCategoryId.get(cat.id);
            const spentMinor = stat?.totalMinor ?? 0;
            const subCount = (subcategoriesByParent.get(cat.id) ?? []).length;
            return (
              <Pressable
                key={cat.id}
                onPress={() => setDetailCategoryId(cat.id)}
                onLongPress={() => openEditModal(cat)}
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
                  <View className="flex-row items-center gap-1">
                    <Text
                      className="text-text text-sm font-medium flex-1"
                      numberOfLines={1}
                    >
                      {cat.name}
                    </Text>
                    {subCount > 0 ? (
                      <View className="px-1.5 py-0.5 rounded-full bg-surface-elevated">
                        <Text className="text-text-muted text-[9px] font-semibold">
                          +{subCount}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text
                    className="text-sm font-semibold mt-0.5"
                    style={{ color: spentMinor > 0 ? cat.color : colors.textMuted }}
                    numberOfLines={1}
                  >
                    {formatAmount(spentMinor)}
                  </Text>
                </View>
              </Pressable>
            );
          })}

          {/* Dashed "+ Add" tile */}
          <Pressable
            onPress={() => openCreateModal(null)}
            className="w-[48.5%] flex-row items-center gap-3 rounded-2xl p-3 border border-dashed border-border"
          >
            <View className="w-11 h-11 rounded-xl bg-surface items-center justify-center">
              <MaterialCommunityIcons name="plus" size={21} color={colors.textMuted} />
            </View>
            <Text className="text-text-muted text-sm font-medium">Add</Text>
          </Pressable>
        </View>
      </ScrollView>

      {/* Category Detail Bottom Sheet (Exact Screenshot 1: BIKE + Subcategories + Edit / Operations) */}
      <Modal
        visible={Boolean(detailCategory)}
        transparent
        animationType="slide"
        onRequestClose={() => setDetailCategoryId(null)}
      >
        <Pressable
          style={themeVars}
          className="flex-1 bg-black/70 justify-end"
          onPress={() => setDetailCategoryId(null)}
        >
          {detailCategory ? (
            <Pressable
              onPress={(e) => e.stopPropagation()}
              style={{ paddingBottom: Math.max(insets.bottom, 16) + 12 }}
              className="bg-surface rounded-t-3xl border-t border-border px-5 pt-4 max-h-[82%]"
            >
              <View className="w-10 h-1 rounded-full bg-border self-center mb-4" />

              {/* Category Title Row */}
              <View className="flex-row items-center gap-3.5 mb-5">
                <View
                  className="w-12 h-12 rounded-2xl items-center justify-center"
                  style={{ backgroundColor: `${detailCategory.color}22` }}
                >
                  <MaterialCommunityIcons
                    name={detailCategory.icon as keyof typeof MaterialCommunityIcons.glyphMap}
                    size={24}
                    color={detailCategory.color}
                  />
                </View>
                <Text className="text-text text-xl font-semibold flex-1" numberOfLines={1}>
                  {detailCategory.name}
                </Text>
              </View>

              {/* Parent Roll-Up Summary Row + Progress Bar */}
              <View className="mb-5">
                <View className="flex-row items-center justify-between mb-2">
                  <Text className="text-text-muted text-sm">
                    {detailStat?.txCount ?? 0}{" "}
                    {(detailStat?.txCount ?? 0) === 1 ? "operation" : "operations"}
                  </Text>
                  <Text className="text-text text-base font-semibold">
                    {formatAmount(detailStat?.totalMinor ?? 0)}
                  </Text>
                </View>
                <View className="flex-row items-center gap-3">
                  <View className="flex-1">
                    <SplitProgressBar
                      percentage={detailStat?.percentage ?? 0}
                      color={detailCategory.color}
                      trackColor={colors.trackMuted}
                    />
                  </View>
                  <Text className="text-text-muted text-sm font-medium w-10 text-right">
                    {Math.round(detailStat?.percentage ?? 0)} %
                  </Text>
                </View>
              </View>

              {/* Subcategories Breakdown List */}
              {detailSubcategories.length > 0 ? (
                <ScrollView
                  className="max-h-56 mb-5"
                  showsVerticalScrollIndicator={false}
                >
                  <View className="gap-4">
                    {detailSubcategories.map((sub) => (
                      <Pressable
                        key={sub.category.id}
                        onPress={() => {
                          setDetailCategoryId(null);
                          openNewEntry({
                            type: detailCategory.kind,
                            categoryId: sub.category.id,
                          });
                        }}
                        className="flex-row items-center gap-3.5"
                      >
                        <View
                          className="w-11 h-11 rounded-2xl items-center justify-center"
                          style={{ backgroundColor: `${sub.category.color}22` }}
                        >
                          <MaterialCommunityIcons
                            name={sub.category.icon as keyof typeof MaterialCommunityIcons.glyphMap}
                            size={20}
                            color={sub.category.color}
                          />
                        </View>
                        <View className="flex-1">
                          <View className="flex-row items-center justify-between mb-1.5">
                            <Text
                              className="text-text text-sm font-medium flex-1 mr-2"
                              numberOfLines={1}
                            >
                              {sub.category.name}
                            </Text>
                            <Text className="text-text text-sm font-semibold">
                              {formatAmount(sub.totalMinor)}
                            </Text>
                          </View>
                          <View className="flex-row items-center gap-3">
                            <View className="flex-1">
                              <SplitProgressBar
                                percentage={sub.percentage}
                                color={sub.category.color}
                                trackColor={colors.trackMuted}
                              />
                            </View>
                            <Text className="text-text-muted text-xs font-medium w-10 text-right">
                              {Math.round(sub.percentage)} %
                            </Text>
                          </View>
                        </View>
                      </Pressable>
                    ))}
                  </View>
                </ScrollView>
              ) : null}

              {/* Bottom Action Buttons (Add / Edit / Operations) */}
              <View className="flex-row items-center justify-around pt-2">
                <Pressable
                  onPress={() => {
                    const target = detailCategory;
                    setDetailCategoryId(null);
                    openNewEntry({ type: target.kind, categoryId: target.id });
                  }}
                  className="items-center gap-2"
                >
                  <View
                    className="w-14 h-14 rounded-2xl items-center justify-center"
                    style={{
                      backgroundColor:
                        detailCategory.kind === "income"
                          ? "rgba(52, 211, 153, 0.16)"
                          : "rgba(248, 113, 113, 0.16)",
                    }}
                  >
                    <MaterialCommunityIcons
                      name="plus"
                      size={26}
                      color={
                        detailCategory.kind === "income"
                          ? colors.income
                          : colors.expense
                      }
                    />
                  </View>
                  <Text className="text-text text-xs font-medium">
                    {detailCategory.kind === "income" ? "Income" : "Expense"}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => openEditModal(detailCategory)}
                  className="items-center gap-2"
                >
                  <View
                    className="w-14 h-14 rounded-2xl items-center justify-center"
                    style={{ backgroundColor: "rgba(192, 132, 252, 0.16)" }}
                  >
                    <MaterialCommunityIcons
                      name="pencil-outline"
                      size={24}
                      color="#C084FC"
                    />
                  </View>
                  <Text className="text-text text-xs font-medium">Edit</Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    const catId = detailCategory.id;
                    setDetailCategoryId(null);
                    router.push({
                      pathname: "/account-operations",
                      params: { categoryId: catId },
                    });
                  }}
                  className="items-center gap-2"
                >
                  <View
                    className="w-14 h-14 rounded-2xl items-center justify-center"
                    style={{ backgroundColor: "rgba(56, 189, 248, 0.16)" }}
                  >
                    <MaterialCommunityIcons
                      name="receipt-text-outline"
                      size={24}
                      color="#38BDF8"
                    />
                  </View>
                  <Text className="text-text text-xs font-medium">Operations</Text>
                </Pressable>
              </View>
            </Pressable>
          ) : null}
        </Pressable>
      </Modal>

      {/* Create / Edit Category & Subcategories Modal */}
      <Modal
        visible={editorOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setEditorOpen(false)}
      >
        <View style={themeVars} className="flex-1 bg-black/75 items-center justify-center px-4">
          <View className="w-full max-w-md bg-surface rounded-3xl border border-border p-5 max-h-[88%]">
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text className="text-text text-xl font-semibold mb-4">
                {editingCategoryId
                  ? "Edit Category"
                  : formParentId
                    ? "New Subcategory"
                    : `New ${kind === "expense" ? "Expense" : "Income"} Category`}
              </Text>

              <TextInput
                value={formName}
                onChangeText={setFormName}
                placeholder="Category name"
                placeholderTextColor={colors.textMuted}
                className="bg-bg text-text rounded-2xl px-4 py-3 border border-border mb-4"
              />

              {/* Optional Parent Selector when Creating */}
              {!editingCategoryId && topLevelCategories.length > 0 ? (
                <View className="mb-4">
                  <Text className="text-text-muted text-xs mb-2">
                    Parent category (optional — leave None for main category)
                  </Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <View className="flex-row gap-2">
                      <Pressable
                        onPress={() => setFormParentId(null)}
                        className={`px-3 py-1.5 rounded-full border ${
                          formParentId === null
                            ? "bg-surface-active border-accent"
                            : "bg-bg border-border"
                        }`}
                      >
                        <Text
                          className={`text-xs font-semibold ${
                            formParentId === null ? "text-accent" : "text-text-muted"
                          }`}
                        >
                          None (Main)
                        </Text>
                      </Pressable>
                      {topLevelCategories.map((p) => {
                        const active = formParentId === p.id;
                        return (
                          <Pressable
                            key={p.id}
                            onPress={() => {
                              setFormParentId(p.id);
                              setFormColor(p.color);
                              setFormIcon(
                                p.icon as keyof typeof MaterialCommunityIcons.glyphMap,
                              );
                            }}
                            className="px-3 py-1.5 rounded-full border"
                            style={{
                              backgroundColor: active ? `${p.color}24` : colors.bg,
                              borderColor: active ? p.color : colors.border,
                            }}
                          >
                            <Text
                              className="text-xs font-semibold"
                              style={{ color: active ? p.color : colors.textMuted }}
                            >
                              {p.name}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </ScrollView>
                </View>
              ) : null}

              <Text className="text-text-muted text-xs mb-2">Color</Text>
              <View className="flex-row flex-wrap gap-2.5 mb-4">
                {COLOR_SWATCHES.map((c) => (
                  <Pressable
                    key={c}
                    onPress={() => setFormColor(c)}
                    className="w-8 h-8 rounded-full"
                    style={{
                      backgroundColor: c,
                      borderWidth: formColor === c ? 3 : 0,
                      borderColor: colors.text,
                    }}
                  />
                ))}
              </View>

              <Text className="text-text-muted text-xs mb-2">
                Icon ({ICON_OPTIONS.length})
              </Text>
              <ScrollView
                className="max-h-44 mb-4"
                showsVerticalScrollIndicator={false}
                nestedScrollEnabled
              >
                <View className="flex-row flex-wrap gap-2">
                  {ICON_OPTIONS.map((ic) => {
                    const selected = formIcon === ic;
                    return (
                      <Pressable
                        key={ic}
                        onPress={() => setFormIcon(ic)}
                        className="w-10 h-10 rounded-xl items-center justify-center border"
                        style={{
                          backgroundColor: selected ? `${formColor}26` : colors.bg,
                          borderColor: selected ? formColor : colors.border,
                        }}
                      >
                        <MaterialCommunityIcons
                          name={ic}
                          size={20}
                          color={selected ? formColor : colors.textMuted}
                        />
                      </Pressable>
                    );
                  })}
                </View>
              </ScrollView>

              {/* Inline Subcategories Manager when Editing a Main Category */}
              {editingCategory && !editingCategory.parentId ? (
                <View className="mb-5 pt-3 border-t border-border">
                  <Text className="text-text text-sm font-semibold mb-2">
                    Subcategories ({editingSubcategories.length})
                  </Text>
                  {editingSubcategories.length > 0 ? (
                    <View className="flex-row flex-wrap gap-2 mb-3">
                      {editingSubcategories.map((sub) => (
                        <View
                          key={sub.id}
                          className="flex-row items-center gap-1.5 pl-3 pr-2 py-1.5 rounded-full border"
                          style={{
                            backgroundColor: `${formColor}18`,
                            borderColor: `${formColor}66`,
                          }}
                        >
                          <Text
                            className="text-xs font-semibold"
                            style={{ color: formColor }}
                          >
                            {sub.name}
                          </Text>
                          <Pressable
                            onPress={() => confirmDelete(sub.id, sub.name, false)}
                            hitSlop={6}
                          >
                            <MaterialCommunityIcons
                              name="close-circle"
                              size={16}
                              color={colors.textMuted}
                            />
                          </Pressable>
                        </View>
                      ))}
                    </View>
                  ) : (
                    <Text className="text-text-muted text-xs mb-3">
                      No subcategories yet. Add one below (e.g. Fuel, Maintenance).
                    </Text>
                  )}

                  <View className="flex-row gap-2">
                    <TextInput
                      value={newSubName}
                      onChangeText={setNewSubName}
                      placeholder="New subcategory name"
                      placeholderTextColor={colors.textMuted}
                      className="flex-1 bg-bg text-text rounded-xl px-3.5 py-2.5 border border-border text-sm"
                    />
                    <Pressable
                      onPress={handleAddInlineSubcategory}
                      className="px-4 rounded-xl bg-accent items-center justify-center"
                    >
                      <Text className="text-bg text-xs font-bold">+ Add</Text>
                    </Pressable>
                  </View>
                </View>
              ) : null}

              <View className="flex-row gap-3">
                <Pressable
                  onPress={() => setEditorOpen(false)}
                  className="flex-1 py-3.5 rounded-full bg-surface-elevated items-center"
                >
                  <Text className="text-text-muted font-semibold">Cancel</Text>
                </Pressable>
                <Pressable
                  onPress={handleSaveEditor}
                  className="flex-1 py-3.5 rounded-full bg-accent items-center"
                >
                  <Text className="text-bg font-bold">Save</Text>
                </Pressable>
              </View>

              {editingCategory && !PROTECTED_CATEGORY_NAMES.has(editingCategory.name) ? (
                <Pressable
                  onPress={() =>
                    confirmDelete(editingCategory.id, editingCategory.name, true)
                  }
                  className="mt-3 py-3 rounded-full bg-expense/15 border border-expense/40 items-center"
                >
                  <Text className="text-expense text-sm font-semibold">
                    Delete Category
                  </Text>
                </Pressable>
              ) : null}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
