/**
 * Turns the cells of a time column into seconds. Handles plain numbers in several units,
 * Unix time, Excel date/time numbers, and written dates and clock times in the common
 * layouts (date first or last, ISO or day/month/year, 24-hour or AM/PM, mm:ss.fff). No
 * guessing through Date.parse, which would turn junk text into dates.
 */

export type TimeMode = 's' | 'ms' | 'us' | 'min' | 'clock' | 'excelDays' | 'epochS' | 'epochMs' | 'rate'

export interface ParsedTimes {
  /** Seconds for each cell; NaN where the cell could not be read. */
  seconds: number[]
  /** How many times a clock-time-only column passed midnight. */
  rollovers: number
}

export interface ParsedCell {
  seconds: number
  kind: 'elapsed' | 'timeOfDay' | 'dateTime'
}

const ELAPSED = /^(\d{1,3}):(\d{2})(?:[.,](\d+))?$/
const CLOCK = /(\d{1,2}):(\d{2}):(\d{2})(?:[.,](\d+))?(?:\s*([AaPp])\.?[Mm]\.?)?/
const ISO_DATE = /(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/
const LOCAL_DATE = /(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/

const NUMERIC_FACTORS: Record<Exclude<TimeMode, 'clock' | 'rate'>, number> = {
  s: 1,
  ms: 1e-3,
  us: 1e-6,
  min: 60,
  excelDays: 86400,
  epochS: 1,
  epochMs: 1e-3,
}

function fraction(digits: string | undefined): number {
  return digits ? Number('0.' + digits) : 0
}

function utcDays(y: number, month: number, day: number): number | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  return Date.UTC(y, month - 1, day) / 86400000
}

/** Day/month/year or month/day/year, judged from the cells themselves. */
export function detectDateOrder(cells: string[]): 'DMY' | 'MDY' {
  const end = Math.min(cells.length, 500)
  let secondOver12 = false
  for (let i = 0; i < end; i++) {
    const m = LOCAL_DATE.exec(cells[i] ?? '')
    if (!m) continue
    if (Number(m[1]) > 12) return 'DMY'
    if (Number(m[2]) > 12) secondOver12 = true
  }
  return secondOver12 ? 'MDY' : 'DMY'
}

export function parseClockCell(raw: string, order: 'DMY' | 'MDY' = 'DMY'): ParsedCell | null {
  const s = raw.trim()
  if (s === '') return null

  const e = ELAPSED.exec(s)
  if (e) return { seconds: Number(e[1]) * 60 + Number(e[2]) + fraction(e[3]), kind: 'elapsed' }

  const m = CLOCK.exec(s)
  if (!m) return null
  let h = Number(m[1])
  const min = Number(m[2])
  const sec = Number(m[3]) + fraction(m[4])
  const ampm = m[5]?.toLowerCase()
  if (ampm === 'p' && h < 12) h += 12
  if (ampm === 'a' && h === 12) h = 0
  if (h > 23 || min > 59 || sec >= 61) return null
  const timeOfDay = h * 3600 + min * 60 + sec

  const rest = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length)
  let days: number | null = null
  const iso = ISO_DATE.exec(rest)
  if (iso) {
    days = utcDays(Number(iso[1]), Number(iso[2]), Number(iso[3]))
  } else {
    const local = LOCAL_DATE.exec(rest)
    if (local) {
      const a = Number(local[1])
      const b = Number(local[2])
      days = order === 'DMY' ? utcDays(Number(local[3]), b, a) : utcDays(Number(local[3]), a, b)
    }
  }
  if (days !== null) return { seconds: days * 86400 + timeOfDay, kind: 'dateTime' }
  return { seconds: timeOfDay, kind: 'timeOfDay' }
}

function numberOrNaN(cell: string | undefined): number {
  if (cell === undefined) return NaN
  const t = cell.trim()
  if (t === '') return NaN
  const n = Number(t)
  return Number.isFinite(n) ? n : NaN
}

export function parseTimeColumn(cells: string[], mode: Exclude<TimeMode, 'rate'>): ParsedTimes {
  const seconds: number[] = new Array(cells.length)

  if (mode !== 'clock') {
    const factor = NUMERIC_FACTORS[mode]
    for (let i = 0; i < cells.length; i++) seconds[i] = numberOrNaN(cells[i]) * factor
    return { seconds, rollovers: 0 }
  }

  const order = detectDateOrder(cells)
  let offset = 0
  let previous: number | null = null
  let rollovers = 0
  for (let i = 0; i < cells.length; i++) {
    const parsed = parseClockCell(cells[i] ?? '', order)
    if (!parsed) {
      seconds[i] = NaN
      continue
    }
    let value = parsed.seconds
    if (parsed.kind === 'timeOfDay') {
      value += offset
      // A clock time that jumps back by more than half a day has passed midnight.
      if (previous !== null && value < previous - 43200) {
        offset += 86400
        value += 86400
        rollovers++
      }
      previous = value
    }
    seconds[i] = value
  }
  return { seconds, rollovers }
}
