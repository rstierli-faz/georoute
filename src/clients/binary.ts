import type { GeoConfig } from "../config.js";

export async function downloadBinary(
  cfg: GeoConfig,
  url: string,
  accept = "*/*",
): Promise<{ buffer: Buffer; contentType: string | null }> {
  const res = await fetch(url, {
    headers: {
      "User-Agent": cfg.userAgent || "georoute/0.1",
      Accept: accept,
    },
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) {
    throw new Error(`Download fehlgeschlagen (${res.status} ${res.statusText}): ${url}`);
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  return { buffer, contentType: res.headers.get("content-type") };
}
