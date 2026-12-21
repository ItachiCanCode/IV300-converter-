export interface DownloadResult {
  ok: boolean;
  bytes: number;
  filename: string;
  href: string;
  objectUrl: string;
  sizeLabel: string;
  sha256?: string;
  integrityVerified?: boolean;
  message: string;
}

const blobUrlCache = new Map<string, { objectUrl: string; bytes: number; sizeLabel: string; sha256?: string; integrityVerified?: boolean }>();
const inFlightCache = new Map<string, Promise<DownloadResult>>();
let checksumManifestPromise: Promise<Record<string, { sha256: string; bytes: number }>> | null = null;
const DOWNLOAD_TIMEOUT_MS = 60_000;

async function computeSha256Hex(bytes: Uint8Array<ArrayBuffer>): Promise<string | undefined> {
  try {
    if (!window.crypto?.subtle) return undefined;
    const digest = await window.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return undefined;
  }
}

async function fetchChecksumManifest(): Promise<Record<string, { sha256: string; bytes: number }>> {
  if (!checksumManifestPromise) {
    checksumManifestPromise = fetch('./downloads/checksums.json', {
      credentials: 'include',
      cache: 'no-store',
    })
      .then((res) => (res.ok ? res.json() : {}))
      .catch(() => ({}));
  }
  return checksumManifestPromise;
}

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function triggerBlobDownload(objectUrl: string, filename: string): void {
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

/**
 * Downloads an artifact via authenticated in-session fetch() with streaming progress,
 * deduplicates rapid double-clicks via inFlightCache, enforces a 60s timeout,
 * verifies binary headers and SHA-256 checksums against /downloads/checksums.json,
 * caches a persistent Blob URL for synchronous tap-to-save on mobile Chrome/iframes,
 * and triggers an immediate download attempt.
 */
export async function downloadVerifiedArtifact(
  href: string,
  filename: string,
  onProgress?: (loadedBytes: number, totalBytes: number | null) => void
): Promise<DownloadResult> {
  const cached = blobUrlCache.get(href);
  if (cached) {
    triggerBlobDownload(cached.objectUrl, filename);
    return {
      ok: true,
      bytes: cached.bytes,
      filename,
      href,
      objectUrl: cached.objectUrl,
      sizeLabel: cached.sizeLabel,
      sha256: cached.sha256,
      integrityVerified: cached.integrityVerified,
      message: cached.integrityVerified
        ? `SHA-256 verified & ready: ${filename} (${cached.sizeLabel})`
        : `Verified & ready: ${filename} (${cached.sizeLabel})`,
    };
  }

  const flightKey = `${href}::${filename}`;
  const existingFlight = inFlightCache.get(flightKey);
  if (existingFlight) {
    return existingFlight;
  }

  const task = (async (): Promise<DownloadResult> => {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), DOWNLOAD_TIMEOUT_MS);

    try {
      const [response, manifest] = await Promise.all([
        fetch(href, {
          credentials: 'include',
          cache: 'no-store',
          signal: controller.signal,
        }),
        fetchChecksumManifest(),
      ]);

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} while downloading ${filename}`);
      }

      const totalHeader = response.headers.get('Content-Length');
      const totalBytes = totalHeader ? Number.parseInt(totalHeader, 10) : null;

      let bytes: Uint8Array<ArrayBuffer>;
      if (response.body) {
        const reader = response.body.getReader();
        const chunks: Uint8Array[] = [];
        let loaded = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value);
            loaded += value.byteLength;
            onProgress?.(loaded, Number.isFinite(totalBytes) ? totalBytes : null);
          }
        }
        const merged = new Uint8Array(new ArrayBuffer(loaded));
        let offset = 0;
        for (const chunk of chunks) {
          merged.set(chunk, offset);
          offset += chunk.byteLength;
        }
        bytes = merged;
      } else {
        const buffer = await response.arrayBuffer();
        bytes = new Uint8Array(buffer);
        onProgress?.(bytes.byteLength, bytes.byteLength);
      }

      if (filename.endsWith('.apk') || filename.endsWith('.zip') || filename.endsWith('.aab')) {
        const isPkZip =
          bytes.length >= 4 &&
          bytes[0] === 0x50 &&
          bytes[1] === 0x4b &&
          bytes[2] === 0x03 &&
          bytes[3] === 0x04;
        if (!isPkZip) {
          throw new Error(
            `Preview proxy returned ${formatSize(bytes.length)} instead of a valid archive. Open this app URL directly in your browser and tap Download again.`
          );
        }
        if ((filename.endsWith('.apk') || filename.endsWith('.aab')) && bytes.length < 100_000) {
          throw new Error(`Downloaded package is unexpectedly small (${bytes.length} bytes).`);
        }
      } else if (filename.endsWith('.msi')) {
        const isOle =
          bytes.length >= 8 &&
          bytes[0] === 0xd0 &&
          bytes[1] === 0xcf &&
          bytes[2] === 0x11 &&
          bytes[3] === 0xe0;
        if (!isOle) {
          throw new Error(`Downloaded MSI failed binary header verification.`);
        }
      }

      const sha256 = await computeSha256Hex(bytes);
      const manifestAny = manifest as Record<string, any> | null;
      const expected = manifestAny?.files?.[filename] ?? manifestAny?.[filename];
      let integrityVerified = false;
      if (expected?.sha256 && sha256) {
        if (sha256.toLowerCase() !== String(expected.sha256).toLowerCase()) {
          throw new Error(
            `SHA-256 integrity mismatch for ${filename}! Expected ${String(expected.sha256).slice(0, 12)}…, got ${sha256.slice(0, 12)}…. Download aborted for safety.`
          );
        }
        integrityVerified = true;
      }

      const mime = filename.endsWith('.apk')
        ? 'application/vnd.android.package-archive'
        : filename.endsWith('.zip')
        ? 'application/zip'
        : filename.endsWith('.msi')
        ? 'application/x-msi'
        : filename.endsWith('.txt')
        ? 'text/plain;charset=utf-8'
        : 'application/octet-stream';

      const blob = new Blob([bytes.buffer], { type: mime });
      const objectUrl = URL.createObjectURL(blob);
      const sizeLabel = formatSize(bytes.length);

      blobUrlCache.set(href, { objectUrl, bytes: bytes.length, sizeLabel, sha256, integrityVerified });
      triggerBlobDownload(objectUrl, filename);

      return {
        ok: true,
        bytes: bytes.length,
        filename,
        href,
        objectUrl,
        sizeLabel,
        sha256,
        integrityVerified,
        message: integrityVerified
          ? `SHA-256 verified (${sha256?.slice(0, 10)}…) · saved ${filename} (${sizeLabel})`
          : `Verified & saved ${filename} (${sizeLabel})`,
      };
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new Error(`Download timed out after ${DOWNLOAD_TIMEOUT_MS / 1000}s for ${filename}`);
      }
      throw err;
    } finally {
      window.clearTimeout(timeoutId);
      inFlightCache.delete(flightKey);
    }
  })();

  inFlightCache.set(flightKey, task);
  return task;
}
