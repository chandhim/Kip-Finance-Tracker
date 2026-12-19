import { MaterialCommunityIcons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Alert, Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { PROTECTED_CATEGORY_NAMES } from "../../db/seed";
import type { CategoryKind } from "../../domain/types";
import { useLedgerStore } from "../../store/useLedgerStore";
import { COLORS } from "../../ui/theme";

const COLOR_SWATCHES = [
  "#34D399",
  "#F87171",
  "#A8C7FA",
  "#FBBF24",
  "#FB923C",
  "#A78BFA",
  "#F472B6",
  "#2DD4BF",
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
  "home",
  "briefcase",
  "gift",
];

export default function CategoriesScreen() {
  const categories = useLedgerStore((s) => s.categories);
  const openNewEntry = useLedgerStore((s) => s.openNewEntry);
  const createCategory = useLedgerStore((s) => s.createCategory);
  const deleteCategory = useLedgerStore((s) => s.deleteCategory);
  const showToast = useLedgerStore((s) => s.showToast);

  const [kind, setKind] = useState<CategoryKind>("expense");
  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newIcon, setNewIcon] = useState("tag-outline");
  const [newColor, setNewColor] = useState(COLOR_SWATCHES[0]);

  const filtered = categories.filter((c) => c.kind === kind);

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
      <View className="px-4 pt-3 pb-2">
        <View className="flex-row items-center justify-between mb-3">
          <Text className="text-text text-xl font-bold">Categories</Text>
          <Pressable
            onPress={() => setAddOpen(true)}
            className="flex-row items-center gap-1 px-3 py-1.5 rounded-xl bg-surface-elevated border border-border"
          >
            <MaterialCommunityIcons name="plus" size={16} color={COLORS.accent} />
            <Text className="text-accent text-xs font-semibold">Add</Text>
          </Pressable>
        </View>

        <View className="flex-row bg-surface rounded-xl p-1 border border-border">
          {(["expense", "income"] as const).map((k) => {
            const active = kind === k;
            return (
              <Pressable
                key={k}
                onPress={() => setKind(k)}
                className={`flex-1 py-2.5 rounded-lg items-center ${
                  active
                    ? k === "expense"
                      ? "bg-expense/20"
                      : "bg-income/20"
                    : ""
                }`}
              >
                <Text
                  className={`text-sm font-semibold capitalize ${
                    active
                      ? k === "expense"
                        ? "text-expense"
                        : "text-income"
                      : "text-text-muted"
                  }`}
                >
                  {k}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 96 }}>
        <Text className="text-text-muted text-xs mb-3">
          Tap a tile to log a new {kind}. Long-press custom categories to delete.
        </Text>
        <View className="flex-row flex-wrap gap-3">
          {filtered.map((cat) => (
            <Pressable
              key={cat.id}
              onPress={() => openNewEntry({ type: kind, categoryId: cat.id })}
              onLongPress={() => handleLongPress(cat.id, cat.name)}
              className="w-[30.5%] bg-surface rounded-2xl p-3.5 items-center border border-border"
            >
              <View
                className="w-12 h-12 rounded-2xl items-center justify-center mb-2"
                style={{ backgroundColor: `${cat.color}24` }}
              >
                <MaterialCommunityIcons
                  name={cat.icon as keyof typeof MaterialCommunityIcons.glyphMap}
                  size={24}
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
          ))}
        </View>
      </ScrollView>

      {/* Add Category Modal */}
      <Modal
        visible={addOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setAddOpen(false)}
      >
        <View className="flex-1 bg-black/70 items-center justify-center px-5">
          <View className="w-full max-w-md bg-surface rounded-2xl border border-border p-5">
            <Text className="text-text text-lg font-semibold mb-3">
              New {kind === "expense" ? "Expense" : "Income"} Category
            </Text>
            <TextInput
              value={newName}
              onChangeText={setNewName}
              placeholder="Category name"
              placeholderTextColor={COLORS.textMuted}
              className="bg-bg text-text rounded-xl px-3.5 py-2.5 border border-border mb-3"
            />
            <Text className="text-text-muted text-xs mb-2">Color</Text>
            <View className="flex-row flex-wrap gap-2 mb-3">
              {COLOR_SWATCHES.map((c) => (
                <Pressable
                  key={c}
                  onPress={() => setNewColor(c)}
                  className="w-8 h-8 rounded-full items-center justify-center"
                  style={{
                    backgroundColor: c,
                    borderWidth: newColor === c ? 3 : 0,
                    borderColor: COLORS.text,
                  }}
                />
              ))}
            </View>
            <Text className="text-text-muted text-xs mb-2">Icon</Text>
            <View className="flex-row flex-wrap gap-2 mb-4">
              {ICON_OPTIONS.map((ic) => (
                <Pressable
                  key={ic}
                  onPress={() => setNewIcon(ic)}
                  className={`w-10 h-10 rounded-xl items-center justify-center border ${
                    newIcon === ic
                      ? "bg-accent/20 border-accent"
                      : "bg-bg border-border"
                  }`}
                >
                  <MaterialCommunityIcons
                    name={ic as keyof typeof MaterialCommunityIcons.glyphMap}
                    size={20}
                    color={newIcon === ic ? COLORS.accent : COLORS.textMuted}
                  />
                </Pressable>
              ))}
            </View>
            <View className="flex-row gap-2.5">
              <Pressable
                onPress={() => setAddOpen(false)}
                className="flex-1 py-3 rounded-xl bg-surface-elevated border border-border items-center"
              >
                <Text className="text-text-muted font-medium">Cancel</Text>
              </Pressable>
              <Pressable
                onPress={handleAdd}
                className="flex-1 py-3 rounded-xl bg-accent items-center"
              >
                <Text className="text-bg font-semibold">Add</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
