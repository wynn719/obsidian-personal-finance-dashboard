/**
 * Shared HTTP helpers for market-data services.
 *
 * Tencent quote endpoints (`qt.gtimg.cn`) return GBK-encoded bodies;
 * Obsidian's `requestUrl` assumes UTF-8 and mangles Chinese names when
 * decoding `res.text`, so every such response is decoded from the raw
 * ArrayBuffer. Retry policy lives here too — the quote and ETF premium
 * endpoints are both flaky under IP throttling and used to carry
 * near-identical copies of this logic.
 */

import { requestUrl } from "obsidian";

const DEFAULT_RETRIES = 2;
const DEFAULT_RETRY_DELAY_MS = 800;

/**
 * Decode a GBK-encoded response body.
 * Falls back to lenient UTF-8 when the runtime's TextDecoder has no GBK
 * support, and returns null when even that fails.
 */
export function decodeGbk(buffer: ArrayBuffer): string | null {
  try {
    return new TextDecoder("gbk").decode(buffer);
  } catch {
    try {
      return new TextDecoder("utf-8", { fatal: false }).decode(buffer);
    } catch {
      return null;
    }
  }
}

/**
 * GET a GBK-encoded text body, retrying on network errors and non-200
 * responses. Returns null on persistent failure so callers can decide
 * whether a miss is fatal.
 */
export async function fetchTextWithRetry(
  url: string,
  options: { retries?: number; retryDelayMs?: number } = {},
): Promise<string | null> {
  const retries = options.retries ?? DEFAULT_RETRIES;
  const retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await requestUrl({ url, method: "GET" });
      if (res.status === 200) {
        const text = decodeGbk(res.arrayBuffer);
        if (text) return text;
      }
    } catch (e) {
      console.error(
        `Finance Dashboard: quote fetch attempt ${attempt + 1} failed`,
        e,
      );
    }
    if (attempt < retries) {
      await sleep(retryDelayMs);
    }
  }
  return null;
}

/** Single GET with GBK decoding, no retry — for best-effort lookups. */
export async function fetchTextOnce(url: string): Promise<string | null> {
  try {
    const res = await requestUrl({ url, method: "GET" });
    if (res.status !== 200) return null;
    return decodeGbk(res.arrayBuffer);
  } catch {
    return null;
  }
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
