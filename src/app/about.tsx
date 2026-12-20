import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React from "react";
import { Image, Linking, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme } from "../ui/theme";

const TECH_STACK = [
  "Expo & React Native",
  "TypeScript Strict",
  "SQLite + Drizzle",
  "Gemini Structured Output",
  "Zod Validation",
  "Signal Calibration",
] as const;

export default function AboutScreen() {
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
        <Text className="text-text text-xl font-medium">About</Text>
        <View className="w-10" />
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: 48 }}
        showsVerticalScrollIndicator={false}
      >
        {/* App Identity Hero */}
        <View className="items-center py-6">
          <Image
            source={require("../../assets/icon.png")}
            className="w-20 h-20 rounded-3xl border border-border mb-4"
          />
          <Text className="text-text text-3xl font-bold tracking-tight">Kip</Text>
          <Text className="text-text-muted text-xs font-medium mt-1">
            Version 1.0.0
          </Text>
          <Text className="text-text-muted text-sm text-center mt-3 leading-5 px-4">
            Local-first personal finance tracker with calibrated, self-improving AI receipt &amp; bank slip extraction.
          </Text>
        </View>

        {/* Authorship Card */}
        <View className="bg-bg rounded-2xl p-4 border border-border mb-4">
          <Text className="text-text-muted text-xs uppercase tracking-wider font-semibold mb-2">
            Author
          </Text>
          <View className="flex-row items-center gap-3.5">
            <View className="w-11 h-11 rounded-2xl bg-surface-active items-center justify-center">
              <Text className="text-accent text-lg font-bold">C</Text>
            </View>
            <View className="flex-1">
              <Text className="text-text text-base font-semibold">chandhim</Text>
              <Text className="text-text-muted text-xs mt-0.5">
                Designed &amp; developed by chandhim
              </Text>
            </View>
          </View>
        </View>

        {/* AI Architecture Highlight */}
        <View className="bg-bg rounded-2xl p-4 border border-border mb-4">
          <Text className="text-text-muted text-xs uppercase tracking-wider font-semibold mb-2.5">
            How Kip&apos;s AI Loop Works
          </Text>
          <View className="gap-2">
            <Text className="text-text text-xs leading-5">
              1. <Text className="font-semibold text-accent">Structured Extraction:</Text> Gemini returns schema-constrained JSON validated by Zod at runtime.
            </Text>
            <Text className="text-text text-xs leading-5">
              2. <Text className="font-semibold text-accent">Deterministic Checks:</Text> Arithmetic, line-item sums, dates, and ISO currencies are verified locally.
            </Text>
            <Text className="text-text text-xs leading-5">
              3. <Text className="font-semibold text-accent">Signal-Based Confidence:</Text> Uncertain fields are highlighted in amber (Check) from verifiable signals.
            </Text>
            <Text className="text-text text-xs leading-5">
              4. <Text className="font-semibold text-accent">Continuous Learning:</Text> Every confirmed edit updates local merchant memory, redacted few-shot examples, and calibration metrics.
            </Text>
          </View>
        </View>

        {/* Tech Stack */}
        <View className="bg-bg rounded-2xl p-4 border border-border mb-4">
          <Text className="text-text-muted text-xs uppercase tracking-wider font-semibold mb-2.5">
            Built With
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {TECH_STACK.map((item) => (
              <View
                key={item}
                className="px-3 py-1.5 rounded-full bg-surface border border-border"
              >
                <Text className="text-text text-xs font-medium">{item}</Text>
              </View>
            ))}
          </View>
        </View>

        {/* Legal & Policies */}
        <View className="bg-bg rounded-2xl border border-border overflow-hidden">
          <Pressable
            onPress={() => router.push("/terms")}
            className="flex-row items-center justify-between px-4 py-4 border-b border-border/70"
          >
            <View className="flex-row items-center gap-3">
              <MaterialCommunityIcons
                name="file-document-outline"
                size={20}
                color={colors.text}
              />
              <Text className="text-text text-sm font-medium">
                Terms &amp; Conditions
              </Text>
            </View>
            <MaterialCommunityIcons
              name="chevron-right"
              size={20}
              color={colors.textMuted}
            />
          </Pressable>

          <Pressable
            onPress={() =>
              void Linking.openURL("https://ai.google.dev/gemini-api/terms")
            }
            className="flex-row items-center justify-between px-4 py-4"
          >
            <View className="flex-row items-center gap-3">
              <MaterialCommunityIcons
                name="shield-check-outline"
                size={20}
                color={colors.text}
              />
              <Text className="text-text text-sm font-medium">
                Google Gemini API Terms ↗
              </Text>
            </View>
            <MaterialCommunityIcons
              name="open-in-new"
              size={18}
              color={colors.textMuted}
            />
          </Pressable>
        </View>

        <Text className="text-text-muted text-xs text-center mt-6">
          © {new Date().getFullYear()} chandhim • Kip
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}
