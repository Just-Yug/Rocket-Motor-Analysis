import { maxOf, minOf } from '../shared/safeMath'

/**
 * Measures the "zero" level of a thrust recording: what the load cell reads before
 * ignition (and, where possible, after burnout), plus how noisy it is. Burn detection
 * measures its threshold above this level instead of above zero.
 */

export interface Baseline {
  /** Median thrust before ignition, or null when the recording has no quiet start. */
  pre: number | null
  /** Median thrust after burnout, or null when the recording has no quiet end. */
  post: number | null
  /** Noise level before ignition (1.4826 × median absolute deviation), 0 if unknown. */
  noiseSigma: number
  /** post − pre when both are known (slow drift of the sensor during the test). */
  drift: number | null
}

const MIN_SAMPLES = 5

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = sorted.length >> 1
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

export function analyzeBaseline(thrust: number[]): Baseline {
  const n = thrust.length
  const none: Baseline = { pre: null, post: null, noiseSigma: 0, drift: null }
  if (n < 2 * MIN_SAMPLES) return none

  const min = minOf(thrust)
  const max = maxOf(thrust)
  const range = max - min
  if (!(range > 0)) return none
  const level = min + 0.05 * range

  let firstAbove = 0
  while (firstAbove < n && thrust[firstAbove] < level) firstAbove++
  let lastAbove = n - 1
  while (lastAbove >= 0 && thrust[lastAbove] < level) lastAbove--
  if (firstAbove >= n) return none

  // Before ignition: at most the first 20 % of the recording.
  const preCount = Math.min(firstAbove, Math.floor(0.2 * n))
  let pre: number | null = null
  let noiseSigma = 0
  if (preCount >= MIN_SAMPLES) {
    const window = thrust.slice(0, preCount)
    pre = median(window)
    noiseSigma = 1.4826 * median(window.map((v) => Math.abs(v - (pre as number))))
  }

  // After burnout: at most the last 10 % of the recording.
  const postAvailable = n - 1 - lastAbove
  const postCount = Math.min(postAvailable, Math.floor(0.1 * n))
  let post: number | null = null
  if (postCount >= MIN_SAMPLES) post = median(thrust.slice(n - postCount))

  return { pre, post, noiseSigma, drift: pre !== null && post !== null ? post - pre : null }
}

/** Subtracts a baseline: a fixed offset, or a straight line from the pre to the post level. */
export function applyBaseline(thrust: number[], baseline: Baseline, mode: 'offset' | 'linear' = 'offset'): number[] {
  const pre = baseline.pre ?? 0
  if (mode === 'linear' && baseline.pre !== null && baseline.post !== null && thrust.length > 1) {
    const last = thrust.length - 1
    return thrust.map((v, i) => v - (baseline.pre as number) - ((baseline.post as number) - (baseline.pre as number)) * (i / last))
  }
  return thrust.map((v) => v - pre)
}
