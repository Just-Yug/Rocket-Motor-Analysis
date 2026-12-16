import { maxOf } from './shared/safeMath'
import { DETECTION_DEFAULTS } from './analysis/constants'
import { detectBurns, medianStep } from './analysis/detectBurns'
import type { Burn, DetectionResult } from './analysis/detectBurns'
import type { Test } from './types'

// Counts only UPWARD crossings of a peak-thrust threshold (thrust rising from
// below the threshold to at/above it). Downward crossings are intentionally
// ignored — see SPEC.md §5 Calculations Reference for the rationale: a clean
// test has exactly one upward crossing (ignition); more than one indicates an
// anomaly such as a pre-ignition spike.
export function countUpwardCrossings(thrust: number[], thresholdRatio = 0.05): number {
  if (thrust.length < 2) return 0

  const peak = maxOf(thrust)
  const threshold = thresholdRatio * peak

  let count = 0
  let wasBelow = thrust[0] < threshold

  for (let i = 1; i < thrust.length; i++) {
    const isBelow = thrust[i] < threshold
    if (wasBelow && !isBelow) {
      count++
    }
    wasBelow = isBelow
  }

  return count
}

// Returns the time/thrust arrays restricted to a trim range (inclusive).
// A null trimRange means "use the full data" — no trimming applied.
export function applyTrim(
  time: number[],
  thrust: number[],
  trimRange: { start: number; end: number } | null
): { time: number[]; thrust: number[] } {
  if (!trimRange) {
    return { time, thrust }
  }

  const filteredTime: number[] = []
  const filteredThrust: number[] = []

  for (let i = 0; i < time.length; i++) {
    if (time[i] >= trimRange.start && time[i] <= trimRange.end) {
      filteredTime.push(time[i])
      filteredThrust.push(thrust[i])
    }
  }

  return { time: filteredTime, thrust: filteredThrust }
}

// Finds the ignition time (first point where thrust rises to/above the
// threshold) and burnout time (last point still at/above the threshold),
// using the same peak-thrust threshold convention as countUpwardCrossings.
// Returns null if no data point ever reaches the threshold.
export function findIgnitionAndBurnout(
  time: number[],
  thrust: number[],
  thresholdRatio = 0.05
): { ignition: number; burnout: number } | null {
  if (thrust.length === 0) return null

  const peak = maxOf(thrust)
  const threshold = thresholdRatio * peak

  let ignitionIdx = -1
  for (let i = 0; i < thrust.length; i++) {
    if (thrust[i] >= threshold) {
      ignitionIdx = i
      break
    }
  }

  let burnoutIdx = -1
  for (let i = thrust.length - 1; i >= 0; i--) {
    if (thrust[i] >= threshold) {
      burnoutIdx = i
      break
    }
  }

  if (ignitionIdx === -1 || burnoutIdx === -1) return null

  return { ignition: time[ignitionIdx], burnout: time[burnoutIdx] }
}

// The trim range for one burn: [ignition - pad, burnout + pad], clamped to the recorded data.
// The padding is at most paddingSeconds, and shorter for very short burns (half the burn
// length, but never less than 10 samples), so a 0.3 s motor does not get 2 s on each side.
export function rangeForBurn(
  time: number[],
  burn: Pick<Burn, 'ignition' | 'burnout'>,
  paddingSeconds = DETECTION_DEFAULTS.paddingSec
): { start: number; end: number } {
  const duration = burn.burnout - burn.ignition
  const pad = Math.min(paddingSeconds, Math.max(0.5 * duration, 10 * medianStep(time)))
  return {
    start: Math.max(time[0], burn.ignition - pad),
    end: Math.min(time[time.length - 1], burn.burnout + pad),
  }
}

// Builds an auto-trim range around the largest burn found by detectBurns(). Returns null
// if no burn can be found (e.g. thrust never rises above the ignition threshold).
export function autoTrimRange(
  time: number[],
  thrust: number[],
  paddingSeconds = DETECTION_DEFAULTS.paddingSec,
  thresholdRatio = DETECTION_DEFAULTS.thresholdRatio
): { start: number; end: number } | null {
  const detection = detectBurns(time, thrust, { thresholdRatio })
  const burn = detection.burns[detection.selected]
  if (!burn) return null
  return rangeForBurn(time, burn, paddingSeconds)
}

// Trapezoidal numerical integration of thrust over time -> Total Impulse (N·s)
export function trapezoidalIntegral(time: number[], thrust: number[]): number {
  let total = 0
  for (let i = 1; i < time.length; i++) {
    const dt = time[i] - time[i - 1]
    total += 0.5 * (thrust[i] + thrust[i - 1]) * dt
  }
  return total
}

// Sustained-threshold ignition detection: a crossing only counts once thrust
// stays at/above the threshold continuously for minDurationSeconds. This
// prevents brief rig noise/transients from being mistaken for ignition.
// Default 50ms per SPEC.md §5. Burnout intentionally does NOT use this
// sustained check (see SPEC.md — the sustained requirement is specifically
// for ignition/burn-start detection).
export function findSustainedIgnition(
  time: number[],
  thrust: number[],
  thresholdRatio = 0.05,
  minDurationSeconds = 0.05
): number | null {
  if (thrust.length === 0) return null
  const peak = maxOf(thrust)
  const threshold = thresholdRatio * peak

  for (let i = 0; i < thrust.length; i++) {
    if (thrust[i] < threshold) continue

    const targetTime = time[i] + minDurationSeconds
    let sustained = true
    let j = i
    while (j < thrust.length && time[j] <= targetTime) {
      if (thrust[j] < threshold) {
        sustained = false
        break
      }
      j++
    }

    if (sustained) return time[i]
  }

  return null
}

// Standard NAR/Tripoli impulse-class letter banding. Each class's upper
// bound doubles the previous one; returns the first class whose upper
// bound is >= the given Total Impulse.
const IMPULSE_CLASS_BANDS: { label: string; upper: number }[] = [
  { label: '1/4A', upper: 0.625 },
  { label: '1/2A', upper: 1.25 },
  { label: 'A', upper: 2.5 },
  { label: 'B', upper: 5 },
  { label: 'C', upper: 10 },
  { label: 'D', upper: 20 },
  { label: 'E', upper: 40 },
  { label: 'F', upper: 80 },
  { label: 'G', upper: 160 },
  { label: 'H', upper: 320 },
  { label: 'I', upper: 640 },
  { label: 'J', upper: 1280 },
  { label: 'K', upper: 2560 },
  { label: 'L', upper: 5120 },
  { label: 'M', upper: 10240 },
  { label: 'N', upper: 20480 },
  { label: 'O', upper: 40960 },
]

export function classifyMotor(totalImpulse: number): string {
  for (const band of IMPULSE_CLASS_BANDS) {
    if (totalImpulse <= band.upper) return band.label
  }
  return 'O+' // beyond the largest defined hobby-rocketry class
}

// V1: "<letter><rounded average thrust>", e.g. "C6". V4 will append
// "-<ejectionDelay>" once that metadata field exists (Test Metadata Panel).
export function buildMotorDesignation(
  classification: string,
  averageThrust: number,
  ejectionDelay?: number
): string {
  const base = `${classification}${Math.round(averageThrust)}`
  return ejectionDelay !== undefined ? `${base}-${ejectionDelay}` : base
}

export interface TestMetrics {
  totalImpulse: number
  peakThrust: number
  averageThrust: number
  burnTime: number
  motorClassification: string
  motorDesignation: string
}

// Slices time/thrust down to exactly the ignition-to-burnout burn window of the largest
// burn found by detectBurns(). This is distinct from the caller's trim range: trimming
// controls what data EXISTS for the test (it may include a few seconds of padding for
// visual context); this window controls what data actually COUNTS for burn-specific
// metrics like Total Impulse and Peak Thrust.
export function getBurnWindow(
  time: number[],
  thrust: number[],
  thresholdRatio = DETECTION_DEFAULTS.thresholdRatio,
  minDurationSeconds = DETECTION_DEFAULTS.minSustainedSec
): { time: number[]; thrust: number[]; ignition: number; burnout: number } | null {
  const detection = detectBurns(time, thrust, { thresholdRatio, minSustainedSec: minDurationSeconds })
  return windowOfBurn(time, thrust, detection.burns[detection.selected])
}

function windowOfBurn(
  time: number[],
  thrust: number[],
  burn: Burn | undefined
): { time: number[]; thrust: number[]; ignition: number; burnout: number } | null {
  if (!burn) return null
  const windowTime = time.slice(burn.startIndex, burn.endIndex + 1)
  const windowThrust = thrust.slice(burn.startIndex, burn.endIndex + 1)
  if (windowTime.length < 2) return null
  return { time: windowTime, thrust: windowThrust, ignition: burn.ignition, burnout: burn.burnout }
}

// Computes the core metrics from a test's TRIMMED data (per SPEC.md §5 "Trim precedence").
// Total Impulse and Peak Thrust are further restricted to the ignition-to-burnout burn
// window of the largest burn within that data — see getBurnWindow() — so padding seconds
// included by a trim do not skew them. Returns null if metrics can't be meaningfully
// computed (e.g. thrust never reaches the ignition threshold).
export function computeMetrics(time: number[], thrust: number[]): TestMetrics | null {
  return metricsFromDetection(time, thrust, detectBurns(time, thrust))
}

function metricsFromDetection(time: number[], thrust: number[], detection: DetectionResult): TestMetrics | null {
  if (time.length < 2) return null

  const burnWindow = windowOfBurn(time, thrust, detection.burns[detection.selected])
  if (!burnWindow) return null

  const { time: burnWindowTime, thrust: burnWindowThrust, ignition, burnout } = burnWindow

  const peakThrust = maxOf(burnWindowThrust)
  const totalImpulse = trapezoidalIntegral(burnWindowTime, burnWindowThrust)
  const burnTime = burnout - ignition
  if (burnTime <= 0) return null

  const averageThrust = totalImpulse / burnTime
  const motorClassification = classifyMotor(totalImpulse)
  const motorDesignation = buildMotorDesignation(motorClassification, averageThrust)

  return {
    totalImpulse,
    peakThrust,
    averageThrust,
    burnTime,
    motorClassification,
    motorDesignation,
  }
}

export interface TestAnalysis {
  /** The test's trimmed data, which everything below was computed from. */
  time: number[]
  thrust: number[]
  detection: DetectionResult
  metrics: TestMetrics | null
}

// Trims a test, finds its burn(s) and computes the metrics, keeping the detection result
// so callers can explain why metrics are missing or which burn was used.
export function analyzeTest(test: Pick<Test, 'time' | 'thrust' | 'trimRange'>): TestAnalysis {
  const { time, thrust } = applyTrim(test.time, test.thrust, test.trimRange)
  const detection = detectBurns(time, thrust)
  return { time, thrust, detection, metrics: metricsFromDetection(time, thrust, detection) }
}
