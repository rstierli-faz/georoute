# Geo MCP — Planung

Stand: 2026-08-18  
Repo: `geo_mcp_source`  
Status: **CLI lauffähig** — Fetch (Nominatim/Overpass/Natural Earth) plus Datei-Tools (inspect, clip, join, PMTiles). MCP später.

Ziel dieses Dokuments: alle Infos, Entscheidungen und TODOs für einen MCP-Server, der Karten- und Geodaten als **GeoJSON** liefert. **Nominatim** und **Overpass** für Orte/OSM-Objekte; **Natural Earth** für Ländergrenzen. Der Server entscheidet intern, welche Quelle für die jeweilige Anfrage besser ist. Weitere APIs und Geo-Tools folgen in späteren Phasen.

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
| Agent in Cursor | `npx geo fetch …` geht sehr gut | Tools in der Sidebar, etwas bequemer |
| Debug | Terminal, Tests, gleiche Commands | stdio, schwerer zu reproduzieren |
| Große Geometrien | Datei + kurze Stats auf stdout | Gefahr, GeoJSON in den Chat zu kippen |
| Nutzen außerhalb Cursor | Script, CI, anderes Repo | nur Hosts mit MCP |
| Aufwand Protokoll | keiner | SDK, Schemas, Transport, Cursor-Config |

Was sich lohnt, **nicht** von Hand vom LLM per `curl` machen zu lassen: Nominatim-Policy (User-Agent, 1 req/s), Overpass-QL, Router, Cache. Das ist der Kern — egal ob CLI oder MCP.

**Vorgehen:** ein Repo, `src/` = Library, `bin/geo` = CLI (Phase 1). MCP-Server als **dünne Schicht** dieselben Funktionen, wenn die CLI im Alltag nervt oder du die Tools fest in Cursor hängen willst. Nicht umgekehrt „erst MCP, CLI irgendwann“.

MCP lokal laufen lassen ist billig. Einen ganzen MCP **zu stemmen**, bevor der Kern steht, nicht.

### 1.5 Alltag (so soll es sich anfühlen)

Einmal: Repo klonen, `.env.example` → `.env` mit `GEO_USER_AGENT`, `npm install`, Binary global oder per `npx` / `pnpm exec`. `.env` liegt im Geo-Repo; CLI liest sie von dort (oder `GEO_*` in der Shell).

**Im Viz-Projekt** (z. B. Wildfires, LTW), Terminal oder Cursor-Agent:

```bash
# Länderfläche → Datei im aktuellen Projekt
geo fetch "Deutschland" --out public/de.geojson

# OSM-Features in einem Ort
geo fetch "Museen in Mainz" --out src/lib/data/museums.geojson

# danach Tiles für MapLibre
geo pmtiles src/lib/data/museums.geojson --out public/museums.pmtiles --layer museums
```

Stdout bleibt kurz: Pfad, Feature-Anzahl, Quelle, Attribution. Die Geometrie steht in der Datei, nicht im Chat.

Cursor: „Hol die Grenze von Hessen als GeoJSON nach `src/lib/data/hessen.geojson`.“ Der Agent ruft `geo fetch …` auf — nicht roh `curl` auf Nominatim.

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

| Anfrage-Typ | Beispiel | API | Warum |
|---|---|---|---|
| Named Place / Adresse | „Römerberg Frankfurt“, „10115 Berlin“ | **Nominatim** | Geocoding, Ranking, Display-Name |
| Ländergrenze / Länderflächen | „Deutschland“, „alle Länder“, Weltkarte | **Natural Earth** | Kartografisch generalisiert, klein, Public Domain — nicht OSM |
| Eine benannte Fläche unterhalb Staat | „Hessen“, „Stadt Köln“, „Alpen“ | **Nominatim** + `polygon_geojson` | Admin-/Place-Polygone; DE-amtlich später BKG |
| Reverse | 50.11, 8.68 → Adresse | **Nominatim** `/reverse` | Dafür gebaut |
| OSM-ID, nur Geometrie/Adresse | `R62422` (Hessen) | **Nominatim** `/lookup` | Einfach, oft inkl. Polygon |
| OSM-ID, volle Member/Tags | Relation mit vielen Ways | **Overpass** `out geom` | Lookup liefert nicht immer die volle OSM-Struktur |
| Alle Features eines Typs | „alle Museen in Mainz“ | **Hybrid** | Nominatim findet Area, Overpass holt `tourism=museum` |
| Tag + Bbox | Restaurants in `[south,west,north,east]` | **Overpass** | Nominatim verbietet POI-Scraping / ist dafür ungeeignet |
| Liniennetze, Landuse, Gewässer | Flüsse, Wälder, Bahnlinien | **Overpass** | Mengen + Tags, nicht einzelne Place-Hits |
| Unscharfer Name ohne Tags | „Eiffelturm“ | **Nominatim** | Suche nach Bedeutung, nicht nach `tourism=attraction` |
| Sehr große OSM-Geometrie | Stadtgrenze mit allen Buchten | **Nominatim** + **simplify** | Threshold/Datei; Länder trotzdem Natural Earth |

**Hybrid (Standard für „X in Y“):**

```
1. Nominatim: Y auflösen → osm_type/osm_id + bbox
2. Overpass: Area aus Relation/Way, dann nwr["tag"=…](area); out geom;
3. osmtogeojson → FeatureCollection
```

Fallback, wenn Area-Query scheitert: Bbox aus Nominatim + Overpass-Bbox-Query (unpräziser, aber robust).

**Explizite Overrides:** Tools bekommen `source: "auto" | "nominatim" | "overpass" | "hybrid" | "naturalearth"`. Default: `auto`.

### 2.4 Natural Earth — Ländergrenzen (entschieden)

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
| Lizenz | Public Domain — Credit „Natural Earth“ in `mcp.attribution` |
| Nicht dafür | Bundesländer, NUTS, Gemeinden → weiter OSM, später BKG/GISCO |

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

CLI: `geo pmtiles in.geojson -o out.pmtiles --layer <name>` (tippecanoe, Default-Zoom 0–10, `--maxzoom g` für `-zg`).

Typischer Ablauf:

```
geo fetch "…" -o data.geojson
geo pmtiles data.geojson -o data.pmtiles --layer museums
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

---

## 3. MCP-Oberfläche (Phase 1)

Wenige, klare Tools. Lieber intern intelligent als 20 Fast-identische Tools.

### 3.1 Geplante Tools

| Tool | Zweck |
|---|---|
| `geo_fetch` | **Haupttool.** Intent + Query. Router wählt API. Liefert GeoJSON. |
| `geo_geocode` | Nur Nominatim Search (Text → Punkte/Flächen). |
| `geo_reverse` | Nur Nominatim Reverse. |
| `geo_lookup` | OSM-IDs → GeoJSON (Nominatim Lookup, optional Overpass-Fallback). |
| `geo_features` | „Typ/Tags in Gebiet“. Immer Hybrid/Overpass. |
| `geo_overpass` | Power-User: rohe Overpass-QL, Output trotzdem nach GeoJSON konvertieren. |
| `geo_explain` | Trockenlauf: welche API, welche Query, warum — ohne Request. |
| `geo_to_pmtiles` | GeoJSON-Datei → `.pmtiles`. CLI: `geo pmtiles` (tippecanoe). MCP später. |

### 3.2 `geo_fetch` — grobes Input-Schema

```text
query: string                  # "Hessen" | "Museen in Mainz" | "50.1,8.6"
intent: auto | place | boundary | features | reverse
geometry: none | bbox | centroid | full
simplify: number | "auto"      # polygon_threshold bzw. Turf-Simplify
limit: number                  # max. Features
lang: string                   # z.B. "de"
bbox: [west, south, east, north]  # optionaler Suchraum
tags: { key: value }           # optional, für features
osm_id: string                 # "R62422" optional
source: auto | nominatim | overpass | hybrid | naturalearth
scale: auto | 110m | 50m | 10m   # nur Natural Earth / Länder
output: inline | file          # file → GeoJSON auf Disk, Tool gibt Pfad + Stats
pmtiles: boolean               # optional, nach File-Output tippecanoe anwerfen
```

`intent=auto` Heuristik (erste Version, regelbasiert, kein LLM im Server):

- Query sieht aus wie Koordinaten → `reverse`
- Query enthält „in“ / „bei“ + Feature-Wort (Museum, Fluss, Restaurant, …) → `features`
- Query ist OSM-ID (`^[NWR]\d+$`) → `lookup`
- Query ist ein Staat / „Ländergrenzen“ / ISO-2/3 → **Natural Earth**
- sonst → `place` (Nominatim, bei Bedarf mit Polygon)

Feature-Wörter: Mapping-Tabelle OSM-Tags (`museum` → `tourism=museum`, `fluss` → `waterway=river`, …). Unbekanntes Wort → Nominatim zuerst, dann Overpass-Name-Suche.

### 3.3 Kanonische Ausgabe

Jedes Tool liefert:

```json
{
  "type": "FeatureCollection",
  "features": [ ],
  "mcp": {
    "source": "nominatim" | "overpass" | "hybrid",
    "reason": "kurze Begründung",
    "queries": ["…"],
    "attribution": "Data © OpenStreetMap contributors, ODbL 1.0",
    "featureCount": 12,
    "simplified": true,
    "bbox": [west, south, east, north],
    "warnings": []
  }
}
```

Zusätzlich bei `output=file`: `mcp.path`, `mcp.bytes`.

**Kontext-Schutz (wichtig):**

- Default `geometry=bbox` oder stark vereinfachtes Polygon, nicht Roh-Grenze von DE
- Hartes Limit: z. B. max. N Features, max. M Koordinaten, sonst automatische Vereinfachung oder File-Output
- Warnung im `mcp.warnings`, wenn gekürzt wurde

---

## 4. Architektur

```
Cursor-Agent  oder  du im Terminal
        │  CLI: geo fetch "Museen in Mainz" -o ./data.geojson
        │  optional später: MCP stdio → dieselben Funktionen
        ▼
┌─────────────────────────────────────┐
│  Library  (Router, Clients, Files)  │
└───────┬───────────────┬─────────────┘
        ▼               ▼
   Nominatim         Overpass
   Natural Earth     tippecanoe (PMTiles)
```

### 4.1 Tech-Vorschlag (Phase 1)

| Thema | Vorschlag | Begründung |
|---|---|---|
| Sprache | **TypeScript** + Node 22 | CLI, Tests, optional MCP; passt zum übrigen Stack |
| Einstieg | **CLI** (`geo fetch`, `geo pmtiles`) | Phase 1; Agent ruft Commands auf |
| MCP | optional, `@modelcontextprotocol/server` v2 | dünner Adapter, nicht der Kern |
| Validation | Zod | CLI-Args und später Tool-Schemas |
| OSM→GeoJSON | `osmtogeojson` | gleicher Weg wie Overpass Turbo |
| Geo-Ops | `@turf/turf` (simplify, bbox, centroid, buffer später) | Standard |
| HTTP | `fetch` + eigenes Rate-Limit | wenig Deps |
| Config | Env: `GEO_USER_AGENT`, Base-URLs, Cache-Dir | Policy-konform |
| Tests | Vitest + gemockte Fixtures | Queries ohne Public-API-Hammer |

Python wäre möglich (`mcp` Python-SDK, `osm2geojson`), aber TS ist hier konsistenter.

### 4.2 Projektstruktur (geplant)

```
geo_mcp_source/
  PLAN.md                 ← dieses Dokument
  README.md               ← später, Setup + Cursor-Config
  package.json
  src/
    cli.ts                ← geo fetch / geo pmtiles
    index.ts              ← Library-Export; optional mcp.ts Adapter
    server.ts             ← McpServer + Tool-Register
    router/
      decide.ts           ← API-Wahl
      intents.ts
      tagMap.ts           ← de/en Feature-Wörter → OSM-Tags
    clients/
      nominatim.ts
      overpass.ts
      http.ts             ← User-Agent, retry, rate limit
    geo/
      normalize.ts
      simplify.ts
      osmtogeojson.ts
    cache/
      store.ts
    tools/
      geoFetch.ts
      geoGeocode.ts
      …
  test/
    fixtures/
    router.test.ts
  dist/
```

### 4.3 Cursor-Anbindung (später)

```json
{
  "mcpServers": {
    "geo": {
      "command": "node",
      "args": ["/Users/rstierli/git_local/geo_mcp_source/dist/index.js"],
      "env": {
        "GEO_USER_AGENT": "geo-mcp/0.1 (rainer@…)",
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

**Router (aktuell + später):**  
„Ländergrenze / alle Länder“ → **Natural Earth** (entschieden, siehe 2.4).  
„Fläche von Hessen / NUTS / Gemeinde mit AGS“ → später **BKG oder GISCO**, bis dahin Nominatim.  
„Bundesstaat irgendwo auf der Welt“ → später **geoBoundaries**.  
„Museum in Mainz / Fluss / Gebäude“ → **Nominatim + Overpass**.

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
| **CSV/Zahlen joinen** | `geo join geo.json zahlen.csv --geo-key ISO_A3 --csv-key iso -o …` |
| **Inspect** | `geo inspect datei.geojson` |
| **Simplify auf Ziel-Zoom** | `geo simplify in.geojson -o out.geojson --max-zoom 6` |
| **Label-Punkte / Centroid** | `geo centroid in.geojson -o labels.geojson` |
| **Dissolve** | `geo dissolve in.geojson --by AGS -o out.geojson` |
| **Clip / Mask** | `geo clip in.geojson --bbox w,s,e,n -o …` bzw. `--mask mask.geojson` |
| **MapLibre-Snippet** | `geo snippet in.geojson --id countries` (`--kind pmtiles`) |
| **`fitBounds` / bbox** | `geo bbox datei.geojson` |
| **Attribution-Block** | `geo attribution datei.geojson` oder `--osm` / `--naturalearth` / `--bkg` |
| **PMTiles** | `geo pmtiles in.geojson -o out.pmtiles --layer name` |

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

### 5.8 MCP-Extras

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

## 7. Offene Fragen (vor dem Coden klären)

- [x] User-Agent / Kontakt: **Env** `GEO_USER_AGENT` (+ optional `GEO_CONTACT_EMAIL`); Vorlage `.env.example`, keine Fake-Defaults
- [ ] Public APIs vs. eigene Overpass-Instanz: erst messen; DE-PBF nicht ohne Engine
- [x] OSM-DE komplett lokal als PBF: **nein** (siehe 2.5); DE-Admin später BKG
- [ ] Default-Geometrie: `bbox`, vereinfachtes Polygon, oder voll?
- [ ] Sollen Tools standardmäßig ins Filesystem schreiben (Workspace) oder inline?
- [ ] Sprache der Tool-Descriptions: EN (MCP-üblich fürs Modell) + DE in README?
- [ ] Package-Name / MCP-Server-Name: `geo-mcp`?
- [x] Ländergrenzen: **Natural Earth** (admin_0_countries, Default 50m)
- [x] PMTiles-Export aus GeoJSON (tippecanoe), CLI `geo pmtiles`
- [x] Form: **CLI+Library zuerst**, MCP nur als Adapter (siehe 1.4)

Empfehlung, falls nichts Gegenteiliges kommt:

- User-Agent als Env, ohne Default-Fake
- Public APIs + konfigurierbare URLs
- Default `geometry=full` nur unter Größenlimit, sonst auto-simplify
- Inline bis Limit, darüber automatisch `file`
- Tool-Descriptions auf Englisch, Doku auf Deutsch
- Name: `geo-mcp`
- Phase 1: CLI + Library (Nominatim, Overpass, Router), Natural Earth, Datei-Output; MCP später als Adapter

---

## 8. TODOs

### Phase 0 — Konzept (dieses Dokument)

- [x] Ziel, APIs, Router-Logik, Tool-Schnitt, Tech, Backlog aufschreiben
- [ ] Offene Fragen in Abschnitt 7 beantworten
- [ ] Phase-1-Scope bestätigen

### Phase 1 — MVP

- [x] Repo-Grundgerüst: `package.json`, TS, Vitest, CLI-Entry `geo`, `.gitignore`, `.env.example`
- [x] README: Setup, Attribution, Limits (kein MCP)
- [x] HTTP-Client: User-Agent, 1 req/s Nominatim, Retry, Timeout
- [x] Nominatim-Client: search, reverse, lookup, `polygon_geojson`, `format=geojson`
- [x] Overpass-Client: POST QL, Timeout-Header, optional Endpoint-Failover
- [x] `osmtogeojson` + Normalizer → einheitliche FeatureCollection
- [x] Router + `tagMap` (DE/EN → OSM-Tags) + Heuristik-Tests
- [x] CLI: `fetch`, `geocode`, `reverse`, `lookup`, `features`, `overpass`, `explain`
- [x] Simplify / Feature-Limit / File-Output
- [x] Disk-Cache (TTL) für Nominatim- und Overpass-Responses
- [x] Tests ohne Live-API; Natural-Earth-Fetch smoke-getestet
- [x] Live-OSM (Hessen / Museen Mainz / Reverse) — `.env` gesetzt

### Phase 2 — Härten

- [ ] Bessere Fehler (429, Overpass-Timeout, leere Treffer, Area-Fallback)
- [ ] Overpass-QL-Builder statt String-Templates
- [ ] Mehr Tag-Mappings, `geo_explain` in Tool-Responses immer mit `reason`
- [ ] Größen-Metriken: Bytes, Punktzahl, Warnungen
- [ ] Optional zweite Overpass-URL als Failover

### Phase 3 — Erweiterungen (Backlog)

- [x] Natural Earth `admin_0_countries` bundlen (110m / 50m), Lookup ISO/Name, `scale=auto`; 10m on-demand
- [ ] GISCO (EU NUTS / amtliche EU-Länder, wenn Natural Earth nicht reicht)
- [ ] Optional: lokale Overpass-Instanz (Geofabrik DE), nur URL umbiegen
- [ ] BKG VG250 WFS (DE-Verwaltung unterhalb Staat)
- [ ] geoBoundaries ADM1+ global
- [ ] OpenRouteService (HeiGIT) für Isochronen — nur mit Key
- [ ] Open-Meteo Elevation
- [x] Datei-Tools: inspect, bbox, centroid, simplify, clip, dissolve, join, attribution, snippet
- [x] `geo pmtiles`: tippecanoe wrappen (layer, zoom, Output-Pfad), GeoJSON bleibt Pflicht-Zwischenformat
- [x] GeoJSON in Zielpfad schreiben (`-o` / `--out`)
- [ ] Turf Buffer (Intersect/Clip/Area/Dissolve sind da)
- [ ] Resources + Prompts
- [ ] Streamable HTTP

---

## 9. Nächster konkreter Schritt

Fetch und Datei-Tools sind nutzbar (`inspect` / `pmtiles` / `join` / `snippet`). Nächster Schritt: **BKG VG250** (DE-Länder/Kreise/Gemeinden, WFS, CRS), nicht noch eine Live-API.
