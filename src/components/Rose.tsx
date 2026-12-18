import type { GrafanaTheme2 } from '@grafana/data';
import React, { useRef } from 'react';
import type { SpeedClass } from '../model/classes';
import type { SectorInfo } from '../model/describe';
import { emptyMessage } from '../model/describe';
import { sectorCenter } from '../model/direction';
import type { CompassLabel, PlacedLabel, RingInput } from '../model/labels';
import { layoutLabels } from '../model/labels';
import type { Analysis } from '../model/pipeline';
import { formatPercent } from '../model/ticks';
import { labelFontPx } from './layout';
import { useSafeTheme } from './theme';

export interface RoseProps {
  analysis: Analysis;
  colors: string[];
  sectorInfos: SectorInfo[];
  width: number;
  height: number;
  activeSector: number | null;
  onActivate: (index: number, anchor: { x: number; y: number }) => void;
  onDeactivate: () => void;
}

const RADIANS_PER_DEGREE = Math.PI / 180;
const CALM_RADIUS_RATIO = 0.17;
const LABEL_MARGIN_RATIO = 2.2;
const MIN_SECTOR_RADIUS = 4;
const MIN_MESSAGE_RADIUS = 20;
const SECTOR_GAP_PX = 2;
const GRID_STROKE_WIDTH = 1;
const ACTIVE_STROKE_WIDTH = 1.5;
const RING_LABEL_STROKE_WIDTH = 3;
const ANCHOR_RADIUS_RATIO = 0.6;
const MESSAGE_RADIUS_FACTOR = 1.8;
const MESSAGE_CHAR_WIDTH_RATIO = 0.6;
const MIN_CALM_LABEL_RADIUS = 14;
const CALM_LABEL_RATIO = 0.6;

function point(cx: number, cy: number, radius: number, degrees: number): [number, number] {
  const radians = degrees * RADIANS_PER_DEGREE;
  return [cx + radius * Math.sin(radians), cy - radius * Math.cos(radians)];
}

function round(value: number): string {
  return (Math.round(value * 100) / 100).toString();
}

export function annularSector(
  cx: number,
  cy: number,
  innerRadius: number,
  outerRadius: number,
  startAngle: number,
  endAngle: number
): string {
  const largeArc = endAngle - startAngle > 180 ? 1 : 0;
  const [outerStartX, outerStartY] = point(cx, cy, outerRadius, startAngle);
  const [outerEndX, outerEndY] = point(cx, cy, outerRadius, endAngle);
  const outerArc = `A${round(outerRadius)} ${round(outerRadius)} 0 ${largeArc} 1 ${round(outerEndX)} ${round(outerEndY)}`;

  if (innerRadius <= 0.01) {
    return `M${round(cx)} ${round(cy)}L${round(outerStartX)} ${round(outerStartY)}${outerArc}Z`;
  }

  const [innerEndX, innerEndY] = point(cx, cy, innerRadius, endAngle);
  const [innerStartX, innerStartY] = point(cx, cy, innerRadius, startAngle);

  return (
    `M${round(innerStartX)} ${round(innerStartY)}` +
    `L${round(outerStartX)} ${round(outerStartY)}` +
    outerArc +
    `L${round(innerEndX)} ${round(innerEndY)}` +
    `A${round(innerRadius)} ${round(innerRadius)} 0 ${largeArc} 0 ${round(innerStartX)} ${round(innerStartY)}Z`
  );
}

interface RoseGeometry {
  cx: number;
  cy: number;
  radius: number;
  inner: number;
  fontPx: number;
}

function computeGeometry(width: number, height: number, theme: GrafanaTheme2, hasCalm: boolean): RoseGeometry {
  const fontPx = labelFontPx(theme.typography.fontSize);
  const radius = Math.max(0, Math.min(width, height) / 2 - fontPx * LABEL_MARGIN_RATIO);

  return {
    cx: width / 2,
    cy: height / 2,
    radius,
    inner: hasCalm ? radius * CALM_RADIUS_RATIO : 0,
    fontPx,
  };
}

interface GridProps {
  cx: number;
  cy: number;
  radius: number;
  rings: RingInput[];
  color: string;
}

const Grid: React.FC<GridProps> = ({ cx, cy, radius, rings, color }) => (
  <g aria-hidden="true" data-testid="windrose-grid">
    {rings.map((ring) => (
      <circle
        key={ring.value}
        cx={cx}
        cy={cy}
        r={ring.radius}
        fill="none"
        stroke={color}
        strokeWidth={GRID_STROKE_WIDTH}
      />
    ))}
    <circle cx={cx} cy={cy} r={radius} fill="none" stroke={color} strokeWidth={GRID_STROKE_WIDTH} />
    <line x1={cx} y1={cy - radius} x2={cx} y2={cy + radius} stroke={color} strokeWidth={GRID_STROKE_WIDTH} />
    <line x1={cx - radius} y1={cy} x2={cx + radius} y2={cy} stroke={color} strokeWidth={GRID_STROKE_WIDTH} />
  </g>
);

interface CalmCenterProps {
  theme: GrafanaTheme2;
  cx: number;
  cy: number;
  inner: number;
  fontPx: number;
  calmPct: number;
}

const CalmCenter: React.FC<CalmCenterProps> = ({ theme, cx, cy, inner, fontPx, calmPct }) => (
  <g data-testid="windrose-calm">
    <circle cx={cx} cy={cy} r={inner} fill={theme.colors.background.secondary} stroke={theme.colors.border.medium} />
    {inner >= MIN_CALM_LABEL_RADIUS && (
      <text
        x={cx}
        y={cy}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={Math.min(fontPx, inner * CALM_LABEL_RATIO)}
        fill={theme.colors.text.primary}
      >
        {formatPercent(calmPct)} %
      </text>
    )}
  </g>
);

interface SectorProps {
  index: number;
  info: SectorInfo;
  cx: number;
  cy: number;
  radius: number;
  inner: number;
  sectorWidth: number;
  analysis: Analysis;
  colors: string[];
  active: boolean;
  background: string;
  primaryText: string;
  onActivate: (index: number, anchor: { x: number; y: number }) => void;
  onDeactivate: () => void;
  onMouse: (index: number) => (event: React.MouseEvent) => void;
  anchor: { x: number; y: number };
}

interface SectorSegment {
  speedClass: SpeedClass;
  from: number;
  to: number;
  pct: number;
}

function sectorSegments(analysis: Analysis, sectorIndex: number): SectorSegment[] {
  const classes = analysis.bin!.classes;
  const classCount = classes.length;
  const segments: SectorSegment[] = [];
  let cumulative = 0;

  for (let classIndex = 0; classIndex < classCount; classIndex += 1) {
    const speedClass = classes[classIndex];
    const pct = analysis.matrixPct[sectorIndex * classCount + classIndex];
    const from = cumulative;
    cumulative += pct;
    segments.push({ speedClass, from, to: cumulative, pct });
  }

  return segments;
}

const Sector: React.FC<SectorProps> = ({
  index,
  info,
  cx,
  cy,
  radius,
  inner,
  sectorWidth,
  analysis,
  colors,
  active,
  background,
  primaryText,
  onActivate,
  onDeactivate,
  onMouse,
  anchor,
}) => {
  const sectorCount = analysis.options.sectors;
  const center = sectorCenter(index, sectorCount);
  const startAngle = center - sectorWidth / 2;
  const endAngle = center + sectorWidth / 2;
  const scaleMax = analysis.scale.max;
  const radiusOf = (pct: number) => inner + ((radius - inner) * Math.min(Math.max(pct, 0), scaleMax)) / scaleMax;
  const segments = sectorSegments(analysis, index);

  return (
    <g
      data-testid="windrose-sector"
      data-sector={index}
      tabIndex={0}
      role="graphics-symbol"
      aria-label={info.ariaLabel}
      onMouseEnter={onMouse(index)}
      onMouseMove={onMouse(index)}
      onMouseLeave={onDeactivate}
      onFocus={() => onActivate(index, anchor)}
      onBlur={onDeactivate}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          onDeactivate();
        }
      }}
      style={{ outline: 'none' }}
    >
      {segments.map((segment) => {
        if (!(segment.pct > 0)) {
          return null;
        }
        return (
          <path
            key={segment.speedClass.index}
            d={annularSector(cx, cy, radiusOf(segment.from), radiusOf(segment.to), startAngle, endAngle)}
            fill={colors[segment.speedClass.index]}
            stroke={background}
            strokeWidth={SECTOR_GAP_PX}
            strokeLinejoin="round"
          />
        );
      })}
      <path
        d={annularSector(cx, cy, inner, radius, startAngle, endAngle)}
        fill="none"
        pointerEvents="all"
        stroke={active ? primaryText : 'none'}
        strokeWidth={active ? ACTIVE_STROKE_WIDTH : 0}
      />
    </g>
  );
};

interface RingLabelsProps {
  cx: number;
  cy: number;
  fontPx: number;
  labels: PlacedLabel[];
  fill: string;
  stroke: string;
}

const RingLabels: React.FC<RingLabelsProps> = ({ cx, cy, fontPx, labels, fill, stroke }) => (
  <g aria-hidden="true" data-testid="windrose-ring-labels">
    {labels.map((label) => (
      <text
        key={label.text}
        x={cx + label.x}
        y={cy + label.y}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={fontPx}
        fill={fill}
        stroke={stroke}
        strokeWidth={RING_LABEL_STROKE_WIDTH}
        paintOrder="stroke"
        strokeLinejoin="round"
      >
        {label.text}
      </text>
    ))}
  </g>
);

interface CompassLabelsProps {
  theme: GrafanaTheme2;
  cx: number;
  cy: number;
  fontPx: number;
  labels: CompassLabel[];
  primaryText: string;
  secondaryText: string;
}

const CompassLabels: React.FC<CompassLabelsProps> = ({ theme, cx, cy, fontPx, labels, primaryText, secondaryText }) => (
  <g aria-hidden="true" data-testid="windrose-compass">
    {labels.map((label) => (
      <text
        key={label.degrees}
        x={cx + label.x}
        y={cy + label.y}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={label.major ? fontPx : fontPx - 1}
        fontWeight={label.major ? theme.typography.fontWeightMedium : theme.typography.fontWeightRegular}
        fill={label.major ? primaryText : secondaryText}
      >
        {label.text}
      </text>
    ))}
  </g>
);

interface EmptyMessageProps {
  cx: number;
  cy: number;
  radius: number;
  fontPx: number;
  message: string;
  fill: string;
}

const EmptyMessage: React.FC<EmptyMessageProps> = ({ cx, cy, radius, fontPx, message, fill }) => (
  <text
    x={cx}
    y={cy}
    textAnchor="middle"
    dominantBaseline="central"
    fontSize={Math.min(fontPx, (radius * MESSAGE_RADIUS_FACTOR) / (message.length * MESSAGE_CHAR_WIDTH_RATIO))}
    fill={fill}
    data-testid="windrose-empty"
  >
    {message}
  </text>
);

export const Rose: React.FC<RoseProps> = ({
  analysis,
  colors,
  sectorInfos,
  width,
  height,
  activeSector,
  onActivate,
  onDeactivate,
}) => {
  const theme = useSafeTheme();
  const svgRef = useRef<SVGSVGElement>(null);
  const options = analysis.options;
  const sectorCount = options.sectors;
  const message = emptyMessage(analysis);
  const hasData = message === undefined;
  const showCalm = options.calmDisplay === 'center' && hasData;

  const { cx, cy, radius, inner, fontPx } = computeGeometry(width, height, theme, showCalm);
  const scale = analysis.scale;
  const radiusOf = (pct: number) => inner + ((radius - inner) * Math.min(Math.max(pct, 0), scale.max)) / scale.max;

  const gridColor = theme.colors.border.weak;
  const background = theme.colors.background.primary;
  const primaryText = theme.colors.text.primary;
  const secondaryText = theme.colors.text.secondary;
  const sectorWidth = 360 / sectorCount;
  const ringRadii = hasData ? scale.rings.map((value) => ({ value, radius: radiusOf(value) })) : [];

  const labels = layoutLabels({
    radius,
    innerRadius: inner,
    fontPx,
    rings: ringRadii,
    language: options.compassLabels,
    ringLabelAngle: options.ringLabelAngle,
    sectorWeights: hasData ? Array.from(analysis.sectorPct) : undefined,
  });

  const anchorOf = (index: number) => {
    const [x, y] = point(cx, cy, inner + (radius - inner) * ANCHOR_RADIUS_RATIO, sectorCenter(index, sectorCount));

    return { x, y };
  };

  const onMouse = (index: number) => (event: React.MouseEvent) => {
    const rect = svgRef.current!.getBoundingClientRect();
    onActivate(index, { x: event.clientX - rect.left, y: event.clientY - rect.top });
  };

  return (
    <svg
      ref={svgRef}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      data-testid="windrose-svg"
      style={{ display: 'block', fontFamily: theme.typography.fontFamily }}
    >
      {radius > 0 && <Grid cx={cx} cy={cy} radius={radius} rings={ringRadii} color={gridColor} />}
      {showCalm && inner > 0 && (
        <CalmCenter theme={theme} cx={cx} cy={cy} inner={inner} fontPx={fontPx} calmPct={analysis.calmPct} />
      )}
      {hasData &&
        radius >= MIN_SECTOR_RADIUS &&
        sectorInfos.map((info, index) => (
          <Sector
            key={index}
            index={index}
            info={info}
            cx={cx}
            cy={cy}
            radius={radius}
            inner={inner}
            sectorWidth={sectorWidth}
            analysis={analysis}
            colors={colors}
            active={activeSector === index}
            background={background}
            primaryText={primaryText}
            onActivate={onActivate}
            onDeactivate={onDeactivate}
            onMouse={onMouse}
            anchor={anchorOf(index)}
          />
        ))}
      {labels.rings.length > 0 && (
        <RingLabels cx={cx} cy={cy} fontPx={fontPx} labels={labels.rings} fill={secondaryText} stroke={background} />
      )}
      {radius > 0 && (
        <CompassLabels
          theme={theme}
          cx={cx}
          cy={cy}
          fontPx={fontPx}
          labels={labels.compass}
          primaryText={primaryText}
          secondaryText={secondaryText}
        />
      )}
      {message !== undefined && radius >= MIN_MESSAGE_RADIUS && (
        <EmptyMessage cx={cx} cy={cy} radius={radius} fontPx={fontPx} message={message} fill={secondaryText} />
      )}
    </svg>
  );
};
