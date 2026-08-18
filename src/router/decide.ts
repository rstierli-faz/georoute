import type { FetchOptions, RouteDecision, Source } from "../types.js";
import {
  looksLikeCountry,
  parseCoords,
  parseFeatureInPlace,
  parseOsmId,
} from "./intents.js";
import { lookupTag } from "./tagMap.js";
import {
  cqlLiteral,
  parseGermanAdminQuery,
  parseVg250Layer,
  resolveBoundaryAdmin,
} from "../geo/bkg.js";

type ForcedSource = Exclude<Source, "auto" | "import">;

function routeForced(
  forced: ForcedSource,
  query: string,
  intentIn: FetchOptions["intent"],
  layerOverride: ReturnType<typeof parseVg250Layer>,
): RouteDecision {
  if (forced === "nominatim") {
    return {
      intent: "place",
      source: "nominatim",
      reason:
        intentIn === "boundary"
          ? "source=nominatim (Grenze/OSM-Polygon)"
          : "source=nominatim",
    };
  }

  if (forced === "naturalearth") {
    const country = query ? looksLikeCountry(query) : undefined;
    if (country?.all || /^alle\s+länder/i.test(query)) {
      return {
        intent: "boundary",
        source: "naturalearth",
        reason: "source=naturalearth (alle Länder)",
        allCountries: true,
      };
    }
    return {
      intent: "boundary",
      source: "naturalearth",
      reason: "source=naturalearth",
      countryQuery: country?.name ?? query,
      allCountries: false,
    };
  }

  if (forced === "bkg") {
    const countryForced = query ? looksLikeCountry(query) : undefined;
    if (countryForced && !countryForced.all) {
      return {
        intent: "boundary",
        source: "bkg",
        reason: "source=bkg (amtlicher Staat)",
        bkg: {
          layers: [layerOverride ?? "sta"],
          cqlFilter: `gen=${cqlLiteral("Deutschland")}`,
          queryLabel: "Deutschland",
        },
      };
    }
    const bkg = resolveBoundaryAdmin(query, layerOverride);
    return {
      intent: "boundary",
      source: "bkg",
      reason:
        intentIn === "boundary" ? "source=bkg (amtliche Grenze)" : "source=bkg",
      bkg,
    };
  }

  if (forced === "overpass") {
    return {
      intent: "features",
      source: "overpass",
      reason: "source=overpass",
    };
  }

  return {
    intent: "place",
    source: "nominatim",
    reason: "source=hybrid → Nominatim",
  };
}

export function decideRoute(opts: FetchOptions): RouteDecision {
  const query = (opts.query ?? "").trim();
  const forced =
    opts.source && opts.source !== "auto" && opts.source !== "import"
      ? (opts.source as ForcedSource)
      : undefined;
  const intentIn = opts.intent && opts.intent !== "auto" ? opts.intent : undefined;

  if (opts.osmId) {
    return {
      intent: "lookup",
      source: forced === "overpass" ? "overpass" : "nominatim",
      reason: "OSM-ID gesetzt",
      osmId: opts.osmId,
    };
  }

  if (intentIn === "reverse" || (!intentIn && parseCoords(query))) {
    const c = opts.query ? parseCoords(query) : undefined;
    if (!c && intentIn === "reverse") {
      throw new Error("reverse braucht Koordinaten als query (lat,lon)");
    }
    return {
      intent: "reverse",
      source: "nominatim",
      reason: "Koordinaten → Reverse-Geocoding",
      reverse: c,
    };
  }

  const osmId = query ? parseOsmId(query) : undefined;
  if (intentIn === "lookup" || osmId) {
    return {
      intent: "lookup",
      source: forced === "overpass" ? "overpass" : "nominatim",
      reason: "OSM-ID",
      osmId: osmId ?? query,
    };
  }

  const layerOverride = parseVg250Layer(opts.layer);

  const germanAdmin = query ? parseGermanAdminQuery(query, layerOverride) : undefined;
  if (germanAdmin && !forced) {
    return {
      intent: "boundary",
      source: "bkg",
      reason: "Deutsche Verwaltung → BKG VG250",
      bkg: germanAdmin,
    };
  }

  const feat = query ? parseFeatureInPlace(query) : undefined;
  if (intentIn === "features" || feat || (opts.tags && opts.tags.length > 0)) {
    const tags = opts.tags?.length
      ? opts.tags
      : feat
        ? (() => {
            const t = lookupTag(feat.feature);
            return t ? [t] : [];
          })()
        : [];
    const place = feat?.place;
    const country = place ? looksLikeCountry(place) : undefined;
    return {
      intent: "features",
      source: forced ?? "hybrid",
      reason: "Features in einem Gebiet → Overpass (Gebiet über Nominatim)",
      featureQuery: feat,
      tags: tags.length ? tags : undefined,
      countryQuery: country && !country.all ? country.name : place,
    };
  }

  if (forced) {
    return routeForced(forced, query, intentIn, layerOverride);
  }

  const country = query ? looksLikeCountry(query) : undefined;
  if (country?.all || /^alle\s+länder/i.test(query)) {
    return {
      intent: "boundary",
      source: "naturalearth",
      reason: "Ländergrenzen → Natural Earth",
      allCountries: true,
    };
  }
  if (country) {
    return {
      intent: "boundary",
      source: "naturalearth",
      reason: "Ländergrenze → Natural Earth",
      countryQuery: country.name,
      allCountries: false,
    };
  }

  if (intentIn === "boundary") {
    return {
      intent: "boundary",
      source: "bkg",
      reason: "Fläche unterhalb Staat → BKG VG250",
      bkg: resolveBoundaryAdmin(query, layerOverride),
    };
  }

  return {
    intent: "place",
    source: "nominatim",
    reason: "Ortsname → Nominatim",
  };
}

export function pickScale(
  source: Source | undefined,
  scale: FetchOptions["scale"],
  allCountries: boolean | undefined,
  countryCount: number,
): "110m" | "50m" | "10m" {
  if (scale && scale !== "auto") return scale;
  if (allCountries || countryCount > 5) return "110m";
  return "50m";
}
