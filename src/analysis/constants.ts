/**
 * The numbers that decide when a motor burn starts and stops. One definition is shared by
 * Burn Time, auto-trim, the anomaly check and (later) overlay normalisation, so changing
 * a value here changes all of them together. They become user settings in V4.
 *
 * Starting values approved by the owner (decision D-026); to be tuned on real noisy files.
 */
export interface DetectionOptions {
  /** A burn is on while thrust is above this fraction of the (spike-resistant) peak. */
  thresholdRatio: number
  /** Thrust must stay above the threshold this long to count as ignition (seconds). */
  minSustainedSec: number
  /** After ignition the burn only ends once thrust stays below this fraction of the threshold. */
  rearmFraction: number
  /** ...for at least this long (seconds). */
  endHoldSec: number
  /** Runs above the threshold shorter than this are treated as spikes (seconds). */
  minBurnSec: number
  /** Longest padding added around the burn by auto-trim (seconds). */
  paddingSec: number
}

export const DETECTION_DEFAULTS: DetectionOptions = {
  thresholdRatio: 0.05,
  minSustainedSec: 0.05,
  rearmFraction: 0.5,
  endHoldSec: 0.05,
  minBurnSec: 0.02,
  paddingSec: 2,
}
