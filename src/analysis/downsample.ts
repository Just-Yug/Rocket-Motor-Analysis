/**
 * Thins a long recording to a few thousand points for drawing. Plotly slows down badly
 * above roughly ten thousand points per line, and a 300,000-sample file would freeze the
 * page. Only the picture is thinned: metrics always use every sample.
 *
 * The method is "largest triangle three buckets" (LTTB): the recording is cut into equal
 * buckets and from each one the sample that keeps the visible shape is kept. The first
 * sample, the last sample and the highest sample are always kept.
 */

/** How many points one line is allowed to have on screen. */
export const MAX_PLOT_POINTS = 5000

function lttbCore(x: ArrayLike<number>, y: ArrayLike<number>, n: number, threshold: number): number[] {
  const sampled: number[] = [0]
  const every = (n - 2) / (threshold - 2)
  let a = 0
  for (let i = 0; i < threshold - 2; i++) {
    // Average of the next bucket: the third corner of the triangle.
    const avgStart = Math.floor((i + 1) * every) + 1
    const avgEnd = Math.min(Math.floor((i + 2) * every) + 1, n)
    let avgX = 0
    let avgY = 0
    for (let j = avgStart; j < avgEnd; j++) {
      avgX += x[j]
      avgY += y[j]
    }
    const avgLen = Math.max(1, avgEnd - avgStart)
    avgX /= avgLen
    avgY /= avgLen

    // Pick the sample of this bucket that makes the biggest triangle with the last pick.
    const start = Math.floor(i * every) + 1
    const end = Math.floor((i + 1) * every) + 1
    const ax = x[a]
    const ay = y[a]
    let maxArea = -1
    let next = start
    for (let j = start; j < end; j++) {
      const area = Math.abs((ax - avgX) * (y[j] - ay) - (ax - x[j]) * (avgY - ay))
      if (area > maxArea) {
        maxArea = area
        next = j
      }
    }
    sampled.push(next)
    a = next
  }
  sampled.push(n - 1)
  return sampled
}

/**
 * Indices (in increasing order) of at most `maxPoints` samples that keep the shape of
 * the curve. Always contains the first sample, the last sample and the highest sample.
 */
export function lttb(x: ArrayLike<number>, y: ArrayLike<number>, maxPoints = MAX_PLOT_POINTS): number[] {
  const n = Math.min(x.length, y.length)
  const limit = Math.max(3, Math.floor(maxPoints))
  if (n <= limit) return Array.from({ length: n }, (_, i) => i)

  let peak = 0
  for (let i = 1; i < n; i++) if (y[i] > y[peak]) peak = i

  // Leave one place free for the peak, in case the buckets miss it.
  const picked = lttbCore(x, y, n, limit - 1)
  if (!picked.includes(peak)) {
    let at = picked.findIndex((i) => i > peak)
    if (at < 0) at = picked.length
    picked.splice(at, 0, peak)
  }
  return picked
}

/** The slice [lo, hi) of a sorted `x` that covers [min, max], plus one sample either side. */
export function indexRange(x: ArrayLike<number>, min: number, max: number): [number, number] {
  const n = x.length
  let lo = 0
  let hi = n
  // first index with x >= min
  let a = 0
  let b = n
  while (a < b) {
    const mid = (a + b) >> 1
    if (x[mid] < min) a = mid + 1
    else b = mid
  }
  lo = Math.max(0, a - 1)
  // first index with x > max
  a = 0
  b = n
  while (a < b) {
    const mid = (a + b) >> 1
    if (x[mid] <= max) a = mid + 1
    else b = mid
  }
  hi = Math.min(n, a + 1)
  return [lo, Math.max(lo, hi)]
}

/**
 * The points to draw: the whole recording, or only the part inside `range` (so zooming in
 * shows the detail again), thinned to at most `maxPoints`. Every point returned is a real
 * sample, so hover values stay exact.
 */
export function downsampleView(
  x: number[],
  y: number[],
  maxPoints = MAX_PLOT_POINTS,
  range?: { min: number; max: number },
): { x: number[]; y: number[] } {
  let lo = 0
  let hi = Math.min(x.length, y.length)
  if (range) [lo, hi] = indexRange(x, range.min, range.max)
  const sx = lo === 0 && hi === x.length ? x : x.slice(lo, hi)
  const sy = lo === 0 && hi === y.length ? y : y.slice(lo, hi)
  if (sx.length <= maxPoints) return { x: sx, y: sy }
  const picked = lttb(sx, sy, maxPoints)
  return { x: picked.map((i) => sx[i]), y: picked.map((i) => sy[i]) }
}
