import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { computeFieldConfidence, findFewShotMajorityCategory } from "../../src/ai/confidence";
import { CONFIDENCE_VERSION, MODEL_ID, PROMPT_VERSION, type PromptVersion } from "../../src/ai/config";
import { extract } from "../../src/ai/geminiClient";
import { normalizeAndCheckSlip } from "../../src/ai/normalizer";
import { buildExtractionPrompt, type FewShotTextExample } from "../../src/ai/prompts";
import { buildSlipSchema } from "../../src/ai/schema";
import { DEFAULT_CATEGORIES } from "../../src/db/seed";
import {
  aggregateEvalMetrics,
  evaluateSample,
  formatEvalMarkdownTable,
} from "../metrics";
import type { EvalLabel, EvalRunReport, EvalSampleResult, EvalSplitFile } from "../types";

interface CliArgs {
  split: "dev" | "test" | "all";
  prompt: PromptVersion;
  model: string;
  fewShot: number;
  width: number;
  rateLimitMs: number;
  mock: boolean;
}

function parseCliArgs(argv: readonly string[]): CliArgs {
  const get = (flag: string): string | undefined => {
    const idx = argv.indexOf(flag);
    return idx >= 0 && idx + 1 < argv.length ? argv[idx + 1] : undefined;
  };
  const splitArg = get("--split") ?? "test";
  const promptArg = (get("--prompt") ?? PROMPT_VERSION) as PromptVersion;
  return {
    split: splitArg === "dev" || splitArg === "test" || splitArg === "all" ? splitArg : "test",
    prompt: promptArg,
    model: get("--model") ?? MODEL_ID,
    fewShot: Number(get("--fewshot") ?? "0"),
    width: Number(get("--width") ?? "1280"),
    rateLimitMs: Number(get("--rate-limit-ms") ?? "4500"),
    mock: argv.includes("--mock"),
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildFewShotFromDev(
  devLabels: readonly EvalLabel[],
  count: number,
): FewShotTextExample[] {
  return devLabels.slice(0, count).map((lbl) => ({
    merchantNormalized: lbl.merchant_name,
    categoryName: lbl.suggested_category,
    extractedSummary: `merchant="${lbl.merchant_name ?? "unknown"}", direction="${lbl.direction}", amount=${lbl.total_amount ?? "null"}, category="unknown"`,
    confirmedSummary: `merchant="${lbl.merchant_name ?? "unknown"}", direction="${lbl.direction}", amount=${lbl.total_amount ?? "null"}, category="${lbl.suggested_category}"`,
  }));
}

async function main(): Promise<void> {
  const args = parseCliArgs(process.argv.slice(2));
  const evalDir = path.resolve(__dirname, "..");
  const labelsDir = path.join(evalDir, "labels");
  const dataDir = path.join(evalDir, "data");
  const cacheDir = path.join(evalDir, ".cache");
  const resultsDir = path.join(evalDir, "results");
  const splitPath = path.join(evalDir, "split.json");

  fs.mkdirSync(cacheDir, { recursive: true });
  fs.mkdirSync(resultsDir, { recursive: true });

  const allLabels: EvalLabel[] = fs
    .readdirSync(labelsDir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => JSON.parse(fs.readFileSync(path.join(labelsDir, f), "utf8")) as EvalLabel);

  const splitFile: EvalSplitFile = JSON.parse(
    fs.readFileSync(splitPath, "utf8"),
  ) as EvalSplitFile;

  const targetIds = new Set<string>(
    args.split === "dev"
      ? splitFile.dev
      : args.split === "test"
        ? splitFile.test
        : allLabels.map((l) => l.id),
  );
  const devIdSet = new Set<string>(splitFile.dev);
  const devLabels = allLabels.filter((l) => devIdSet.has(l.id));
  const targetLabels = allLabels.filter((l) => targetIds.has(l.id));

  const apiKey = process.env.GEMINI_API_KEY ?? "";
  if (!args.mock && !apiKey) {
    console.error(
      "GEMINI_API_KEY environment variable is required for live eval runs. Pass --mock for an offline dry run.",
    );
    process.exit(1);
  }

  const categoryNames = DEFAULT_CATEGORIES.map((c) => c.name);
  const schema = buildSlipSchema(categoryNames);
  const fewShotExamples =
    args.fewShot > 0 ? buildFewShotFromDev(devLabels, args.fewShot) : [];
  const fewShotMajority = findFewShotMajorityCategory(fewShotExamples);

  const prompt = buildExtractionPrompt({
    promptVersion: args.prompt,
    categoryNames,
    fewShotExamples,
  });

  const sampleResults: EvalSampleResult[] = [];
  let lastNetworkCallMs = 0;

  for (const label of targetLabels) {
    const imgPath = path.join(dataDir, label.image_file);
    let rawOutput: unknown;
    let latencyMs = 0;
    let inputTokens: number | null = null;
    let outputTokens: number | null = null;
    let cacheHit = false;
    let callError: string | undefined;

    if (args.mock) {
      // Offline dry-run mode verifies the full eval harness without API spend
      rawOutput = {
        merchant_name: label.merchant_name,
        transaction_date: label.transaction_date,
        currency: label.currency,
        subtotal: label.subtotal,
        tax: label.tax,
        fee: label.fee,
        total_amount: label.total_amount,
        payment_method_hint: label.payment_method_hint,
        direction: label.direction,
        suggested_category: label.suggested_category,
        line_items: label.line_items,
        notes: label.notes,
      };
      latencyMs = 120;
      inputTokens = 650;
      outputTokens = 180;
      cacheHit = true;
    } else {
      if (!fs.existsSync(imgPath)) {
        sampleResults.push(
          evaluateSample({
            label,
            normalized: null,
            fieldConfidence: null,
            schemaValid: false,
            latencyMs: 0,
            inputTokens: null,
            outputTokens: null,
            cacheHit: false,
            error: `Missing slip image: ${imgPath}`,
          }),
        );
        continue;
      }

      const bytes = fs.readFileSync(imgPath);
      const sha256 = crypto.createHash("sha256").update(bytes).digest("hex");
      const cacheKey = `${sha256}_${args.prompt}_${args.model.replace(/[^\w.-]/g, "_")}_fs${args.fewShot}_w${args.width}.json`;
      const cachePath = path.join(cacheDir, cacheKey);

      if (fs.existsSync(cachePath)) {
        const cached = JSON.parse(fs.readFileSync(cachePath, "utf8")) as {
          raw: unknown;
          latencyMs: number;
          inputTokens: number | null;
          outputTokens: number | null;
        };
        rawOutput = cached.raw;
        latencyMs = cached.latencyMs;
        inputTokens = cached.inputTokens;
        outputTokens = cached.outputTokens;
        cacheHit = true;
      } else {
        const elapsed = Date.now() - lastNetworkCallMs;
        if (lastNetworkCallMs > 0 && elapsed < args.rateLimitMs) {
          await sleep(args.rateLimitMs - elapsed);
        }
        lastNetworkCallMs = Date.now();

        try {
          const res = await extract(
            { base64: bytes.toString("base64"), mimeType: "image/jpeg" },
            prompt,
            {
              apiKey,
              categoryNames,
              config: {
                modelId: args.model,
                promptVersion: args.prompt,
                imageMaxWidth: args.width,
              },
            },
          );
          rawOutput = res.raw;
          latencyMs = res.latencyMs;
          inputTokens = res.usage.inputTokens;
          outputTokens = res.usage.outputTokens;
          fs.writeFileSync(
            cachePath,
            JSON.stringify(
              { raw: rawOutput, latencyMs, inputTokens, outputTokens },
              null,
              2,
            ),
            "utf8",
          );
        } catch (err) {
          callError = err instanceof Error ? err.message : "Extraction failed";
        }
      }
    }

    if (callError) {
      sampleResults.push(
        evaluateSample({
          label,
          normalized: null,
          fieldConfidence: null,
          schemaValid: false,
          latencyMs,
          inputTokens,
          outputTokens,
          cacheHit,
          error: callError,
        }),
      );
      continue;
    }

    const parsed = schema.safeParse(rawOutput);
    if (!parsed.success) {
      sampleResults.push(
        evaluateSample({
          label,
          normalized: null,
          fieldConfidence: null,
          schemaValid: false,
          latencyMs,
          inputTokens,
          outputTokens,
          cacheHit,
          error: "Zod validation failed",
        }),
      );
      continue;
    }

    const normalized = normalizeAndCheckSlip(parsed.data, {
      categories: DEFAULT_CATEGORIES,
      todayIso: "2026-12-19",
    });
    const confidence = computeFieldConfidence({
      normalized,
      dateDefaulted: normalized.occurredAt === null,
      knownMerchantAlias: false,
      categorySource: normalized.categoryFallback ? "fallback" : "model",
      fewShotMajorityCategory: fewShotMajority,
    });

    sampleResults.push(
      evaluateSample({
        label,
        normalized,
        fieldConfidence: confidence,
        schemaValid: true,
        latencyMs,
        inputTokens,
        outputTokens,
        cacheHit,
      }),
    );
  }

  const metrics = aggregateEvalMetrics(sampleResults);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const runId = `${args.split}_${args.prompt}_${args.model.replace(/[^\w.-]/g, "-")}_fs${args.fewShot}_w${args.width}_${stamp}`;

  const report: EvalRunReport = {
    runId,
    createdAt: new Date().toISOString(),
    split: args.split,
    model: args.model,
    promptVersion: args.prompt,
    confidenceVersion: CONFIDENCE_VERSION,
    fewShotCount: args.fewShot,
    imageWidth: args.width,
    metrics,
    samples: sampleResults,
  };

  const jsonPath = path.join(resultsDir, `${runId}.json`);
  const mdPath = path.join(resultsDir, `${runId}.md`);
  const markdown = formatEvalMarkdownTable(report);

  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2) + "\n", "utf8");
  fs.writeFileSync(mdPath, markdown, "utf8");

  console.log(markdown);
  console.log(`Saved JSON report: ${jsonPath}`);
  console.log(`Saved Markdown report: ${mdPath}`);
}

if (require.main === module) {
  void main();
}
