import * as SecureStore from "expo-secure-store";

const GEMINI_API_KEY_STORAGE_KEY = "slipledger_gemini_api_key_v1";

function getDevEnvFallbackKey(): string | null {
  const isDev = typeof __DEV__ !== "undefined" && __DEV__;
  if (!isDev) {
    return null;
  }
  const envVal = process.env.EXPO_PUBLIC_DEV_GEMINI_API_KEY;
  return envVal && envVal.trim().length > 0 ? envVal.trim() : null;
}

export async function getGeminiApiKey(): Promise<string | null> {
  try {
    const val = await SecureStore.getItemAsync(GEMINI_API_KEY_STORAGE_KEY);
    if (val && val.trim().length > 0) {
      return val.trim();
    }
  } catch {
    // Fall through to dev-only fallback
  }
  return getDevEnvFallbackKey();
}

export async function getApiKeySource(): Promise<"device" | "dev_env" | "none"> {
  try {
    const val = await SecureStore.getItemAsync(GEMINI_API_KEY_STORAGE_KEY);
    if (val && val.trim().length > 0) {
      return "device";
    }
  } catch {
    // Ignore
  }
  return getDevEnvFallbackKey() ? "dev_env" : "none";
}

export async function setGeminiApiKey(apiKey: string): Promise<void> {
  const cleaned = apiKey.trim();
  if (!cleaned) {
    await SecureStore.deleteItemAsync(GEMINI_API_KEY_STORAGE_KEY);
    return;
  }
  await SecureStore.setItemAsync(GEMINI_API_KEY_STORAGE_KEY, cleaned);
}

export async function clearGeminiApiKey(): Promise<void> {
  await SecureStore.deleteItemAsync(GEMINI_API_KEY_STORAGE_KEY);
}

export function maskApiKey(apiKey: string | null): string | null {
  if (!apiKey) {
    return null;
  }
  const trimmed = apiKey.trim();
  if (trimmed.length <= 8) {
    return "••••••••";
  }
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

export async function getMaskedGeminiApiKey(): Promise<string | null> {
  const key = await getGeminiApiKey();
  return maskApiKey(key);
}
