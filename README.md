# georoute

CLI und Library: GeoJSON aus **Nominatim**, **Overpass**, **Natural Earth** und **BKG VG250** (amtliche DE-Verwaltung).  
Ländergrenzen kommen aus Natural Earth (offline). DE-Bundesländer, Kreise und Gemeinden aus BKG WFS. Wahlkreise und andere fremde Quellen per `georoute import`. OSM-Orte und Features über die Public APIs.

Kein MCP in Phase 1 — Commands im Terminal oder durch den Cursor-Agenten.

## Befehle

| Befehl | Zweck |
|---|---|
| `fetch` | Router: Länder, DE-Verwaltung, OSM-Orte/Features |
| `import` | GeoJSON/Shapefile von URL oder lokalem Pfad (Wahlkreise, GovData, …) |
| `explain` | Trockenlauf: welche Quelle gewählt würde |
| `geocode`, `reverse`, `lookup`, `features`, `overpass` | Spezialfälle von `fetch` |
| `inspect`, `bbox`, `centroid`, `simplify`, `clip`, `dissolve`, `join` | GeoJSON weiterverarbeiten |
| `pmtiles`, `snippet`, `attribution` | Karte / Impressum |

`georoute --help`, `georoute fetch --help`, `georoute import --help` für Details und Beispiele.

## Setup

Node **≥ 22**. Zwei Wege — je nachdem, ob du nur nutzen oder entwickeln willst.

### npm (Nutzen)

Im Viz-Projekt oder beliebigem Ordner — **nicht** im geklonten Repo-Root:

```bash
npm install georoute
# oder einmalig ohne Install:
npx georoute explain "alle Kreise in Hessen"
```

Global:

```bash
npm install -g georoute
georoute fetch "alle Kreise in Hessen" --for-map -o public/he-kreise.geojson
```

**Hinweis — Ländergrenzen (Natural Earth):** Beim ersten `fetch "Deutschland"` lädt georoute die passende Datei (~1–3 MB) nach `~/.cache/georoute/naturalearth/` und nutzt sie danach offline. Im Clone optional vorab `npm run data:ne` → `data/naturalearth/` (schneller, offline-first).

### Konfiguration (`.env`)

Für **OSM** (Nominatim/Overpass) braucht georoute `GEO_USER_AGENT` mit erreichbarer Mail — [Nominatim-Policy](https://operations.osmfoundation.org/policies/nominatim/). Natural Earth / BKG brauchen keinen User-Agent.

**Priorität** (höhere Zeile gewinnt; `export` in der Shell schlägt alles):

| Priorität | Ort | Wann |
|---|---|---|
| 1 | Shell (`export GEO_USER_AGENT=…`) | optional, überall gültig |
| 2 | `./.env` im **aktuellen Verzeichnis** | pro Viz-Projekt |
| 3 | `~/.config/georoute/.env` | **empfohlen bei `npm i -g`** |
| 4 | `.env` neben der georoute-Installation | selten (Clone) |

**Einmalig für globale Nutzung** (von überall, ohne Projekt-`.env`):

```bash
mkdir -p ~/.config/georoute
cp .env.example ~/.config/georoute/.env
# GEO_USER_AGENT=georoute/0.1 (du@example.com) eintragen
```

Alternativ getrennt:

```bash
GEO_USER_AGENT=georoute/0.1
GEO_CONTACT_EMAIL=du@example.com
```

Pro Viz-Projekt optional `./.env` (überschreibt User-Config) — `.env.example` ins Git, `.env` in `.gitignore`.

### Clone & Entwicklung

GitHub liefert nur Source — `dist/` und `data/` sind nicht im Repo.

```bash
git clone https://github.com/rstierli-faz/georoute.git
cd georoute

npm install              # baut dist/ automatisch (postinstall)
cp .env.example .env
# GEO_USER_AGENT=georoute/0.1 (du@example.com)  — Pflicht für OSM
npm run data:ne          # optional: Natural Earth → data/ (offline-first, statt Auto-Download)
```

Aufrufe im Repo — **`npm run georoute --`**, nicht `npx georoute` (löst im Repo-Root oft falsch auf):

```bash
npm run georoute -- explain "Deutschland"
npm run georoute -- fetch "Deutschland" -o /tmp/de.geojson
```

Falls `dist/` fehlt: `npm run build`. Nach `npm install` sollte `postinstall` das automatisch erledigen.

Optional global verlinken (nach Build):

```bash
npm link
georoute fetch "Deutschland" -o /tmp/de.geojson
```

**Nicht** im geklonten Repo `npx georoute` nutzen — dort immer `npm run georoute -- …` oder `npm link` nach Build.

Typische Aufrufe (lokal: `npm run georoute -- …`, global/npm: `georoute …`):

```bash
# fetch — Router
georoute fetch "Deutschland" -o public/de.geojson
georoute fetch "alle Kreise in Hessen" --for-map -o public/he-kreise.geojson
georoute fetch "Rhein" --source nominatim --max-zoom 6 -o public/rhein6.geojson
georoute fetch "Museen in Mainz" -o public/museums.geojson
georoute explain "alle Kreise in Bayern"

# import — Wahlkreise & fremde Quellen (kein Router)
georoute import "https://www.bundeswahlleiterin.de/dam/jcr/556bec9c-be80-4818-a368-fe6596f15f08/btw25_geometrie_wahlkreise_shp_geo.zip" \
  --for-map -o public/btw-wk.geojson \
  --attribution "© Die Bundeswahlleiterin, Statistisches Bundesamt, Wiesbaden — Wahlkreiskarte BTW 2025; Geoinformationen © Geobasis-DE / BKG, dl-de/by-2-0"

# Spezialfälle
georoute lookup R123924 --max-zoom 6 -o public/rhein6.geojson
georoute reverse "50.11,8.68" -o /tmp/rev.geojson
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
npm run georoute -- fetch "Rhein" --source nominatim --max-zoom 6 -o public/rhein6.geojson

# Stabiler über OSM-Relation (R = relation)
npm run georoute -- lookup R123924 --max-zoom 6 -o public/rhein6.geojson

# Nur ein Abschnitt: erst holen, dann clippen
npm run georoute -- fetch "Rhein" --source nominatim --max-zoom 6 -o /tmp/rhein.geojson
npm run georoute -- clip /tmp/rhein.geojson --bbox 5.8,47.2,15.1,55.1 -o public/rhein-de.geojson
```

| Kombination | Wann |
|---|---|
| `--source nominatim` | Router sonst wählt BKG (z. B. `Hessen`) oder Natural Earth (Länder) |
| `--max-zoom 6` | Europa / Übersicht |
| `--max-zoom 8` | Bundesland / Region |
| `--max-zoom 10` | Kreis / Gemeinde (oder `--for-map`) |
| `--max-zoom 12` | Nah heranzoomen |

Suchbegriffe müssen in Nominatim existieren (`Rhein` ja, `Rheinverlauf` nein → 0 Features). `--max-zoom` vereinfacht beim Fetch; alternativ volle Geometrie holen und danach `georoute simplify … --max-zoom N`. Nominatim braucht `GEO_USER_AGENT` in `.env`.

### Wahlkreise und andere Quellen (`import`)

Kein Router-Eintrag nötig: URL oder lokale Datei angeben. Unterstützt `.geojson`, `.json`, `.zip` (Shapefile), `.shp` (+ `.dbf`). Remote-Imports werden unter `.cache/georoute/` gecacht.

```bash
# BTW 2025 — alle 299 Wahlkreise (Shapefile-ZIP der Bundeswahlleiterin)
npm run georoute -- import \
  "https://www.bundeswahlleiterin.de/dam/jcr/556bec9c-be80-4818-a368-fe6596f15f08/btw25_geometrie_wahlkreise_shp_geo.zip" \
  --for-map -o public/btw-wk.geojson \
  --attribution "© Die Bundeswahlleiterin, Statistisches Bundesamt, Wiesbaden — Wahlkreiskarte BTW 2025; Geoinformationen © Geobasis-DE / BKG, dl-de/by-2-0"

# Ergebnisse joinen (CSV-Spalte z. B. wkr_nr)
npm run georoute -- join public/btw-wk.geojson ergebnisse.csv --geo-key WKR_NR --csv-key wkr_nr -o public/choropleth.geojson

# GeoJSON von GovData / Landesportal (Landtagswahlkreise)
npm run georoute -- import "https://…/landtagswahlkreise.geojson" -o public/ltw.geojson --for-map \
  --attribution "© Landeswahlleiter, dl-de/by-2-0"

# bereits heruntergeladen
npm run georoute -- import ./data/wahlkreise.zip --for-map -o public/wk.geojson --attribution "…"
```

Properties bleiben wie in der Quelle (BTW: `WKR_NR`, `WKR_NAME`, `LAND_NR`, `LAND_NAME`). Für Filter nach Bundesland oder einzelnem WK: volle Datei importieren, dann in der App filtern oder mit `georoute clip`/`join` weiterarbeiten. `--attribution` ist empfohlen (Warnung wenn fehlend). Für Join `--geo-key` aus `georoute inspect` ablesen.

## Dateien weiterverarbeiten

```bash
npm run georoute -- inspect public/de.geojson
npm run georoute -- bbox public/de.geojson
npm run georoute -- centroid public/de.geojson -o public/de-label.geojson
npm run georoute -- simplify public/de.geojson -o public/de-z6.geojson --max-zoom 6
npm run georoute -- clip public/de.geojson --bbox 5,47,11,52 -o public/de-west.geojson
npm run georoute -- dissolve kreise.geojson --by AGS -o land.geojson
npm run georoute -- join laender.geojson zahlen.csv --geo-key ISO_A3 --csv-key iso -o choropleth.geojson
npm run georoute -- pmtiles public/de.geojson -o public/de.pmtiles --layer countries
npm run georoute -- snippet public/de.geojson --id countries
npm run georoute -- attribution public/de.geojson
```

`pmtiles` braucht [tippecanoe](https://github.com/felt/tippecanoe) (`brew install tippecanoe`).

## Router

| Query | Quelle |
|---|---|
| `Deutschland`, `DE`, `alle Länder` | Natural Earth |
| `Hessen`, `Bayern`, `alle Kreise in …` | BKG VG250 (Bundesländer, Kreise) |
| Wahlkreise (BTW, Landtag, …) | **`georoute import`** — kein `fetch`-Router |
| `alle Gemeinden in Hessen` | BKG VG250 (Gemeinden) |
| `07315000` (AGS) | BKG VG250 (Gemeinde/Kreis/Land je Länge) |
| `Mainz` mit `--intent boundary` | BKG VG250 (Gemeinde, Fallback Kreis) |
| `Frankfurt`, `Römerberg` | Nominatim |
| `Rhein` mit `--source nominatim` | Nominatim (Fluss/LineString) |
| `Museen in Mainz` | Nominatim (Gebiet) + Overpass (Tags) |
| `50.11,8.68` | Nominatim reverse |
| `R62422`, `R123924` (Rhein) | Nominatim lookup |

`--source` und `--intent` überschreiben die Wahl. **`--source` hat immer Vorrang** — z. B. `--source nominatim --intent boundary` für OSM-Grenzen (Stadtteile), nicht BKG. Ohne `--source`: `--intent boundary` → BKG (amtliche Gemeinde/Kreis). `--source nominatim` erzwingt OSM/Nominatim (z. B. Flüsse statt BKG-Grenzen). `--source bkg` erzwingt BKG. `--layer sta|lan|rbz|krs|vwg|gem` wählt die VG250-Ebene. `--geometry full|bbox|centroid|none`. Standard: volle Geometrie in `-o`. `--for-map` ist die bequeme Voreinstellung für Karten; `--max-zoom N` steuert die Auflösung explizit (6=Europa, 8=Region, 10=Standard, 12=nah). `--simplify` ist der Low-Level-Schalter in Grad. `--scale 110m|50m|10m` gilt nur für Natural Earth (`10m` wird einmal nach `.cache` geladen).

## Policy

Nominatim: max. 1 Request/s, gültiger User-Agent, Cache an. Overpass: Queries immer auf ein Gebiet begrenzen. OSM-Daten: ODbL. Natural Earth: Public Domain. BKG VG250: `© GeoBasis-DE / BKG, dl-de/by-2-0`. Importierte Quellen (z. B. Bundeswahlleiterin): dl-de/by-2-0 — `--attribution` setzen.

## Library

```ts
import { getConfig, fetchGeo } from "georoute";

const cfg = getConfig();
const result = await fetchGeo(cfg, { query: "Deutschland" });
```
