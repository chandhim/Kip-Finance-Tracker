import * as ImagePicker from "expo-image-picker";
import { useCallback } from "react";
import { Alert } from "react-native";
import { useLedgerStore } from "../store/useLedgerStore";

export function useSlipScanner() {
  const requestScanWithConsent = useLedgerStore((s) => s.requestScanWithConsent);
  const handlePickedSlipImage = useLedgerStore((s) => s.handlePickedSlipImage);
  const showToast = useLedgerStore((s) => s.showToast);

  const launchPicker = useCallback(
    async (origin: "camera" | "gallery") => {
      try {
        if (origin === "camera") {
          const perm = await ImagePicker.requestCameraPermissionsAsync();
          if (!perm.granted) {
            showToast("Camera permission is required to scan slips.", "warning");
            return;
          }
          const result = await ImagePicker.launchCameraAsync({
            mediaTypes: ["images"],
            quality: 0.9,
          });
          if (!result.canceled && result.assets[0]?.uri) {
            await handlePickedSlipImage(result.assets[0].uri);
          }
        } else {
          const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
          if (!perm.granted) {
            showToast("Photo library permission is required to pick slips.", "warning");
            return;
          }
          const result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ["images"],
            quality: 0.9,
          });
          if (!result.canceled && result.assets[0]?.uri) {
            await handlePickedSlipImage(result.assets[0].uri);
          }
        }
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : "Could not open image picker.",
          "error",
        );
      }
    },
    [handlePickedSlipImage, showToast],
  );

  const startScan = useCallback(
    (origin: "camera" | "gallery") => {
      const allowed = requestScanWithConsent(origin);
      if (allowed) {
        void launchPicker(origin);
      }
    },
    [requestScanWithConsent, launchPicker],
  );

  const promptScanSource = useCallback(() => {
    Alert.alert("Scan Receipt or Bank Slip", "Choose image source", [
      { text: "Camera", onPress: () => startScan("camera") },
      { text: "Photo Library", onPress: () => startScan("gallery") },
      { text: "Cancel", style: "cancel" },
    ]);
  }, [startScan]);

  return { startScan, launchPicker, promptScanSource };
}
