import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React from "react";
import { Linking, Modal, Pressable, ScrollView, Text, View } from "react-native";
import { useLedgerStore } from "../store/useLedgerStore";
import { useTheme } from "./theme";
import { useSlipScanner } from "./useSlipScanner";

const GEMINI_TERMS_URL = "https://ai.google.dev/gemini-api/terms";

export function ConsentModal() {
  const { colors, themeVars } = useTheme();
  const open = useLedgerStore((s) => s.consentModalOpen);
  const acceptConsent = useLedgerStore((s) => s.acceptConsent);
  const cancelConsent = useLedgerStore((s) => s.cancelConsent);
  const { launchPicker } = useSlipScanner();

  const handleAccept = async () => {
    const origin = await acceptConsent();
    if (origin) {
      void launchPicker(origin);
    }
  };

  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={cancelConsent}>
      <View style={themeVars} className="flex-1 bg-black/75 items-center justify-center px-5">
        <View className="w-full max-w-md rounded-2xl bg-surface border border-border p-5">
          <View className="flex-row items-center gap-3 mb-3">
            <View className="w-10 h-10 rounded-full bg-accent/15 items-center justify-center">
              <MaterialCommunityIcons
                name="shield-check-outline"
                size={22}
                color={colors.accent}
              />
            </View>
            <Text className="text-text text-lg font-semibold flex-1">
              AI Slip Scanner Privacy Notice
            </Text>
          </View>

          <ScrollView className="max-h-80">
            <Text className="text-text-muted text-sm leading-5 mb-3">
              Before scanning your first slip, please review what leaves your device when using Gemini extraction:
            </Text>

            <View className="bg-bg rounded-xl p-3.5 border border-border mb-3 gap-2">
              <Text className="text-text text-xs leading-5">
                • <Text className="font-semibold">Processed slip image</Text> (resized JPEG). Note: images are sent as captured and are not visually blurred before upload.
              </Text>
              <Text className="text-text text-xs leading-5">
                • <Text className="font-semibold">Your category names</Text> (used to constrain AI suggestions).
              </Text>
              <Text className="text-text text-xs leading-5">
                • <Text className="font-semibold">Up to 3 redacted past corrections</Text> (text fields only — no images, no comments, and card/account numbers are stripped). You can disable few-shot learning anytime in Settings.
              </Text>
            </View>

            <Text className="text-warning text-xs leading-5 mb-3">
              Google&apos;s Gemini API free tier may use submitted prompts and images to improve Google products. Avoid scanning slips with sensitive unmasked financial details if you use a free-tier key.
            </Text>

            <Pressable
              onPress={() => void Linking.openURL(GEMINI_TERMS_URL)}
              className="py-1.5"
            >
              <Text className="text-accent text-xs underline">
                Read Google Gemini API Additional Terms of Service ↗
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                cancelConsent();
                router.push("/terms");
              }}
              className="py-1.5 mb-2"
            >
              <Text className="text-accent text-xs underline">
                Read Kip Terms &amp; Conditions
              </Text>
            </Pressable>
          </ScrollView>

          <View className="flex-row gap-3 mt-4">
            <Pressable
              onPress={cancelConsent}
              className="flex-1 py-3 rounded-xl bg-surface-elevated border border-border items-center"
            >
              <Text className="text-text-muted font-medium">Cancel</Text>
            </Pressable>
            <Pressable
              onPress={() => void handleAccept()}
              className="flex-1 py-3 rounded-xl bg-accent items-center"
            >
              <Text className="text-bg font-semibold">I Understand &amp; Accept</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
