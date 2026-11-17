import { createHash, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED = new Map([
  ["application/pdf", ".pdf"],
  ["image/jpeg", ".jpg"],
  ["image/png", ".png"],
]);

export async function storeAndScanKycFile(file: File) {
  if (!ALLOWED.has(file.type)) throw new Error("KYC_FILE_TYPE_NOT_ALLOWED");
  if (file.size <= 0 || file.size > MAX_BYTES) throw new Error("KYC_FILE_SIZE_INVALID");
  const bytes = Buffer.from(await file.arrayBuffer());
  const checksumSha256 = createHash("sha256").update(bytes).digest("hex");
  const extension = ALLOWED.get(file.type)!;
  const storageKey = `kyc/${randomUUID()}${extension}`;

  if (process.env.NODE_ENV === "production") {
    const storageUrl = process.env.KYC_STORAGE_API_URL;
    const storageKeySecret = process.env.KYC_STORAGE_API_KEY;
    const scannerUrl = process.env.KYC_FILE_SCAN_API_URL;
    const scannerKey = process.env.KYC_FILE_SCAN_API_KEY;
    if (!storageUrl || !storageKeySecret || !scannerUrl || !scannerKey) {
      throw new Error("KYC_STORAGE_AND_SCANNER_NOT_CONFIGURED");
    }
    const storageEndpoint = new URL(storageUrl);
    const scannerEndpoint = new URL(scannerUrl);
    if (storageEndpoint.protocol !== "https:" || scannerEndpoint.protocol !== "https:") {
      throw new Error("KYC_STORAGE_ENDPOINT_MUST_USE_HTTPS");
    }
    const upload = await fetch(storageEndpoint, {
      method: "POST",
      headers: {
        authorization: `Bearer ${storageKeySecret}`,
        "content-type": file.type,
        "x-storage-key": storageKey,
        "x-checksum-sha256": checksumSha256,
      },
      body: bytes,
      signal: AbortSignal.timeout(20_000),
    });
    if (!upload.ok) throw new Error("KYC_STORAGE_UPLOAD_FAILED");

    const scan = await fetch(scannerEndpoint, {
      method: "POST",
      headers: { authorization: `Bearer ${scannerKey}`, "content-type": "application/json" },
      body: JSON.stringify({ storageKey, checksumSha256, mimeType: file.type, sizeBytes: file.size }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!scan.ok) throw new Error("KYC_FILE_SCAN_FAILED");
    const scanResult = await scan.json() as { clean?: boolean };
    return { storageKey, checksumSha256, scanStatus: scanResult.clean === true ? "CLEAN" : "REJECTED" };
  }

  const directory = path.join(process.cwd(), "private-data", "kyc");
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, path.basename(storageKey)), bytes, { flag: "wx", mode: 0o600 });
  return { storageKey, checksumSha256, scanStatus: "PENDING" };
}

export const KYC_MAX_FILE_BYTES = MAX_BYTES;
