# SlipLedger — Local-First Finance Tracker with Calibrated, Self-Improving Slip Extraction

## Problem Statement

Most receipt-scanning finance apps treat an LLM as a black-box oracle: they call a vision model, display whatever JSON comes back (often with invented categories, silent arithmetic errors, or poorly calibrated self-reported confidence scores), and throw away every correction the user makes. **SlipLedger** is a zero-cost, offline-first Android finance tracker built with Expo, TypeScript, and SQLite that treats Gemini as an **untrusted extractor** inside a measurable ML loop: deterministic rules verify arithmetic and dates, **signal-based confidence** flags uncertain fields in amber (`Check`) instead of trusting model self-confidence, confirmed user edits train local **merchant-to-category memory** and **redacted few-shot retrieval**, and a reproducible offline evaluation harness benchmarks prompts, models, few-shot learning, and image resolutions on real receipts.

---

## Architecture & Extraction Pipeline (FR-4)

```text
image ─▶ preprocess (1280px JPEG 0.75) ─▶ SHA-256 (raw bytes)
   │
   ├─ extraction_cache HIT (sha256 + prompt_version + model) ──────────────────────┐
   │                                                                               │
   └─ CACHE MISS ─▶ prompt + runtime category enum + ≤3 redacted few-shot examples │
                     ─▶ src/ai/geminiClient.ts (responseSchema, 20s timeout,       │
                        max 2 retries on 429/503 with exponential backoff+jitter)  │
                     ─▶ Zod validation (source of truth)                           │
                     ─▶ deterministic normalizer (date, minor units, math/items)   │
                     ─▶ redaction (Luhn cards, masked last-4, A/C numbers)         │
                     ─▶ extraction_cache WRITE ────────────────────────────────────┤
                                                                                   ▼
        Signal-based confidence + merchant_aliases memory (ALWAYS runs, even on cache hits)
          ─▶ Duplicate detection (exact SHA-256 + fuzzy ±1% amount & ±1 calendar day)
          ─▶ Pre-filled Calculator Entry Sheet (amber borders on Check fields)
          ─▶ Single SQLite transaction on Confirm:
               transactions + ai_extractions (edited_fields) + merchant_aliases + scan_queue
```

### Core Engineering Decisions
- **Integer minor units (`INTEGER`):** All money values are stored in minor units (`1 LKR = 100`) to eliminate floating-point drift.
- **Derived balances:** Account balances are never stored as mutable columns — always computed via SQL: `opening_balance + income − expense − transfers_out + transfers_in`.
- **Runtime category enum + protected fallbacks:** Every prompt and `responseSchema` dynamically constrains `suggested_category` to the user's real categories (`Uncategorized` for expenses, `Other income` for income, both non-deletable).
- **Safe calculator parser:** Inline arithmetic (`+ − × ÷`) uses a pure recursive-descent parser (`src/domain/expressionParser.ts`) with zero `eval`.
- **Offline queue (`scan_queue`):** Unconfirmed scans never enter `transactions`; offline scans queue in `scan_queue`, process when connectivity returns (max 3 attempts), move to `ready` cards at the top of Operations, and only become transactions on explicit user confirmation.

---

## Evaluation Suite & Experiments (Section 9)

The offline harness lives in [`eval/`](eval/) and evaluates extraction across 8 metrics:
1. **Schema valid rate** (% passing Zod)
2. **Amount exact match** (`total_minor === label`)
3. **Date exact match** (normalized `YYYY-MM-DD === label`)
4. **Merchant match** (normalized equal or Levenshtein edit distance `≤ 2`)
5. **Category accuracy**
6. **Math check precision** (of slips flagged `math_valid = false`, % actually wrong)
7. **Confidence calibration** (error rate of `High` vs `Check` fields — target `High ≤ 5%`, `Check ≥ 3×` higher)
8. **Cost & latency** (`p50`/`p95` latency, mean input/output tokens)

### Experiment Matrix (Test Split — Run After Adding Redacted Dataset)

Add 50–100 redacted slip `.jpg` files to `eval/data/` and matching ground-truth `.json` labels to `eval/labels/`, fix the stratified 30/70 split once with `npm run eval:split`, and run the experiments below to populate your measured portfolio table:

| Experiment | Model | Prompt | Few-shot | Width | Schema Valid | Amount Exact | Date Exact | Merchant Match | Category Acc | High Err / Check Err | p50 / p95 ms | Mean In/Out Tokens |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Prompt v1 | `gemini-2.5-flash` | `v1` | 0 | 1280 | _run eval_ | _run eval_ | _run eval_ | _run eval_ | _run eval_ | _run eval_ | _run eval_ | _run eval_ |
| Prompt v2 | `gemini-2.5-flash` | `v2` | 0 | 1280 | _run eval_ | _run eval_ | _run eval_ | _run eval_ | _run eval_ | _run eval_ | _run eval_ | _run eval_ |
| Prompt v3 | `gemini-2.5-flash` | `v3` | 0 | 1280 | _run eval_ | _run eval_ | _run eval_ | _run eval_ | _run eval_ | _run eval_ | _run eval_ | _run eval_ |
| Alt Free Model | `gemini-2.5-flash-lite` | `v3` | 0 | 1280 | _run eval_ | _run eval_ | _run eval_ | _run eval_ | _run eval_ | _run eval_ | _run eval_ | _run eval_ |
| 3-Shot Corrections | `gemini-2.5-flash` | `v3` | 3 | 1280 | _run eval_ | _run eval_ | _run eval_ | _run eval_ | _run eval_ | _run eval_ | _run eval_ | _run eval_ |
| Lower Resolution | `gemini-2.5-flash` | `v3` | 0 | 960 | _run eval_ | _run eval_ | _run eval_ | _run eval_ | _run eval_ | _run eval_ | _run eval_ | _run eval_ |

---

## Calibration Design

Instead of asking Gemini *"how confident are you (0–1)?"*, SlipLedger computes binary field confidence (`High` vs `Check`) from verifiable signals (`src/ai/confidence.ts`):

| Field | Marked `High` when | Otherwise |
| :--- | :--- | :--- |
| **Amount** | Total present, passes sanity limit, **and** (`math_valid` passes **or** `items_valid` passes) | `Check` (amber) |
| **Date** | Valid calendar date, not future, not older than 1 year, not defaulted | `Check` (amber) |
| **Merchant** | Present **and** matches a known `merchant_aliases` entry (or agrees across 2 self-consistency passes) | `Check` (amber) |
| **Category** | Resolved from merchant memory **or** matches few-shot majority (and matches direction) | `Check` (amber) |
| **Currency** | Explicitly printed on slip (valid ISO 4217) | `Check` (amber) |

In-app calibration is visualized on the **More → AI Quality Dashboard** tab using an SVG bar chart comparing `High` vs `Check` user edit rates alongside exact sample sizes (`n`), showing *"Not enough data yet"* whenever `n < 20`.

---

## Failure Modes Designed Against

1. **Tendered Cash / Balance Confusion:** Thermal receipts print `TOTAL`, `CASH TENDERED`, and `BALANCE`. Prompt `v3` explicitly instructs the model to extract the final settled total, and deterministic `math_valid` + `items_valid` checks catch mismatches and downgrade amount confidence to `Check`.
2. **Impossible Calendar Dates (`DD/MM/YYYY` vs `MM/DD/YYYY`):** Sri Lankan slips use `DD/MM/YYYY` and `DD-MM-YY`. `parseFlexibleDate` enforces real calendar dates (rejecting e.g. `2026-02-30`), and plausibility checks flag future dates or dates > 1 year old.
3. **Direction/Category Mismatches:** When a bank credit slip (`income`) receives an expense category like `Groceries`, the normalizer automatically replaces it with `Other income` and sets category confidence to `Check`.
4. **Branch-Noisy Merchant Names:** `KEELLS SUPER - NUGEGODA 042` vs `KEELLS SUPER - COLOMBO 07` would fragment merchant memory without normalization. `normalizeMerchant` strips branch/location suffixes, store codes, punctuation, and legal suffixes so both map to `keells super`.
5. **Phone Numbers Misidentified as Card Numbers:** Redaction applies the Luhn algorithm to 13–19 digit sequences while explicitly excluding Sri Lankan mobile patterns (`07X XXX XXXX`, `+94 7X ...`) so legitimate contact info isn't corrupted while card numbers and labelled bank `A/C` numbers are redacted.

---

## Privacy & Security

- **BYOK API Key:** Stored exclusively in `expo-secure-store`; never logged, never bundled, and never committed.
- **First-Use Consent Gate:** Before the first scan, the user must accept a disclosure explaining that the resized slip image, category names, and up to 3 redacted text-only past corrections are sent to Google's Gemini API (and noting Google free-tier data usage terms).
- **Redaction Before Local Persistence:** Comments, cached extractions, and telemetry JSON pass through `src/ai/redaction.ts` before writing to SQLite.
- **Known Limitation:** Redaction runs on extracted text *after* the image is sent; the uploaded JPEG image itself is not visually blurred on device.
- **Attachment Retention:** Unreferenced cancelled scan images are purged after 7 days; users can delete slip images older than 3/6/12 months while keeping structured transactions, or wipe everything via **Reset All Local Data**.

---

## How to Run

### 1. Install & Verify
```bash
npm install
npx tsc --noEmit
npm run test:coverage
```

### 2. Run on Android / Dev Client
```bash
npx expo start --android
```
In the app, open **More → AI Scanner** and paste your free-tier Gemini API key (stored in Android Keystore via `expo-secure-store`).

### 3. Build Installable `.apk` Locally via EAS
```bash
npx eas-cli@latest build -p android --profile preview --local
```

### 4. Run Offline Evaluation Suite
```bash
# Offline dry run (verifies harness & metrics without API calls)
npm run eval -- --split test --prompt v3 --model gemini-2.5-flash --mock

# Live evaluation against Gemini (respects rate limits & caches by hash+prompt+model)
$env:GEMINI_API_KEY="your-key-here"
npm run eval -- --split test --prompt v3 --model gemini-2.5-flash --fewshot 3 --width 1280
```
