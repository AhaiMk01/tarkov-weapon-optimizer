export interface AxisScale {
  domain: [number, number];
  ticks: number[];
}

const ERGO_CAP = 100;
const STEPS = [0.5, 1, 2, 5, 10, 20, 50];
const MAX_INTERVALS = 6;

/** Recharts' own rounding runs the axis to 105 for a point at 100. */
export function ergoAxisOf(values: readonly number[]): AxisScale {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const boundsOf = (step: number): [number, number] => {
    const high = Math.min(ERGO_CAP, Math.ceil(max / step) * step);
    const low = Math.floor(min / step) * step;
    return low < high ? [low, high] : [high - step, high];
  };
  const step = STEPS.find(s => { const [low, high] = boundsOf(s); return (high - low) / s <= MAX_INTERVALS; }) ?? STEPS[STEPS.length - 1];
  const [low, high] = boundsOf(step);
  return { domain: [low, high], ticks: Array.from({ length: Math.round((high - low) / step) + 1 }, (_, i) => low + i * step) };
}
