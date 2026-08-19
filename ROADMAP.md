# Geo MCP — Roadmap

Stand: 2026-08-18  
Repo: `geo_mcp_source`  
Status: **CLI produktiv** (`georoute`) — Fetch (Nominatim / Overpass / Natural Earth / **BKG VG250**), **`georoute import`** (GeoJSON / Shapefile-ZIP per URL), Datei-Tools (inspect, clip, join, PMTiles, …), **`--for-map` / `--max-zoom`**. Agent-Doku: `docs/langdock-instructions.md` + `docs/langdock-knowledge.md`. MCP später.

Ziel dieses Dokuments: alle Infos, Entscheidungen und TODOs für einen MCP-Server, der Karten- und Geodaten als **GeoJSON** liefert. **Nominatim** und **Overpass** für Orte/OSM-Objekte; **Natural Earth** für Ländergrenzen; **BKG VG250** für amtliche DE-Verwaltung; **`georoute import`** für Wahlkreise und andere externe Quellen (URL / lokale Datei). Der Router entscheidet bei `fetch`, welche Live-Quelle passt. Weitere APIs folgen in späteren Phasen.

---

## 1. Ziel

Ein MCP (Model Context Protocol) Server, den Cursor (und andere Hosts) als Tools nutzen kann, um:

- Orte, Adressen, Flächen und OSM-Objekte zu finden
- Ergebnisse **kanonisch als GeoJSON** (`FeatureCollection`) zurückzugeben
- intern zwischen Nominatim und Overpass zu wählen (ggf. beide nacheinander)
- Rate-Limits, Attribution und sinnvolle Geometrie-Größe (LLM-Kontext!) einzuhalten

Typische Nutzung im Alltag: Agent braucht die Fläche von „Hessen“, alle Flüsse in einer Stadt, die Polygon-Grenze von „Frankfurt“, POIs in einem Bbox — und schreibt daraus z. B. MapLibre-Layer, Charts oder Filter.

### 1.1 Was der MCP tun soll

- Text → Ort / Fläche / Objekt
- Koordinate → Adresse / nächstes Objekt
- OSM-ID → Geometrie + Tags
- „Alle X in Y“ → Feature-Liste als GeoJSON
- Optional: Datei schreiben statt riesige Geometrien in den Chat zu kippen
- Optional: aus GeoJSON ein **PMTiles**-Archiv bauen (MapLibre-Workflow)

### 1.2 Was der MCP (erstmal) nicht tun soll

- Keine eigene Karten-UI / kein MapLibre-Renderer
- Kein Tileserver, kein Hosting — **PMTiles-Dateien erzeugen** ja, ausliefern/hosten nein
- Kein vollständiger GIS-Desktop-Ersatz
- Kein Planetiler-/Basemap-Build der ganzen OSM-Welt
- Keine kommerziellen APIs (Google, Mapbox) in Phase 1
- Kein Bulk-Download ganzer Länder/Planet (Policy + Größe)

### 1.3 Abgrenzung zu bestehenden OSM-MCPs

Es gibt bereits Server (z. B. `cyanheads/openstreetmap-mcp-server`, `Rusty0508/overpass-mcp`, `tabibhasann/geo-mcp`). Die sind oft:

- entweder **zwei getrennte Tool-Familien** (Nominatim *oder* Overpass, der Agent muss selbst wählen)
- oder **sehr breit** (Routing, Raster, Elevation, 40+ Tools)

Unser Fokus:

1. **Router**: eine intelligente Fetch-Schicht, die API-Wahl und Hybrid-Queries übernimmt
2. **Immer GeoJSON** als Ausgabe (nicht rohes OSM-JSON, außer im Power-User-Tool)
3. **Kontext-bewusst**: Vereinfachung, Limits, Datei-Output — damit große Polygone den Chat nicht sprengen
4. **Erweiterbar**: klare Stellen für weitere APIs und File-Workflows (PMTiles, Join, …)

### 1.4 CLI zuerst, MCP nur als Adapter (entschieden)

**Die Arbeit steckt im Geo-Kern** (Router, Clients, Cache, Dateien) — nicht im MCP-Protokoll.

Du bist eine Person, lokal in Cursor, Output soll **Dateien im Viz-Projekt** sein (GeoJSON/PMTiles). Dafür ist ein **CLI + Library** der bessere Kern:

| | CLI / Library | MCP als einziges Produkt |
|---|---|---|
| Agent in Cursor | `npx georoute fetch …` geht sehr gut | Tools in der Sidebar, etwas bequemer |
| Debug | Terminal, Tests, gleiche Commands | stdio, schwerer zu reproduzieren |
| Große Geometrien | Datei + kurze Stats auf stdout | Gefahr, GeoJSON in den Chat zu kippen |
| Nutzen außerhalb Cursor | Script, CI, anderes Repo | nur Hosts mit MCP |
| Aufwand Protokoll | keiner | SDK, Schemas, Transport, Cursor-Config |

Was sich lohnt, **nicht** von Hand vom LLM per `curl` machen zu lassen: Nominatim-Policy (User-Agent, 1 req/s), Overpass-QL, Router, Cache. Das ist der Kern — egal ob CLI oder MCP.

**Vorgehen:** ein Repo, `src/` = Library, `bin/georoute` = CLI (Phase 1). MCP-Server als **dünne Schicht** dieselben Funktionen, wenn die CLI im Alltag nervt oder du die Tools fest in Cursor hängen willst. Nicht umgekehrt „erst MCP, CLI irgendwann“.

MCP lokal laufen lassen ist billig. Einen ganzen MCP **zu stemmen**, bevor der Kern steht, nicht.

### 1.5 Alltag (so soll es sich anfühlen)

Einmal: Repo klonen, `.env.example` → `.env` mit `GEO_USER_AGENT`, `npm install`, Binary global oder per `npx` / `pnpm exec`. `.env` liegt im Geo-Repo; CLI liest sie von dort (oder `GEO_*` in der Shell).

**Im Viz-Projekt** (z. B. Wildfires, LTW), Terminal oder Cursor-Agent:

```bash
# Länderfläche → Datei im aktuellen Projekt
georoute fetch "Deutschland" --for-map -o public/de.geojson

# DE-Verwaltung (Router → BKG)
georoute fetch "alle Kreise in Hessen" --for-map -o public/he-kreise.geojson

# OSM-Features in einem Ort
georoute fetch "Museen in Mainz" -o public/museums.geojson

# Wahlkreise / fremde Quellen (kein fetch-Router)
georoute import "https://…/wahlkreise.zip" --for-map -o public/wk.geojson --attribution "…"

# danach Tiles für MapLibre
georoute pmtiles public/museums.geojson -o public/museums.pmtiles --layer museums
```

Stdout bleibt kurz: Pfad, Feature-Anzahl, Quelle, Attribution. Die Geometrie steht in der Datei, nicht im Chat.

Cursor: „Hol die Grenze von Hessen als GeoJSON nach `src/lib/data/hessen.geojson`.“ Der Agent ruft `georoute fetch …` auf — nicht roh `curl` auf Nominatim.

Später optional MCP in Cursor einhängen: dieselben Aktionen als Tools, ohne Commands zu tippen. Nicht nötig für den Alltag.

---

## 2. Die zwei Kern-APIs

Beide nutzen OpenStreetMap-Daten (Lizenz: **ODbL 1.0**, Attribution Pflicht).

### 2.1 Nominatim

- **Was:** Geocoder / Place-Index von OSM
- **Docs:** https://nominatim.org/release-docs/latest/api/Search/
- **Public:** `https://nominatim.openstreetmap.org`
- **Stärke:** Namen, Adressen, administrative Flächen, Reverse-Geocoding
- **Ausgabe:** `format=geojson` + `polygon_geojson=1` liefert direkt GeoJSON inkl. Polygon
- **Wichtige Endpunkte:**
  - `/search` — Textsuche (`q=` oder strukturiert)
  - `/reverse` — Koordinate → Adresse
  - `/lookup` — OSM-IDs (`N123`, `W456`, `R789`), bis 50 IDs
  - `/status` — Health
- **Nützliche Parameter:**
  - `polygon_geojson=1` — volle Geometrie
  - `polygon_threshold` — Vereinfachung in Grad (Topologie bleibt)
  - `addressdetails`, `extratags`, `namedetails`
  - `countrycodes`, `viewbox` + `bounded`, `limit`, `accept-language`
  - `layer` / `featureType` (je nach Version) zum Filtern

**Policy (öffentlich, zwingend):** https://operations.osmfoundation.org/policies/nominatim/

- max. **1 Request / Sekunde**
- **User-Agent** (und Kontakt-Mail) identifizieren die App
- Ergebnisse **cachen**
- kein Bulk-Geocoding, kein Autocomplete über die Public API
- kein systematisches Abgreifen aller POIs/Postleitzahlen
- Public API nicht als generischen Geocoding-Dienst in No-Code-Plattformen einbauen
- bei Last: eigene Instanz oder kommerziellen Nominatim-Host nutzen

### 2.2 Overpass API

- **Was:** Query-Engine über die OSM-Datenbank (Tags, Relationen, Bbox, Area, Around)
- **Docs:** https://wiki.openstreetmap.org/wiki/Overpass_API
- **QL-Guide:** https://wiki.openstreetmap.org/wiki/Overpass_API/Language_Guide
- **Public (Beispiel):** `https://overpass-api.de/api/interpreter`
- **Stärke:** „alle Objekte mit Tag X in Gebiet Y“, komplexe räumliche Filter, volle OSM-Tags
- **Ausgabe nativ:** OSM XML oder OSM JSON — **kein** natives GeoJSON
- **GeoJSON-Wege:**
  1. Client-seitig mit `osmtogeojson` (wie Overpass Turbo)
  2. QL `convert item ::=::,::geom=geom(),_osm_type=type();` für GeoJSON-ähnliche Derived Objects
- **Query-Muster:**
  - Bbox: `node["amenity"="restaurant"](south,west,north,east);`
  - Around: `(around:500,lat,lon)`
  - Area: erst Area aus Relation, dann `nwr(area)`
  - Bekannte ID: `relation(123); out geom;`
  - Timeout/Größe: `[timeout:25][maxsize:…];`

**Fair Use (öffentlich):**

- keine Riesen-Extracts (dafür Planet/Geofabrik)
- Timeouts einhalten, Queries klein halten
- User-Agent setzen
- Spiegel / eigene Instanz bei Dauerlast
- Failover auf mehrere Endpoints sinnvoll (Public-Instanzen sind oft überlastet)

### 2.3 Wann welche API? (Router-Logik)

Das ist die Kernfunktion des MCP. Der Agent soll möglichst **ein** High-Level-Tool aufrufen; intern wird geroutet.

| Anfrage-Typ | Beispiel | Quelle | Warum |
|---|---|---|---|
| Named Place / Adresse | „Römerberg Frankfurt“, „10115 Berlin“ | **Nominatim** | Geocoding, Ranking, Display-Name |
| Ländergrenze / Länderflächen | „Deutschland“, „alle Länder“, Weltkarte | **Natural Earth** | Kartografisch generalisiert, klein, Public Domain |
| DE-Verwaltung (auto) | „Hessen“, „alle Kreise in Bayern“, AGS | **BKG VG250** | Amtlich, AGS, dl-de/by-2-0 — **implementiert** |
| Gemeinde-Grenze (auto) | „Mainz“ mit `--intent boundary` | **BKG VG250** | Gemeinde, Fallback Kreis |
| Stadtteil / OSM-Grenze | „Gonsenheim, Mainz“ | **Nominatim** | `--source nominatim` (BKG hat kein Gonsenheim) |
| Fluss / OSM-Geometrie | „Rhein“, `R123924` | **Nominatim** | `--source nominatim` oder `lookup` |
| Reverse | 50.11, 8.68 → Adresse | **Nominatim** `/reverse` | Dafür gebaut |
| OSM-ID | `R62422` | **Nominatim** `/lookup` | Einfach, oft inkl. Polygon |
| Alle Features eines Typs | „alle Museen in Mainz“ | **Hybrid** | Nominatim findet Area, Overpass holt Tags |
| Tag + Bbox | Restaurants in `[south,west,north,east]` | **Overpass** | Nominatim ungeeignet für POI-Mengen |
| Wahlkreise / GovData / Shapefile-URL | BTW-ZIP, Landtags-GeoJSON | **`georoute import`** | Kein Router — URL/Pfad + `--attribution` |
| Unscharfer Name ohne Tags | „Eiffelturm“ | **Nominatim** | Suche nach Bedeutung |

**Router-Overrides (entschieden):**

- **`--source` schlägt `--intent`** — z. B. `--source nominatim --intent boundary` → OSM, nicht BKG.
- Ohne `--source`: `--intent boundary` → BKG (amtliche Gemeinde/Kreis).
- Wahlkreise **nie** über `fetch` — immer `import`.

**Hybrid (Standard für „X in Y“):**

```
1. Nominatim: Y auflösen → osm_type/osm_id + bbox
2. Overpass: Area aus Relation/Way, dann nwr["tag"=…](area); out geom;
3. osmtogeojson → FeatureCollection
```

Fallback, wenn Area-Query scheitert: Bbox aus Nominatim + Overpass-Bbox-Query (unpräziser, aber robust).

**Explizite Overrides:** `source: auto | nominatim | overpass | hybrid | naturalearth | bkg`. Default: `auto`. **`--source` hat Vorrang vor `--intent`.**

### 2.4 Natural Earth — Ländergrenzen (entschieden, implementiert)

**Entscheidung:** Ländergrenzen kommen aus **Natural Earth**, nicht aus Nominatim/Overpass.

OSM-Länderpolygone sind zu detailliert, inkonsistent generalisiert und sprengen den Kontext. Natural Earth ist dafür gemacht: drei Maßstäbe, visuell sauber, Public Domain, lokal bundelbar (keine Live-API, kein Rate-Limit).

| Thema | Festlegung |
|---|---|
| Layer | `admin_0_countries` (nicht `sovereignty`) |
| Default-Maßstab | **50m** — gut für ein Land oder Europa |
| Welt / kleine Multiples | **110m** |
| Nahe Zoom / Küsten sichtbar | **10m** |
| Auswahl | ISO-A2 / ISO-A3, sonst `NAME` / `ADMIN` (DE-Aliase in einer kleinen Map) |
| Lieferung | lokal unter `data/naturalearth/` via `npm run data:ne`, **nicht im Git**; nicht per Request laden |
| Quelle der Dateien | [nvkelso/natural-earth-vector](https://github.com/nvkelso/natural-earth-vector) `geojson/` (Release z. B. 5.1.1) |
| Lizenz | Public Domain — Credit „Natural Earth“ in `geo.attribution` |
| Nicht dafür | DE-Bundesländer, Kreise, Gemeinden → **BKG**; EU-NUTS → später GISCO |

`scale: "auto" | "110m" | "50m" | "10m"` am Tool. `auto`: Welt/alle Länder → 110m; 1–5 Länder → 50m; explizit „detailliert“ → 10m.

**Offline statt Live-Download (entschieden):** Natural Earth ist kein Livestream, sondern ein **kuratiertes Release** (Jahre zwischen Admin-0-Änderungen). Pro Request von GitHub holen bringt keine Aktualität, nur Latenz, Ausfälle und undeterministische Geometrien.

| Datei | Größe grob | Im Repo? |
|---|---|---|
| `ne_110m_admin_0_countries.geojson` | ~0,8 MB | lokal, gitignore |
| `ne_50m_admin_0_countries.geojson` | ~3 MB | lokal, Default |
| `ne_10m_admin_0_countries.geojson` | wenige MB | on-demand nach `.cache` |

Update nur bewusst: Script `data:update-ne` zieht ein neues Release, Commit nennt die Version. MCP startet **ohne Netz** für Ländergrenzen.

Nominatim/Overpass bleiben live (OSM ändert sich ständig). Natural Earth nicht.

**Politik:** Natural Earth zeigt **de-facto**-Kontrolle (wer das Gebiet kontrolliert), nicht de-jure. Kosovo, Taiwan, Krim usw. weichen von manchen Amtskarten ab. Für Viz meist richtig; für Amts-/Wahlkarten später GISCO/BKG.

Nominatim bleibt für den *Namen* nützlich (User schreibt „Frankreich“ → ISO `FR`), die **Geometrie** kommt trotzdem aus Natural Earth.

**Natural Earth vs. GISCO:** Keins ist pauschal besser — andere Jobs.

| | Natural Earth | GISCO (Eurostat) |
|---|---|---|
| Stärke | Kartografie: sieht auf Welt-/Europakarten gut aus | Amt/Statistik: passt zu Eurostat-Zahlen, NUTS, Jahresständen |
| Abdeckung | global, einheitlich | Länder weltweit; NUTS/Gemeinden nur Europa |
| Maßstab | 1:10m / 50m / 110m (für Karten gezeichnet) | 1:1M / 3M / 10M / 20M / 60M (von Amtsgrenzen generalisiert) |
| Grenzen | de facto (Kontrolle vor Ort) | EU-/Amtslogik, anschlussfähig an NUTS |
| Lizenz | Public Domain | Geometrien oft **EuroGeographics**: Public-Download **nicht kommerziell**, Pflichtvermerk `© EuroGeographics`; kommerziell extra klären |
| MCP | Dateien bundlen, kein SLA-Thema | Live-API + Lizenzprüfung |

Für **„gib mir die Ländergrenze“** im MCP bleibt Natural Earth die Default-Quelle. GISCO lohnt sich später, wenn die Karte **NUTS oder Eurostat-Daten** joinen muss — nicht als Ersatz für Welt-Länderpolygone.

### 2.5 OSM Deutschland komplett lokal? (entschieden: nicht als Dump)

Deutschland ist wichtig — aber `germany-latest.osm.pbf` (~**4,5 GB**, Geofabrik, täglich) ist **kein** schneller Datenkasten. Es ist ein Archiv. Ohne Index-Engine (lokales Overpass oder PostGIS/osm2pgsql) kann der MCP daraus nicht „Museen in Mainz“ holen; ein linearer Scan über 4,5 GB wäre langsamer als die Public API.

| Ansatz | Aufwand | Wann sinnvoll |
|---|---|---|
| Public Overpass, Queries **immer** auf Stadt/Bbox/Area begrenzen | gering | Default für den MCP. „Museen in Mainz“ ist genau das. |
| Ergebnis-Cache (Disk, TTL) | gering | Wiederholte gleiche Queries |
| **BKG VG250 offline** | mittel, Datei/WFS | **DE-Verwaltung** (Länder, Kreise, Gemeinden, AGS) — besser als OSM |
| Lokales Overpass (Docker) + Geofabrik-DE | hoch: Import, RAM, SSD, Updates | Wenn Public-Overpass bei DE-Queries oft timeoutet oder große DE-Extracts nötig sind |
| PostGIS + osm2pgsql | hoch | Analyse, SQL, viele Joins — nicht Phase 1 |
| Nominatim nur für DE self-hosten | sehr hoch | Unnötig; 1 req/s Public reicht für Place-Lookup |

**Nicht tun:** PBF „für alle Fälle“ ins Repo legen. Bringt keine Speed, bläht Git auf, veraltet sofort.

**Auch nicht:** „ganz Deutschland, alle Gebäude/POIs“ — das sprengt Overpass *und* den LLM-Kontext. Der MCP muss DE-Queries **klein schneiden** (Gebiet + Tag), nicht die Karte vorhalten.

Wenn Public-Overpass zum Problem wird: `GEO_OVERPASS_URL` auf eine **eigene Overpass-Instanz** mit DE-Extract umbiegen. Dieselbe QL, nur der Host ändert sich. Das ist der richtige Skalierungsschritt — nicht der PBF im MCP.

Geofabrik-Bundesländer-Extracts (z. B. nur Hessen) sind leichter als ganz DE, falls doch lokal importiert wird.

### 2.6 GeoJSON → PMTiles (CLI)

**Entscheidung:** Kanonisches Zwischenformat bleibt **GeoJSON**. PMTiles ist ein **abgeleitetes Artefakt** für MapLibre (eine Datei, HTTP-Range-Requests, kein Tileserver).

CLI: `georoute pmtiles in.geojson -o out.pmtiles --layer <name>` (tippecanoe, Default-Zoom 0–10, `--maxzoom g` für `-zg`).

Typischer Ablauf:

```
georoute fetch "…" -o data.geojson
georoute pmtiles data.geojson -o data.pmtiles --layer museums
```

| Thema | Festlegung |
|---|---|
| Tool | **tippecanoe** ≥ 2.17, Output direkt `.pmtiles` (kein MBTiles-Umweg) |
| Abhängigkeit | natives Binary (`brew install tippecanoe`), CLI ruft es auf |
| Nicht | Planetiler (OSM-Planet/Basemap), GDAL-PMTiles als Default (schlechtere Overviews) |
| Default-Zoom | `-zg` (auto) oder fest `0–10` — passt zu üblichen FAZ-Karten (`maxZoom` 10) |
| Layer-Name | bewusst setzen (`source-layer` in MapLibre), z. B. `countries`, `museums` |
| Attribution | in PMTiles-Metadata + README (OSM/ODbL bzw. Natural Earth) |
| Nicht tilen | ganze DE-OSM-Extracts, Roh-Nominatim-Weltgrenzen |

Beispiel (intern):

```bash
tippecanoe -zg -o out.pmtiles -l museums --drop-densest-as-needed in.geojson
```

`pmtiles` CLI (go-pmtiles) optional zum Inspect (`pmtiles show`). Erzeugen tut tippecanoe.

Ohne installiertes tippecanoe: Tool bricht klar ab („tippecanoe not found“), kein stiller JS-Fallback.

### 2.7 `georoute import` — externe Quellen (entschieden, implementiert)

**Entscheidung:** Wahlkreise, GovData, Landesportale und beliebige GeoJSON/Shapefile-URLs **nicht** im Router hardcoden — generischer Import.

| Thema | Festlegung |
|---|---|
| Befehl | `georoute import <url-or-path> -o … [--for-map \| --max-zoom N] [--attribution "…"]` |
| Formate | `.geojson`, `.json`, `.zip` (Shapefile), `.shp` (+ `.dbf`) |
| Remote | Download + Cache unter `.cache/georoute/`; Spec wird getrimmt (Whitespace) |
| BTW 2025 | Shapefile-ZIP der Bundeswahlleiterin — URL in README / `docs/langdock-knowledge.md` |
| Kein Router | `fetch "alle Bundestagswahlkreise"` gibt es **nicht** (bewusst entfernt) |
| Attribution | `--attribution` empfohlen; Warnung wenn fehlend |

Typisch: BTW-/Landtagswahlkreise importieren → `join` mit CSV → MapLibre.

---

## 3. MCP-Oberfläche (Phase 1)

Wenige, klare Tools. Lieber intern intelligent als 20 Fast-identische Tools.

### 3.1 Geplante Tools

| Tool | Zweck |
|---|---|
| `geo_fetch` | **Haupttool.** Intent + Query. Router wählt Quelle. Liefert GeoJSON. |
| `geo_import` | URL oder lokaler Pfad → GeoJSON (Wahlkreise, GovData, Shapefile-ZIP). |
| `geo_geocode` | Nur Nominatim Search (Text → Punkte/Flächen). |
| `geo_reverse` | Nur Nominatim Reverse. |
| `geo_lookup` | OSM-IDs → GeoJSON (Nominatim Lookup, optional Overpass-Fallback). |
| `geo_features` | „Typ/Tags in Gebiet“. Immer Hybrid/Overpass. |
| `geo_overpass` | Power-User: rohe Overpass-QL, Output trotzdem nach GeoJSON konvertieren. |
| `geo_explain` | Trockenlauf: welche API, welche Query, warum — ohne Request. |
| `geo_to_pmtiles` | GeoJSON-Datei → `.pmtiles`. CLI: `georoute pmtiles` (tippecanoe). MCP später. |

### 3.2 `geo_fetch` — grobes Input-Schema

```text
query: string
intent: auto | place | boundary | features | reverse | lookup
geometry: none | bbox | centroid | full
simplify: number | "auto"       # Low-Level; meist --for-map / --max-zoom
maxZoom: number                 # 6|Europa, 8|Region, 10|Standard, 12|nah
forMap: boolean                 # Kurzform maxZoom=10, topologie-erhaltend
limit: number
lang: string
bbox: [west, south, east, north]
tags: { key: value }
osm_id: string
source: auto | nominatim | overpass | hybrid | naturalearth | bkg
scale: auto | 110m | 50m | 10m   # nur Natural Earth
layer: sta | lan | rbz | krs | vwg | gem   # nur BKG
output: file via -o / --out     # GeoJSON auf Disk; stdout = Kurzinfo-JSON
```

`intent=auto` Heuristik (regelbasiert, getestet in `test/router.test.ts`):

- Koordinaten → `reverse`
- „X in Y“ + Feature-Wort → `features` (Hybrid)
- OSM-ID → `lookup`
- Staat / „alle Länder“ / ISO → **Natural Earth**
- DE-Bundesland / „alle Kreise in …“ / AGS → **BKG**
- `--intent boundary` (ohne `--source`) → **BKG** (Gemeinde/Kreis)
- **`--source` gesetzt → gewinnt immer** (auch gegen `boundary`)
- sonst → Nominatim (`place`)

### 3.3 Kanonische Ausgabe

Jedes Tool liefert:

```json
{
  "type": "FeatureCollection",
  "features": [ ],
  "geo": {
    "source": "nominatim" | "overpass" | "hybrid" | "naturalearth" | "bkg" | "import",
    "reason": "kurze Begründung",
    "queries": ["…"],
    "attribution": "…",
    "featureCount": 12,
    "simplified": true,
    "bbox": [west, south, east, north],
    "warnings": [],
    "path": "/abs/pfad/out.geojson",
    "bytes": 12345
  }
}
```

**Geometrie-Policy (entschieden, implementiert):**

- Mit `-o`: **volle Quell-Geometrie** (Default)
- `--for-map` / `--max-zoom N`: vereinfachen für MapLibre (topologie-erhaltend bei Multi-Polygon)
- stdout: nur Kurzinfo-JSON (`geo`-Block), nie die volle Geometrie
- Warnung in `geo.warnings`, wenn vereinfacht oder leer

---

## 4. Architektur

```
Cursor-Agent  oder  du im Terminal
        │  CLI: georoute fetch "Museen in Mainz" -o ./data.geojson
        │  optional später: MCP stdio → dieselben Funktionen
        ▼
┌─────────────────────────────────────┐
│  Library  (Router, Clients, Files)  │
└───────┬───────────────┬─────────────┘
        ▼               ▼
   Nominatim         Overpass
   Natural Earth     BKG VG250
   georoute import        tippecanoe (PMTiles)
```

### 4.1 Tech (Phase 1, Ist-Stand)

| Thema | Ist | Anmerkung |
|---|---|---|
| Sprache | **TypeScript** + Node ≥ 22 | |
| CLI | **Commander** | `src/cli.ts`, `src/cli/fileCommands.ts` |
| MCP | noch nicht | dünner Adapter geplant |
| Validation | manuell / Types | Zod optional für MCP-Phase |
| OSM→GeoJSON | `osmtogeojson` | |
| Geo-Ops | `@turf/*` + **topojson** (topology-preserving simplify) | |
| Shapefile | `shapefile` + `fflate` | für `georoute import` |
| HTTP | `fetch` + Rate-Limit, Cache | `src/clients/http.ts` |
| Config | `.env`: `GEO_USER_AGENT`, URLs, Cache-Dir | |
| Tests | Vitest | `test/*.test.ts`, ohne Live-API-Pflicht |

### 4.2 Projektstruktur (Ist)

```
geo_mcp_source/
  ROADMAP.md
  README.md
  docs/
    langdock-instructions.md  ← Langdock-Anweisungen
    langdock-knowledge.md     ← Langdock-Wissensdatenbank
    langdock-agent.md         ← Index auf die beiden Dateien
  package.json
  src/
    cli.ts
    cli/fileCommands.ts   ← inspect, bbox, clip, join, pmtiles, …
    index.ts              ← Library-Export
    fetch.ts              ← fetchGeo, importGeo, explain
    config.ts
    types.ts
    router/
      decide.ts           ← routeForced(); --source schlägt --intent
      intents.ts
      tagMap.ts
    clients/
      nominatim.ts
      overpass.ts
      bkg.ts
      import.ts           ← URL/Pfad, Cache, Shapefile
      binary.ts
      http.ts
    geo/
      bkg.ts              ← Parser, Bundesland, VG250-Layer
      naturalearth.ts
      shapefile.ts
      normalize.ts
      topologySimplify.ts
      transform.ts
      osmtogeojson.ts
      inspect.ts, join.ts, pmtiles.ts, snippet.ts, write.ts
    io/geojsonFile.ts
    cache/store.ts
  scripts/pull-naturalearth.ts
  test/
    router.test.ts
    bkg.test.ts
    import.test.ts
    …
  dist/                   ← nach npm run build
```

### 4.3 Cursor-Anbindung (später)

```json
{
  "mcpServers": {
    "georoute": {
      "command": "node",
      "args": ["/Users/rstierli/git_local/geo_mcp_source/dist/index.js"],
      "env": {
        "GEO_USER_AGENT": "georoute/0.1 (rainer@…)",
        "GEO_NOMINATIM_URL": "https://nominatim.openstreetmap.org",
        "GEO_OVERPASS_URL": "https://overpass-api.de/api/interpreter"
      }
    }
  }
}
```

---

## 5. Weitere Quellen (Erstklassig / verlässlich)

Filter: institutionell getragen, versioniert, klare Lizenz, GeoJSON oder stabiles Download-API.  
**Public-Demo-Server ohne SLA zählen nicht** — auch wenn die Engine dahinter gut ist.

Nominatim/Overpass bleiben die richtige Wahl für *benannte OSM-Objekte* und *Tag-Mengen*. Für **amtliche/kartografische Flächen** sind sie oft die schlechtere Quelle (unsaubere Admin-Polygone, zu detailliert, nicht statistik-kompatibel).

### 5.1 Empfehlung für diesen MCP (Reihenfolge)

| Prio | Quelle | Wofür | Warum erstklassig | API / Format | Auth |
|---|---|---|---|---|---|
| **A** | **Eurostat GISCO** | EU/Europa: Länder, NUTS 0–3, Küsten, Raster | Offizielle EU-Kommission, jährliche Stände, mehrere Maßstäbe | REST Distribution API, direkt **GeoJSON**/TopoJSON/SHP | nein |
| **A** | **BKG VG250** (WFS) | DE: Bund, Länder, Kreise, Gemeinden, AGS | Amtlich, ATKIS-genau, Statistik-Schlüssel, `dl-de/by-2-0` | OGC WFS `https://sgx.geodatenzentrum.de/wfs_vg250`, JSON möglich | nein (Jedermann) |
| **A** | **Natural Earth** | **Ländergrenzen (festgelegt)** | NACIS, Public Domain, drei Maßstäbe, visuell sauber | Bundled GeoJSON aus GitHub `natural-earth-vector` | nein |
| **A** | **geoBoundaries** (W&M geoLab) | Globale ADM0–ADM2 (und tiefer, je Land) | Peer-reviewed, versioniert, simplified + full GeoJSON, CC BY 4.0 (`gbOpen`) | `https://www.geoboundaries.org/api/current/gbOpen/{ISO}/{ADM}/` | nein |
| **B** | **OpenRouteService / HeiGIT** | Route, Isochrone, Matrix, Snap | Uni Heidelberg / HeiGIT, OSM-basiert, dokumentierte Quotas | `api.heigit.org/openrouteservice/v2/…` (alte URL stirbt 2026-08-24) | API-Key |
| **B** | **Open-Meteo Elevation** | Höhe an Punkt(en) | Copernicus GLO-90, klarer Betrieb, JSON, bis 100 Punkte/Request | `https://api.open-meteo.com/v1/elevation` | nein (non-commercial; Key für kommerziell) |
| **B** | **OpenTopography** | Höhenraster / COP30 u. a. | NSF-Infrastruktur, wissenschaftliche DEMs | REST, u. a. COP30 | kostenloser API-Key, Tageslimits |
| **C** | **Geofabrik** | OSM-Extracts ganzer Regionen | De-facto-Standard, täglich, nicht live-query | PBF/Shape-Download, kein Objekt-API | nein |
| **C** | **Wikidata SPARQL** | Stabile IDs, Labels, OSM-Verknüpfung | Wikimedia, guter Identifier-Layer — **keine** zuverlässige Geometrie-Quelle | `query.wikidata.org` | nein; Timeouts möglich |

**Router (Ist-Stand):**  
„Ländergrenze / alle Länder“ → **Natural Earth**.  
„Hessen / alle Kreise / AGS / Mainz --intent boundary“ → **BKG VG250**.  
„Museum in Mainz / Fluss mit --source nominatim“ → **Nominatim + Overpass**.  
„Wahlkreise / GovData-URL“ → **`georoute import`**.  
„NUTS / Eurostat-kompatibel“ → später **GISCO**.  
„Bundesstaat weltweit“ → später **geoBoundaries**.

### 5.2 Kurzprofile der A-Quellen

**GISCO** — https://gisco-services.ec.europa.eu/distribution/v2/  
Themen u. a. `countries`, `nuts`, `coastline`, `communes`. Auflösungen z. B. 01M, 03M, 10M, 20M, 60M. Projektionen 4326 / 3035 / 3857. Das ist die richtige Quelle für EU-Statistik-Karten (kompatibel zu Eurostat-Zahlen).

**BKG VG250** — https://sgx.geodatenzentrum.de/wfs_vg250  
Ebenen u. a. Staat, Länder, Regierungsbezirke, Kreise, Verwaltungsgemeinschaften, Gemeinden. Variante **VG250-EW** mit Einwohnern. Attribution: `© BKG (Jahr) dl-de/by-2-0`. Für DE-Wahl- und Verwaltungskarten der Goldstandard — OSM-Gemeinden weichen oft ab.

**Natural Earth** — https://www.naturalearthdata.com/ · https://github.com/nvkelso/natural-earth-vector  
Keine Live-API. Ländergrenzen **im MCP bundeln** (`ne_{110,50,10}m_admin_0_countries.geojson`). Siehe Entscheidung 2.4. Nicht für Gemeinden oder aktuelle Verwaltungsreformen.

**geoBoundaries** — https://www.geoboundaries.org/api.html  
Release `gbOpen` für die meisten Nutzungen. `simplifiedGeometryGeoJSON` ist MCP-tauglich (Kontextgröße). `gbAuthoritative` (UN SALB) ist **nicht kommerziell**. Lizenz je Datensatz im Metadata-JSON prüfen.

### 5.3 Bewusst nicht als „verlässliche Public-API“

Die Engines sind oft gut — die **öffentlichen Demo-Endpunkte** sind es nicht (Fair-Use, kein SLA, oft überlastet):

| Nicht als Default | Grund |
|---|---|
| Photon (photon.komoot.io) | Courtesy-Instanz, kein Betrieb für Dritt-MCPs |
| OSRM `router.project-osrm.org` | Offiziell nur leichtes Testen, ~1 req/s, keine Garantie |
| OpenTopoData Public | Ein-Betreiber-Demo, 1000 Calls/Tag — Engine selbst hosten oder Open-Meteo/OpenTopography nutzen |
| OSM-Boundaries.com | Login, Paid-Features, keine offene Maschinen-API |
| Open-Elevation / ähnliche Community-Demos | instabil, oft tot |
| Pelias ohne Hosting | Software ja; Public-API nur über **Geocode Earth** (kommerziell, Maintainer) |

Photon/OSRM/Valhalla **self-hosted** oder über einen bezahlten Host sind dann wieder erstklassig.

### 5.4 Kommerzielle Hosts (nur falls SLA nötig)

Geocode Earth (Pelias), MapTiler, Stadia, OpenCage, LocationIQ. Für den MCP nicht nötig, solange GISCO/BKG/Natural Earth/geoBoundaries + OSM reichen.

### 5.5 Geo-Funktionen (Turf / eigene)

- Buffer, Union, Intersect, Difference
- Fläche (m²/km²), Länge, Centroid
- Punkt-in-Polygon, Distanz
- Reproject (WGS84 bleibt Default; EPSG später)
- GeoJSON validieren / reparieren
- Vereinfachung nach Ziel-Zoom (visuell, nicht nur Threshold)

### 5.6 Output / Workflow

- GeoJSON in Projekt-`public/` oder `src/lib/data/` schreiben (FAZ-Viz-Workflow)
- **PMTiles** aus genau dieser GeoJSON-Datei (tippecanoe) — siehe 2.6
- Optional TopoJSON / KML
- Cache-Invalidierung, Attribution-Block für Impressum

### 5.7 Weitere Funktionen (nach Nutzen, nicht nach Vollständigkeit)

Schon festgelegt oder im Backlog: Natural Earth, PMTiles, BKG/GISCO, Turf-Basics, Elevation, Isochronen. Darunter die Erweiterungen, die für **Viz/Journalismus** den größten Hebel haben.

**Sehr nützlich (nach dem MVP) — als CLI erledigt:**

| Funktion | CLI |
|---|---|
| **CSV/Zahlen joinen** | `georoute join geo.json zahlen.csv --geo-key ISO_A3 --csv-key iso -o …` |
| **Inspect** | `georoute inspect datei.geojson` |
| **Simplify auf Ziel-Zoom** | `georoute simplify in.geojson -o out.geojson --max-zoom 6` |
| **Label-Punkte / Centroid** | `georoute centroid in.geojson -o labels.geojson` |
| **Dissolve** | `georoute dissolve in.geojson --by AGS -o out.geojson` |
| **Clip / Mask** | `georoute clip in.geojson --bbox w,s,e,n -o …` bzw. `--mask mask.geojson` |
| **MapLibre-Snippet** | `georoute snippet in.geojson --id countries` (`--kind pmtiles`) |
| **`fitBounds` / bbox** | `georoute bbox datei.geojson` |
| **Attribution-Block** | `georoute attribution datei.geojson` oder `--osm` / `--naturalearth` / `--bkg` |
| **PMTiles** | `georoute pmtiles in.geojson -o out.pmtiles --layer name` |

**Nützlich, zweite Reihe:**

| Funktion | Warum |
|---|---|
| **lat/lon-CSV → GeoJSON** | Redaktionslisten, Tabellen ohne Geometrie |
| **Reproject** | 4326 bleiben Default; 3035 für flächentreue EU-Karten, 3857 für Web |
| **Validieren / reparieren** | ungeschlossene Ringe, winding order, kaputte MultiPolygons |
| **Fläche / Länge / Distanz** | km², km, deutsch formatiert |
| **Isochrone** | „30 Min ab Frankfurt Hbf“ (ORS, Key) — nicht MVP |
| **Route als Linie** | Autobahn/ÖPNV-Korridor als GeoJSON |
| **Höhe an Punkt** | Open-Meteo, Profile entlang einer Linie |

**Nur bei klarem Bedarf:**

- Wikidata-IDs an Features hängen (stabile Keys, keine Geometrie)
- Raster/Hillshade, Wetterkarten, Planet-Basemap
- 40 Generic-GIS-Tools (Intersect-Matrix, Network-Analyse) — verwässert den MCP

Regel: lieber **wenige Tools, die Dateien im Workspace verarbeiten**, als noch eine Live-API. GeoJSON → Transform → PMTiles ist die Erweiterungsschiene.

### 5.8 Agent-Anbindung (Langdock, implementiert)

`docs/langdock-instructions.md` (Anweisungen) und `docs/langdock-knowledge.md` (Wissensdatenbank) — Agent gibt nur CLI-Befehle aus (`georoute …` oder im Clone `npm run georoute -- …`). MCP-Adapter kann die Knowledge-Doku als Tool-Beschreibung nutzen.

### 5.9 MCP-Extras (Backlog)

- Resources: `geo://place/{osmId}` zum Nachlesen
- Prompts: „Grenze holen und vereinfachen für MapLibre maxZoom 10“
- Streamable HTTP, falls remote genutzt
- Logging der gewählten API (Debug)

---

## 6. Risiken und Constraints

- **Public APIs sind fragile.** Timeouts, 429, HTML-Fehlerseiten. Retry + Failover + klare Fehlermeldungen.
- **Große Polygone.** DE/EU-Grenzen können hunderttausende Punkte haben. Default immer simplify oder file.
- **Nominatim-Polygone ≠ Kataster.** OSM-Qualität schwankt; Admin-Relationen fehlen manchmal.
- **Overpass Area.** Nicht jede Nominatim-Treffer-Relation hat eine Overpass-Area; Fallback auf Bbox.
- **Lizenz.** Jede Ausgabe muss OSM/ODbL nennen; abgeleitete Datensätze ebenfalls.
- **Kein Bulk.** MCP darf keine Schleifen „alle PLZ Deutschlands“ bauen. Limits im Tool.
- **Determinismus.** Router-Regeln versionieren und testen, sonst rät der Agent wild.

---

## 7. Offene Fragen

- [x] User-Agent / Kontakt: **Env** `GEO_USER_AGENT` (+ optional `GEO_CONTACT_EMAIL`)
- [ ] Public APIs vs. eigene Overpass-Instanz: erst messen
- [x] OSM-DE komplett lokal als PBF: **nein** (siehe 2.5)
- [x] DE-Verwaltung: **BKG VG250** implementiert
- [x] Wahlkreise: **`georoute import`**, kein fetch-Router (kein hardcodierter BWL-Client)
- [x] Default-Geometrie: **voll** mit `-o`; Karten via `--for-map` / `--max-zoom`
- [x] Output: **stdout = Kurzinfo**, Geometrie nur mit `-o`
- [x] Package-/CLI-Name: **`georoute`** (npm)
- [x] Ländergrenzen: **Natural Earth**
- [x] PMTiles: **tippecanoe**, CLI `georoute pmtiles`
- [x] Form: **CLI+Library zuerst**, MCP Adapter später
- [ ] MCP: Tool-Descriptions EN oder DE?
- [ ] GISCO vs. geoBoundaries: Priorität für Phase 3

---

## 8. TODOs

### Phase 0 — Konzept

- [x] Ziel, APIs, Router-Logik, Tool-Schnitt, Tech, Backlog
- [x] Phase-1-Scope umgesetzt

### Phase 1 — MVP (erledigt)

- [x] Repo-Grundgerüst: `package.json`, TS, Vitest, CLI `georoute`, `.gitignore`, `.env.example`
- [x] README + CLI-Hilfe (`georoute --help`, `fetch --help`, `import --help`)
- [x] HTTP-Client: User-Agent, 1 req/s Nominatim, Retry, Timeout
- [x] Nominatim: search, reverse, lookup, `polygon_geojson`
- [x] Overpass + Hybrid (Area + Bbox-Fallback)
- [x] Natural Earth (110m/50m/10m, `npm run data:ne`)
- [x] **BKG VG250** WFS (Länder, Kreise, Gemeinden, AGS)
- [x] **`georoute import`** (GeoJSON, Shapefile-ZIP, URL-Cache, `--attribution`)
- [x] Router + `tagMap` + Tests; **`--source` schlägt `--intent`**
- [x] CLI: `fetch`, `geocode`, `reverse`, `lookup`, `features`, `overpass`, `explain`, `import`
- [x] `--for-map` / `--max-zoom` + topologie-erhaltende Vereinfachung
- [x] Disk-Cache (Nominatim, Overpass, Import)
- [x] Datei-Tools: inspect, bbox, centroid, simplify, clip, dissolve, join, attribution, snippet, pmtiles
- [x] `docs/langdock-instructions.md` + `docs/langdock-knowledge.md` für externe Agenten

### Phase 2 — Härten

- [ ] Bessere Fehler (429, Overpass-Timeout, leere Treffer, Area-Fallback)
- [ ] Overpass-QL-Builder statt String-Templates
- [ ] Mehr Tag-Mappings, `geo_explain` in Tool-Responses immer mit `reason`
- [ ] Größen-Metriken: Bytes, Punktzahl, Warnungen
- [ ] Optional zweite Overpass-URL als Failover

### Phase 3 — Erweiterungen (Backlog)

- [x] Natural Earth `admin_0_countries` (110m / 50m / 10m on-demand)
- [x] BKG VG250 WFS (DE-Verwaltung)
- [x] `georoute import` + Shapefile-Pipeline
- [x] Datei-Tools + PMTiles + MapLibre-Snippet
- [ ] **MCP-Adapter** (dünne Schicht über Library)
- [ ] GISCO (EU NUTS / Eurostat-kompatible Grenzen)
- [ ] Optional: lokale Overpass-Instanz (Geofabrik DE)
- [ ] geoBoundaries ADM1+ global
- [ ] OpenRouteService (Isochronen) — nur mit Key
- [ ] Open-Meteo Elevation
- [ ] Turf Buffer
- [ ] Resources + Prompts (MCP)
- [ ] Streamable HTTP (MCP)

---

## 9. Nächster konkreter Schritt

Phase 1 ist abgeschlossen. Sinnvolle nächste Schritte (Priorität offen):

1. **MCP-Adapter** — dieselben Funktionen wie CLI, Metadata-Feld `geo` beibehalten
2. **GISCO** — NUTS / EU-Statistik-Grenzen (wenn Eurostat-Joins gebraucht werden)
3. **Phase 2** — robusteres Overpass-Error-Handling, mehr Tag-Mappings
4. ~~**Projektname** festlegen~~ → **`georoute`**

Referenz für Agenten: `docs/langdock-instructions.md` + `docs/langdock-knowledge.md` · Nutzer-Doku: `README.md`
