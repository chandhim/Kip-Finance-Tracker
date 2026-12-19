<div align="center">

<img src="assets/icon.png" alt="Kip App Icon" width="112" height="112" />

# Kip

### Local-First Personal Finance Tracker with a Calibrated, Self-Improving Multimodal AI Extraction Pipeline

[![Expo SDK](https://img.shields.io/badge/Expo_SDK-58.1-000020?style=flat-square&logo=expo&logoColor=white)](https://expo.dev)
[![React Native](https://img.shields.io/badge/React_Native-0.88-61DAFB?style=flat-square&logo=react&logoColor=black)](https://reactnative.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-6.0_Strict-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Gemini Vision](https://img.shields.io/badge/Gemini-3.5_Flash_Lite-4285F4?style=flat-square&logo=google&logoColor=white)](https://ai.google.dev)
[![SQLite + Drizzle](https://img.shields.io/badge/SQLite-Drizzle_ORM-003B57?style=flat-square&logo=sqlite&logoColor=white)](https://orm.drizzle.team)
[![Tests](https://img.shields.io/badge/Tests-48%2F48_Passing-22C55E?style=flat-square&logo=vitest&logoColor=white)](#verification--test-coverage)
[![Core Coverage](https://img.shields.io/badge/Core_Coverage-82.3%25-22C55E?style=flat-square)](#verification--test-coverage)
[![Platform](https://img.shields.io/badge/Platform-Android_APK-3DDC84?style=flat-square&logo=android&logoColor=white)](#build-standalone-android-apk-eas)

[Overview](#why-kip-stands-out) • [AI Architecture](#ai-extraction-pipeline) • [Confidence Calibration](#signal-based-confidence-calibration) • [Evaluation Harness](#offline-evaluation-harness) • [Mobile Engineering](#product--mobile-engineering) • [Quick Start](#getting-started)

</div>

---

## Why Kip Stands Out

Most AI receipt-scanning apps treat an LLM as a black-box oracle: they send an image, render raw JSON, trust uncalibrated self-reported confidence scores, and discard every correction the user makes.

**Kip** is a zero-backend, local-first Android finance tracker engineered as a **production-grade, measurable AI system on mobile**:

- **Untrusted-Model Architecture:** Gemini Vision is strictly isolated behind schema-constrained decoding, Zod validation, deterministic arithmetic/date verifiers, and PII redaction.
- **Signal-Based Confidence Calibration:** Instead of asking the LLM *"how confident are you (0–1)?"*, Kip computes binary field confidence (`High` vs. `Check`) from verifiable domain signals and tracks live calibration in an in-app **AI Quality Dashboard**.
- **Closed-Loop Human-in-the-Loop Learning:** Every confirmed user edit atomically updates local **merchant-to-category memory** (`merchant_aliases`) and feeds **redacted few-shot retrieval** (up to 3 relevant past corrections injected into future prompts).
- **Reproducible Offline Evaluation Harness (`eval/`):** Benchmarks prompt versions (`v1`/`v2`/`v3`), Gemini models, few-shot counts, and image resolutions across **8 quantitative metrics** (schema validity, exact match, Levenshtein merchant match, math-check precision, calibration gap, latency `p50`/`p95`, and token cost).
- **Privacy-First & Zero-Cost BYOK:** Users supply their own Gemini API key stored in Android Keystore (`expo-secure-store`). All financial data, embeddings/aliases, and telemetry remain 100% on-device in SQLite.

---

## AI Extraction Pipeline

Every scanned receipt or bank slip flows through a deterministic, content-addressed pipeline (`src/ai/pipeline.ts`):

```mermaid
flowchart TD
    A["Receipt / Bank Slip Image"] --> B["Preprocess<br/>Resize <=1280px, JPEG 0.75"]
    B --> C["SHA-256 Hash<br/>(Raw Image Bytes)"]
    C --> D{"SQLite extraction_cache<br/>(sha256 + prompt_version + model)"}

    D -- "Cache Hit" --> J
    D -- "Cache Miss" --> E["Build Prompt (v1/v2/v3)<br/>+ Runtime Category Enum<br/>+ <=3 Redacted Few-Shot Examples"]
    E --> F["Gemini Vision REST Client<br/>responseSchema, 20s timeout,<br/>2x retry (429/503) + jitter,<br/>filter thought:true parts"]
    F --> G["Zod Schema Validation<br/>(Strict Source of Truth)"]
    G --> H["Deterministic Normalizer<br/>Minor units, DD/MM/YYYY dates,<br/>math_valid & items_valid checks"]
    H --> I["PII Redaction<br/>Luhn cards, masked last-4, A/C #"]
    I --> K["Write extraction_cache"]
    K --> J

    J["Signal-Based Confidence + Merchant Memory<br/>(Always runs — even on cache hits)"] --> L["Duplicate Detection<br/>Exact SHA-256 + Fuzzy (+/-1%, +/-1 day)"]
    L --> M["Pre-Filled Calculator Entry Sheet<br/>Amber border on Check fields"]
    M --> N["Atomic SQLite Transaction on Confirm<br/>transactions + ai_extractions + merchant_aliases + scan_queue"]
```

### Key AI Engineering Design Choices

1. **Runtime-Constrained Structured Outputs (`src/ai/responseSchemaAdapter.ts`):** Every API request dynamically injects the user's actual SQLite categories into the JSON `responseSchema` enum, preventing hallucinated category names. Non-deletable fallbacks (`Uncategorized` for expenses, `Other income` for income) guarantee referential integrity.
2. **Gemini 3.x Resilience (`src/ai/geminiClient.ts`):** Filters out Gemini 3.x reasoning (`thought: true`) response parts prior to JSON parsing, enforces a 20-second `AbortController` timeout, and retries transient `429`/`503` responses with exponential backoff + jitter.
3. **Cache-Aware Re-Scoring:** Raw extractions are cached by `(image_sha256, prompt_version, model_id)` to eliminate redundant API calls, while **confidence calibration** and **merchant memory lookup** always re-run live so newly learned aliases immediately improve cached slips.
4. **Offline Scan Queue (`scan_queue`):** Unconfirmed or offline scans never pollute the financial ledger. Offline captures queue in SQLite, automatically process when connectivity returns (up to 3 attempts), surface as **Ready to Review** cards in Operations, and only enter `transactions` upon explicit user confirmation.

---

## Signal-Based Confidence Calibration

LLMs are notoriously overconfident when asked to self-score their own extractions. Kip replaces model self-confidence with deterministic, verifiable signals (`src/ai/confidence.ts`):

| Extracted Field | Marked `High` (Green) When | Marked `Check` (Amber) Otherwise |
| :--- | :--- | :--- |
| **Amount** | Total present, passes sanity limit (`<= 10,000,000 LKR`), **and** (`math_valid` passes **or** `items_valid` passes) | Arithmetic mismatch, missing subtotal/items, or sanity breach |
| **Date** | Valid calendar date, not in the future, not > 1 year old, and not defaulted to today | Ambiguous, impossible, stale, or missing date |
| **Merchant** | Present **and** matches a known `merchant_aliases` entry (or agrees across self-consistency passes) | Unseen or noisy merchant string |
| **Category** | Resolved from `merchant_aliases` memory **or** matches few-shot majority (and matches transaction direction) | Low-evidence guess or direction mismatch |
| **Currency** | Explicitly printed on slip as a valid ISO 4217 code | Inferred / defaulted currency |

### In-App AI Quality Dashboard
Under **More → AI Quality Dashboard**, Kip renders a live SVG `CalibrationChart` comparing real user edit rates on `High`-confidence vs. `Check`-confidence fields alongside exact sample sizes (`n`), gating statistical conclusions with *"Not enough data yet"* whenever `n < 20`.

---

## Domain Failure Modes Engineered Against

| Failure Mode | Real-World Cause | Mitigation in Kip |
| :--- | :--- | :--- |
| **Tendered Cash vs. Total Confusion** | Thermal POS receipts print `TOTAL`, `CASH TENDERED`, and `BALANCE` | Prompt `v3` targets final settled total; `math_valid` (`subtotal + tax - discount ≈ total`) and `items_valid` (`sum(line_items) ≈ total`) downgrade mismatches to `Check` |
| **Impossible & Ambiguous Dates** | Regional slips mix `DD/MM/YYYY`, `DD-MM-YY`, and OCR typos (`30/02/2026`) | `parseFlexibleDate` enforces real calendar validity and flags future or > 1-year-old dates |
| **Direction / Category Mismatch** | Bank credit slips (`income`) misclassified into expense categories (e.g., `Groceries`) | Normalizer enforces direction compatibility, falls back to `Other income`, and marks category `Check` |
| **Branch-Noisy Merchant Fragmentation** | `KEELLS SUPER - NUGEGODA 042` vs. `KEELLS SUPER - COLOMBO 07` split memory | `normalizeMerchant` strips store codes, branch/location suffixes, legal suffixes, and punctuation → `keells super` |
| **Phone Numbers Corrupted as Cards** | Naive 10+ digit regexes redact Sri Lankan mobile numbers (`07X XXX XXXX`) | `src/ai/redaction.ts` applies the **Luhn check** to 13–19 digit sequences while explicitly whitelisting Sri Lankan mobile formats (`07X` / `+94 7X`) and redacting labelled bank `A/C` numbers |
| **Duplicate Slip Ingestion** | Re-scanning the same receipt or taking two photos of the same bill | Two-tier detection (`src/domain/duplicates.ts`): exact SHA-256 byte match + fuzzy match (`±1%` amount and `±1` calendar day) |

---

## Offline Evaluation Harness

The reproducible evaluation suite in [`eval/`](eval/) benchmarks extraction quality across **8 metrics** (`eval/metrics.ts`):

1. **Schema Valid Rate** — `%` of responses passing strict Zod schema validation
2. **Amount Exact Match** — `normalized.totalMinor === label.total_minor`
3. **Date Exact Match** — normalized `YYYY-MM-DD === label.date`
4. **Merchant Match** — normalized equality or Levenshtein edit distance `<= 2`
5. **Category Accuracy** — exact match against ground-truth category
6. **Math-Check Precision** — of slips flagged `math_valid === false`, `%` where amount was actually wrong
7. **Confidence Calibration** — error rate on `High` vs. `Check` fields (target: `High <= 5%`, `Check >= 3x` higher)
8. **Latency & Token Cost** — `p50` / `p95` latency (ms) and mean input/output tokens

### Experiment Matrix

Add redacted receipt `.jpg` files to `eval/data/` and matching ground-truth `.json` labels to `eval/labels/`, generate the fixed stratified 30/70 split via `npm run eval:split`, and run `npm run eval` to populate live benchmarks:

| Experiment | Model | Prompt | Few-Shot | Width | Metrics Captured |
| :--- | :--- | :---: | :---: | :---: | :--- |
| Prompt Baseline | `gemini-3.5-flash-lite` | `v1` | `0` | `1280px` | Schema, Amount, Date, Merchant, Category, Calibration, Latency, Tokens |
| Structured Rules | `gemini-3.5-flash-lite` | `v2` | `0` | `1280px` | Schema, Amount, Date, Merchant, Category, Calibration, Latency, Tokens |
| Production Prompt | `gemini-3.5-flash-lite` | `v3` | `0` | `1280px` | Schema, Amount, Date, Merchant, Category, Calibration, Latency, Tokens |
| Higher-Capacity Model | `gemini-3.5-flash` | `v3` | `0` | `1280px` | Schema, Amount, Date, Merchant, Category, Calibration, Latency, Tokens |
| 3-Shot Corrections | `gemini-3.5-flash-lite` | `v3` | `3` | `1280px` | Schema, Amount, Date, Merchant, Category, Calibration, Latency, Tokens |
| Low-Bandwidth Resize | `gemini-3.5-flash-lite` | `v3` | `0` | `960px` | Schema, Amount, Date, Merchant, Category, Calibration, Latency, Tokens |

---

## Product & Mobile Engineering

Beyond the AI pipeline, Kip is built as a complete, shippable personal finance app:

- **Integer Minor Units (`INTEGER`):** All monetary values are stored in integer minor units (`1 LKR = 100`) to eliminate IEEE-754 floating-point drift (`src/domain/money.ts`).
- **SQL-Derived Balances:** Account balances are never stored as mutable columns — always computed via SQL: `opening_balance + income - expense - transfers_out + transfers_in`.
- **Safe Recursive-Descent Calculator (`src/domain/expressionParser.ts`):** The 5-column transaction entry keypad evaluates inline arithmetic (`+ - * /`) with a pure recursive-descent parser and zero `eval`.
- **Rich Analytics & Budgeting:**
  - **Statistics (`src/app/(tabs)/statistics.tsx`):** Single-scroll analytics featuring Expenses/Incomes overview, Cash Flow summary, dashed-grid vertical bar chart, daily/weekly/monthly/yearly averages, interactive SVG donut chart, unified split-pill category breakdown, and top merchants.
  - **Budgets (`src/app/budgets.tsx`):** Custom multi-category budgets with real-time SQL progress tracking and overspend indicators.
  - **Account Quick-Actions & Filtered Ledger:** Tap any account for instant expense/income/transfer actions, balance adjustments, or a filtered statement view with opening/closing balances.
- **Full Light & Dark Themes (`src/ui/theme.ts`):** CSS-variable-powered NativeWind v4 theme engine supporting `System`, `Dark`, and `Light` modes with consistent brand accents.

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Framework & Navigation** | Expo SDK `58.1`, React Native `0.88`, React `19.3`, Expo Router `58` |
| **Language & Validation** | TypeScript `6.0` (strict mode, zero `any`), Zod `4.6` |
| **Local Database & State** | `expo-sqlite` + Drizzle ORM `0.45`, Zustand `5.1` |
| **AI & Vision** | Google Gemini REST API (`gemini-3.5-flash-lite` default; supports `gemini-3.5-flash`, `gemini-3.8-flash`), `expo-image-manipulator`, `expo-crypto` |
| **UI, Charts & Performance** | NativeWind v4 (`tailwindcss`), `@shopify/flash-list`, `@gorhom/bottom-sheet`, `react-native-svg`, `react-native-reanimated` `4.7`, `react-native-gesture-handler` `3.3` |
| **Security & Device** | `expo-secure-store` (Android Keystore), `expo-file-system`, `expo-sharing`, `expo-haptics`, `@react-native-community/netinfo` |
| **Testing & Eval** | Vitest `5.1`, `@vitest/coverage-v8`, `tsx` |

---

## Repository Structure

```text
.
├── src/
│   ├── ai/                     # Multimodal extraction pipeline (strictly isolated)
│   │   ├── config.ts           # Model registry, prompt versions, timeouts & limits
│   │   ├── geminiClient.ts     # Isolated Gemini REST client, retries & key validation
│   │   ├── prompts.ts          # Versioned prompts (v1 / v2 / v3) + few-shot injection
│   │   ├── responseSchemaAdapter.ts  # Dynamic runtime category enum JSON schema
│   │   ├── schema.ts           # Zod validation schema (source of truth)
│   │   ├── normalizer.ts       # Deterministic money, date, math & line-item checks
│   │   ├── confidence.ts       # Signal-based High vs. Check calibration engine
│   │   ├── merchant.ts         # Branch-invariant normalization & Levenshtein matching
│   │   ├── redaction.ts        # Luhn card & bank A/C PII redaction (mobile-safe)
│   │   ├── preprocess.ts       # Image resize/compression & SHA-256 hashing
│   │   └── pipeline.ts         # End-to-end cache-aware orchestration
│   ├── domain/                 # Pure business logic (100% framework-agnostic)
│   │   ├── money.ts            # Integer minor-unit formatting & conversion
│   │   ├── dates.ts            # Local YYYY-MM-DD, payday intervals & calendar grids
│   │   ├── expressionParser.ts # Safe recursive-descent calculator parser (no eval)
│   │   ├── duplicates.ts       # Exact SHA-256 + fuzzy (+/-1%, +/-1 day) detection
│   │   └── export.ts           # CSV, JSON & anonymized corrections export
│   ├── db/                     # SQLite schema, idempotent migrations, SQL repository
│   ├── store/                  # Zustand app store, Keystore BYOK wrapper, settings
│   ├── app/                    # Expo Router screens ((tabs) + modal/stack routes)
│   └── ui/                     # Reusable sheets, charts, calendar & theme tokens
├── eval/                       # Reproducible offline AI evaluation harness
│   ├── metrics.ts              # 8-metric aggregator & Markdown report generator
│   ├── scripts/createSplit.ts  # Stratified 30/70 train/test splitter
│   ├── scripts/runEval.ts      # CLI runner (--mock and live Gemini modes)
│   └── labels/                 # Ground-truth JSON labels & split manifest
├── eas.json                    # EAS Cloud build profiles (development, preview APK, prod)
└── app.json                    # Expo CNG configuration & custom Kip branding
```

---

## Verification & Test Coverage

All core domain logic and AI pipeline modules are verified with strict TypeScript compilation and automated Vitest suites:

- **Typecheck (`npx tsc --noEmit`):** `0` errors (`strict: true`, zero `any`)
- **Unit & Pipeline Tests (`npm test`):** **5 test suites, 48/48 tests passing**
- **Coverage (`npm run test:coverage`):** **82.3% statements / 85.7% functions / 82.3% lines** across `src/ai/` and `src/domain/`

---

## Privacy, Security & Honest Trade-Offs

- **BYOK Security:** The user's Gemini API key is stored solely in `expo-secure-store` (Android Keystore). It is never logged, never bundled into release builds, and never committed to git.
- **First-Use Consent Gate:** Before the first AI scan, users review and accept an explicit disclosure explaining what data is sent to the Gemini API (resized image, category names, and up to 3 redacted text-only corrections).
- **Redaction Before Persistence:** Extracted comments, cached JSON, and telemetry pass through `src/ai/redaction.ts` before touching SQLite.
- **Known Limitation (Explicit Trade-Off):** Text redaction executes *after* extraction; the uploaded JPEG image itself is not visually blurred on-device prior to inference.
- **User Data Control:** Unconfirmed cancelled scan images auto-purge after 7 days; users can prune slip images older than 3/6/12 months while keeping structured transactions, export CSV/JSON/anonymized corrections, or wipe everything via **Reset All Local Data**.

---

## Getting Started

### 1. Install Dependencies & Verify
```bash
npm install
npx tsc --noEmit
npm test
npm run test:coverage
```

### 2. Run Locally (Expo Go / Android)
```bash
npx expo start --go
```
Inside the app, open **More → AI Slip Scanner** and save your Gemini API key (free tier supported via [Google AI Studio](https://aistudio.google.com/apikey)).

### 3. Run the Offline AI Evaluation Harness
```bash
# Dry run with built-in mock fixtures (no API key required)
npm run eval -- --split test --prompt v3 --model gemini-3.5-flash-lite --mock

# Live benchmark against Gemini API (cached by image_sha256 + prompt + model)
$env:GEMINI_API_KEY="your-key-here"   # PowerShell (or export GEMINI_API_KEY=... on macOS/Linux)
npm run eval -- --split test --prompt v3 --model gemini-3.5-flash-lite --fewshot 3 --width 1280
```

### 4. Build Standalone Android APK (EAS)
```bash
npx eas-cli@latest build --platform android --profile preview
```

---

<div align="center">

Built by **chandhim**

</div>
