// Medians with 95% confidence intervals from order statistics, which assume nothing about the distribution.

/** A difference this small is called a tie even when it is steady: code layout alone can cause it. */
const SAME = 1.05;

export function quantile(values, q) {
  const sorted = values.toSorted((a, b) => a - b);
  const at = (sorted.length - 1) * q;
  const low = Math.floor(at);
  return sorted[low] + (sorted[Math.ceil(at)] - sorted[low]) * (at - low);
}

export const median = (values) => quantile(values, 0.5);

/** The narrowest pair of order statistics that covers the median with at least 95% confidence. */
export function interval(values) {
  const sorted = values.toSorted((a, b) => a - b);
  const n = sorted.length;
  let skip = 0;
  let tail = 0.5 ** n;
  let term = tail;
  for (let k = 1; k < n / 2; k++) {
    term *= (n - k + 1) / k;
    if (2 * (tail + term) > 0.05) break;
    tail += term;
    skip = k;
  }
  // `tail` is the chance that at most `skip` samples fall on one side of the median.
  return [sorted[skip], sorted[n - 1 - skip]];
}

export const summary = (values) => ({ median: median(values), p95: quantile(values, 0.95), interval: interval(values) });

/** How many times as long `other` takes as `mine`, from samples taken next to each other. */
export function compare(mine, other) {
  const ratios = mine.map((value, i) => other[i] / value);
  const [low, high] = interval(ratios);
  const verdict = low > SAME ? "faster" : high < 1 / SAME ? "slower" : "tie";
  return { ratio: median(ratios), interval: [low, high], verdict };
}
