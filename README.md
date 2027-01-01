# Wind Rose

Wind rose panel for Grafana 10.4 and later.

## Screenshots

| Dark | Light |
| ---- | ----- |
| ![Wind rose dark theme](docs/windrose-dark.png) | ![Wind rose light theme](docs/windrose-light.png) |

## Settings

| Setting | Options |
| ------- | ------- |
| Fields | Auto-detect speed and direction or pick them yourself |
| Units | m/s km/h kn mph or Beaufort |
| Direction | From or to. Compass labels in English or German |
| Classes | Beaufort up to Bft 12 your own breaks or equal width classes |
| Colors | Blue the field color scheme a custom ramp or speed and Beaufort limits with steps or an Oklab gradient |
| Weighting | Count samples or weight by elapsed time with an optional gap limit |
| Calm | Threshold (0.5 m/s by default) shown in the center or excluded |
| Layout | Sector count radial maximum ring label angle and legend position |
| Statistics | Off by default |

Under **Legend and colors** turn on **Show statistics** for wind statistics or
**Show notes and warnings** for diagnostics. If the legend is hidden notes show
below the rose. Panel errors always show.

## Data format

The panel needs one speed field and one direction field.

```csv
time,speed,direction
2026-12-18T12:00:00Z,4.2,225
2026-12-18T12:01:00Z,5.1,230
```

Directions are degrees clockwise from true north. Set units and the direction
convention in the panel settings.

## Time range

The Grafana time picker filters the rose percentages and statistics together.
Use **Fields > Observation time field** when a table has several clocks.
Auto-detection prefers `valid_time` then Grafana time fields then `time` or
`timestamp`. Timestamps are epoch milliseconds or ISO strings. Rows outside the
range are dropped including future forecasts. Without timestamps the panel
only sees the rows the query returned. Use a range aware query and remove panel
time overrides so the dashboard picker works.

## Reading the rose

The default **Area** scale makes each segment area proportional to its share
even with a calm center. **Radius** gives evenly spaced rings and is easier to
read. Set the same **Radial axis maximum** on panels you want to compare. A
triangle marks a sector over that limit and the tooltip keeps the real
percentage.

**Coverage** estimates how much of the window has usable data. One observation
covers at most one median sample interval and stops at the next timestamp the
window end or a shorter gap limit. Overlapping stations count once. Calm
readings need no direction. The estimate assumes a steady cadence so heavy
downsampling can fool it. Fewer than three timestamps in a series means the
cadence is unknown. Amber marks unknown coverage or coverage under 80%. Hover
the header for sample age and exclusions.

Enable **Circular mean direction** to draw a dashed line for the mean of non
calm samples and to show the resultant length R. R is near 1 when bearings
agree and near 0 when they cancel. Equal south and southwest winds give a mean
of 202.5 degrees without hiding either sector. Exactly opposing winds have no
mean line. The mean ignores wind speed and follows the sample or time
weighting.

## Gust rose

Pick **Fields > Gust field** and **Gust direction field** then enable **Gust
rose**. Give one row per report with the peak and its own bearing in degrees in
the same frame. Several rows may share a timestamp. The rose counts positive
speeds with valid bearings and shows each sector as a share of all included
reports. There is no time weighting no nearest time join and no use of ordinary
wind direction. The header shows directed reports and valid speed reports.
Hover to see excluded rows. Invalid or missing speeds are flagged in the
header. Beaufort defaults to equal speed classes for peaks so fit the class
widths to your input. Fix duplicate deliveries upstream. An interval maximum
only describes that interval so keep reporting intervals and stations
comparable.

## Gust distribution

Set **Fields > Gust field** for reports in the same frame as wind speed and
direction. Leave it empty to hide the strip. Use the same input units or pick
Auto and give each field the right Grafana unit. The strip spans the sample
minimum to maximum. The box holds the middle 50% the tick is the median and the
diamond is the maximum. Hover for counts and values. It starts at zero and
scales to the observed maximum. Compare absolute values from the labels.

Each valid gust report counts once including zero. Quantiles use linear
interpolation. Missing values negatives and speeds over 150 m/s are dropped.
The strip uses m/s when the rose shows Beaufort. Gusts never set a sector
bearing or change sector frequencies. Keep reporting intervals comparable. For
example Open-Meteo hourly gusts are the maximum of the preceding hour.

## Installation

Build with Node.js 24.5 or later.

```sh
npm ci && npm run build
```

Copy `dist/` to `<Grafana plugin directory>/grafana-windrose/`.

Then set `GF_PLUGINS_ALLOW_LOADING_UNSIGNED_PLUGINS=grafana-windrose` and
restart Grafana. Select **Wind Rose**.

Coming from `homelab-windrose-panel`? Rename it to `grafana-windrose` in the
unsigned plugin list the plugin directory and the dashboard panel identifiers
(`type` or `vizConfig.group`). Keep your panel options and the other plugins in
the list. The ID matches this repository name.

## License

[AGPL-3.0-only](LICENSE). Grafana scaffolding is
[Apache-2.0](LICENSES/Apache-2.0.txt).

## LLM usage

The plugin lived in my private Git and ran my weather station for a while. Most
of it is hand written. I used LLMs to clean up code style to build an edge case
fuzzer that found a few bugs and to set up testing against older Grafana
versions.
