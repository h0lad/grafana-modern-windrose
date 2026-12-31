import type { WindRoseOptions } from '../types';
import { applyConvention } from './direction';
import type { Series } from './extract';
import { medianInterval } from './join';
import type { ObservationRange } from './observations';
import { isCalm, MAX_PLAUSIBLE_SPEED_MS } from './units';

export interface WindProfile {
  spanMs?: number;
  coverage?: number;
  ageMs?: number;
  usable: number;
  gusts?: { count: number; min: number; lower: number; median: number; upper: number; max: number };
  meanDirection?: number;
  concentration?: number;
  deviation?: number;
}

function unionDuration(intervals: Array<[number, number]>) {
  let end = -Infinity;
  let duration = 0;
  intervals.sort((a, b) => a[0] - b[0]);
  for (const [from, to] of intervals) {
    duration += Math.max(0, to - Math.max(from, end));
    end = Math.max(end, to);
  }
  return duration;
}

export function windProfile(
  series: Series[],
  options: WindRoseOptions,
  weights?: Float64Array[],
  range?: ObservationRange
): WindProfile {
  const gusts: number[] = [];
  const profile: WindProfile = { usable: 0 };
  const intervals: Array<[number, number]> = [];
  let latest = -Infinity;
  let x = 0,
    y = 0,
    total = 0;
  let known = true;
  const timed = range && Number.isFinite(range.to - range.from) && range.to > range.from;
  for (const [k, entry] of series.entries()) {
    const { time, speedMs, dir } = entry;
    if (entry.gustMs) {
      for (const value of entry.gustMs) {
        if (value >= 0 && value <= MAX_PLAUSIBLE_SPEED_MS) {
          gusts.push(value);
        }
      }
    }
    const valid = timed && time ? new Uint8Array(time.length) : undefined;
    for (let i = 0; i < speedMs.length; i++) {
      const speed = speedMs[i];
      if (!(speed >= 0 && speed <= MAX_PLAUSIBLE_SPEED_MS)) {
        continue;
      }
      const calm = isCalm(speed, options.calmThreshold);
      if (!calm && !Number.isFinite(dir[i])) {
        continue;
      }
      profile.usable++;
      if (valid && time) {
        valid[i] = 1;
        latest = Math.max(latest, time[i]);
      }
      if (calm) {
        continue;
      }
      const angle = (applyConvention(dir[i], options.directionConvention) * Math.PI) / 180;
      const weight = weights?.[k][i] ?? 1;
      x += Math.cos(angle) * weight;
      y += Math.sin(angle) * weight;
      total += weight;
    }
    if (!timed || !speedMs.length) {
      continue;
    }
    if (!time || !valid) {
      known = false;
      continue;
    }
    const order = Array.from(time.keys()).sort((a, b) => time[a] - time[b]);
    const cadence = medianInterval(time);
    if (!cadence || !order.some((i) => time[i] > time[order[0]] && time[i] < time[order[order.length - 1]])) {
      if (valid.some(Boolean)) {
        known = false;
      }
      continue;
    }
    const cap = options.weighting === 'time' ? Math.min(cadence, (options.maxGap ?? Infinity) * 1000) : cadence;
    for (let i = 0; i < order.length;) {
      const start = time[order[i]];
      let usable = false;
      do {
        usable = usable || Boolean(valid[order[i]]);
        i++;
      } while (i < order.length && time[order[i]] === start);
      if (usable) {
        intervals.push([start, Math.min(start + cap, time[order[i]] ?? range.to, range.to)]);
      }
    }
  }
  if (timed) {
    profile.spanMs = range.to - range.from;
    if (known) {
      profile.coverage = (100 * unionDuration(intervals)) / profile.spanMs;
    }
    if (Number.isFinite(latest)) {
      profile.ageMs = range.to - latest;
    }
  }
  if (total > 0) {
    const r = Math.min(1, Math.hypot(x, y) / total);
    profile.concentration = r;
    if (r > 1e-12) {
      profile.meanDirection = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
      profile.deviation = (Math.sqrt(-2 * Math.log(r)) * 180) / Math.PI;
    }
  }
  if (gusts.length) {
    gusts.sort((a, b) => a - b);
    const quantile = (p: number) => {
      const position = (gusts.length - 1) * p;
      const i = Math.floor(position);
      return gusts[i] + (position - i) * (gusts[Math.ceil(position)] - gusts[i]);
    };
    profile.gusts = {
      count: gusts.length,
      min: gusts[0],
      lower: quantile(0.25),
      median: quantile(0.5),
      upper: quantile(0.75),
      max: gusts[gusts.length - 1],
    };
  }
  return profile;
}
