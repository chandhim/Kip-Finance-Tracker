import { File, Paths } from "expo-file-system";
import { DEPRECATED_GEMINI_MODELS, MODEL_ID, PROMPT_VERSION } from "../ai/config";
import type { AppSettings } from "../domain/types";

export const DEFAULT_SETTINGS: AppSettings = {
  currency: "LKR",
  paydayStartDay: 1,
  modelId: MODEL_ID,
  promptVersion: PROMPT_VERSION,
  fewShotEnabled: true,
  selfConsistencyEnabled: false,
  amountSanityLimitLkr: 10_000_000,
  consentAccepted: false,
  consentAcceptedAt: null,
  hideBalances: false,
  themeMode: "dark",
};

function getSettingsFile(): File {
  return new File(Paths.document, "slipledger_settings.json");
}

export async function loadAppSettings(): Promise<AppSettings> {
  try {
    const file = getSettingsFile();
    if (!file.exists) {
      return { ...DEFAULT_SETTINGS };
    }
    const raw = await file.text();
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const merged: AppSettings = {
      ...DEFAULT_SETTINGS,
      ...parsed,
    };
    if (DEPRECATED_GEMINI_MODELS.has(merged.modelId)) {
      merged.modelId = MODEL_ID;
      await file.write(JSON.stringify(merged, null, 2));
    }
    return merged;
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveAppSettings(settings: AppSettings): Promise<void> {
  const file = getSettingsFile();
  if (!file.exists) {
    file.create({ intermediates: true, overwrite: true });
  }
  await file.write(JSON.stringify(settings, null, 2));
}
