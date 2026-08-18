import type { Vg250Layer } from "../types.js";

export type Bundesland = { gen: string; sn_l: string; ags: string };

export type BkgAdminRequest = {
  layers: Vg250Layer[];
  cqlFilter: string;
  queryLabel: string;
};

const CQL_ESCAPE = /'/g;

export function cqlLiteral(value: string): string {
  return `'${value.replace(CQL_ESCAPE, "''")}'`;
}

export function bkgAttribution(): string {
  const year = new Date().getFullYear();
  return `© GeoBasis-DE / BKG (${year}), dl-de/by-2-0, https://www.bkg.bund.de`;
}

/** Bundesland-Schlüssel (sn_l) und amtliche Namen. */
export const DE_BUNDESLAENDER: Record<string, Bundesland> = {
  "baden-wuerttemberg": { gen: "Baden-Württemberg", sn_l: "08", ags: "08" },
  "baden-württemberg": { gen: "Baden-Württemberg", sn_l: "08", ags: "08" },
  "baden-wurttemberg": { gen: "Baden-Württemberg", sn_l: "08", ags: "08" },
  bayern: { gen: "Bayern", sn_l: "09", ags: "09" },
  berlin: { gen: "Berlin", sn_l: "11", ags: "11" },
  brandenburg: { gen: "Brandenburg", sn_l: "12", ags: "12" },
  bremen: { gen: "Bremen", sn_l: "04", ags: "04" },
  hamburg: { gen: "Hamburg", sn_l: "02", ags: "02" },
  hessen: { gen: "Hessen", sn_l: "06", ags: "06" },
  "mecklenburg-vorpommern": { gen: "Mecklenburg-Vorpommern", sn_l: "13", ags: "13" },
  niedersachsen: { gen: "Niedersachsen", sn_l: "03", ags: "03" },
  "nordrhein-westfalen": { gen: "Nordrhein-Westfalen", sn_l: "05", ags: "05" },
  nrw: { gen: "Nordrhein-Westfalen", sn_l: "05", ags: "05" },
  "rheinland-pfalz": { gen: "Rheinland-Pfalz", sn_l: "07", ags: "07" },
  saarland: { gen: "Saarland", sn_l: "10", ags: "10" },
  sachsen: { gen: "Sachsen", sn_l: "14", ags: "14" },
  "sachsen-anhalt": { gen: "Sachsen-Anhalt", sn_l: "15", ags: "15" },
  "schleswig-holstein": { gen: "Schleswig-Holstein", sn_l: "01", ags: "01" },
  thüringen: { gen: "Thüringen", sn_l: "16", ags: "16" },
  thueringen: { gen: "Thüringen", sn_l: "16", ags: "16" },
};

const ALL_ADMIN_IN =
  /^(?:alle\s+)?(kreise|landkreise|gemeinden)\s+(?:in|im)\s+(.+)$/i;
const AGS_QUERY = /^(?:ags\s*)?(\d{2}|\d{5}|\d{8})$/i;
const DE_COUNTRY =
  /^(deutschland|bundesrepublik(\s+deutschland)?|brd)$/i;

export function resolveBundesland(raw: string): Bundesland | undefined {
  const key = raw.trim().toLowerCase();
  return DE_BUNDESLAENDER[key];
}

export function parseVg250Layer(raw: string | undefined): Vg250Layer | undefined {
  if (!raw) return undefined;
  const l = raw.trim().toLowerCase();
  const layers: Vg250Layer[] = ["sta", "lan", "rbz", "krs", "vwg", "gem"];
  return layers.find((x) => x === l);
}

export function parseGermanAdminQuery(
  query: string,
  layerOverride?: Vg250Layer,
): BkgAdminRequest | undefined {
  const q = query.trim();
  if (!q || DE_COUNTRY.test(q)) return undefined;

  const agsMatch = q.match(AGS_QUERY);
  if (agsMatch) {
    const ags = agsMatch[1]!;
    if (ags.length === 8) {
      return {
        layers: [layerOverride ?? "gem"],
        cqlFilter: `ags=${cqlLiteral(ags)}`,
        queryLabel: `ags ${ags}`,
      };
    }
    if (ags.length === 5) {
      return {
        layers: [layerOverride ?? "krs"],
        cqlFilter: `ags=${cqlLiteral(ags)}`,
        queryLabel: `ags ${ags}`,
      };
    }
    return {
      layers: [layerOverride ?? "lan"],
      cqlFilter: `ags=${cqlLiteral(ags)}`,
      queryLabel: `ags ${ags}`,
    };
  }

  const allIn = q.match(ALL_ADMIN_IN);
  if (allIn) {
    const kind = allIn[1]!.toLowerCase();
    const bl = resolveBundesland(allIn[2]!.trim());
    if (!bl) return undefined;
    const layer: Vg250Layer = kind.startsWith("gemeind") ? "gem" : "krs";
    return {
      layers: [layerOverride ?? layer],
      cqlFilter: `sn_l=${cqlLiteral(bl.sn_l)}`,
      queryLabel: `alle ${kind} in ${bl.gen}`,
    };
  }

  const bl = resolveBundesland(q);
  if (bl) {
    return {
      layers: [layerOverride ?? "lan"],
      cqlFilter: `gen=${cqlLiteral(bl.gen)}`,
      queryLabel: bl.gen,
    };
  }

  if (layerOverride) {
    return {
      layers: [layerOverride],
      cqlFilter: `gen=${cqlLiteral(q)}`,
      queryLabel: q,
    };
  }

  return undefined;
}

/** Grenze unterhalb Staat: Gemeinde → Kreis → Land. */
export function resolveBoundaryAdmin(query: string, layerOverride?: Vg250Layer): BkgAdminRequest {
  const parsed = parseGermanAdminQuery(query, layerOverride);
  if (parsed) return parsed;
  const q = query.trim();
  if (layerOverride) {
    return {
      layers: [layerOverride],
      cqlFilter: `gen=${cqlLiteral(q)}`,
      queryLabel: q,
    };
  }
  return {
    layers: ["gem", "krs"],
    cqlFilter: `gen=${cqlLiteral(q)}`,
    queryLabel: q,
  };
}
