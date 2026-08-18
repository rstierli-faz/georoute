import { lookupTag } from "./tagMap.js";

const OSM_ID = /^[nwr]\d+$/i;
const OSM_ID_SLASH = /^(node|way|relation)\/(\d+)$/i;
const COORDS =
  /^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/;
const ISO2 = /^[a-z]{2}$/i;
const ISO3 = /^[a-z]{3}$/i;
const FEATURE_IN =
  /^(?:alle\s+|all\s+)?(.+?)\s+(?:in|im|bei|near|around|within)\s+(.+)$/i;

export const COUNTRY_ALIASES: Record<string, string> = {
  deutschland: "Germany",
  germany: "Germany",
  de: "Germany",
  deu: "Germany",
  brd: "Germany",
  österreich: "Austria",
  osterreich: "Austria",
  austria: "Austria",
  at: "Austria",
  aut: "Austria",
  schweiz: "Switzerland",
  switzerland: "Switzerland",
  ch: "Switzerland",
  che: "Switzerland",
  frankreich: "France",
  france: "France",
  fr: "France",
  fra: "France",
  italien: "Italy",
  italy: "Italy",
  it: "Italy",
  ita: "Italy",
  spanien: "Spain",
  spain: "Spain",
  es: "Spain",
  esp: "Spain",
  niederlande: "Netherlands",
  netherlands: "Netherlands",
  holland: "Netherlands",
  nl: "Netherlands",
  nld: "Netherlands",
  belgien: "Belgium",
  belgium: "Belgium",
  be: "Belgium",
  bel: "Belgium",
  polen: "Poland",
  poland: "Poland",
  pl: "Poland",
  pol: "Poland",
  tschechien: "Czechia",
  czechia: "Czechia",
  "czech republic": "Czechia",
  cz: "Czechia",
  cze: "Czechia",
  dänemark: "Denmark",
  danemark: "Denmark",
  denmark: "Denmark",
  dk: "Denmark",
  dnk: "Denmark",
  schweden: "Sweden",
  sweden: "Sweden",
  se: "Sweden",
  swe: "Sweden",
  norwegen: "Norway",
  norway: "Norway",
  no: "Norway",
  nor: "Norway",
  großbritannien: "United Kingdom",
  grossbritannien: "United Kingdom",
  "united kingdom": "United Kingdom",
  uk: "United Kingdom",
  gb: "United Kingdom",
  gbr: "United Kingdom",
  england: "United Kingdom",
  usa: "United States of America",
  "united states": "United States of America",
  "united states of america": "United States of America",
  us: "United States of America",
  china: "China",
  cn: "China",
  chn: "China",
  japan: "Japan",
  jp: "Japan",
  jpn: "Japan",
  indien: "India",
  india: "India",
  in: "India",
  ind: "India",
  brasilien: "Brazil",
  brazil: "Brazil",
  br: "Brazil",
  bra: "Brazil",
  russland: "Russia",
  russia: "Russia",
  ru: "Russia",
  rus: "Russia",
  ukraine: "Ukraine",
  ua: "Ukraine",
  ukr: "Ukraine",
  türkei: "Turkey",
  turkei: "Turkey",
  turkey: "Turkey",
  tr: "Turkey",
  tur: "Turkey",
  griechenland: "Greece",
  greece: "Greece",
  gr: "Greece",
  grc: "Greece",
  portugal: "Portugal",
  pt: "Portugal",
  prt: "Portugal",
  irland: "Ireland",
  ireland: "Ireland",
  ie: "Ireland",
  irl: "Ireland",
  finnland: "Finland",
  finland: "Finland",
  fi: "Finland",
  fin: "Finland",
  ungarn: "Hungary",
  hungary: "Hungary",
  hu: "Hungary",
  hun: "Hungary",
  rumänien: "Romania",
  rumanien: "Romania",
  romania: "Romania",
  ro: "Romania",
  rou: "Romania",
  kroatien: "Croatia",
  croatia: "Croatia",
  hr: "Croatia",
  hrv: "Croatia",
  slowenien: "Slovenia",
  slovenia: "Slovenia",
  si: "Slovenia",
  svn: "Slovenia",
  slowakei: "Slovakia",
  slovakia: "Slovakia",
  sk: "Slovakia",
  svk: "Slovakia",
  luxemburg: "Luxembourg",
  luxembourg: "Luxembourg",
  lu: "Luxembourg",
  lux: "Luxembourg",
};

const ALL_COUNTRIES =
  /^(alle\s+länder|all\s+countries|world\s*countries|ländergrenzen|country\s*borders|weltkarte)$/i;

export function parseOsmId(query: string): string | undefined {
  const q = query.trim();
  if (OSM_ID.test(q)) return q.toUpperCase().replace(/^N/, "N").replace(/^W/, "W").replace(/^R/, "R");
  const m = q.match(OSM_ID_SLASH);
  if (m) {
    const letter = m[1]![0]!.toUpperCase();
    return `${letter}${m[2]}`;
  }
  return undefined;
}

export function parseCoords(query: string): { lat: number; lon: number } | undefined {
  const m = query.trim().match(COORDS);
  if (!m) return undefined;
  const a = Number(m[1]);
  const b = Number(m[2]);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return undefined;
  if (Math.abs(a) <= 90 && Math.abs(b) <= 180) return { lat: a, lon: b };
  if (Math.abs(b) <= 90 && Math.abs(a) <= 180) return { lat: b, lon: a };
  return undefined;
}

export function parseFeatureInPlace(query: string): { feature: string; place: string } | undefined {
  const m = query.trim().match(FEATURE_IN);
  if (!m) return undefined;
  return { feature: m[1]!.trim(), place: m[2]!.trim() };
}

export function looksLikeCountry(query: string): { all: boolean; name?: string } | undefined {
  const q = query.trim();
  if (ALL_COUNTRIES.test(q)) return { all: true };
  const alias = COUNTRY_ALIASES[q.toLowerCase()];
  if (alias) return { all: false, name: alias };
  if (ISO2.test(q) && COUNTRY_ALIASES[q.toLowerCase()]) return { all: false, name: COUNTRY_ALIASES[q.toLowerCase()] };
  if (ISO3.test(q) && COUNTRY_ALIASES[q.toLowerCase()]) return { all: false, name: COUNTRY_ALIASES[q.toLowerCase()] };
  return undefined;
}

export function normalizeOsmId(id: string): string {
  const parsed = parseOsmId(id);
  if (!parsed) throw new Error(`Ungültige OSM-ID: ${id}`);
  const type = parsed[0]!;
  const num = parsed.slice(1);
  return `${type.toUpperCase()}${num}`;
}
