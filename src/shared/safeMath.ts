/**
 * Loop-based min/max helpers.
 *
 * Math.max(...array) passes every element as a separate function argument, which
 * throws "RangeError: Maximum call stack size exceeded" once the array is large
 * (roughly 100,000+ elements in most browsers). Real test-stand recordings can easily
 * be that long, so all code should use these helpers instead of spreading arrays.
 *
 * Like Math.max / Math.min, an empty input returns -Infinity / Infinity.
 * Unlike them, NaN entries are skipped instead of turning the whole result into NaN.
 */

export function maxOf(values: ArrayLike<number>): number {
  let max = -Infinity
  for (let i = 0; i < values.length; i++) {
    const v = values[i]
    if (v > max) max = v
  }
  return max
}

export function minOf(values: ArrayLike<number>): number {
  let min = Infinity
  for (let i = 0; i < values.length; i++) {
    const v = values[i]
    if (v < min) min = v
  }
  return min
}
