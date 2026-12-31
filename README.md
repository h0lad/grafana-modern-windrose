# Modern Windrose

Wind rose panel for Grafana 10.4 and later.

## Screenshots

| Dark                                                                                                                  | Light                                                                                                                   |
| --------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| ![Wind rose, dark theme](https://raw.githubusercontent.com/h0lad/grafana-modern-windrose/main/docs/windrose-dark.png) | ![Wind rose, light theme](https://raw.githubusercontent.com/h0lad/grafana-modern-windrose/main/docs/windrose-light.png) |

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

## Installation

Build with Node.js 24.5 or later:

```sh
npm ci && npm run build
```

Copy the contents of `dist/` to `<Grafana plugin directory>/homelab-windrose-panel/`.

To load the unsigned build, set `GF_PLUGINS_ALLOW_LOADING_UNSIGNED_PLUGINS=homelab-windrose-panel`, restart Grafana, then select **Wind Rose**.

## License

[AGPL-3.0-only](LICENSE).

Grafana scaffolding: [Apache-2.0](LICENSES/Apache-2.0.txt).

## LLM Usage Disclosure

This plugin lived in my self-hosted Git for a while and was used for my weather station. 

It's mostly hand-written but I used LLMs to polish up the code style a bit and creating an edge case fuzzer which found a few things.

Also the infrastructure for testing it against several older Grafana versions automatically was created with it.
