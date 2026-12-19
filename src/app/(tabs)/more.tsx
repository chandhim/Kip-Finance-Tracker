import { MaterialCommunityIcons } from "@expo/vector-icons";
import { File, Paths } from "expo-file-system";
import { router } from "expo-router";
import * as Sharing from "expo-sharing";
import React, { useEffect, useState } from "react";
import { Alert, BackHandler, Linking, Pressable, ScrollView, Switch, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  AVAILABLE_GEMINI_MODELS,
  AVAILABLE_PROMPT_VERSIONS,
} from "../../ai/config";
import { validateApiKey } from "../../ai/geminiClient";
import { getRepository } from "../../db/client";
import {
  correctionsToDatasetJson,
  transactionsToCsv,
  transactionsToJson,
} from "../../domain/export";
import { getGeminiApiKey } from "../../store/secureKey";
import { useLedgerStore } from "../../store/useLedgerStore";
import { CalibrationChart } from "../../ui/CalibrationChart";
import { useTheme } from "../../ui/theme";

const CURRENCY_OPTIONS = ["LKR", "USD", "EUR", "GBP", "INR", "AUD", "SGD"] as const;

type MoreSection = "menu" | "scanner" | "quality" | "data" | "settings";

function pctText(rate: number | null): string {
  return rate === null ? "—" : `${Math.round(rate * 100)}%`;
}

function msText(ms: number | null): string {
  return ms === null ? "—" : `${ms} ms`;
}

function SubScreenHeader({
  title,
  onBack,
}: {
  title: string;
  onBack: () => void;
}) {
  const { colors } = useTheme();
  return (
    <View className="flex-row items-center justify-between px-4 pt-3 pb-4 border-b border-border/60">
      <Pressable
        onPress={onBack}
        className="w-10 h-10 rounded-full items-center justify-center"
        accessibilityLabel="Go back"
      >
        <MaterialCommunityIcons name="arrow-left" size={24} color={colors.text} />
      </Pressable>
      <Text className="text-text text-xl font-medium">{title}</Text>
      <View className="w-10" />
    </View>
  );
}

function MenuRow({
  icon,
  title,
  subtitle,
  badge,
  badgeTone,
  onPress,
  destructive = false,
}: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  title: string;
  subtitle: string;
  badge?: string;
  badgeTone?: "ok" | "warn" | "accent";
  onPress: () => void;
  destructive?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      className="flex-row items-center gap-4 py-5 border-b border-border/80"
    >
      <View className="w-8 items-center">
        <MaterialCommunityIcons
          name={icon}
          size={24}
          color={destructive ? colors.expense : colors.text}
        />
      </View>
      <View className="flex-1">
        <Text
          className={`text-base font-medium ${
            destructive ? "text-expense" : "text-text"
          }`}
        >
          {title}
        </Text>
        <Text className="text-text-muted text-xs mt-1 leading-4">{subtitle}</Text>
      </View>
      {badge ? (
        <View
          className={`px-2.5 py-1 rounded-full ${
            badgeTone === "ok"
              ? "bg-income/15"
              : badgeTone === "warn"
                ? "bg-warning/15"
                : "bg-surface-elevated"
          }`}
        >
          <Text
            className={`text-[11px] font-semibold ${
              badgeTone === "ok"
                ? "text-income"
                : badgeTone === "warn"
                  ? "text-warning"
                  : "text-accent"
            }`}
          >
            {badge}
          </Text>
        </View>
      ) : null}
      <MaterialCommunityIcons
        name="chevron-right"
        size={20}
        color={colors.textMuted}
      />
    </Pressable>
  );
}

export default function MoreScreen() {
  const { colors, isDark } = useTheme();
  const settings = useLedgerStore((s) => s.settings);
  const hasApiKey = useLedgerStore((s) => s.hasApiKey);
  const apiKeySource = useLedgerStore((s) => s.apiKeySource);
  const maskedApiKey = useLedgerStore((s) => s.maskedApiKey);
  const pendingQueueCount = useLedgerStore((s) => s.pendingQueueCount);
  const readyQueueItems = useLedgerStore((s) => s.readyQueueItems);
  const aiQuality = useLedgerStore((s) => s.aiQuality);
  const budgets = useLedgerStore((s) => s.budgets);
  const updateSettings = useLedgerStore((s) => s.updateSettings);
  const saveApiKey = useLedgerStore((s) => s.saveApiKey);
  const removeApiKey = useLedgerStore((s) => s.removeApiKey);
  const processOfflineQueue = useLedgerStore((s) => s.processOfflineQueue);
  const cleanupOldAttachments = useLedgerStore((s) => s.cleanupOldAttachments);
  const resetAllData = useLedgerStore((s) => s.resetAllData);
  const showToast = useLedgerStore((s) => s.showToast);

  const [section, setSection] = useState<MoreSection>("menu");

  useEffect(() => {
    if (section === "menu") {
      return;
    }
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      setSection("menu");
      return true;
    });
    return () => sub.remove();
  }, [section]);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [showKeyInput, setShowKeyInput] = useState(false);
  const [testingKey, setTestingKey] = useState(false);
  const [sanityInput, setSanityInput] = useState(
    String(settings.amountSanityLimitLkr),
  );
  const [retentionMonths, setRetentionMonths] = useState(6);

  const handleSaveKey = async () => {
    if (!apiKeyInput.trim()) {
      showToast("Enter your Gemini API key first.", "warning");
      return;
    }
    await saveApiKey(apiKeyInput);
    setApiKeyInput("");
    setShowKeyInput(false);
  };

  const handleTestKey = async () => {
    setTestingKey(true);
    try {
      const candidate = apiKeyInput.trim() || (await getGeminiApiKey()) || "";
      if (!candidate) {
        showToast("Enter or save a Gemini API key first.", "warning");
        return;
      }
      const res = await validateApiKey(candidate, settings.modelId);
      if (res.ok) {
        showToast(`Key verified for ${res.modelId}`, "success");
      } else {
        showToast(res.message, "error");
      }
    } finally {
      setTestingKey(false);
    }
  };

  const handleSaveSanityLimit = () => {
    const parsed = Number(sanityInput.replace(/,/g, "").trim());
    if (!Number.isFinite(parsed) || parsed <= 0) {
      showToast("Enter a positive amount sanity limit.", "error");
      return;
    }
    void updateSettings({ amountSanityLimitLkr: Math.round(parsed) });
    showToast("Amount sanity threshold updated", "success");
  };

  const shareTextFile = async (filename: string, content: string, mimeType: string) => {
    try {
      const file = new File(Paths.cache, filename);
      if (!file.exists) {
        file.create({ intermediates: true, overwrite: true });
      }
      await file.write(content);
      const canShare = await Sharing.isAvailableAsync();
      if (!canShare) {
        showToast(`Saved export to ${file.uri}`, "info");
        return;
      }
      await Sharing.shareAsync(file.uri, { mimeType });
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Export failed.", "error");
    }
  };

  const handleExportCsv = () => {
    const allTx = getRepository().listTransactions();
    void shareTextFile("kip-transactions.csv", transactionsToCsv(allTx), "text/csv");
  };

  const handleExportJson = () => {
    const allTx = getRepository().listTransactions();
    void shareTextFile(
      "kip-transactions.json",
      transactionsToJson(allTx),
      "application/json",
    );
  };

  const handleExportCorrections = () => {
    const rows = getRepository().listAiExtractions();
    void shareTextFile(
      "kip-corrections-dataset.json",
      correctionsToDatasetJson(rows),
      "application/json",
    );
  };

  const handleResetConfirm = () => {
    Alert.alert(
      "Delete my data?",
      "This permanently deletes all transactions, accounts, merchant aliases, extraction caches, telemetry, and slip images on this device.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete everything",
          style: "destructive",
          onPress: () => void resetAllData(),
        },
      ],
    );
  };

  // ---------------------------------------------------------------------------
  // Root Menu (clean Material-dark settings list matching Screenshots 9-11)
  // ---------------------------------------------------------------------------
  if (section === "menu") {
    return (
      <SafeAreaView className="flex-1 bg-bg" edges={["top"]}>
        <View className="flex-row items-center justify-between px-5 pt-4 pb-3 border-b border-border/60">
          <View className="w-10" />
          <Text className="text-text text-xl font-semibold text-center">More</Text>
          <Pressable
            onPress={() =>
              void updateSettings({ themeMode: isDark ? "light" : "dark" })
            }
            className="w-10 h-10 rounded-full items-center justify-center"
            accessibilityLabel="Toggle light and dark theme"
          >
            <MaterialCommunityIcons
              name={isDark ? "weather-sunny" : "weather-night"}
              size={22}
              color={colors.accent}
            />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }}>
          <MenuRow
            icon="piggy-bank-outline"
            title="Budgets"
            subtitle="Set weekly, monthly, or yearly category spending limits"
            badge={budgets.length > 0 ? `${budgets.length} active` : undefined}
            badgeTone="accent"
            onPress={() => router.push("/budgets")}
          />

          <MenuRow
            icon="robot-outline"
            title="AI Slip Scanner"
            subtitle={`Model: ${settings.modelId} • Prompt ${settings.promptVersion.toUpperCase()} • BYOK`}
            badge={hasApiKey ? "Ready" : "Add key"}
            badgeTone={hasApiKey ? "ok" : "warn"}
            onPress={() => setSection("scanner")}
          />

          <MenuRow
            icon="chart-line"
            title="AI Quality Dashboard"
            subtitle="Confidence calibration, schema validity, latency, tokens & edit rates"
            badge={aiQuality ? `${aiQuality.totalScans} scans` : undefined}
            badgeTone="accent"
            onPress={() => setSection("quality")}
          />

          <MenuRow
            icon="database-outline"
            title="Data"
            subtitle="Export CSV/JSON, anonymised corrections dataset, image cleanup"
            onPress={() => setSection("data")}
          />

          <MenuRow
            icon="cog-outline"
            title="Settings"
            subtitle={`Currency (${settings.currency}), payday start (day ${settings.paydayStartDay}), privacy`}
            onPress={() => setSection("settings")}
          />

          <MenuRow
            icon="information-outline"
            title="About Kip"
            subtitle="Author, AI pipeline architecture & app version"
            onPress={() => router.push("/about")}
          />

          <MenuRow
            icon="file-document-outline"
            title="Terms & Conditions"
            subtitle="Local-first data, BYOK Gemini usage & disclaimers"
            onPress={() => router.push("/terms")}
          />

          {/* Standard subtle authorship footer */}
          <Pressable
            onPress={() => router.push("/about")}
            className="items-center pt-8 pb-2"
          >
            <Text className="text-text-muted text-xs font-medium">Kip v1.0.0</Text>
            <Text className="text-text-muted/70 text-[11px] mt-0.5">
              Made by chandhim
            </Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // ---------------------------------------------------------------------------
  // Sub-Screen: AI Slip Scanner
  // ---------------------------------------------------------------------------
  if (section === "scanner") {
    return (
      <SafeAreaView className="flex-1 bg-bg" edges={["top"]}>
        <SubScreenHeader title="AI Slip Scanner" onBack={() => setSection("menu")} />
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
          {/* BYOK API Key Card */}
          <View className="bg-bg rounded-2xl p-4 border border-border mb-4">
            <View className="flex-row items-center justify-between mb-1">
              <Text className="text-text text-sm font-semibold">
                Gemini API Key (BYOK)
              </Text>
              <Text
                className={`text-xs font-semibold ${
                  hasApiKey ? "text-income" : "text-warning"
                }`}
              >
                {hasApiKey
                  ? apiKeySource === "dev_env"
                    ? `Dev .env (${maskedApiKey ?? "••••"})`
                    : `Saved (${maskedApiKey ?? "••••"})`
                  : "Not Set"}
              </Text>
            </View>
            <Text className="text-text-muted text-xs leading-4 mb-3">
              Stored encrypted in Android Keystore via SecureStore. Nothing is bundled in the APK.
            </Text>

            <View className="flex-row gap-2 mb-3">
              <View className="flex-1 flex-row items-center bg-surface rounded-2xl border border-border px-3.5">
                <TextInput
                  value={apiKeyInput}
                  onChangeText={setApiKeyInput}
                  secureTextEntry={!showKeyInput}
                  autoCapitalize="none"
                  autoCorrect={false}
                  placeholder={hasApiKey ? "Paste new key to replace" : "Paste your AIza... key"}
                  placeholderTextColor={colors.textMuted}
                  className="flex-1 text-text text-sm py-3"
                />
                <Pressable onPress={() => setShowKeyInput((v) => !v)} className="p-1">
                  <MaterialCommunityIcons
                    name={showKeyInput ? "eye-off-outline" : "eye-outline"}
                    size={19}
                    color={colors.textMuted}
                  />
                </Pressable>
              </View>
              <Pressable
                onPress={() => void handleSaveKey()}
                className="px-5 rounded-2xl bg-accent items-center justify-center"
              >
                <Text className="text-bg text-sm font-bold">Save</Text>
              </Pressable>
            </View>

            <View className="flex-row items-center justify-between">
              <Pressable
                onPress={() => void Linking.openURL("https://aistudio.google.com/apikey")}
              >
                <Text className="text-accent text-xs underline">
                  Get free API key ↗
                </Text>
              </Pressable>
              <View className="flex-row items-center gap-3">
                <Pressable
                  onPress={() => void handleTestKey()}
                  disabled={testingKey}
                  className="px-3.5 py-1.5 rounded-full bg-surface border border-border"
                >
                  <Text className="text-accent text-xs font-semibold">
                    {testingKey ? "Testing..." : "Test Key"}
                  </Text>
                </Pressable>
                {hasApiKey ? (
                  <Pressable onPress={() => void removeApiKey()}>
                    <Text className="text-expense text-xs font-medium">Remove</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          </View>

          {/* Model & Prompt Card */}
          <View className="bg-bg rounded-2xl p-4 border border-border mb-4">
            <Text className="text-text text-sm font-semibold mb-2">Model</Text>
            <View className="flex-row flex-wrap gap-2 mb-4">
              {AVAILABLE_GEMINI_MODELS.map((m) => {
                const active = settings.modelId === m;
                return (
                  <Pressable
                    key={m}
                    onPress={() => void updateSettings({ modelId: m })}
                    className={`px-3.5 py-2 rounded-xl border ${
                      active
                        ? "bg-surface-active border-accent"
                        : "bg-surface border-border"
                    }`}
                  >
                    <Text
                      className={`text-xs font-medium ${
                        active ? "text-accent" : "text-text"
                      }`}
                    >
                      {m}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text className="text-text text-sm font-semibold mb-2">Prompt Version</Text>
            <View className="flex-row gap-2">
              {AVAILABLE_PROMPT_VERSIONS.map((pv) => {
                const active = settings.promptVersion === pv;
                return (
                  <Pressable
                    key={pv}
                    onPress={() => void updateSettings({ promptVersion: pv })}
                    className={`flex-1 py-2.5 rounded-xl border items-center ${
                      active
                        ? "bg-surface-active border-accent"
                        : "bg-surface border-border"
                    }`}
                  >
                    <Text
                      className={`text-xs font-semibold ${
                        active ? "text-accent" : "text-text"
                      }`}
                    >
                      {pv.toUpperCase()}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Learning, Self-Consistency, Threshold & Queue */}
          <View className="bg-bg rounded-2xl p-4 border border-border gap-3">
            <View className="flex-row items-center justify-between pb-3 border-b border-border/70">
              <View className="flex-1 pr-3">
                <Text className="text-text text-sm font-medium">Few-shot Learning</Text>
                <Text className="text-text-muted text-xs mt-0.5">
                  Send up to 3 redacted past corrections to improve categories
                </Text>
              </View>
              <Switch
                value={settings.fewShotEnabled}
                onValueChange={(v) => void updateSettings({ fewShotEnabled: v })}
                trackColor={{ false: colors.border, true: colors.accent }}
                thumbColor={colors.text}
              />
            </View>

            <View className="flex-row items-center justify-between pb-3 border-b border-border/70">
              <View className="flex-1 pr-3">
                <Text className="text-text text-sm font-medium">
                  Self-Consistency (2× Pass)
                </Text>
                <Text className="text-text-muted text-xs mt-0.5">
                  Run twice at temp 0.4; disagreements marked Check (uses 2× quota)
                </Text>
              </View>
              <Switch
                value={settings.selfConsistencyEnabled}
                onValueChange={(v) =>
                  void updateSettings({ selfConsistencyEnabled: v })
                }
                trackColor={{ false: colors.border, true: colors.accent }}
                thumbColor={colors.text}
              />
            </View>

            <View className="pb-3 border-b border-border/70">
              <Text className="text-text text-sm font-medium mb-2">
                Amount Sanity Limit ({settings.currency})
              </Text>
              <View className="flex-row gap-2">
                <TextInput
                  value={sanityInput}
                  onChangeText={setSanityInput}
                  keyboardType="numeric"
                  className="flex-1 bg-surface text-text text-sm rounded-xl px-3.5 py-2.5 border border-border"
                />
                <Pressable
                  onPress={handleSaveSanityLimit}
                  className="px-4 rounded-xl bg-surface-elevated border border-border items-center justify-center"
                >
                  <Text className="text-accent text-xs font-semibold">Apply</Text>
                </Pressable>
              </View>
            </View>

            <View className="flex-row items-center justify-between pt-1">
              <View>
                <Text className="text-text text-sm font-medium">Offline Scan Queue</Text>
                <Text className="text-text-muted text-xs mt-0.5">
                  {pendingQueueCount} pending • {readyQueueItems.length} ready to review
                </Text>
              </View>
              <Pressable
                onPress={() => void processOfflineQueue()}
                className="px-4 py-2 rounded-full bg-accent"
              >
                <Text className="text-bg text-xs font-bold">Process</Text>
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // ---------------------------------------------------------------------------
  // Sub-Screen: AI Quality Dashboard (Section 9.5)
  // ---------------------------------------------------------------------------
  if (section === "quality") {
    return (
      <SafeAreaView className="flex-1 bg-bg" edges={["top"]}>
        <SubScreenHeader title="AI Quality" onBack={() => setSection("menu")} />
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
          {aiQuality ? (
            <>
              <View className="flex-row flex-wrap justify-between gap-y-3 mb-4">
                <View className="w-[48.5%] bg-bg rounded-2xl p-4 border border-border">
                  <Text className="text-text-muted text-xs">Total Scans</Text>
                  <Text className="text-text text-2xl font-bold mt-1">
                    {aiQuality.totalScans}
                  </Text>
                  <Text className="text-text-muted text-[11px] mt-0.5">
                    {aiQuality.confirmedCount} confirmed
                  </Text>
                </View>

                <View className="w-[48.5%] bg-bg rounded-2xl p-4 border border-border">
                  <Text className="text-text-muted text-xs">Schema Valid / Fallback</Text>
                  <Text className="text-income text-2xl font-bold mt-1">
                    {pctText(aiQuality.schemaValidRate)}
                  </Text>
                  <Text className="text-warning text-[11px] mt-0.5">
                    Fallback: {pctText(aiQuality.fallbackRate)}
                  </Text>
                </View>

                <View className="w-[48.5%] bg-bg rounded-2xl p-4 border border-border">
                  <Text className="text-text-muted text-xs">Latency p50 / p95</Text>
                  <Text className="text-text text-base font-bold mt-1.5">
                    {msText(aiQuality.p50LatencyMs)} / {msText(aiQuality.p95LatencyMs)}
                  </Text>
                </View>

                <View className="w-[48.5%] bg-bg rounded-2xl p-4 border border-border">
                  <Text className="text-text-muted text-xs">Mean Tokens (In / Out)</Text>
                  <Text className="text-text text-base font-bold mt-1.5">
                    {aiQuality.meanInputTokens ?? "—"} / {aiQuality.meanOutputTokens ?? "—"}
                  </Text>
                </View>
              </View>

              {/* Category Suggestion Source */}
              <View className="bg-bg rounded-2xl p-4 border border-border mb-4">
                <Text className="text-text text-sm font-semibold mb-3">
                  Category Suggestion Source
                </Text>
                <View className="flex-row justify-between">
                  {(
                    [
                      ["Memory", aiQuality.categorySources.memory, colors.income],
                      ["Few-shot", aiQuality.categorySources.fewshot, colors.accent],
                      ["Model", aiQuality.categorySources.model, colors.text],
                      ["Fallback", aiQuality.categorySources.fallback, colors.warning],
                    ] as const
                  ).map(([label, count, color]) => (
                    <View key={label} className="items-center">
                      <Text className="text-lg font-bold" style={{ color }}>
                        {count}
                      </Text>
                      <Text className="text-text-muted text-xs mt-0.5">{label}</Text>
                    </View>
                  ))}
                </View>
              </View>

              {/* Per-Field User Edit Rate */}
              <View className="bg-bg rounded-2xl p-4 border border-border mb-4">
                <Text className="text-text text-sm font-semibold mb-3">
                  Per-Field User Edit Rate
                </Text>
                <View className="gap-2">
                  {Object.entries(aiQuality.perFieldEditRate).map(([field, stat]) => (
                    <View key={field} className="flex-row justify-between">
                      <Text className="text-text text-sm capitalize">{field}</Text>
                      <Text className="text-text-muted text-sm">
                        {stat.total === 0
                          ? "— (n=0)"
                          : `${pctText(stat.rate)} (${stat.edited}/${stat.total})`}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>

              {/* High vs Check Calibration Chart */}
              <View className="bg-surface rounded-2xl p-4 border border-border">
                <Text className="text-text text-sm font-semibold mb-3">
                  Confidence Calibration (High vs Check)
                </Text>
                <CalibrationChart calibration={aiQuality.calibration} />
              </View>
            </>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    );
  }

  // ---------------------------------------------------------------------------
  // Sub-Screen: Data (matching Screenshot 9 clean list style)
  // ---------------------------------------------------------------------------
  if (section === "data") {
    return (
      <SafeAreaView className="flex-1 bg-bg" edges={["top"]}>
        <SubScreenHeader title="Data" onBack={() => setSection("menu")} />
        <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 48 }}>
          <MenuRow
            icon="file-delimited-outline"
            title="Export data (CSV)"
            subtitle="Export all confirmed transactions as a spreadsheet CSV"
            onPress={handleExportCsv}
          />
          <MenuRow
            icon="code-json"
            title="Export data (JSON)"
            subtitle="Export all confirmed transactions with minor units & metadata"
            onPress={handleExportJson}
          />
          <MenuRow
            icon="database-export-outline"
            title="Export corrections dataset"
            subtitle="Export anonymised AI extractions & user edits for offline eval"
            onPress={handleExportCorrections}
          />

          {/* Attachment Retention Cleanup */}
          <View className="py-5 border-b border-border/80">
            <View className="flex-row items-center gap-4 mb-3">
              <View className="w-8 items-center">
                <MaterialCommunityIcons
                  name="image-remove"
                  size={24}
                  color={colors.text}
                />
              </View>
              <View className="flex-1">
                <Text className="text-text text-base font-medium">
                  Clean old slip images
                </Text>
                <Text className="text-text-muted text-xs mt-0.5">
                  Keep extracted data, remove slip photos older than {retentionMonths} months
                </Text>
              </View>
            </View>
            <View className="flex-row items-center justify-between pl-12">
              <View className="flex-row gap-2">
                {[3, 6, 12].map((m) => (
                  <Pressable
                    key={m}
                    onPress={() => setRetentionMonths(m)}
                    className={`px-3.5 py-1.5 rounded-full border ${
                      retentionMonths === m
                        ? "bg-surface-active border-accent"
                        : "bg-surface border-border"
                    }`}
                  >
                    <Text
                      className={`text-xs font-semibold ${
                        retentionMonths === m ? "text-accent" : "text-text-muted"
                      }`}
                    >
                      {m}m
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Pressable
                onPress={() => cleanupOldAttachments(retentionMonths)}
                className="px-4 py-2 rounded-full bg-surface-elevated border border-border"
              >
                <Text className="text-warning text-xs font-semibold">Clean now</Text>
              </Pressable>
            </View>
          </View>

          <MenuRow
            icon="clipboard-remove-outline"
            title="Delete my data"
            subtitle="Permanently delete all local transactions, caches & slip images"
            destructive
            onPress={handleResetConfirm}
          />
        </ScrollView>
      </SafeAreaView>
    );
  }

  // ---------------------------------------------------------------------------
  // Sub-Screen: Settings (matching Screenshots 10-11 clean list style)
  // ---------------------------------------------------------------------------
  return (
    <SafeAreaView className="flex-1 bg-bg" edges={["top"]}>
      <SubScreenHeader title="Settings" onBack={() => setSection("menu")} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 48 }}>
        {/* Appearance (Light / Dark / System) */}
        <View className="py-5 border-b border-border/80">
          <View className="flex-row items-center gap-4 mb-3">
            <View className="w-8 items-center">
              <MaterialCommunityIcons
                name="theme-light-dark"
                size={24}
                color={colors.text}
              />
            </View>
            <View className="flex-1">
              <Text className="text-text text-base font-medium">Appearance</Text>
              <Text className="text-text-muted text-xs mt-0.5 capitalize">
                Theme mode: {settings.themeMode}
              </Text>
            </View>
          </View>
          <View className="flex-row gap-2 pl-12">
            {(
              [
                ["dark", "Dark", "weather-night"],
                ["light", "Light", "weather-sunny"],
                ["system", "System", "cellphone-cog"],
              ] as const
            ).map(([mode, label, icon]) => {
              const active = settings.themeMode === mode;
              return (
                <Pressable
                  key={mode}
                  onPress={() => void updateSettings({ themeMode: mode })}
                  className={`flex-1 flex-row items-center justify-center gap-1.5 py-2.5 rounded-xl border ${
                    active
                      ? "bg-surface-active border-accent"
                      : "bg-surface border-border"
                  }`}
                >
                  <MaterialCommunityIcons
                    name={icon}
                    size={16}
                    color={active ? colors.accent : colors.textMuted}
                  />
                  <Text
                    className={`text-xs font-semibold ${
                      active ? "text-accent" : "text-text"
                    }`}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Formatting / Main Currency */}
        <View className="py-5 border-b border-border/80">
          <View className="flex-row items-center gap-4 mb-3">
            <View className="w-8 items-center">
              <MaterialCommunityIcons
                name="format-text-variant"
                size={24}
                color={colors.text}
              />
            </View>
            <View className="flex-1">
              <Text className="text-text text-base font-medium">Formatting</Text>
              <Text className="text-text-muted text-xs mt-0.5">
                Main currency ({settings.currency})
              </Text>
            </View>
          </View>
          <View className="flex-row flex-wrap gap-2 pl-12">
            {CURRENCY_OPTIONS.map((curr) => {
              const active = settings.currency === curr;
              return (
                <Pressable
                  key={curr}
                  onPress={() => void updateSettings({ currency: curr })}
                  className={`px-3.5 py-2 rounded-xl border ${
                    active
                      ? "bg-surface-active border-accent"
                      : "bg-surface border-border"
                  }`}
                >
                  <Text
                    className={`text-xs font-semibold ${
                      active ? "text-accent" : "text-text"
                    }`}
                  >
                    {curr}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Payday Start Day */}
        <View className="flex-row items-center gap-4 py-5 border-b border-border/80">
          <View className="w-8 items-center">
            <MaterialCommunityIcons
              name="calendar-month-outline"
              size={24}
              color={colors.text}
            />
          </View>
          <View className="flex-1">
            <Text className="text-text text-base font-medium">Payday start day</Text>
            <Text className="text-text-muted text-xs mt-0.5">
              Monthly interval begins on day {settings.paydayStartDay}
            </Text>
          </View>
          <View className="flex-row items-center gap-2">
            <Pressable
              onPress={() =>
                void updateSettings({
                  paydayStartDay: Math.max(1, settings.paydayStartDay - 1),
                })
              }
              className="w-9 h-9 rounded-xl bg-surface border border-border items-center justify-center"
            >
              <Text className="text-text font-bold">−</Text>
            </Pressable>
            <Text className="text-text font-bold w-6 text-center">
              {settings.paydayStartDay}
            </Text>
            <Pressable
              onPress={() =>
                void updateSettings({
                  paydayStartDay: Math.min(28, settings.paydayStartDay + 1),
                })
              }
              className="w-9 h-9 rounded-xl bg-surface border border-border items-center justify-center"
            >
              <Text className="text-text font-bold">+</Text>
            </Pressable>
          </View>
        </View>

        {/* Privacy */}
        <View className="flex-row items-center gap-4 py-5 border-b border-border/80">
          <View className="w-8 items-center">
            <MaterialCommunityIcons
              name="eye-outline"
              size={24}
              color={colors.text}
            />
          </View>
          <View className="flex-1">
            <Text className="text-text text-base font-medium">Privacy</Text>
            <Text className="text-text-muted text-xs mt-0.5">
              Hide balance values from onlookers
            </Text>
          </View>
          <Switch
            value={settings.hideBalances}
            onValueChange={(v) => void updateSettings({ hideBalances: v })}
            trackColor={{ false: colors.border, true: colors.accent }}
            thumbColor={colors.text}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
