import { maxOf } from '../shared/safeMath'
import { analyzeBaseline } from './baseline'
import type { Baseline } from './baseline'
import { DETECTION_DEFAULTS } from './constants'
import type { DetectionOptions } from './constants'

/**
 * Finds the burn(s) in a thrust recording. Replaces the simple "count upward crossings"
 * rule with one that survives real load-cell data:
 *  - the threshold is measured above the pre-ignition baseline, not above zero;
 *  - the peak that sets the threshold ignores spikes shorter than the sustained time;
 *  - a burn only ends when thrust stays below half the threshold (hysteresis), so a noisy
 *    tail hovering near the threshold does not create false extra burns;
 *  - several separate burns are all reported, with the largest one selected;
 *  - when nothing can be analysed, the result says why.
 * On a clean single burn it gives exactly the same ignition and burnout as the V1 rule.
 */

export interface Burn {
  /** Index of the first sample of the burn (ignition) and of the burnout sample. */
  startIndex: number
  endIndex: number
  ignition: number
  burnout: number
  /** Highest thrust in the burn (raw, not baseline-corrected). */
  peak: number
  /** Impulse above the baseline, used to compare burns (N·s). */
  impulse: number
}

export interface Spike {
  startIndex: number
  endIndex: number
  /** Height above the baseline. */
  peak: number
}

export type DetectFailure = 'NO_DATA' | 'FLAT' | 'NO_BURN' | 'ONLY_SPIKES' | 'BURN_TOO_SHORT'
export type DetectNote = 'RECORDING_STARTS_IN_BURN' | 'RECORDING_ENDS_IN_BURN' | 'PRE_IGNITION_SPIKE'

export interface DetectionResult {
  burns: Burn[]
  spikes: Spike[]
  /** Index into `burns` of the largest burn, or -1 when there is none. */
  selected: number
  baseline: Baseline
  /** The spike-resistant peak above the baseline, and the threshold derived from it. */
  peak: number
  threshold: number
  notes: DetectNote[]
  failure?: DetectFailure
}

const EPS = 1e-9

/** Median of the positive steps between samples (0 if there are none). */
export function medianStep(time: number[]): number {
  const steps: number[] = []
  for (let i = 1; i < time.length; i++) {
    const d = time[i] - time[i - 1]
    if (d > 0) steps.push(d)
  }
  if (steps.length === 0) return 0
  const sorted = Float64Array.from(steps).sort()
  return sorted[sorted.length >> 1]
}

/** Highest value of the "running minimum" over `w` samples: spikes shorter than w cannot raise it. */
function erodedMax(values: number[], w: number): number {
  if (w <= 1 || values.length < w) return maxOf(values)
  const deque: number[] = []
  let head = 0
  let best = -Infinity
  for (let k = 0; k < values.length; k++) {
    while (deque.length > head && values[deque[deque.length - 1]] >= values[k]) deque.pop()
    deque.push(k)
    if (deque[head] <= k - w) head++
    if (k >= w - 1) best = Math.max(best, values[deque[head]])
  }
  return best
}

/** Highest value inside runs above `level` that last long enough to count as sustained. */
function sustainedPeak(s: number[], time: number[], level: number, minSustainedSec: number, fallback: number): number {
  const n = s.length
  let best = -Infinity
  let i = 0
  while (i < n) {
    if (!(s[i] >= level)) {
      i++
      continue
    }
    let j = i
    let top = s[i]
    while (j + 1 < n && s[j + 1] >= level) {
      j++
      if (s[j] > top) top = s[j]
    }
    if (j === n - 1 || time[j + 1] > time[i] + minSustainedSec + EPS) best = Math.max(best, top)
    i = j + 1
  }
  return best > 0 ? best : fallback
}

function empty(failure: DetectFailure, baseline: Baseline, peak = 0, threshold = 0): DetectionResult {
  return { burns: [], spikes: [], selected: -1, baseline, peak, threshold, notes: [], failure }
}

export function detectBurns(
  time: number[],
  thrust: number[],
  options: Partial<DetectionOptions> = {},
): DetectionResult {
  const opts: DetectionOptions = { ...DETECTION_DEFAULTS, ...options }
  const n = Math.min(time.length, thrust.length)
  const noBaseline: Baseline = { pre: null, post: null, noiseSigma: 0, drift: null }
  if (n === 0) return empty('NO_DATA', noBaseline)

  const baseline = analyzeBaseline(thrust)
  const pre = baseline.pre ?? 0
  const s = new Array<number>(n)
  let smax = -Infinity
  let smin = Infinity
  for (let i = 0; i < n; i++) {
    const v = thrust[i] - pre
    s[i] = v
    if (v > smax) smax = v
    if (v < smin) smin = v
  }
  if (!Number.isFinite(smax) || !Number.isFinite(smin)) return empty('NO_DATA', baseline)
  if (!(smax - smin > 0)) return empty('FLAT', baseline)

  const dt = medianStep(time)
  // Samples that fall inside the sustained time (inclusive), as in the V1 rule.
  const w = dt > 0 ? Math.floor(opts.minSustainedSec / dt + EPS) + 1 : 1
  const roughPeak = erodedMax(s, w)
  if (!(roughPeak > 0)) return empty(smax > 0 ? 'ONLY_SPIKES' : 'NO_BURN', baseline, roughPeak)
  // The true peak of the sustained part: exact for a real burn, never raised by a spike.
  const peak = sustainedPeak(s, time, opts.thresholdRatio * roughPeak, opts.minSustainedSec, roughPeak)

  const threshold = opts.thresholdRatio * peak
  const rearm = opts.rearmFraction * threshold

  const burns: Burn[] = []
  const spikes: Spike[] = []
  let tooShort = false

  let i = 0
  while (i < n) {
    if (!(s[i] >= threshold)) {
      i++
      continue
    }
    let j = i
    while (j + 1 < n && s[j + 1] >= threshold) j++

    // Sustained, as in V1: every sample within the sustained time after the first one is above.
    const sustained = j === n - 1 || time[j + 1] > time[i] + opts.minSustainedSec + EPS
    if (!sustained) {
      let sp = -Infinity
      for (let k = i; k <= j; k++) if (s[k] > sp) sp = s[k]
      spikes.push({ startIndex: i, endIndex: j, peak: sp })
      i = j + 1
      continue
    }

    // Follow the burn until thrust has stayed below the re-arm level for the hold time.
    let lastAbove = j
    let k = j + 1
    let belowStart = -1
    while (k < n) {
      if (s[k] >= threshold) {
        lastAbove = k
        belowStart = -1
      } else if (s[k] >= rearm) {
        belowStart = -1
      } else {
        if (belowStart < 0) belowStart = k
        if (time[k] - time[belowStart] >= opts.endHoldSec - EPS) break
      }
      k++
    }

    const samples = lastAbove - i + 1
    const duration = time[lastAbove] - time[i]
    if (samples < 2 || duration < opts.minBurnSec) {
      // Too short to be a burn: a spike. A single sample cannot be integrated at all.
      if (samples < 2) tooShort = true
      let sp = -Infinity
      for (let q = i; q <= lastAbove; q++) if (s[q] > sp) sp = s[q]
      spikes.push({ startIndex: i, endIndex: lastAbove, peak: sp })
    } else {
      let rawPeak = -Infinity
      let impulse = 0
      for (let q = i; q <= lastAbove; q++) {
        if (thrust[q] > rawPeak) rawPeak = thrust[q]
        if (q > i) impulse += 0.5 * (s[q] + s[q - 1]) * (time[q] - time[q - 1])
      }
      burns.push({ startIndex: i, endIndex: lastAbove, ignition: time[i], burnout: time[lastAbove], peak: rawPeak, impulse })
    }
    i = Math.max(k, lastAbove + 1)
  }

  const notes: DetectNote[] = []
  let selected = -1
  if (burns.length > 0) {
    selected = 0
    for (let b = 1; b < burns.length; b++) if (burns[b].impulse > burns[selected].impulse) selected = b
    if (burns[0].startIndex === 0) notes.push('RECORDING_STARTS_IN_BURN')
    if (burns[burns.length - 1].endIndex === n - 1) notes.push('RECORDING_ENDS_IN_BURN')
    if (spikes.some((sp) => sp.endIndex < burns[0].startIndex)) notes.push('PRE_IGNITION_SPIKE')
  }

  let failure: DetectFailure | undefined
  if (burns.length === 0) {
    failure = tooShort ? 'BURN_TOO_SHORT' : spikes.length > 0 ? 'ONLY_SPIKES' : 'NO_BURN'
  }
  return { burns, spikes, selected, baseline, peak, threshold, notes, failure }
}
