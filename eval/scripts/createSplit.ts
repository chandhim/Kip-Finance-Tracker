import fs from "node:fs";
import path from "node:path";
import type { EvalLabel, EvalSplitFile } from "../types";

const DEFAULT_SEED = 20260420;
const DEV_RATIO = 0.3;

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleSeeded<T>(items: readonly T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Stratified 30% dev / 70% test split by (slip_type, language) with fixed seed (Section 9.1).
 */
export function buildStratifiedSplit(
  labels: readonly EvalLabel[],
  seed: number = DEFAULT_SEED,
  devRatio: number = DEV_RATIO,
): EvalSplitFile {
  const rng = mulberry32(seed);
  const strata = new Map<string, EvalLabel[]>();

  for (const label of labels) {
    const key = `${label.slip_type}__${label.language}`;
    const group = strata.get(key) ?? [];
    group.push(label);
    strata.set(key, group);
  }

  const dev: string[] = [];
  const test: string[] = [];

  const sortedKeys = Array.from(strata.keys()).sort();
  for (const key of sortedKeys) {
    const group = shuffleSeeded(strata.get(key) ?? [], rng);
    if (group.length === 1) {
      // Put singletons in test unless dev is empty/under-represented
      if (dev.length / Math.max(1, dev.length + test.length) < devRatio) {
        dev.push(group[0].id);
      } else {
        test.push(group[0].id);
      }
      continue;
    }
    const devCount = Math.max(1, Math.round(group.length * devRatio));
    for (let i = 0; i < group.length; i += 1) {
      if (i < devCount) {
        dev.push(group[i].id);
      } else {
        test.push(group[i].id);
      }
    }
  }

  dev.sort();
  test.sort();

  return {
    seed,
    devRatio,
    createdAt: new Date().toISOString(),
    dev,
    test,
  };
}

function main(): void {
  const evalDir = path.resolve(__dirname, "..");
  const labelsDir = path.join(evalDir, "labels");
  const splitPath = path.join(evalDir, "split.json");
  const force = process.argv.includes("--force");

  if (fs.existsSync(splitPath) && !force) {
    console.error(
      "eval/split.json already exists. Per SRS 9.1, splits must not be regenerated once fixed. Pass --force to override.",
    );
    process.exit(1);
  }

  const files = fs
    .readdirSync(labelsDir)
    .filter((f) => f.endsWith(".json"))
    .sort();
  const labels: EvalLabel[] = files.map((f) =>
    JSON.parse(fs.readFileSync(path.join(labelsDir, f), "utf8")) as EvalLabel,
  );

  const split = buildStratifiedSplit(labels);
  fs.writeFileSync(splitPath, JSON.stringify(split, null, 2) + "\n", "utf8");
  console.log(
    `Wrote stratified split to ${splitPath}: dev=${split.dev.length}, test=${split.test.length} (seed=${split.seed})`,
  );
}

if (require.main === module) {
  main();
}
