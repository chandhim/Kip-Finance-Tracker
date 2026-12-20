import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React from "react";
import { Linking, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme } from "../ui/theme";

const SECTIONS: readonly { title: string; body: string }[] = [
  {
    title: "1. Acceptance of Terms",
    body: "By installing or using Kip (developed by chandhim), you agree to these Terms & Conditions. If you do not agree, please discontinue use of the application.",
  },
  {
    title: "2. Local-First Data & User Responsibility",
    body: "Kip stores your accounts, transactions, budgets, merchant aliases, extraction caches, and slip images locally on your device in SQLite and app storage. Kip does not operate a cloud server or store copies of your financial records. You are solely responsible for exporting backups (CSV/JSON) before uninstalling the app or resetting your device.",
  },
  {
    title: "3. Bring Your Own API Key (BYOK) & AI Extraction",
    body: "AI receipt and bank slip extraction is optional. To use it, you provide your own Google Gemini API key, which is stored encrypted on your device using Android Keystore / SecureStore and is never transmitted to Kip's developer. When you scan a slip, the resized slip image, your category names, and up to three redacted text-only past corrections (if enabled) are sent directly from your device to Google's Gemini API. Your use of the Gemini API is subject to Google's Gemini API Additional Terms of Service, including any free-tier data usage policies.",
  },
  {
    title: "4. Privacy & Redaction Limitations",
    body: "Before storing comments, extraction caches, and telemetry locally, Kip redacts Luhn-valid card numbers, masked card numbers (preserving only the last 4 digits), and labelled bank account numbers. However, receipt images themselves are transmitted to Google's Gemini API as captured and are not visually blurred prior to upload. Do not scan documents containing sensitive personal or financial information you do not wish to send to Google.",
  },
  {
    title: "5. Accuracy & No Financial Advice",
    body: "AI extraction is assistive and may produce errors. Kip never saves extracted entries without your explicit confirmation, and highlights uncertain fields for review. You are responsible for verifying all amounts, dates, accounts, and categories before confirming. Kip is a personal expense-tracking tool and does not provide financial, accounting, legal, or tax advice.",
  },
  {
    title: "6. Disclaimer of Warranties & Limitation of Liability",
    body: "Kip is provided \"as is\" and \"as available\" without warranties of any kind, express or implied. To the fullest extent permitted by law, chandhim shall not be liable for any data loss, inaccurate AI extractions, third-party API downtime, rate limits, or indirect or consequential damages arising from use of the app.",
  },
  {
    title: "7. Changes to These Terms",
    body: "These Terms & Conditions may be updated with future versions of Kip. Continued use of the application after an update constitutes acceptance of the revised terms.",
  },
];

export default function TermsScreen() {
  const { colors } = useTheme();
  return (
    <SafeAreaView className="flex-1 bg-bg" edges={["top", "bottom"]}>
      <View className="flex-row items-center justify-between px-4 pt-3 pb-4 border-b border-border/60">
        <Pressable
          onPress={() => router.back()}
          className="w-10 h-10 rounded-full items-center justify-center"
          accessibilityLabel="Go back"
        >
          <MaterialCommunityIcons name="arrow-left" size={24} color={colors.text} />
        </Pressable>
        <Text className="text-text text-xl font-medium">Terms &amp; Conditions</Text>
        <View className="w-10" />
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: 48 }}
        showsVerticalScrollIndicator={false}
      >
        <Text className="text-text text-lg font-semibold mb-1">
          Kip — Terms &amp; Conditions
        </Text>
        <Text className="text-text-muted text-xs mb-5">
          Effective December 2026 • Author: chandhim
        </Text>

        <View className="gap-4">
          {SECTIONS.map((sec) => (
            <View
              key={sec.title}
              className="bg-bg rounded-2xl p-4 border border-border"
            >
              <Text className="text-text text-sm font-semibold mb-1.5">
                {sec.title}
              </Text>
              <Text className="text-text-muted text-xs leading-5">
                {sec.body}
              </Text>
            </View>
          ))}
        </View>

        <Pressable
          onPress={() =>
            void Linking.openURL("https://ai.google.dev/gemini-api/terms")
          }
          className="mt-5 py-3.5 rounded-full bg-surface border border-border items-center"
        >
          <Text className="text-accent text-xs font-semibold">
            View Google Gemini API Terms of Service ↗
          </Text>
        </Pressable>

        <Text className="text-text-muted text-xs text-center mt-6">
          Kip v1.0.0 • Developed by chandhim
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}
