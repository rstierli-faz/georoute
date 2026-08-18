# geo

CLI und Library: GeoJSON aus **Nominatim**, **Overpass**, **Natural Earth** und **BKG VG250** (amtliche DE-Verwaltung).  
Ländergrenzen kommen aus Natural Earth (offline). DE-Bundesländer, Kreise und Gemeinden aus BKG WFS. OSM-Orte und Features über die Public APIs.

Kein MCP in Phase 1 — Commands im Terminal oder durch den Cursor-Agenten.

## Setup

```bash
cp .env.example .env
# GEO_USER_AGENT setzen, z. B. geo/0.1 (du@example.com)
npm install
npm run data:ne          # Natural Earth nach data/ (lokal, nicht im Git)
npm run build            # optional, für dist/ und npx geo
```

Lokal ohne Build:

```bash
npm run geo -- explain "Deutschland"
npm run geo -- fetch "Deutschland" -o /tmp/de.geojson
```

Nach `npm link` oder `npm run build` + `npx geo` aus einem Viz-Projekt:

```bash
geo fetch "Deutschland" --out public/de.geojson
geo fetch "Hessen" --out src/lib/data/hessen.geojson
geo fetch "Mainz" --intent boundary --out src/lib/data/mainz.geojson
geo fetch "alle Kreise in Rheinland-Pfalz" --out public/rlp-kreise.geojson
geo fetch "alle Kreise in Rheinland-Pfalz" --for-map -o public/rlp-kreise.geojson
geo fetch "Hessen" --max-zoom 6 -o public/hessen.geojson
geo fetch "Rhein" --source nominatim --max-zoom 6 -o public/rhein6.geojson
geo lookup R123924 --max-zoom 6 -o public/rhein6.geojson
geo fetch "Museen in Mainz" --out src/lib/data/museums.geojson
geo reverse "50.11,8.68" --out /tmp/rev.geojson
geo lookup R62422 --out /tmp/hessen.geojson
geo explain "Museen in Mainz"
```

Stdout ist nur die Kurzinfo (Pfad, Anzahl, Quelle, Attribution). Die Geometrie steht in `-o` / `--out` — standardmäßig **voll** von der Quelle.

**Geometrie-Qualität:** Ohne Option bekommst du die volle Quell-Geometrie. Für kleinere Dateien: `--for-map` (Kurzform für `--max-zoom 10`, **topologie-erhaltend** bei Kreisen/Gemeinden) oder `--max-zoom N`.

| Modus | Wann | Ergebnis |
|---|---|---|
| *(nichts)* | amtliche Qualität, Archiv, Weiterverarbeitung | volle Quell-Geometrie |
| `--for-map` | normaler MapLibre-Workflow | vereinfacht für `maxZoom 10` |
| `--max-zoom 6` | Europa- oder Übersichts-Karten | deutlich gröber |
| `--max-zoom 8` | Bundesland-/Regionalkarten | mittel |
| `--max-zoom 10` | Kreis-/Gemeindekarten | Standard |
| `--max-zoom 12` | nahe Zooms | feiner |

Faustregel: erst `--for-map` probieren. Nur bei sehr groben oder sehr feinen Karten auf `--max-zoom` wechseln.

### OSM-Features (Nominatim) mit Ziel-Zoom

Für **Flüsse, Orte und andere OSM-Geometrie** (nicht amtliche Verwaltungsgrenzen) Nominatim erzwingen und die Auflösung passend zur Karte setzen:

```bash
# Fluss als LineString, vereinfacht für Europa-Übersicht (MapLibre maxZoom 6)
npm run geo -- fetch "Rhein" --source nominatim --max-zoom 6 -o public/rhein6.geojson

# Stabiler über OSM-Relation (R = relation)
npm run geo -- lookup R123924 --max-zoom 6 -o public/rhein6.geojson

# Nur ein Abschnitt: erst holen, dann clippen
npm run geo -- fetch "Rhein" --source nominatim --max-zoom 6 -o /tmp/rhein.geojson
npm run geo -- clip /tmp/rhein.geojson --bbox 5.8,47.2,15.1,55.1 -o public/rhein-de.geojson
```

| Kombination | Wann |
|---|---|
| `--source nominatim` | Router sonst wählt BKG (z. B. `Hessen`) oder Natural Earth (Länder) |
| `--max-zoom 6` | Europa / Übersicht |
| `--max-zoom 8` | Bundesland / Region |
| `--max-zoom 10` | Kreis / Gemeinde (oder `--for-map`) |
| `--max-zoom 12` | Nah heranzoomen |

Suchbegriffe müssen in Nominatim existieren (`Rhein` ja, `Rheinverlauf` nein → 0 Features). `--max-zoom` vereinfacht beim Fetch; alternativ volle Geometrie holen und danach `geo simplify … --max-zoom N`. Nominatim braucht `GEO_USER_AGENT` in `.env`.

## Dateien weiterverarbeiten

```bash
npm run geo -- inspect public/de.geojson
npm run geo -- bbox public/de.geojson
npm run geo -- centroid public/de.geojson -o public/de-label.geojson
npm run geo -- simplify public/de.geojson -o public/de-z6.geojson --max-zoom 6
npm run geo -- clip public/de.geojson --bbox 5,47,11,52 -o public/de-west.geojson
npm run geo -- dissolve kreise.geojson --by AGS -o land.geojson
npm run geo -- join laender.geojson zahlen.csv --geo-key ISO_A3 --csv-key iso -o choropleth.geojson
npm run geo -- pmtiles public/de.geojson -o public/de.pmtiles --layer countries
npm run geo -- snippet public/de.geojson --id countries
npm run geo -- attribution public/de.geojson
```

`pmtiles` braucht [tippecanoe](https://github.com/felt/tippecanoe) (`brew install tippecanoe`).

## Router

| Query | Quelle |
|---|---|
| `Deutschland`, `DE`, `alle Länder` | Natural Earth |
| `Hessen`, `Bayern`, `alle Kreise in …` | BKG VG250 (Bundesländer, Kreise) |
| `alle Gemeinden in Hessen` | BKG VG250 (Gemeinden) |
| `07315000` (AGS) | BKG VG250 (Gemeinde/Kreis/Land je Länge) |
| `Mainz` mit `--intent boundary` | BKG VG250 (Gemeinde, Fallback Kreis) |
| `Frankfurt`, `Römerberg` | Nominatim |
| `Rhein` mit `--source nominatim` | Nominatim (Fluss/LineString) |
| `Museen in Mainz` | Nominatim (Gebiet) + Overpass (Tags) |
| `50.11,8.68` | Nominatim reverse |
| `R62422`, `R123924` (Rhein) | Nominatim lookup |

`--source` und `--intent` überschreiben die Wahl. `--source nominatim` erzwingt OSM/Nominatim (z. B. Flüsse statt BKG-Grenzen). `--source bkg` erzwingt BKG, `--layer sta|lan|rbz|krs|vwg|gem` wählt die VG250-Ebene. `--geometry full|bbox|centroid|none`. Standard: volle Geometrie in `-o`. `--for-map` ist die bequeme Voreinstellung für Karten; `--max-zoom N` steuert die Auflösung explizit (6=Europa, 8=Region, 10=Standard, 12=nah). `--simplify` ist der Low-Level-Schalter in Grad. `--scale 110m|50m|10m` gilt nur für Natural Earth (`10m` wird einmal nach `.cache` geladen).

## Policy

Nominatim: max. 1 Request/s, gültiger User-Agent, Cache an. Overpass: Queries immer auf ein Gebiet begrenzen. OSM-Daten: ODbL. Natural Earth: Public Domain. BKG VG250: `© GeoBasis-DE / BKG, dl-de/by-2-0` (Jedermann, kein Auth nötig).

## Library

```ts
import { getConfig, fetchGeo } from "geo";

const cfg = getConfig();
const result = await fetchGeo(cfg, { query: "Deutschland" });
```
