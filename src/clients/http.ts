import type { GeoConfig } from "../config.js";

const MIN_NOMINATIM_GAP_MS = 1100;

let lastNominatimAt = 0;
let nominatimChain: Promise<void> = Promise.resolve();

async function waitNominatimSlot(): Promise<void> {
  const run = nominatimChain.then(async () => {
    const wait = MIN_NOMINATIM_GAP_MS - (Date.now() - lastNominatimAt);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastNominatimAt = Date.now();
  });
  nominatimChain = run.catch(() => undefined);
  await run;
}

export type HttpKind = "nominatim" | "overpass" | "other";

export class GeoHttpError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly bodyPreview?: string,
  ) {
    super(message);
    this.name = "GeoHttpError";
  }
}

export async function geoRequest(
  cfg: GeoConfig,
  url: string,
  init: RequestInit & { kind?: HttpKind; timeoutMs?: number } = {},
): Promise<string> {
  const { kind = "other", timeoutMs = 60_000, ...rest } = init;
  if (kind === "nominatim") await waitNominatimSlot();

  let lastErr: Error | undefined;
  for (let attempt = 0; attempt < 3; attempt++) {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        ...rest,
        signal: ac.signal,
        headers: {
          Accept: "application/json",
          "User-Agent": cfg.userAgent,
          ...(rest.headers ?? {}),
        },
      });
      const text = await res.text();
      if (res.status === 429 || res.status >= 500) {
        lastErr = new GeoHttpError(
          `${kind} ${res.status} ${res.statusText}`,
          res.status,
          text.slice(0, 300),
        );
        await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
        continue;
      }
      if (!res.ok) {
        throw new GeoHttpError(
          `${kind} ${res.status} ${res.statusText}: ${text.slice(0, 200)}`,
          res.status,
          text.slice(0, 300),
        );
      }
      if (text.trimStart().startsWith("<")) {
        throw new GeoHttpError(
          `${kind} lieferte HTML statt JSON (oft Throttle/Fehlerseite)`,
          res.status,
          text.slice(0, 200),
        );
      }
      return text;
    } catch (err) {
      if (err instanceof GeoHttpError && err.status && err.status < 500 && err.status !== 429) {
        throw err;
      }
      lastErr = err instanceof Error ? err : new Error(String(err));
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
    } finally {
      clearTimeout(t);
    }
  }
  throw lastErr ?? new Error("HTTP fehlgeschlagen");
}
