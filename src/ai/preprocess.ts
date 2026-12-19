import * as Crypto from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";
import * as ImageManipulator from "expo-image-manipulator";

export interface PreprocessedSlip {
  uri: string;
  base64: string;
  mimeType: string;
  sha256: string;
  width: number;
  height: number;
}

export interface PreprocessOptions {
  maxWidth?: number;
  quality?: number;
}

function bytesToHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let hex = "";
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

export function getSlipsDirectory(): Directory {
  const dir = new Directory(Paths.document, "slips");
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return dir;
}

/**
 * FR-4 step 2 & 3:
 * 1. Resize to max width 1280px, JPEG quality 0.75 (before base64 encoding).
 * 2. Compute SHA-256 of the processed JPEG bytes.
 * 3. Persist in app document storage (`slips/<sha256>.jpg`) so attachments survive
 *    cache eviction and follow Section 10 retention rules.
 */
export async function preprocessSlipImage(
  sourceUri: string,
  options: PreprocessOptions = {},
): Promise<PreprocessedSlip> {
  const maxWidth = options.maxWidth ?? 1280;
  const quality = options.quality ?? 0.75;

  const manipulated = await ImageManipulator.manipulateAsync(
    sourceUri,
    [{ resize: { width: maxWidth } }],
    {
      compress: quality,
      format: ImageManipulator.SaveFormat.JPEG,
      base64: false,
    },
  );

  const tempFile = new File(manipulated.uri);
  const rawBytes = await tempFile.bytes();
  const digestBuf = await Crypto.digest(
    Crypto.CryptoDigestAlgorithm.SHA256,
    rawBytes,
  );
  const sha256 = bytesToHex(digestBuf);

  const slipsDir = getSlipsDirectory();
  const destFile = new File(slipsDir, `${sha256}.jpg`);
  if (!destFile.exists) {
    await tempFile.copy(destFile, { overwrite: true });
  }

  const base64 = await destFile.base64();

  return {
    uri: destFile.uri,
    base64,
    mimeType: "image/jpeg",
    sha256,
    width: manipulated.width,
    height: manipulated.height,
  };
}

/**
 * Reads an already-stored slip file back to base64 (used when processing scan_queue).
 */
export async function readSlipBase64(uri: string): Promise<string> {
  const file = new File(uri);
  if (!file.exists) {
    throw new Error(`Slip image not found at ${uri}`);
  }
  return file.base64();
}

/**
 * Section 10 Attachment Retention:
 * Deletes unreferenced slip images older than `maxAgeDays` (default 7 days for cancelled scans).
 */
export function cleanupOrphanedSlipImages(
  referencedUris: ReadonlySet<string>,
  maxAgeDays: number = 7,
  nowMs: number = Date.now(),
): number {
  const slipsDir = getSlipsDirectory();
  if (!slipsDir.exists) {
    return 0;
  }
  const cutoffMs = nowMs - maxAgeDays * 86_400_000;
  let deleted = 0;

  for (const entry of slipsDir.list()) {
    if (!(entry instanceof File)) {
      continue;
    }
    if (referencedUris.has(entry.uri)) {
      continue;
    }
    try {
      const info = entry.info();
      const modTime = info.modificationTime ?? 0;
      if (modTime === 0 || modTime < cutoffMs) {
        entry.delete();
        deleted += 1;
      }
    } catch {
      // Ignore individual file errors during cleanup
    }
  }
  return deleted;
}

export function deleteSlipFiles(uris: readonly string[]): number {
  let deleted = 0;
  for (const uri of uris) {
    try {
      const file = new File(uri);
      if (file.exists) {
        file.delete();
        deleted += 1;
      }
    } catch {
      // Ignore missing or already-deleted files
    }
  }
  return deleted;
}
