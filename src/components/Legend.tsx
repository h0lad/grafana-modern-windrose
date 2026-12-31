import { css } from '@emotion/css';
import type { GrafanaTheme2 } from '@grafana/data';
import React from 'react';
import { legendContent } from '../model/describe';
import type { LegendCalm, LegendMetric, LegendRow } from '../model/describe';
import type { Analysis } from '../model/pipeline';
import {
  LEGEND_BEAUFORT_WIDTH_EM,
  LEGEND_CELL_GAP,
  LEGEND_FOOTER_OVERHEAD,
  LEGEND_HEADER_GAP,
  LEGEND_PADDING_X,
  LEGEND_PADDING_Y,
  LEGEND_RANGE_WIDTH_EM,
  LEGEND_SHARE_WIDTH_EM,
  LEGEND_SWATCH_SIZE,
  METRIC_COLUMN_GAP,
  METRIC_GROUP_GAP,
  METRIC_LABEL_WIDTH_EM,
} from './legendPlan';
import type { LegendPlan } from './legendPlan';
import { useStyles } from './theme';

export interface LegendProps {
  analysis: Analysis;
  colors: string[];
  width: number;
  height: number;
  plan: LegendPlan;
  fontPx: number;
}

const getStyles = (theme: GrafanaTheme2) => ({
  legend: css({
    overflow: 'hidden',
    color: theme.colors.text.primary,
    padding: `${LEGEND_PADDING_Y}px ${LEGEND_PADDING_X}px`,
    boxSizing: 'border-box',
    flex: '0 0 auto',
    fontFamily: theme.typography.fontFamily,
  }),
  centered: css({
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'safe center',
    alignSelf: 'center',
  }),
  table: css({ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed', flexShrink: 0 }),
  th: css({
    textAlign: 'left',
    fontWeight: theme.typography.fontWeightMedium,
    color: theme.colors.text.secondary,
    padding: `0 0 ${LEGEND_HEADER_GAP}px`,
    letterSpacing: '0.02em',
    whiteSpace: 'nowrap',
  }),
  td: css({ padding: `0 ${LEGEND_CELL_GAP}px 0 0`, verticalAlign: 'middle', whiteSpace: 'nowrap' }),
  num: css({
    textAlign: 'right',
    fontVariantNumeric: 'tabular-nums',
    whiteSpace: 'nowrap',
    paddingRight: 0,
    fontWeight: theme.typography.fontWeightMedium,
  }),
  range: css({ textAlign: 'left', fontVariantNumeric: 'tabular-nums' }),
  beaufort: css({
    textAlign: 'left',
    fontVariantNumeric: 'tabular-nums',
    color: theme.colors.text.secondary,
  }),
  swatch: css({
    display: 'inline-block',
    width: LEGEND_SWATCH_SIZE,
    height: LEGEND_SWATCH_SIZE,
    borderRadius: 2,
    verticalAlign: 'middle',
  }),
  calmSwatch: css({
    display: 'inline-block',
    width: LEGEND_SWATCH_SIZE,
    height: LEGEND_SWATCH_SIZE,
    borderRadius: '50%',
    verticalAlign: 'middle',
    background: theme.colors.background.secondary,
    border: `1px solid ${theme.colors.border.medium}`,
    boxSizing: 'border-box',
  }),
  footer: css({
    flexShrink: 0,
    marginTop: LEGEND_FOOTER_OVERHEAD / 2,
    paddingTop: LEGEND_FOOTER_OVERHEAD / 2 - 1,
    borderTop: `1px solid ${theme.colors.border.weak}`,
    color: theme.colors.text.secondary,
  }),
  list: css({ margin: 0, padding: 0, listStyle: 'none', overflowWrap: 'anywhere' }),
  metrics: css({ width: '100%', tableLayout: 'fixed', borderCollapse: 'collapse' }),
  metricLabel: css({
    textAlign: 'left',
    verticalAlign: 'top',
    padding: `${METRIC_GROUP_GAP}px 0 0`,
    fontWeight: theme.typography.fontWeightRegular,
    color: theme.colors.text.secondary,
  }),
  metricValue: css({
    textAlign: 'right',
    verticalAlign: 'top',
    padding: `${METRIC_GROUP_GAP}px 0 0 ${METRIC_COLUMN_GAP}px`,
    fontVariantNumeric: 'tabular-nums',
    overflowWrap: 'anywhere',
    color: theme.colors.text.primary,
    fontWeight: theme.typography.fontWeightMedium,
  }),
  metricDetail: css({
    padding: 0,
    textAlign: 'left',
    color: theme.colors.text.secondary,
    fontSize: '0.92em',
    overflowWrap: 'anywhere',
  }),
  diagnostic: css({ padding: `${METRIC_GROUP_GAP}px 0 0`, overflowWrap: 'anywhere' }),
  muted: css({ color: theme.colors.text.secondary }),
  warn: css({ color: theme.colors.warning.text }),
});

type LegendStyles = ReturnType<typeof getStyles>;

export const Notes: React.FC<{ analysis: Analysis }> = ({ analysis }) => {
  const styles = useStyles(getStyles);

  if (analysis.notes.length === 0 && analysis.warnings.length === 0) {
    return null;
  }

  return (
    <ul className={styles.list} data-testid="windrose-notes">
      {analysis.warnings.map((warning) => (
        <li key={'w' + warning} className={styles.warn} data-testid="windrose-warning">
          {warning}
        </li>
      ))}
      {analysis.notes.map((note) => (
        <li key={'n' + note} data-testid="windrose-note">
          {note}
        </li>
      ))}
    </ul>
  );
};

interface LegendTableProps {
  styles: LegendStyles;
  plan: LegendPlan;
  fontPx: number;
  colors: string[];
  rows: LegendRow[];
  calm?: LegendCalm;
  compact: boolean;
  separateBeaufort: boolean;
  header: string;
}

const LegendTable: React.FC<LegendTableProps> = ({
  styles,
  plan,
  fontPx,
  colors,
  rows,
  calm,
  compact,
  separateBeaufort,
  header,
}) => {
  const rowStyle = { height: plan.rowHeight };
  const labelColumns = separateBeaufort ? 2 : 1;

  return (
    <table className={styles.table}>
      <colgroup>
        <col style={{ width: LEGEND_SWATCH_SIZE + LEGEND_CELL_GAP }} />
        <col style={{ width: separateBeaufort ? fontPx * LEGEND_RANGE_WIDTH_EM + LEGEND_CELL_GAP : undefined }} />
        {separateBeaufort && <col style={{ width: `${LEGEND_BEAUFORT_WIDTH_EM}em` }} />}
        <col style={{ width: separateBeaufort ? undefined : `${LEGEND_SHARE_WIDTH_EM}em` }} />
      </colgroup>
      <thead>
        <tr style={{ height: plan.lineHeight }}>
          <th className={styles.th} scope="col" aria-label="Color swatch" />
          <th className={styles.th} scope="col" colSpan={labelColumns}>
            {header}
          </th>
          <th className={`${styles.th} ${styles.num}`} scope="col">
            Share
          </th>
        </tr>
      </thead>
      <tbody>
        {calm && (
          <LegendCalmRow
            styles={styles}
            rowStyle={rowStyle}
            calm={calm}
            compact={compact}
            labelColumns={labelColumns}
          />
        )}
        {rows.map((row) => (
          <LegendClassRow
            key={row.index}
            styles={styles}
            rowStyle={rowStyle}
            row={row}
            colors={colors}
            compact={compact}
            separateBeaufort={separateBeaufort}
          />
        ))}
      </tbody>
    </table>
  );
};

interface LegendCalmRowProps {
  styles: LegendStyles;
  rowStyle: React.CSSProperties;
  calm: LegendCalm;
  compact: boolean;
  labelColumns: number;
}

const LegendCalmRow: React.FC<LegendCalmRowProps> = ({ styles, rowStyle, calm, compact, labelColumns }) => (
  <tr data-testid="windrose-legend-calm" style={rowStyle}>
    <td className={styles.td}>
      <span className={styles.calmSwatch} />
    </td>
    <td className={styles.td} colSpan={labelColumns}>
      {compact ? calm.compact : calm.full}
    </td>
    <td className={`${styles.td} ${styles.num}`}>{calm.share}</td>
  </tr>
);

interface LegendClassRowProps {
  styles: LegendStyles;
  rowStyle: React.CSSProperties;
  row: LegendRow;
  colors: string[];
  compact: boolean;
  separateBeaufort: boolean;
}

const LegendClassRow: React.FC<LegendClassRowProps> = ({
  styles,
  rowStyle,
  row,
  colors,
  compact,
  separateBeaufort,
}) => (
  <tr data-testid="windrose-legend-row" className={row.populated ? undefined : styles.muted} style={rowStyle}>
    <td className={styles.td}>
      <span className={styles.swatch} style={{ background: colors[row.index] }} />
    </td>
    {separateBeaufort ? (
      <>
        <td className={`${styles.td} ${styles.range}`}>
          <span data-testid="windrose-class-range">{row.range}</span>
        </td>
        <td className={`${styles.td} ${styles.beaufort}`}>
          <span data-testid="windrose-beaufort-label">{row.beaufort}</span>
        </td>
      </>
    ) : (
      <td className={styles.td}>{compact ? row.compact : row.full}</td>
    )}
    <td
      className={`${styles.td} ${styles.num}`}
      style={{
        backgroundImage: 'linear-gradient(currentColor,currentColor)',
        backgroundSize: `${row.percentage}% 2px`,
        backgroundRepeat: 'no-repeat',
        backgroundPosition: 'right bottom',
      }}
    >
      {row.share}
    </td>
  </tr>
);

interface MetricTableProps {
  styles: LegendStyles;
  metrics: LegendMetric[];
}

const MetricTable: React.FC<MetricTableProps> = ({ styles, metrics }) => (
  <table className={styles.metrics} aria-label="Wind statistics">
    <colgroup>
      <col style={{ width: `${METRIC_LABEL_WIDTH_EM}em` }} />
      <col />
    </colgroup>
    <tbody>
      {metrics.map((metric) => (
        <React.Fragment key={metric.label || metric.value}>
          <tr>
            {metric.label ? (
              <>
                <th className={styles.metricLabel} scope="row">
                  {`${metric.label}: `}
                </th>
                <td className={styles.metricValue} data-testid="windrose-metric-value">
                  {metric.value}
                </td>
              </>
            ) : (
              <td colSpan={2} className={styles.diagnostic}>
                {metric.value}
              </td>
            )}
          </tr>
          {metric.detail && (
            <tr>
              <td colSpan={2} className={styles.metricDetail} data-testid="windrose-metric-detail">
                {metric.detail}
              </td>
            </tr>
          )}
        </React.Fragment>
      ))}
    </tbody>
  </table>
);

function legendHeader(compact: boolean, rows: LegendRow[], unit: string): string {
  if (compact && !rows.some((row) => row.compact.startsWith('Bft'))) {
    return `Speed class (${unit})`;
  }

  return 'Speed class';
}

export const Legend: React.FC<LegendProps> = ({ analysis, colors, width, height, plan, fontPx }) => {
  const styles = useStyles(getStyles);
  const content = legendContent(analysis);

  const compact = plan.labels === 'compact';
  const separateBeaufort = !compact && content.rows.some((row) => row.range !== undefined);
  const rows = content.rows.filter((row) => plan.showEmpty || row.populated);
  const header = legendHeader(compact, content.rows, content.unit);

  const statisticsMetrics = plan.statistics ? content.statistics : [];
  const metrics = [...content.summary, ...statisticsMetrics];
  const hasMetrics = plan.summary === 'full' ? metrics.length > 0 : Boolean(content.compactSummary);

  return (
    <div
      className={[styles.legend, analysis.options.showStatistics ? '' : styles.centered].join(' ').trim()}
      style={{ width, height, fontSize: fontPx, lineHeight: `${plan.lineHeight}px` }}
      data-testid="windrose-legend"
    >
      <LegendTable
        styles={styles}
        plan={plan}
        fontPx={fontPx}
        colors={colors}
        rows={rows}
        calm={content.calm}
        compact={compact}
        separateBeaufort={separateBeaufort}
        header={header}
      />
      {(hasMetrics || content.notes.length > 0) && (
        <div className={styles.footer} data-testid="windrose-summary">
          {hasMetrics &&
            (plan.summary === 'full' ? (
              <MetricTable styles={styles} metrics={metrics} />
            ) : (
              <div>{content.compactSummary}</div>
            ))}
          {analysis.options.showNotes && <Notes analysis={analysis} />}
        </div>
      )}
    </div>
  );
};
