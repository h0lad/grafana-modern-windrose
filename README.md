# Wind Rose

Wind rose panel for Grafana 10.4 and later.

## Screenshots

| Dark                                                                                                                  | Light                                                                                                                   |
| --------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| ![Wind rose, dark theme](docs/windrose-dark.png) | ![Wind rose, light theme](docs/windrose-light.png) |

## Settings

| Setting    | Options                                                                                                 |
| ---------- | ------------------------------------------------------------------------------------------------------- |
| Fields     | Auto-detect speed and direction, or pick the fields yourself                                            |
| Units      | m/s, km/h, kn, mph, or Beaufort for display                                                             |
| Direction  | From or to, compass labels in English or German                                                         |
| Classes    | Beaufort up to Bft 12, your own breaks, or equal-width classes                                          |
| Colors     | Blue, the field's color scheme, a custom ramp, or speed/Beaufort limits with steps or an Oklab gradient |
| Weighting  | Count samples or weight by elapsed time, with an optional gap limit                                     |
| Calm       | Threshold (0.5 m/s by default), shown in the center or excluded                                         |
| Layout     | Number of sectors, radial maximum, ring label angle and legend position                                 |
| Statistics | Show or hide the statistics block                                                                       |

## Data format

The panel needs one speed field and one direction field.  

```csv
time,speed,direction
2026-12-18T12:00:00Z,4.2,225
2026-12-18T12:01:00Z,5.1,230
```

Directions are measured clockwise from true north. Set the units and direction convention in the panel settings.

## Time range

Grafana's **Last** selection filters the rose, percentages and statistics together.
Use **Fields → Observation time field** when a table contains several clocks.
Auto-detection prefers `valid_time`, then Grafana time fields, then `time` or
`timestamp`. Supply epoch milliseconds or ISO timestamps. Rows outside the
selection, including future forecasts, are excluded. Without timestamps the
panel can only show the rows returned by the query. Use a range-aware query
and remove panel time overrides to follow the dashboard picker.

## Reading the rose

The default **Area** scale makes the area of each coloured segment proportional
to its share, including when a calm centre is shown. Select **Radius** for
evenly spaced rings. Set the same **Radial axis maximum** on panels you want
to compare. A triangle marks each sector above that limit. The tooltip keeps
the full percentage.

**Coverage** estimates how much of the selected window has usable data.
Each valid observation covers at most one median sampling interval, cut short
by the next timestamp, the window end or a shorter time-weighting gap limit.
Overlapping stations count once for coverage. Calm readings need no direction.
The estimate assumes a regular cadence and may miss systematic downsampling.
Fewer than three distinct timestamps with usable data in a series leave
its cadence uncertain. Amber indicates unknown coverage or coverage below
80%. Hover the header for sample age and exclusions. In time mode, an isolated
timestamp carries no duration within a selected window.

Enable **Circular mean direction** to see a dashed line for the non-calm
mean and the resultant length R in the statistics. R approaches 1 when
bearings agree and 0 when they cancel. Equal south and southwest winds
produce a 202.5° mean while retaining both sectors. Exactly opposing winds
have no mean line. The mean is independent of wind speed and follows the
selected sample or time weighting.

## Installation

Build with Node.js 24.5 or later:

```sh
npm ci && npm run build
```

Copy the contents of `dist/` to `<Grafana plugin directory>/grafana-windrose/`.

To load the unsigned build, set `GF_PLUGINS_ALLOW_LOADING_UNSIGNED_PLUGINS=grafana-windrose`, restart Grafana, then select **Wind Rose**.

For an existing installation, replace `homelab-windrose-panel` with
`grafana-windrose` in the unsigned plugin list, plugin directory
and dashboard panel identifiers (`type` or `vizConfig.group`). Preserve the
panel options and any other entries in the unsigned plugin list. The ID
matches this repository name for private installations.


## License

[AGPL-3.0-only](LICENSE).

Grafana scaffolding: [Apache-2.0](LICENSES/Apache-2.0.txt).

## LLM Usage Disclosure

This plugin lived in my self-hosted Git for a while and was used for my weather station. 

It's mostly hand-written but I used LLMs to polish up the code style a bit and creating an edge case fuzzer which found a few things.

Also the infrastructure for testing it against several older Grafana versions automatically was created with it.
