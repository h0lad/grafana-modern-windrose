# Wind Rose

Wind rose panel for Grafana 10.4 and later.

## Screenshots

| Dark | Light |
| ---- | ----- |
| ![Wind rose dark theme](docs/windrose-dark.png) | ![Wind rose light theme](docs/windrose-light.png) |

## Settings

| Setting | Options |
| ------- | ------- |
| Fields | Auto-detect, or pick speed and direction fields |
| Units | m/s, km/h, kn, mph, Beaufort |
| Direction | From or to, compass labels in English or German |
| Classes | Beaufort to Bft 12, your own breaks, equal width |
| Colors | Blue, field color scheme, custom ramp, speed or Beaufort limits with steps or an Oklab gradient |
| Weighting | Samples or elapsed time, optional gap limit |
| Calm | Threshold (0.5 m/s), shown in center or excluded |
| Layout | Sectors, radial max, ring label angle, legend position |
| Statistics | Off by default |

Statistics and notes live under **Legend and colors**. Hidden legend puts notes
below the rose. Panel errors always show.

## Data format

One speed field and one direction field.

```csv
time,speed,direction
2026-12-18T12:00:00Z,4.2,225
2026-12-18T12:01:00Z,5.1,230
```

Directions are degrees clockwise from true north. Set units and direction
convention in the panel.

## Time range

The time picker filters rose, percentages, and statistics together. Use
**Fields > Observation time field** for tables with several clocks.
Auto-detection prefers `valid_time`, then Grafana time fields, then `time` or
`timestamp`. Epoch milliseconds or ISO strings. Out of range rows are dropped,
including forecasts. No timestamps means only query rows count. Use a range
query and no panel time override.

## Reading the rose

**Area** (default) scales each segment by its share, even with a calm center.
**Radius** gives even rings. Match **Radial axis maximum** to compare panels. A
triangle marks sectors over the limit, the tooltip keeps the real percentage.

**Coverage** estimates usable data in the window. Each observation covers at
most one median interval, cut at the next timestamp, window end, or gap limit.
Overlapping stations count once. Calm samples need no direction. A steady
cadence is assumed, so downsampling fools it. Under three timestamps means
unknown cadence. Amber means unknown or below 80%. Hover the header for age and
exclusions.

**Circular mean direction** draws a dashed mean line and shows resultant length
R. R near 1 means agreeing bearings, near 0 canceling. South plus southwest
gives 202.5 degrees, both sectors kept. Opposing winds have no line. Ignores
speed, follows the weighting.

## Gust rose

Set **Fields > Gust field** and **Gust direction field**, then enable **Gust
rose**. One row per report, peak and bearing in the same frame. Repeated
timestamps are kept. Counts positive speeds with valid bearings, sectors are
shares of included reports. No time weighting, no join, no ordinary direction.
Header shows directed and valid speed reports. Hover for exclusions. Invalid
speeds are flagged in the header. Beaufort defaults to equal speed classes, so
fit the widths yourself. Deduplicate upstream. An interval maximum describes
only its interval, so keep intervals and stations comparable.

## Gust distribution

**Fields > Gust field** adds a strip, empty hides it. Same units, or Auto with
per field Grafana units. The strip spans min to max. Box is the middle 50%, tick
is the median, diamond is the max. Hover for counts and values. Starts at zero,
scaled to the observed max. Read absolute values from the labels.

Each valid report counts once, zero included. Quantiles use linear
interpolation. Missing, negative, and over 150 m/s values are dropped. Uses m/s
in Beaufort mode. Gusts never set a bearing or sector counts. Keep intervals
comparable, e.g. Open-Meteo hourly gusts are the preceding hour maximum.

## Install

Node 24.5 or later.

```sh
npm ci && npm run build
```

Copy `dist/` to `<Grafana plugin directory>/grafana-windrose/`. Set
`GF_PLUGINS_ALLOW_LOADING_UNSIGNED_PLUGINS=grafana-windrose`, restart Grafana,
and select **Wind Rose**.

Renaming from `homelab-windrose-panel` means changing the ID in the unsigned
plugin list, the plugin directory, and the panel `type` or `vizConfig.group`.
Keep your options and other plugin entries.

## License

AGPL-3.0-only, see [LICENSE](LICENSE). Grafana scaffolding is Apache-2.0, see
[LICENSES/Apache-2.0.txt](LICENSES/Apache-2.0.txt).

## LLM usage

Mostly hand written. LLMs polished code style, built an edge case fuzzer that
found a few bugs, and set up testing across older Grafana versions.
