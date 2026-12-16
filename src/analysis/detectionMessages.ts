import { makeDiagnostic } from '../shared/errors'
import type { Diagnostic, DiagnosticCode } from '../shared/errors'
import type { DetectFailure, DetectionResult } from './detectBurns'

/** The catalogue message that explains why no burn could be analysed. */
export function failureCode(failure: DetectFailure): DiagnosticCode {
  switch (failure) {
    case 'NO_DATA':
      return 'DETECT_NO_DATA'
    case 'FLAT':
      return 'DETECT_FLAT'
    case 'ONLY_SPIKES':
      return 'DETECT_ONLY_SPIKES'
    case 'BURN_TOO_SHORT':
      return 'DETECT_BURN_TOO_SHORT'
    default:
      return 'DETECT_NO_BURN'
  }
}

/** Messages about what burn detection found in a test (empty for a clean single burn). */
export function detectionDiagnostics(detection: DetectionResult, name: string): Diagnostic[] {
  if (detection.failure) return [makeDiagnostic(failureCode(detection.failure), { name })]
  const out: Diagnostic[] = []
  if (detection.notes.includes('RECORDING_STARTS_IN_BURN')) {
    out.push(makeDiagnostic('DETECT_RECORDING_STARTS_IN_BURN', { name }))
  }
  if (detection.notes.includes('RECORDING_ENDS_IN_BURN')) {
    out.push(makeDiagnostic('DETECT_RECORDING_ENDS_IN_BURN', { name }))
  }
  if (detection.burns.length > 1) {
    out.push(makeDiagnostic('DETECT_MULTIPLE_BURNS', { name, count: detection.burns.length, index: detection.selected + 1 }))
  }
  return out
}
