const TICK_STEPS = [0.2, 0.5, 1, 2, 5, 10, 20];

export interface ChartScale {
  low: number;
  high: number;
  /** Round values for the gridlines, lowest first; the first and last bound the scale. */
  ticks: number[];
}

/**
 * A scale for body numbers such as weight or a waist: not anchored at zero, because they
 * move by a few percent and the change is what a chart of them is for. It takes the
 * smallest round step that covers the range in at most three intervals.
 */
export function chartScale(min: number, max: number): ChartScale {
  const step = TICK_STEPS.find((s) => (max - min) / s <= 3) ?? TICK_STEPS[TICK_STEPS.length - 1];
  let low = Math.floor(min / step + 1e-9) * step;
  let high = Math.ceil(max / step - 1e-9) * step;
  if (high - low < step) {
    // A flat line sits in the middle rather than on an edge.
    low -= step;
    high += step;
  }
  const count = Math.round((high - low) / step);
  const ticks = Array.from({ length: count + 1 }, (_, i) => round1(low + i * step));
  return { low, high, ticks };
}

/** Position of a value on the scale, 0 at the bottom and 1 at the top. */
export const scaleY = (scale: ChartScale, value: number) =>
  (value - scale.low) / (scale.high - scale.low);

export const round1 = (n: number) => Math.round(n * 10) / 10;
