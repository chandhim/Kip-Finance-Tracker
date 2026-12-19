import { MaterialCommunityIcons } from "@expo/vector-icons";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import React, { useState } from "react";
import { Alert, Linking, Pressable, ScrollView, Switch, Text, TextInput, View } from "react-native";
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
import { COLORS } from "../../ui/theme";

const CURRENCY_OPTIONS = ["LKR", "USD", "EUR", "GBP", "INR", "AUD", "SGD"] as const;

function pctText(rate: number | null): string {
  return rate === null ? "—" : `${Math.round(rate * 100)}%`;
}

function msText(ms: number | null): string {
  return ms === null ? "—" : `${ms} ms`;
}

export default function MoreScreen() {
  const settings = useLedgerStore((s) => s.settings);
  const hasApiKey = useLedgerStore((s) => s.hasApiKey);
  const maskedApiKey = useLedgerStore((s) => s.maskedApiKey);
  const pendingQueueCount = useLedgerStore((s) => s.pendingQueueCount);
  const readyQueueItems = useLedgerStore((s) => s.readyQueueItems);
  const aiQuality = useLedgerStore((s) => s.aiQuality);
  const updateSettings = useLedgerStore((s) => s.updateSettings);
  const saveApiKey = useLedgerStore((s) => s.saveApiKey);
  const removeApiKey = useLedgerStore((s) => s.removeApiKey);
  const processOfflineQueue = useLedgerStore((s) => s.processOfflineQueue);
  const cleanupOldAttachments = useLedgerStore((s) => s.cleanupOldAttachments);
  const resetAllData = useLedgerStore((s) => s.resetAllData);
  const showToast = useLedgerStore((s) => s.showToast);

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
      showToast(
        err instanceof Error ? err.message : "Export failed.",
        "error",
      );
    }
  };

  const handleExportCsv = () => {
    const allTx = getRepository().listTransactions();
    const csv = transactionsToCsv(allTx);
    void shareTextFile("slipledger-transactions.csv", csv, "text/csv");
  };

  const handleExportJson = () => {
    const allTx = getRepository().listTransactions();
    const json = transactionsToJson(allTx);
    void shareTextFile("slipledger-transactions.json", json, "application/json");
  };

  const handleExportCorrections = () => {
    const rows = getRepository().listAiExtractions();
    const json = correctionsToDatasetJson(rows);
    void shareTextFile("slipledger-corrections-dataset.json", json, "application/json");
  };

  const handleResetConfirm = () => {
    Alert.alert(
      "Reset All Data?",
      "This permanently deletes all transactions, accounts, merchant aliases, extraction caches, telemetry, and slip images on this device.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Reset Everything",
          style: "destructive",
          onPress: () => void resetAllData(),
        },
      ],
    );
  };

  return (
    <SafeAreaView className="flex-1 bg-bg" edges={["top"]}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
        <Text className="text-text text-xl font-bold mb-4">More</Text>

        {/* 1. AI Scanner Settings */}
        <View className="bg-surface rounded-2xl p-4 border border-border mb-4">
          <View className="flex-row items-center gap-2 mb-3">
            <MaterialCommunityIcons name="robot-outline" size={20} color={COLORS.accent} />
            <Text className="text-text text-base font-semibold">AI Scanner</Text>
          </View>

          <View className="flex-row items-center justify-between mb-1">
            <Text className="text-text-muted text-xs">Gemini API Key (BYOK • SecureStore)</Text>
            <Text
              className={`text-xs font-semibold ${
                hasApiKey ? "text-income" : "text-warning"
              }`}
            >
              {hasApiKey ? `Saved (${maskedApiKey ?? "••••"})` : "Not Set"}
            </Text>
          </View>
          <Text className="text-text-muted text-[11px] mb-2">
            Stored encrypted on your device only (Android Keystore). No key is bundled in the APK.
          </Text>
          <View className="flex-row gap-2 mb-2">
            <View className="flex-1 flex-row items-center bg-bg rounded-xl border border-border px-3">
              <TextInput
                value={apiKeyInput}
                onChangeText={setApiKeyInput}
                secureTextEntry={!showKeyInput}
                autoCapitalize="none"
                autoCorrect={false}
                placeholder={hasApiKey ? "Paste new key to replace" : "Paste your AIza... key"}
                placeholderTextColor={COLORS.textMuted}
                className="flex-1 text-text text-sm py-2.5"
              />
              <Pressable
                onPress={() => setShowKeyInput((v) => !v)}
                className="p-1"
                accessibilityLabel="Toggle key visibility"
              >
                <MaterialCommunityIcons
                  name={showKeyInput ? "eye-off-outline" : "eye-outline"}
                  size={18}
                  color={COLORS.textMuted}
                />
              </Pressable>
            </View>
            <Pressable
              onPress={() => void handleSaveKey()}
              className="px-4 rounded-xl bg-accent items-center justify-center"
            >
              <Text className="text-bg text-xs font-bold">Save</Text>
            </Pressable>
          </View>
          <View className="flex-row items-center justify-between mb-3">
            <Pressable
              onPress={() => void Linking.openURL("https://aistudio.google.com/apikey")}
              className="py-1"
            >
              <Text className="text-accent text-xs underline">
                Get free API key ↗
              </Text>
            </Pressable>
            <View className="flex-row items-center gap-3">
              <Pressable
                onPress={() => void handleTestKey()}
                disabled={testingKey}
                className="px-2.5 py-1 rounded-lg bg-surface-elevated border border-border"
              >
                <Text className="text-accent text-xs font-semibold">
                  {testingKey ? "Testing..." : "Test Key"}
                </Text>
              </Pressable>
              {hasApiKey ? (
                <Pressable onPress={() => void removeApiKey()} className="py-1">
                  <Text className="text-expense text-xs font-medium">Remove</Text>
                </Pressable>
              ) : null}
            </View>
          </View>

          <Text className="text-text-muted text-xs mt-2 mb-1.5">Model</Text>
          <View className="flex-row flex-wrap gap-2 mb-3">
            {AVAILABLE_GEMINI_MODELS.map((m) => {
              const active = settings.modelId === m;
              return (
                <Pressable
                  key={m}
                  onPress={() => void updateSettings({ modelId: m })}
                  className={`px-3 py-2 rounded-xl border ${
                    active
                      ? "bg-accent/20 border-accent"
                      : "bg-bg border-border"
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

          <Text className="text-text-muted text-xs mb-1.5">Prompt Version</Text>
          <View className="flex-row gap-2 mb-3">
            {AVAILABLE_PROMPT_VERSIONS.map((pv) => {
              const active = settings.promptVersion === pv;
              return (
                <Pressable
                  key={pv}
                  onPress={() => void updateSettings({ promptVersion: pv })}
                  className={`flex-1 py-2 rounded-xl border items-center ${
                    active
                      ? "bg-accent/20 border-accent"
                      : "bg-bg border-border"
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

          <View className="flex-row items-center justify-between py-2.5 border-t border-border">
            <View className="flex-1 pr-3">
              <Text className="text-text text-sm font-medium">Few-shot Learning</Text>
              <Text className="text-text-muted text-xs">
                Include up to 3 redacted past corrections in prompts
              </Text>
            </View>
            <Switch
              value={settings.fewShotEnabled}
              onValueChange={(v) => void updateSettings({ fewShotEnabled: v })}
              trackColor={{ false: COLORS.border, true: COLORS.accent }}
              thumbColor={COLORS.text}
            />
          </View>

          <View className="flex-row items-center justify-between py-2.5 border-t border-border">
            <View className="flex-1 pr-3">
              <Text className="text-text text-sm font-medium">
                Self-Consistency (2× Pass)
              </Text>
              <Text className="text-text-muted text-xs">
                Run twice at temp 0.4 to flag disagreements (uses 2× quota)
              </Text>
            </View>
            <Switch
              value={settings.selfConsistencyEnabled}
              onValueChange={(v) =>
                void updateSettings({ selfConsistencyEnabled: v })
              }
              trackColor={{ false: COLORS.border, true: COLORS.accent }}
              thumbColor={COLORS.text}
            />
          </View>

          <View className="pt-2.5 border-t border-border">
            <Text className="text-text-muted text-xs mb-1.5">
              Amount Sanity Limit ({settings.currency})
            </Text>
            <View className="flex-row gap-2">
              <TextInput
                value={sanityInput}
                onChangeText={setSanityInput}
                keyboardType="numeric"
                className="flex-1 bg-bg text-text text-sm rounded-xl px-3 py-2 border border-border"
              />
              <Pressable
                onPress={handleSaveSanityLimit}
                className="px-4 rounded-xl bg-surface-elevated border border-border items-center justify-center"
              >
                <Text className="text-accent text-xs font-semibold">Apply</Text>
              </Pressable>
            </View>
          </View>

          {/* Offline Queue Status */}
          <View className="mt-3 pt-3 border-t border-border flex-row items-center justify-between">
            <View>
              <Text className="text-text text-xs font-semibold">Offline Scan Queue</Text>
              <Text className="text-text-muted text-[11px]">
                {pendingQueueCount} pending • {readyQueueItems.length} ready to review
              </Text>
            </View>
            <Pressable
              onPress={() => void processOfflineQueue()}
              className="px-3 py-2 rounded-xl bg-surface-elevated border border-border"
            >
              <Text className="text-accent text-xs font-semibold">Process Queue</Text>
            </Pressable>
          </View>
        </View>

        {/* 2. AI Quality Dashboard (Section 9.5) */}
        <View className="bg-surface rounded-2xl p-4 border border-border mb-4">
          <View className="flex-row items-center gap-2 mb-3">
            <MaterialCommunityIcons name="chart-line" size={20} color={COLORS.accent} />
            <Text className="text-text text-base font-semibold">
              AI Quality Dashboard
            </Text>
          </View>

          {aiQuality ? (
            <>
              <View className="flex-row flex-wrap gap-2 mb-3">
                <View className="w-[48%] bg-bg rounded-xl p-3 border border-border">
                  <Text className="text-text-muted text-[11px]">Total Scans</Text>
                  <Text className="text-text text-lg font-bold">
                    {aiQuality.totalScans}
                  </Text>
                  <Text className="text-text-muted text-[10px]">
                    {aiQuality.confirmedCount} confirmed
                  </Text>
                </View>
                <View className="w-[48%] bg-bg rounded-xl p-3 border border-border">
                  <Text className="text-text-muted text-[11px]">Schema Valid / Fallback</Text>
                  <Text className="text-income text-lg font-bold">
                    {pctText(aiQuality.schemaValidRate)}{" "}
                    <Text className="text-warning text-xs font-semibold">
                      / {pctText(aiQuality.fallbackRate)}
                    </Text>
                  </Text>
                </View>
                <View className="w-[48%] bg-bg rounded-xl p-3 border border-border">
                  <Text className="text-text-muted text-[11px]">Latency p50 / p95</Text>
                  <Text className="text-text text-sm font-bold mt-0.5">
                    {msText(aiQuality.p50LatencyMs)} / {msText(aiQuality.p95LatencyMs)}
                  </Text>
                </View>
                <View className="w-[48%] bg-bg rounded-xl p-3 border border-border">
                  <Text className="text-text-muted text-[11px]">Mean Tokens (In / Out)</Text>
                  <Text className="text-text text-sm font-bold mt-0.5">
                    {aiQuality.meanInputTokens ?? "—"} / {aiQuality.meanOutputTokens ?? "—"}
                  </Text>
                </View>
              </View>

              {/* Category Suggestion Sources */}
              <View className="bg-bg rounded-xl p-3 border border-border mb-3">
                <Text className="text-text-muted text-xs font-semibold mb-2">
                  Category Suggestion Source
                </Text>
                <View className="flex-row justify-between">
                  {(
                    [
                      ["Memory", aiQuality.categorySources.memory, COLORS.income],
                      ["Few-shot", aiQuality.categorySources.fewshot, COLORS.accent],
                      ["Model", aiQuality.categorySources.model, COLORS.text],
                      ["Fallback", aiQuality.categorySources.fallback, COLORS.warning],
                    ] as const
                  ).map(([label, count, color]) => (
                    <View key={label} className="items-center">
                      <Text className="text-base font-bold" style={{ color }}>
                        {count}
                      </Text>
                      <Text className="text-text-muted text-[10px]">{label}</Text>
                    </View>
                  ))}
                </View>
              </View>

              {/* Per-Field Edit Rates */}
              <View className="bg-bg rounded-xl p-3 border border-border mb-3">
                <Text className="text-text-muted text-xs font-semibold mb-2">
                  Per-Field User Edit Rate
                </Text>
                <View className="gap-1.5">
                  {Object.entries(aiQuality.perFieldEditRate).map(([field, stat]) => (
                    <View key={field} className="flex-row justify-between">
                      <Text className="text-text text-xs capitalize">{field}</Text>
                      <Text className="text-text-muted text-xs">
                        {stat.total === 0
                          ? "— (n=0)"
                          : `${pctText(stat.rate)} (${stat.edited}/${stat.total})`}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>

              {/* High vs Check Calibration Chart */}
              <Text className="text-text-muted text-xs font-semibold mb-2">
                Confidence Calibration (High vs Check Edit Rate)
              </Text>
              <CalibrationChart calibration={aiQuality.calibration} />
            </>
          ) : null}
        </View>

        {/* 3. General Settings */}
        <View className="bg-surface rounded-2xl p-4 border border-border mb-4">
          <View className="flex-row items-center gap-2 mb-3">
            <MaterialCommunityIcons name="cog-outline" size={20} color={COLORS.accent} />
            <Text className="text-text text-base font-semibold">Settings</Text>
          </View>

          <Text className="text-text-muted text-xs mb-1.5">Default Currency</Text>
          <View className="flex-row flex-wrap gap-2 mb-4">
            {CURRENCY_OPTIONS.map((curr) => {
              const active = settings.currency === curr;
              return (
                <Pressable
                  key={curr}
                  onPress={() => void updateSettings({ currency: curr })}
                  className={`px-3 py-1.5 rounded-xl border ${
                    active ? "bg-accent/20 border-accent" : "bg-bg border-border"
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

          <View className="flex-row items-center justify-between pt-2 border-t border-border">
            <View>
              <Text className="text-text text-sm font-medium">Payday Start Day</Text>
              <Text className="text-text-muted text-xs">
                Monthly interval starts on day {settings.paydayStartDay}
              </Text>
            </View>
            <View className="flex-row items-center gap-2">
              <Pressable
                onPress={() =>
                  void updateSettings({
                    paydayStartDay: Math.max(1, settings.paydayStartDay - 1),
                  })
                }
                className="w-8 h-8 rounded-lg bg-surface-elevated border border-border items-center justify-center"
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
                className="w-8 h-8 rounded-lg bg-surface-elevated border border-border items-center justify-center"
              >
                <Text className="text-text font-bold">+</Text>
              </Pressable>
            </View>
          </View>
        </View>

        {/* 4. Data Export & Retention (FR-8, Section 10) */}
        <View className="bg-surface rounded-2xl p-4 border border-border">
          <View className="flex-row items-center gap-2 mb-3">
            <MaterialCommunityIcons name="database-outline" size={20} color={COLORS.accent} />
            <Text className="text-text text-base font-semibold">Data &amp; Privacy</Text>
          </View>

          <View className="gap-2 mb-4">
            <Pressable
              onPress={handleExportCsv}
              className="flex-row items-center justify-between bg-bg rounded-xl px-3.5 py-3 border border-border"
            >
              <Text className="text-text text-sm font-medium">Export Transactions (CSV)</Text>
              <MaterialCommunityIcons name="file-delimited-outline" size={18} color={COLORS.accent} />
            </Pressable>
            <Pressable
              onPress={handleExportJson}
              className="flex-row items-center justify-between bg-bg rounded-xl px-3.5 py-3 border border-border"
            >
              <Text className="text-text text-sm font-medium">Export Transactions (JSON)</Text>
              <MaterialCommunityIcons name="code-json" size={18} color={COLORS.accent} />
            </Pressable>
            <Pressable
              onPress={handleExportCorrections}
              className="flex-row items-center justify-between bg-bg rounded-xl px-3.5 py-3 border border-border"
            >
              <Text className="text-text text-sm font-medium">
                Export Anonymised Corrections Dataset
              </Text>
              <MaterialCommunityIcons name="database-export-outline" size={18} color={COLORS.accent} />
            </Pressable>
          </View>

          {/* Attachment Retention */}
          <View className="bg-bg rounded-xl p-3 border border-border mb-4">
            <Text className="text-text text-xs font-semibold mb-2">
              Delete Slip Images Older Than {retentionMonths} Months
            </Text>
            <View className="flex-row items-center justify-between">
              <View className="flex-row gap-2">
                {[3, 6, 12].map((m) => (
                  <Pressable
                    key={m}
                    onPress={() => setRetentionMonths(m)}
                    className={`px-3 py-1.5 rounded-lg border ${
                      retentionMonths === m
                        ? "bg-accent/20 border-accent"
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
                className="px-3.5 py-1.5 rounded-lg bg-surface-elevated border border-border"
              >
                <Text className="text-warning text-xs font-semibold">Clean Images</Text>
              </Pressable>
            </View>
          </View>

          <Pressable
            onPress={handleResetConfirm}
            className="py-3 rounded-xl bg-expense/15 border border-expense/50 items-center"
          >
            <Text className="text-expense text-sm font-semibold">Reset All Local Data</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
