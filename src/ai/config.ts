export type PromptVersion = "v1" | "v2" | "v3";

export interface AiConfig {
  modelId: string;
  promptVersion: PromptVersion;
  confidenceVersion: string;
  timeoutMs: number;
  maxRetries: number;
  baseBackoffMs: number;
  imageMaxWidth: number;
  imageQuality: number;
  amountSanityLimitLkr: number;
  maxFewShotExamples: number;
  defaultCurrency: string;
  temperature: number;
  fewShotEnabled: boolean;
  selfConsistencyEnabled: boolean;
}

export const AVAILABLE_GEMINI_MODELS = [
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-2.0-flash",
] as const;

export const AVAILABLE_PROMPT_VERSIONS: readonly PromptVersion[] = [
  "v1",
  "v2",
  "v3",
];

export const MODEL_ID = "gemini-2.5-flash";
export const PROMPT_VERSION: PromptVersion = "v3";
export const CONFIDENCE_VERSION = "c1";

export const DEFAULT_AI_CONFIG: AiConfig = {
  modelId: MODEL_ID,
  promptVersion: PROMPT_VERSION,
  confidenceVersion: CONFIDENCE_VERSION,
  timeoutMs: 20_000,
  maxRetries: 2,
  baseBackoffMs: 600,
  imageMaxWidth: 1280,
  imageQuality: 0.75,
  amountSanityLimitLkr: 10_000_000,
  maxFewShotExamples: 3,
  defaultCurrency: "LKR",
  temperature: 0.1,
  fewShotEnabled: true,
  selfConsistencyEnabled: false,
};

export function createAiConfig(overrides: Partial<AiConfig> = {}): AiConfig {
  return {
    ...DEFAULT_AI_CONFIG,
    ...overrides,
  };
}
