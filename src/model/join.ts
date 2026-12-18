export interface JoinSide {
  length: number;
  time?: Float64Array;
  keys: Map<string, ArrayLike<unknown>>;
}

export interface JoinResult {
  a: number[];
  b: number[];
  method: JoinMethod;
  keyNames: string[];
  unjoined: number;
  toleranceMs: number;
  warnings: string[];
}

export type JoinMethod = 'key' | 'time' | 'position';

export function medianInterval(time: ArrayLike<number> | undefined): number | undefined {
  if (!time) {
    return undefined;
  }

  const finiteTimes: number[] = [];

  for (let index = 0; index < time.length; index += 1) {
    if (Number.isFinite(time[index])) {
      finiteTimes.push(time[index]);
    }
  }

  finiteTimes.sort((left, right) => left - right);
  const intervals: number[] = [];

  for (let index = 1; index < finiteTimes.length; index += 1) {
    const interval = finiteTimes[index] - finiteTimes[index - 1];

    if (interval > 0) {
      intervals.push(interval);
    }
  }

  if (intervals.length === 0) {
    return undefined;
  }

  intervals.sort((left, right) => left - right);
  const middle = intervals.length >> 1;

  return intervals.length % 2 ? intervals[middle] : (intervals[middle - 1] + intervals[middle]) / 2;
}

function keyOf(columns: Array<ArrayLike<unknown>>, index: number): string {
  let key = '';

  for (const column of columns) {
    key += String(column[index]) + '\u0001';
  }

  return key;
}

function groupIndicesByKey(columns: Array<ArrayLike<unknown>>, length: number): Map<string, number[]> {
  const groups = new Map<string, number[]>();

  for (let index = 0; index < length; index += 1) {
    const key = keyOf(columns, index);
    const group = groups.get(key);

    if (group) {
      group.push(index);
    } else {
      groups.set(key, [index]);
    }
  }

  return groups;
}

function nearestIndexByTime(sortedIndices: number[], sortedTimes: Float64Array, target: number): number {
  let low = 0;
  let high = sortedIndices.length - 1;

  while (low < high) {
    const middle = (low + high) >> 1;

    if (sortedTimes[sortedIndices[middle]] < target) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }

  let best = sortedIndices[low];

  if (low > 0) {
    const previous = sortedIndices[low - 1];

    if (Math.abs(sortedTimes[previous] - target) <= Math.abs(sortedTimes[best] - target)) {
      best = previous;
    }
  }

  return best;
}

function timeJoin(
  leftIndices: number[],
  rightIndices: number[],
  leftTime: Float64Array,
  rightTime: Float64Array,
  tolerance: number,
  pairs: { a: number[]; b: number[] }
): number {
  const exactMatches = new Map<number, number[]>();
  const sortedRightIndices: number[] = [];

  for (const index of rightIndices) {
    const timestamp = rightTime[index];

    if (!Number.isFinite(timestamp)) {
      continue;
    }

    sortedRightIndices.push(index);
    const matches = exactMatches.get(timestamp);

    if (matches) {
      matches.push(index);
    } else {
      exactMatches.set(timestamp, [index]);
    }
  }

  sortedRightIndices.sort((left, right) => rightTime[left] - rightTime[right]);
  const usedCounts = new Map<number, number>();
  const pending: number[] = [];
  let unjoined = 0;

  for (const index of leftIndices) {
    const timestamp = leftTime[index];

    if (!Number.isFinite(timestamp)) {
      unjoined += 1;
      continue;
    }

    const matches = exactMatches.get(timestamp);
    const used = usedCounts.get(timestamp) ?? 0;

    if (matches && used < matches.length) {
      pairs.a.push(index);
      pairs.b.push(matches[used]);
      usedCounts.set(timestamp, used + 1);
    } else {
      pending.push(index);
    }
  }

  for (const index of pending) {
    const timestamp = leftTime[index];
    const candidate =
      tolerance > 0 && sortedRightIndices.length > 0
        ? nearestIndexByTime(sortedRightIndices, rightTime, timestamp)
        : undefined;

    if (candidate !== undefined && Math.abs(rightTime[candidate] - timestamp) <= tolerance) {
      pairs.a.push(index);
      pairs.b.push(candidate);
    } else {
      unjoined += 1;
    }
  }

  return unjoined;
}

function indexRange(length: number): number[] {
  return Array.from({ length }, (_, index) => index);
}

function joinByKey(
  left: JoinSide,
  right: JoinSide,
  keyNames: string[],
  tolerance: number,
  pairs: { a: number[]; b: number[] }
): number {
  const leftColumns = keyNames.map((key) => left.keys.get(key)!);
  const rightColumns = keyNames.map((key) => right.keys.get(key)!);
  const leftGroups = groupIndicesByKey(leftColumns, left.length);
  const rightGroups = groupIndicesByKey(rightColumns, right.length);
  const hasTime = left.time !== undefined && right.time !== undefined;
  let unjoined = 0;

  for (const [key, leftIndices] of leftGroups) {
    const rightIndices = rightGroups.get(key);

    if (!rightIndices) {
      unjoined += leftIndices.length;
    } else if (hasTime) {
      unjoined += timeJoin(leftIndices, rightIndices, left.time!, right.time!, tolerance, pairs);
    } else {
      const pairCount = Math.min(leftIndices.length, rightIndices.length);

      for (let pair = 0; pair < pairCount; pair += 1) {
        pairs.a.push(leftIndices[pair]);
        pairs.b.push(rightIndices[pair]);
      }

      unjoined += leftIndices.length - pairCount;
    }
  }

  return unjoined;
}

function joinByPosition(left: JoinSide, right: JoinSide, warnings: string[]): { a: number[]; b: number[] } {
  if (left.length !== right.length) {
    warnings.push(
      `The speed and direction fields have different lengths (${left.length} vs ${right.length}) and share no time or key field, so the panel joins them by row position and ignores the extra rows.`
    );
  }

  const pairCount = Math.min(left.length, right.length);

  return {
    a: indexRange(pairCount),
    b: indexRange(pairCount),
  };
}

function sortByLeftIndex(pairs: { a: number[]; b: number[] }): { a: number[]; b: number[] } {
  const order = pairs.a.map((_, index) => index).sort((left, right) => pairs.a[left] - pairs.a[right]);

  return {
    a: order.map((index) => pairs.a[index]),
    b: order.map((index) => pairs.b[index]),
  };
}

export function joinSides(left: JoinSide, right: JoinSide): JoinResult {
  const pairs = { a: [] as number[], b: [] as number[] };
  const warnings: string[] = [];
  const sharedKeys = [...left.keys.keys()].filter((key) => right.keys.has(key));
  const hasTime = !!left.time && !!right.time;
  let toleranceMs = 0;

  if (hasTime) {
    const leftInterval = medianInterval(left.time);
    const rightInterval = medianInterval(right.time);
    toleranceMs = Math.max(leftInterval ?? 0, rightInterval ?? 0) / 2;
  }

  let method: JoinMethod;
  let unjoined: number;

  if (sharedKeys.length > 0) {
    method = 'key';
    unjoined = joinByKey(left, right, sharedKeys, toleranceMs, pairs);
  } else if (hasTime) {
    method = 'time';
    unjoined = timeJoin(indexRange(left.length), indexRange(right.length), left.time!, right.time!, toleranceMs, pairs);
  } else {
    method = 'position';
    const positionJoin = joinByPosition(left, right, warnings);
    pairs.a.push(...positionJoin.a);
    pairs.b.push(...positionJoin.b);
    unjoined = Math.max(0, left.length - Math.min(left.length, right.length));
  }

  const sorted = sortByLeftIndex(pairs);

  if (left.length > 0 && sorted.a.length === 0) {
    warnings.push('The speed and direction frames could not be joined because no timestamps or keys match.');
  }

  return {
    a: sorted.a,
    b: sorted.b,
    method,
    keyNames: sharedKeys,
    unjoined,
    toleranceMs,
    warnings,
  };
}
