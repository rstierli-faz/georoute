# Langdock — Wissensdatenbank

In Langdock als **Wissen** / Knowledge hochladen.  
Verhalten und Ausgabeformat stehen in `docs/langdock-instructions.md`.

Befehle hier als `georoute …` (npm/global). Im Clone überall `georoute` durch `npm run georoute --` ersetzen. Das `--` nach `npm run georoute` ist Pflicht.

---

## Aufruf-Präfix

| Setup | Präfix | Beispiel |
|---|---|---|
| **npm-Paket** (`npm i georoute` im Viz-Projekt) oder **global** (`npm i -g georoute`) | `georoute` | `georoute fetch "Schweiz" -o public/ch.geojson` |
| **Clone** (Georoute-Repo, Entwicklung) | `npm run georoute --` | `npm run georoute -- fetch "Schweiz" -o public/ch.geojson` |

Im Clone kein `npx georoute` (löst dort oft falsch auf). Optional einmalig außerhalb des Clone: `npx georoute …`.

npm/global: Arbeitsverzeichnis = Viz-Projekt. Clone: Repo-Root; `-o` ggf. aufs Viz-Projekt, z. B. `../mein-viz/public/…`.

---

## Setup

**Node ≥ 22.** Natural Earth / BKG brauchen keinen User-Agent. Nominatim / Overpass / HTTP-`import` brauchen `GEO_USER_AGENT` (erreichbare Mail). `pmtiles` braucht tippecanoe (`brew install tippecanoe`).

**npm / global**

```bash
npm install georoute          # im Viz-Projekt
# oder: npm install -g georoute
mkdir -p ~/.config/georoute   # empfohlen bei global
# GEO_USER_AGENT=georoute/0.1 (name@example.com) in ~/.config/georoute/.env
# oder .env im Viz-Projekt
```

**Clone**

```bash
cp .env.example .env
# GEO_USER_AGENT=georoute/0.1 (name@example.com)
npm install
npm run data:ne   # optional — Natural Earth vorab nach data/
```

---

## Entscheidungsbaum

```
Anfrage
│
├─ Wahlkreise (BTW, Landtag, …) oder User nennt URL zu .geojson / .zip / .shp
│  └─ import (NICHT fetch)
│
├─ Bereits lokale GeoJSON-Datei weiterverarbeiten (clip, join, simplify, …)
│  └─ inspect / bbox / simplify / clip / join / …
│
├─ Unklar, welche Quelle der Router wählt
│  └─ explain "<query>"
│
└─ Alles andere (Orte, Grenzen, Features, Koordinaten, OSM-ID)
   └─ fetch (oder Spezialbefehl: lookup, reverse, features)
```

---

## Router: Was wählt `fetch` automatisch?

| User-Query (Beispiele) | Quelle | Befehl |
|---|---|---|
| `Deutschland`, `DE`, `alle Länder` | Natural Earth | `fetch` |
| `Hessen`, `Bayern`, `alle Kreise in …`, `alle Gemeinden in …` | BKG VG250 | `fetch` |
| AGS-Code, z. B. `07315000` | BKG VG250 | `fetch` |
| `Mainz` + amtliche Gemeinde-Grenze | BKG VG250 | `fetch "Mainz" --intent boundary` |
| Stadtteil/OSM-Grenze (z. B. `Gonsenheim, Mainz`) | Nominatim | `fetch "Gonsenheim, Mainz" --source nominatim --max-zoom 12` (BKG hat kein separates „Gonsenheim“) |
| `Frankfurt`, `Römerberg` (Ort/Adresse) | Nominatim | `fetch` |
| `Museen in Mainz`, `Tankstellen in Köln` | Nominatim + Overpass | `fetch` |
| `50.11,8.68` (lat,lon) | Nominatim reverse | `fetch` oder `reverse` |
| `R123924`, `R62422` (OSM-ID) | Nominatim lookup | `lookup` |
| `Rhein`, Flüsse, OSM-Geometrie | Nominatim | **`--source nominatim`** erzwingen |
| Wahlkreise, Bundestagswahlkreise | — | **`import`**, kein `fetch` |

Ohne `--source nominatim` interpretiert der Router `Hessen` als BKG-Grenze, `Deutschland` als Natural Earth — nicht als OSM-Polygon. **`--source` schlägt `--intent`** — z. B. `--source nominatim --intent boundary` → OSM, nicht BKG.

---

## Geometrie-Optionen (MapLibre)

| Ziel | Option |
|---|---|
| Standard-Karte (MapLibre maxZoom 10) | `--for-map` |
| Europa / Übersicht | `--max-zoom 6` |
| Bundesland / Region | `--max-zoom 8` |
| Kreis / Gemeinde | `--max-zoom 10` oder `--for-map` |
| Nah-Zoom | `--max-zoom 12` |
| Volle amtliche Qualität, Archiv | *(keine Option)* |

Für Viz-Projekte standardmäßig `--for-map`, außer der User will volle Geometrie.

---

## Befehlsreferenz

### Daten holen

```bash
georoute explain "<query>"
georoute fetch "<query>" -o <out>.geojson [--for-map | --max-zoom N]
georoute fetch "<query>" --source nominatim --max-zoom 6 -o <out>.geojson
georoute fetch "<query>" --source bkg -o <out>.geojson
georoute fetch "<query>" --intent boundary -o <out>.geojson
georoute lookup <osmId> -o <out>.geojson
georoute reverse "<lat,lon>" -o <out>.geojson
georoute features "<feature> in <ort>" -o <out>.geojson
georoute import "<url-oder-pfad>" -o <out>.geojson --for-map --attribution "<text>"
```

### Dateien prüfen & bearbeiten

```bash
georoute inspect <file>.geojson
georoute bbox <file>.geojson
georoute centroid <file>.geojson -o <out>.geojson
georoute simplify <file>.geojson -o <out>.geojson --max-zoom N
georoute clip <file>.geojson --bbox west,south,east,north -o <out>.geojson
georoute clip <file>.geojson --mask <mask>.geojson -o <out>.geojson
georoute dissolve <file>.geojson --by <property> -o <out>.geojson
georoute join <geo>.geojson <data>.csv --geo-key <prop> --csv-key <col> -o <out>.geojson
```

### Karte / Impressum

```bash
georoute pmtiles <file>.geojson -o <file>.pmtiles --layer <name>
georoute snippet <file>.geojson --id <sourceId>
georoute attribution <file>.geojson
```

---

## Bekannte Import-Quellen

### BTW 2025 — alle Bundestagswahlkreise (299)

```bash
georoute import \
  "https://www.bundeswahlleiterin.de/dam/jcr/556bec9c-be80-4818-a368-fe6596f15f08/btw25_geometrie_wahlkreise_shp_geo.zip" \
  --for-map -o public/btw-wk.geojson \
  --attribution "© Die Bundeswahlleiterin, Statistisches Bundesamt, Wiesbaden — Wahlkreiskarte BTW 2025; Geoinformationen © Geobasis-DE / BKG, dl-de/by-2-0"
```

Properties: `WKR_NR`, `WKR_NAME`, `LAND_NR`, `LAND_NAME`.  
Filter nach Bundesland/einzelnem WK: volle Datei importieren, in der App filtern oder `clip`/`join`.

### Landtagswahlkreise / GovData

URL vom User oder aus Recherche — immer `import` mit `--attribution`:

```bash
georoute import "https://…/landtagswahlkreise.geojson" \
  --for-map -o public/ltw.geojson \
  --attribution "© Landeswahlleiter, dl-de/by-2-0"
```

Formate: `.geojson`, `.json`, `.zip` (Shapefile), `.shp` (+ `.dbf`).

---

## OSM-Features: bekannte Query-Wörter

Pattern: `"<Feature> in <Ort>"` — z. B. `Museen in Mainz`, `Tankstellen in Berlin`.

Bekannte Feature-Wörter (DE/EN): Museen, Restaurants, Cafés, Hotels, Schulen, Krankenhäuser, Apotheken, Supermärkte, Kirchen, Parks, Kinos, Bibliotheken, Universitäten, Tankstellen, Bahnhöfe, Flughäfen, Flüsse (Overpass-Tags — für **einzelne Fluss-Geometrie** stattdessen `--source nominatim` + `Rhein` oder `lookup R123924`).

Unbekannte Features: `--tags key=value` ergänzen, z. B. `--tags amenity=charging_station`.

---

## Häufige Anfragen → Befehle

Subcommands ohne Präfix — davor `georoute` (npm/global) oder `npm run georoute --` (Clone).

| User-Anfrage | Befehl(e) |
|---|---|
| Deutschland-Grenze für Karte | `fetch "Deutschland" --for-map -o public/de.geojson` |
| Alle Kreise in RP | `fetch "alle Kreise in Rheinland-Pfalz" --for-map -o public/rlp-kreise.geojson` |
| Hessen nur Grenze, grob (Europa) | `fetch "Hessen" --max-zoom 6 -o public/hessen.geojson` |
| Rhein als Linie, Übersichtskarte | `fetch "Rhein" --source nominatim --max-zoom 6 -o public/rhein6.geojson` |
| Rhein stabil über OSM-Relation | `lookup R123924 --max-zoom 6 -o public/rhein6.geojson` |
| Museen in Mainz | `fetch "Museen in Mainz" -o public/museums-mainz.geojson` |
| BTW-Wahlkreise | siehe Import-URL oben |
| Wahlergebnisse auf Karte | erst `import`/`fetch`, dann `join … --geo-key WKR_NR --csv-key wkr_nr` |
| Property-Namen für Join | `inspect public/btw-wk.geojson` |
| Bbox für fitBounds | `bbox public/de.geojson` |
| Rhein nur DE-Abschnitt | fetch + `clip --bbox 5.8,47.2,15.1,55.1` |
| MapLibre-Snippet | `snippet public/de.geojson --id countries` |

---

## Optionen (fetch / import)

| Option | Werte | Wann |
|---|---|---|
| `-o`, `--out` | Pfad | GeoJSON schreiben (**fast immer setzen**) |
| `--for-map` | Flag | Karten-Standard (≈ max-zoom 10) |
| `--max-zoom` | 6, 8, 10, 12 | Explizite Karten-Auflösung |
| `--source` | `nominatim`, `bkg`, `naturalearth`, `overpass`, `hybrid`, `auto` | Quelle erzwingen — **gewinnt immer gegen `--intent`** |
| `--intent` | `place`, `boundary`, `features`, `reverse`, `lookup` | Router-Intent (nur bei `--source auto`; `boundary` → BKG) |
| `--layer` | `sta`, `lan`, `rbz`, `krs`, `vwg`, `gem` | BKG-Ebene |
| `--geometry` | `full`, `bbox`, `centroid`, `none` | Geometrie-Typ |
| `--scale` | `110m`, `50m`, `10m` | Nur Natural Earth |
| `--attribution` | Text | **Pflicht bei `import`** (empfohlen) |
| `--no-cache` | Flag | Remote-Import ohne Cache |

---

## Fallstricke

| Nicht tun | Stattdessen |
|---|---|
| `curl` Nominatim / Overpass | `georoute fetch …` |
| `fetch "alle Bundestagswahlkreise"` | `import` mit BTW-URL |
| `fetch "Rhein"` ohne `--source nominatim` | `--source nominatim` oder `lookup R123924` |
| `fetch "Rheinverlauf"` | `"Rhein"` oder `lookup R123924` |
| Geometrie ohne `-o` erwarten | stdout = nur Kurzinfo-JSON |
| `--bbox` bei clip verwechseln | Format: `west,south,east,north` |
| Join ohne Keys raten | erst `inspect`, dann `--geo-key` / `--csv-key` |

---

## stdout vs. Datei

Jeder Befehl schreibt auf **stdout** ein JSON-Summary:

```json
{
  "path": "/abs/pfad/public/de.geojson",
  "featureCount": 1,
  "source": "naturalearth",
  "attribution": "…",
  "warnings": []
}
```

Die **GeoJSON-Geometrie** steht nur in der Datei hinter `-o`.

---

## Attribution (Impressum)

| Quelle | Kurztext |
|---|---|
| Natural Earth | Public Domain |
| BKG VG250 | © GeoBasis-DE / BKG, dl-de/by-2-0 |
| OSM | © OpenStreetMap contributors, ODbL 1.0 |
| Bundeswahlleiterin | siehe BTW-Attribution oben |
| Import allgemein | `--attribution` vom User/Quelle setzen |

```bash
georoute attribution public/de.geojson
```

Menschen-Doku: `README.md` im Repo-Root.
