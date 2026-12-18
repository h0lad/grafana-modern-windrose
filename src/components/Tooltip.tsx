import { css } from '@emotion/css';
import type { GrafanaTheme2 } from '@grafana/data';
import React from 'react';
import type { SectorInfo } from '../model/describe';
import { formatPercent } from '../model/ticks';
import { useStyles } from './theme';

export interface TooltipProps {
  info: SectorInfo;
  colors: string[];
  x: number;
  y: number;
  width: number;
  height: number;
}

const getStyles = (theme: GrafanaTheme2) => ({
  tooltip: css({
    position: 'absolute',
    zIndex: 2,
    pointerEvents: 'none',
    maxWidth: 280,
    padding: theme.spacing(1.5),
    background: theme.colors.background.elevated,
    color: theme.colors.text.primary,
    border: `1px solid ${theme.colors.border.weak}`,
    borderRadius: theme.shape.radius.default,
    boxShadow: theme.shadows.z2,
    fontSize: theme.typography.bodySmall.fontSize,
    fontFamily: theme.typography.fontFamily,
    lineHeight: 1.5,
  }),
  title: css({ fontWeight: theme.typography.fontWeightMedium }),
  range: css({ color: theme.colors.text.secondary, marginBottom: theme.spacing(1) }),
  row: css({
    display: 'flex',
    alignItems: 'baseline',
    gap: theme.spacing(1),
    paddingBlock: theme.spacing(0.25),
    whiteSpace: 'nowrap',
  }),
  swatch: css({ width: 10, height: 10, flex: '0 0 auto', borderRadius: 2 }),
  label: css({ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }),
  value: css({ fontVariantNumeric: 'tabular-nums', fontWeight: theme.typography.fontWeightMedium, textAlign: 'right' }),
  total: css({
    marginTop: theme.spacing(0.5),
    paddingTop: theme.spacing(0.5),
    borderTop: `1px solid ${theme.colors.border.weak}`,
    color: theme.colors.text.secondary,
  }),
});

const TOOLTIP_OFFSET = 12;

function tooltipPosition(x: number, y: number, width: number, height: number): React.CSSProperties {
  const position: React.CSSProperties = {};

  if (x > width / 2) {
    position.right = Math.max(0, width - x + TOOLTIP_OFFSET);
  } else {
    position.left = x + TOOLTIP_OFFSET;
  }

  if (y > height / 2) {
    position.bottom = Math.max(0, height - y + TOOLTIP_OFFSET);
  } else {
    position.top = y + TOOLTIP_OFFSET;
  }

  return position;
}

export const Tooltip: React.FC<TooltipProps> = ({ info, colors, x, y, width, height }) => {
  const styles = useStyles(getStyles);
  const position = tooltipPosition(x, y, width, height);

  const rows = info.classes
    .map((classInfo, index) => ({ ...classInfo, color: colors[index] }))
    .filter((classInfo) => classInfo.pct > 0);

  return (
    <div className={styles.tooltip} style={position} data-testid="windrose-tooltip" role="tooltip">
      <div className={styles.title}>{info.name}</div>
      <div className={styles.range}>{info.range}</div>
      {rows.map((row) => (
        <div className={styles.row} key={row.label}>
          <span className={styles.swatch} style={{ background: row.color }} />
          <span className={styles.label}>{row.label}</span>
          <span className={styles.value}>{formatPercent(row.pct)} %</span>
        </div>
      ))}
      <div className={styles.total}>
        <div className={styles.row}>
          <span className={styles.label}>Sector total</span>
          <span className={styles.value}>{formatPercent(info.totalPct)} %</span>
        </div>
      </div>
    </div>
  );
};
