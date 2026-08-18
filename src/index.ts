export { getConfig, loadEnv, requireUserAgent } from "./config.js";
export { fetchGeo, explain, runOverpass } from "./fetch.js";
export { decideRoute } from "./router/decide.js";
export { lookupTag, parseTagString } from "./router/tagMap.js";
export type {
  FetchOptions,
  GeoResult,
  GeoMeta,
  Intent,
  Source,
  GeometryMode,
  Scale,
} from "./types.js";
