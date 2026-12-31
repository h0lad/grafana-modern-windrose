import { css } from '@emotion/css';
import type { GrafanaTheme2, PanelProps } from '@grafana/data';
import { getFieldDisplayName } from '@grafana/data';
import { PanelDataErrorView } from '@grafana/runtime';
import React, { useCallback, useMemo, useState } from 'react';
import { ariaSummary, describeSector, legendContent } from '../model/describe';
import type { SectorInfo } from '../model/describe';
import { analyze } from '../model/pipeline';
import { configuredSpeedColor } from '../model/speedColors';
import { formatPercent } from '../model/ticks';
import type { WindRoseOptions } from '../types';
import type { SpeedClass } from '../model/classes';
import type { SpeedColor } from '../model/speedColors';
import { Legend, Notes } from './Legend';
import { Rose } from './Rose';
import { Tooltip } from './Tooltip';
import { LEGEND_MAX_WIDTH, chooseLayout, labelFontPx } from './layout';
import { planLegend } from './legendPlan';
import { classColors } from './palette';
import { useSafeTheme, useStyles } from './theme';

const getStyles = (theme: GrafanaTheme2) => ({
  root: css({ position: 'relative', overflow: 'hidden', display: 'flex' }),
  rootBottom: css({ flexDirection: 'column' }),
  plot: css({ flex: '0 0 auto' }),
  hidden: css({
    position: 'absolute',
    width: 1,
    height: 1,
    margin: -1,
    padding: 0,
    overflow: 'hidden',
    clipPath: 'inset(50%)',
    whiteSpace: 'nowrap',
    border: 0,
  }),
  notesOnly: css({
    position: 'absolute',
    left: theme.spacing(1),
    right: theme.spacing(1),
    bottom: 0,
    fontSize: theme.typography.bodySmall.fontSize,
    color: theme.colors.text.secondary,
    background: theme.colors.background.primary,
    maxHeight: '30%',
    overflow: 'auto',
  }),
});

interface BoundaryState {
  failure?: { message: string };
}

class Boundary extends React.Component<{ children: React.ReactNode }, BoundaryState> {
  state: BoundaryState = {};
  static getDerivedStateFromError(error: unknown): BoundaryState {
    return { failure: { message: error instanceof Error ? error.message : String(error) } };
  }
  render() {
    if (!this.state.failure) {
      return this.props.children;
    }

    return <div data-testid="windrose-error">Wind Rose failed to render: {this.state.failure.message}</div>;
  }
}

interface HiddenDataTableProps {
  sectorInfos: SectorInfo[];
}

const HiddenDataTable: React.FC<HiddenDataTableProps> = ({ sectorInfos }) => {
  const styles = useStyles(getStyles);

  return (
    <table className={styles.hidden} data-testid="windrose-data-table">
      <caption>Wind rose frequencies as percentages by sector and speed class</caption>
      <thead>
        <tr>
          <th scope="col">Sector</th>
          {sectorInfos[0]?.classes.map((classInfo) => (
            <th scope="col" key={classInfo.label}>
              {classInfo.label}
            </th>
          ))}
          <th scope="col">Total</th>
        </tr>
      </thead>
      <tbody>
        {sectorInfos.map((sector) => (
          <tr key={sector.index}>
            <th scope="row">{sector.name}</th>
            {sector.classes.map((classInfo) => (
              <td key={classInfo.label}>{formatPercent(classInfo.pct)}</td>
            ))}
            <td>{formatPercent(sector.totalPct)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
};

function speedStopColors(
  classes: SpeedClass[],
  speedColors: SpeedColor[],
  interpolation: WindRoseOptions['speedColorInterpolation']
): string[] {
  return classes.map((speedClass) => configuredSpeedColor(speedClass.lowerMs, speedColors, interpolation));
}

interface ActiveSectorState {
  index: number;
  x: number;
  y: number;
}

const PanelBody: React.FC<PanelProps<WindRoseOptions>> = ({
  data,
  options,
  width,
  height,
  id,
  fieldConfig,
  timeRange,
}) => {
  const theme = useSafeTheme();
  const styles = useStyles(getStyles);
  const [active, setActive] = useState<ActiveSectorState | null>(null);
  const series = data?.series;

  const from = timeRange?.from?.valueOf() ?? data?.timeRange?.from?.valueOf();
  const to = timeRange?.to?.valueOf() ?? data?.timeRange?.to?.valueOf();
  const analysis = useMemo(
    () =>
      analyze(series, options, getFieldDisplayName, from !== undefined && to !== undefined ? { from, to } : undefined),
    [series, options, from, to]
  );

  const palette = analysis.options.palette;
  const paletteLow = analysis.options.paletteLow;
  const paletteHigh = analysis.options.paletteHigh;
  const speedField = analysis.extraction?.speedField;
  const classCount = analysis.classSet?.classes.length;
  const colors = useMemo(
    () =>
      palette === 'speedStops'
        ? speedStopColors(
            analysis.classSet?.classes ?? [],
            analysis.options.speedColors,
            analysis.options.speedColorInterpolation
          )
        : classColors(theme, palette, speedField, classCount, paletteLow, paletteHigh),
    [
      theme,
      palette,
      speedField,
      classCount,
      paletteLow,
      paletteHigh,
      analysis.classSet,
      analysis.options.speedColors,
      analysis.options.speedColorInterpolation,
    ]
  );

  const labels = analysis.options.compassLabels;
  const sectorCount = analysis.options.sectors;
  const sectorInfos = useMemo(
    () =>
      analysis.status === 'ok'
        ? Array.from({ length: sectorCount }, (_, index) => describeSector(analysis, index, labels))
        : [],
    [analysis, labels, sectorCount]
  );

  const onActivate = useCallback((index: number, anchor: { x: number; y: number }) => {
    setActive({ index, ...anchor });
  }, []);
  const onDeactivate = useCallback(() => setActive(null), []);

  if (analysis.status === 'no-data' || analysis.status === 'no-fields') {
    return (
      <PanelDataErrorView
        panelId={id}
        data={data}
        fieldConfig={fieldConfig}
        message={analysis.message}
        needsNumberField={analysis.status === 'no-fields'}
      />
    );
  }

  if (analysis.status === 'error') {
    return <div data-testid="windrose-error">{analysis.message}</div>;
  }

  const fontPx = labelFontPx(theme.typography.fontSize);
  const content = legendContent(analysis);
  const legendMaxWidth = analysis.options.showStatistics ? width : LEGEND_MAX_WIDTH;
  const { layout, plan } = chooseLayout(width, height, analysis.options.legendPlacement, (legendWidth, legendHeight) =>
    planLegend({ width: Math.min(legendWidth, legendMaxWidth), height: legendHeight, fontPx, content })
  );

  const rootStyle: React.CSSProperties = {
    width: Math.max(0, Number.isFinite(width) ? width : 0),
    height: Math.max(0, Number.isFinite(height) ? height : 0),
  };

  if (layout.empty) {
    return <div className={styles.root} style={rootStyle} data-testid="windrose-root" />;
  }

  const showNotesOnly =
    analysis.options.showNotes && layout.legend === 'hidden' && analysis.options.legendPlacement === 'hidden';
  const rootClassName = [styles.root, layout.legend === 'bottom' ? styles.rootBottom : ''].join(' ').trim();
  const legendWidth = Math.min(layout.legend === 'right' ? layout.legendW : layout.plotW, legendMaxWidth);
  const legendHeight = layout.legend === 'bottom' ? layout.legendH : layout.plotH;

  return (
    <div className={rootClassName} style={rootStyle} data-testid="windrose-root" data-legend={layout.legend}>
      <div
        className={styles.plot}
        style={{ width: layout.plotW, height: layout.plotH }}
        role="img"
        aria-label={ariaSummary(analysis, labels)}
      >
        <Rose
          analysis={analysis}
          colors={colors}
          sectorInfos={sectorInfos}
          width={layout.plotW}
          height={layout.plotH}
          activeSector={active?.index ?? null}
          onActivate={onActivate}
          onDeactivate={onDeactivate}
        />
      </div>
      {plan && (
        <Legend
          analysis={analysis}
          colors={colors}
          width={legendWidth}
          height={legendHeight}
          plan={plan}
          fontPx={fontPx}
        />
      )}
      {showNotesOnly && (
        <div className={styles.notesOnly}>
          <Notes analysis={analysis} />
        </div>
      )}
      {active && (
        <Tooltip
          info={sectorInfos[active.index]}
          colors={colors}
          x={active.x}
          y={active.y}
          width={layout.plotW}
          height={layout.plotH}
        />
      )}
      <HiddenDataTable sectorInfos={sectorInfos} />
    </div>
  );
};

export const WindRosePanel: React.FC<PanelProps<WindRoseOptions>> = (props) => (
  <Boundary>
    <PanelBody {...props} />
  </Boundary>
);
