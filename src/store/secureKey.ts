import * as SecureStore from "expo-secure-store";

const GEMINI_API_KEY_STORAGE_KEY = "slipledger_gemini_api_key_v1";

export async function getGeminiApiKey(): Promise<string | null> {
  try {
    const val = await SecureStore.getItemAsync(GEMINI_API_KEY_STORAGE_KEY);
    return val && val.trim().length > 0 ? val.trim() : null;
  } catch {
    return null;
  }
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
