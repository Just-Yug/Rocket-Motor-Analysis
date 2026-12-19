# SPEC.md
## Rocket Motor Thrust Curve Plotter

**Status:** v1.2 — V1 feature set complete; Foundation Hardening (Section 11) in progress before V2 (Slices 0–5 done)
**Owner:** Project Lead / Coordinator (design, direction, and project management)
**Purpose of this document:** Single source of truth for what this application is, what it does, and how it should be built. Intended to guide AI-assisted development and any future contributors.

---

## 1. Overview

The Rocket Motor Thrust Curve Plotter is an open-source application for amateur rocketry hobbyists to analyze static-fire test data from experimental/amateur rocket motors. Its core purpose is to plot **Thrust vs. Time** curves from test data (CSV/Excel, and later RASP `.eng` / RockSim `.rse` motor files), organize tests into "models" of identically-built motors (grouped under impulse-based motor "classes"), compute standard motor performance metrics, and export results in formats usable by common rocketry simulation tools.

The application ships as a single codebase with two deployment targets:
- A **web app**, usable directly in the browser
- A **downloadable desktop app** (Windows/Mac/Linux), for offline use, faster local processing, and full local file access

It is developed and released as **open source** (MIT license).

---

## 2. Core Concepts / Glossary

| Term | Definition |
|---|---|
| **Test** | A single static-fire data recording of one motor: a time series of thrust (and optionally chamber pressure) values. |
| **Model** | A group of motors built identically — same casing, nozzle length, propellant amount, bulkhead powder amount, ramming increments, etc. Tests from motors of the same model are assumed to be statistically comparable. (Previously referred to as "series.") |
| **Class** | The impulse-based motor classification (e.g., "G", "H") that a model falls under, determined by its Total Impulse. Each class can contain multiple models. Every test also has its own class from its own Total Impulse; a model's class is the class of the Total Impulse of its **average curve**. |
| **Average Curve** | The point-by-point average of all tests belonging to a model, used as the representative performance profile for that motor design. |
| **Action Time** | The duration from ignition to the point where thrust drops to a negligible/zero value (may extend slightly beyond formal "burn time"). |
| **Burn Time** | The duration the propellant is actively burning, typically defined by a thrust threshold (e.g., 5% of peak). |
| **Total Impulse** | The integral of thrust over time (∫F dt) — total momentum imparted by the motor, in Newton-seconds. |
| **Specific Impulse (Isp)** | Total impulse divided by (propellant weight × standard gravity) — a measure of propellant efficiency, in seconds. |
| **Motor Classification** | The standard amateur/commercial rocketry letter class (e.g., "G", "H") derived from Total Impulse banding. |
| **Thrust Coefficient (Cf)** | A dimensionless measure of nozzle efficiency, relating thrust to chamber pressure and nozzle throat area. |
| **Mass Flow Rate (ṁ)** | The mass of solid propellant converted into exhaust gas per second (kg/s), given by ṁ = ρₚ · A_b · r, where ρₚ is propellant density, A_b is burn surface area, and r is propellant burn rate. |
| **Diagnostic** | A message shown to the user about a problem or noteworthy condition found while importing or analyzing a file. Three severities: **Error** (blocks the action), **Warning** (the user may continue after confirming), **Notice** (information only). See Section 6. |

---

## 3. Feature Tiers

Features are grouped into build phases. Each phase should be a functioning, demoable milestone.

### MVP (V1)
- Import test files (CSV or Excel); each imported file becomes its own test in the list
- CSV/Excel import mapping wizard
- Plot Thrust vs. Time for the selected test
- Trim/crop tool: applied to every imported test, not just anomalous ones. If the thrust signal crosses upward through the 5% peak-thrust threshold exactly once (a clean test), the app automatically applies a trim window of [ignition time − 2s, burnout time + 2s], clamped to the recorded data bounds, with no user prompt. If it crosses upward more than once (indicating a pre-ignition spike or other anomaly), the trim tool opens automatically and requires the user to confirm a range before the test is added. In both cases, the trim range can be reopened and manually adjusted at any time via a "Trim…" control, with dragable boundary handles or numeric input. Once set, only data inside the trim window is used for plotting and all calculations — data outside the trim window is excluded entirely, not just visually hidden
- Calculate and display: Total Impulse, Peak Thrust, Average Thrust, Burn Time, Motor Classification, Motor Designation
- Flat (non-hierarchical) list of imported test files, with the ability to remove/delete an imported test from the list
- Basic dark theme only

### Foundation Phase — Hardening Before V2 (Slices 0–7)
Between V1 and V2 the import and detection paths are hardened so that V2 is built on a reliable base. No new analysis features are added in this phase; the goal is that any reasonable test-data file either imports correctly or fails with a clear, actionable explanation. Scope, slice order, and status are tracked in **Section 11**. Summary:
- **Slice 0 — Safety net:** error boundary, central error/diagnostic catalogue, automated tests and CI, crash fixes
- **Slice 1 — Text reader:** robust parsing of delimited text (CSV/TSV/TXT/DAT/LOG): encodings, delimiters, quoting, headers, metadata lines
- **Slice 2 — Mapping wizard:** time modes and units, thrust units and calibration, preview, sanity report
- **Slice 3 — Excel:** sheet selection, serial dates, sparse rows, spreadsheet-library security fix (SheetJS's maintained build) and a committed `package-lock.json`
- **Slice 4 — Detection & trim:** robust burn detection, baseline handling, multi-burn files, touch-friendly trim handles
- **Slice 5 — Scale:** large-file handling, background parsing, downsampled plotting
- **Slice 6 — Saved mappings:** reuse a column mapping for files with the same layout
- **Slice 7 — Motor files:** RASP `.eng` and RockSim `.rse` import (deliberately last, after all CSV/Excel work is solid)

### V2 — Models, Classes & Multi-Plot
- Group tests into models
- Tests, models and settings are saved locally and survive reloads (IndexedDB)
- Group models into classes (by Total Impulse banding). Every test shows its own class; a model's class is the class of the Total Impulse of its average curve
- Model averaging → average curve (tests are aligned at ignition; after its own burnout a test counts as 0 N — see Section 5)
- Extended metrics: + Action Time and Specific Impulse. Propellant mass is entered (optionally) when creating a model; if left blank, it is the average of the propellant masses of the tests in the model. Thrust Coefficient moves to V3 because it needs pressure data
- Multi-test plotting (up to 16 tests simultaneously, distinct colors) + average curve in a distinct highlight color
- Notion-style accordion hierarchical navigation (class → model → tests)
- Click-to-preview / lock-to-pin test selection behavior

### V3 — Analysis Depth
- Chamber pressure support (Peak/Average Chamber Pressure) — optional: pressure controls and metrics appear only for tests that have a pressure column. With an optional nozzle throat diameter: Thrust Coefficient (a curve over the burn plus an impulse-weighted summary) and Mass Flow Rate
- Outlier flagging in model averaging
- Overlay normalization toggle (align by ignition point, using the same configurable peak-thrust threshold convention as Burn Time — default 5%)
- Uncertainty/error bands on average curve
- Optional noise filtering for load cell data (e.g. moving average / low-pass smoothing), toggleable per test and applied before metrics calculation — off by default so raw signal remains viewable

### V4 — Workflow & Interop
- Test metadata panel (batch #, ambient temp, casing serial, date, ejection delay), searchable/filterable — the ejection delay field, once set, extends V1's Motor Designation with a `-<delay>` suffix (e.g., "C6" becomes "C6-3"), used in the batch report/PDF export
- Crosshair ruler lines + dotted-border point tooltip
- Settings panel: dark theme, HSV color-square picker for the 16 test colors, sustained-threshold minimum duration (default 50ms) with on/off toggle, peak-thrust threshold percentage (default 5%) used for ignition/burnout/Burn Time detection and shared by Overlay Normalization and the auto-trim/anomaly-detection logic, action-time tail-off percentage (default 2%), trim padding (default 2 s), management of saved import mappings, and backup/restore of all stored data
- Export to simulation-compatible formats (OpenRocket `.eng` / `.rse`) — *export*; motor-file *import* arrives earlier, in Foundation Slice 7
- Batch report export (PDF summary per model)
- Comparison mode across models (overlay averages from different models)

**Non-goals (explicitly out of scope for the foreseeable roadmap):**
- User accounts / cloud sync / multi-user collaboration
- Real-time data acquisition from test stands (this is a post-processing/analysis tool, not a DAQ system)
- Flight simulation itself (the app exports data *to* simulators; it does not simulate flights)
- Native mobile app versions (the web app should still work with touch input — see Section 6)

---

## 4. Data Model

### Test — current implementation (V1 / Foundation Phase)
```
Test {
  id: string
  name: string
  time: number[]                 // seconds, full untrimmed data (always converted to seconds on import)
  thrust: number[]               // Newtons, full untrimmed data (always converted to newtons on import)
  pressure?: number[]            // Pascals, one value per time sample, when a pressure column was mapped (stored; not yet trimmed or analysed)
  trimRange: { start: number, end: number } | null   // active window; null = no trim applied
  source?: {                     // added in Foundation Slice 2 — how the data was interpreted on import
    originalTimeUnit: string     // e.g. "s", "ms", "clock timestamp", "sample index"
    originalThrustUnit: string   // e.g. "N", "lbf", "kgf", "voltage"
    sampleRateHz?: number        // if time was synthesized from a sample rate
    calibration?: { factor: number, offset: number }
    baselineOffset?: number      // value subtracted as tare, in newtons
    flippedSign?: boolean        // thrust sign was reversed (compression load cell)
    pressureUnit?: string        // unit the pressure column was read in, e.g. "bar"
    rowsDropped: number          // rows discarded as unreadable, with reasons logged as diagnostics
  }
}
```
`time` and `thrust` are parallel arrays of equal length. All calculations use only the data inside `trimRange` (see `applyTrim`).

### Test — target model (V2 onward)
```
Test {
  id: string
  modelId: string | null        // null if ungrouped
  name: string
  date: string (ISO date)
  time: number[]                // seconds, full untrimmed data
  thrust: number[]              // Newtons, full untrimmed data
  pressure?: number[]           // Pascals, optional, same length as time
  propellantMassKg?: number     // optional; used for Specific Impulse
  throatDiameterMm?: number     // optional; used for Thrust Coefficient
  trimRange: { start: number, end: number } | null  // active data window; all calculations use only data within this range. null = full range, no trim applied
  metadata: {
    propellantBatch?: string
    ambientTemp?: number
    casingSerial?: string
    ejectionDelay?: number        // user-provided, seconds; added via V4's Test Metadata Panel — not derivable from thrust-curve data
    notes?: string
  }
  excludedFromAverage: boolean  // for manual/outlier exclusion
}
```
Tests stay as parallel number arrays (decision of 2026-12-12); `{time, thrust}` point objects exist only as a small converter used for export and averaging. Pinning a test to the graph and its colour slot are view state, not stored on the test.

### Model
```
Model {
  id: string
  name: string
  description?: string          // casing/nozzle/propellant spec notes
  testIds: string[]
  inputs?: {                    // all optional, SI units
    propellantMassKg?: number   // blank = average of the tests' masses
    throatDiameterMm?: number   // blank = average of the tests' values
    propellantDensityKgM3?: number; burnSurfaceAreaM2?: number; burnRateMS?: number   // model-based mass flow
  }
}
```

### Class
Not stored. A model's class is computed from the Total Impulse of the model's average curve (a model with a single test uses that test's impulse); each test's own class comes from its own Total Impulse. A notice is shown when a model's tests fall in different classes.

### Computed Metrics (derived, not stored raw)
```
Metrics {
  totalImpulse: number
  peakThrust: number
  averageThrust: number
  burnTime: number
  actionTime: number
  specificImpulse: number
  motorClassification: string
  motorDesignation: string       // e.g. "G80" — classification letter + rounded average thrust
  peakChamberPressure?: number
  averageChamberPressure?: number
  thrustCoefficient?: number
  massFlowRate?: number
}
```

---

## 5. Calculations Reference

> These formulas must be implemented exactly as specified to avoid ambiguity. All time values in seconds, thrust in Newtons, pressure in Pascals (or as consistently defined). Data imported in other units is converted on import (see Section 7), so everything downstream of the import stage works only in these units.

**Burn-window scoping:** unless stated otherwise, every metric below is computed using only the data points between ignition and burnout (the "burn window" — see `getBurnWindow` in the reference implementation), not the full `trimRange`. A trim range may legitimately include a few seconds of padding before ignition and after burnout for visual/contextual purposes (see Auto-trimming below); that padding must never be included in any metric's calculation. This applies equally to metrics not yet implemented (Action Time, Specific Impulse, Peak/Average Chamber Pressure, Thrust Coefficient, Mass Flow Rate) once they are built.

- **Total Impulse** = ∫ Thrust dt (numerical integration, e.g., trapezoidal rule) over the burn window
- **Peak Thrust** = max(Thrust) over the burn window
- **Average Thrust** = Total Impulse ÷ Burn Time
- **Burn Time** = duration between the first and last time the thrust crosses a defined threshold (commonly 5% of Peak Thrust), rising and falling edge
- **Action Time** = duration between ignition (first non-zero/threshold thrust) and effective thrust termination (uses a lower tail-off threshold than Burn Time — default 2 % of peak thrust, configurable in V4)
- **Specific Impulse (Isp)** = Total Impulse ÷ (Propellant Weight × g₀), where g₀ = 9.80665 m/s² — requires propellant mass: a model's value if entered when the model is created, otherwise the average of the propellant masses of its tests that have one (a test's own Isp uses its own mass first). With no mass anywhere, Isp is not shown
- **Motor Classification** = standard NAR/Tripoli impulse lettering, where each class letter represents a doubling of impulse range starting at Total Impulse = 1.25 Ns (Class A upper bound), e.g., A: 1.26–2.50 Ns, B: 2.51–5.00 Ns, etc. The implementation also labels the two sub-A bands below 1.25 Ns (1/4A and 1/2A).
- **Motor Designation** = `<Motor Classification letter><Average Thrust, rounded to the nearest whole Newton>` (V1), e.g. "C6" for a Class C motor averaging ~6N of thrust. Once `metadata.ejectionDelay` is available (V4, via the Test Metadata Panel), it is appended as `-<delay in seconds>` (e.g., "C6-3"), matching the standard hobby-rocketry motor designation convention. The delay is never calculated from thrust-curve data — it is entered by the user, since it depends on the ejection charge rather than the propellant burn.
- **Peak / Average Chamber Pressure** = max / mean of recorded pressure channel over the burn window, if present
- **Thrust Coefficient (Cf)** = Thrust ÷ (Chamber Pressure × Nozzle Throat Area), evaluated over the burn window. It changes during the burn, so it is shown as a curve (only where chamber pressure is at least 10 % of its peak) plus one impulse-weighted summary Cf = ∫F dt ÷ (A_t × ∫Pc dt). Both assume a constant throat area (no erosion). Requires optional inputs: a pressure column and the nozzle throat diameter (A_t = π d² ÷ 4)
- **Mass Flow Rate (ṁ)** = ρₚ · A_b · r, where ρₚ is propellant density, A_b is burn surface area, and r is propellant burn rate — requires propellant density, burn surface area, and burn rate as known inputs (kg/s). When only the propellant mass is known, a measured average ṁ = propellant mass ÷ burn time is shown instead

All thresholds (e.g., the 5% peak-thrust cutoff used for ignition/burnout/Burn Time) are hardcoded defaults in V1–V3 and become user-configurable in V4's Settings panel, since conventions vary. The Overlay Normalization Toggle's ignition-point detection (V3) and the auto-trim/anomaly-detection logic (V1, Issue 8) both reuse this same peak-thrust threshold value and setting, rather than defining separate ones — so changing it in Settings (V4) affects all of them consistently.

**Trim precedence:** when a test has a `trimRange` set (V1, manual trim/crop tool), all data outside `trimRange` is excluded entirely from that test — not read by any calculation, plot, or averaging step. The burn window (used for the actual metric calculations above) is then determined from within that trimmed data, per "Burn-window scoping" above.

**Sustained-threshold requirement (ignition/burn-start detection):** a threshold crossing (e.g., for Burn Time or Action Time start) only counts as valid once the thrust signal remains above the threshold continuously for a minimum duration (default: 50ms), rather than triggering on the first instant it crosses. This prevents brief rig noise, load-cell transients, or clamp-release spikes from being mistaken for ignition. This minimum duration is configurable in the Settings panel (V4) and can be disabled entirely (reverting to instant-crossing detection) if the user prefers.

**Auto-trimming and detecting when a manual trim is needed (V1 behavior):** the app counts only *upward* crossings of the 5% peak-thrust threshold (thrust rising from below the threshold to above it) — downward crossings (thrust falling back below threshold) are not counted for this check, since every normal test has exactly one upward crossing (ignition) and one downward crossing (burnout). 
- If a test has **exactly one** upward crossing (a clean test; a recording that already starts above the threshold has zero upward crossings and is treated the same way), the app automatically applies a trim window of `[ignition time − 2s, burnout time + 2s]`, clamped to the recorded data bounds — no user prompt is required, and the test proceeds directly to plotting/metrics using this auto-trimmed range.
- If a test has **more than one** upward crossing, this indicates an anomaly (e.g., a pre-ignition spike), and the app automatically opens the manual trim/crop tool, requiring the user to confirm a data window before the test is added.
- In either case, the resulting trim range can be reopened and manually readjusted at any time via a "Trim…" control, pre-filled with the test's current range.
- The 2-second padding value and the 5% threshold ratio are both intended to be configurable in the Settings panel (V4); V1 uses fixed defaults for both.

**Burn-detection robustness (Foundation Slice 4 — implemented; supersedes the crossing count above):** simple crossing counts misfire on real load-cell data (noisy tail-off hovering near the threshold, pre-ignition spikes taller than the burn, baseline offsets, pulse-mode files with many firings). The detection step is therefore refined as follows; starting values (approved by the owner; to be tuned on real noisy files and then recorded in Section 11): threshold 5 % of peak measured above the pre-ignition baseline; sustained for 50 ms; a burn ends when thrust stays below half the threshold for 50 ms; padding around the burn is the shorter of 2 s and half the burn length (at least 10 samples):
- **Hysteresis:** a burn starts when thrust rises above the threshold and is sustained; thrust must fall back below a lower re-arm level (a fraction of the threshold) before another burn can be detected, so tail-off noise does not create false extra burns.
- **Baseline-aware threshold:** the threshold is measured above the pre-ignition baseline (estimated from the quiet portion before ignition), not above zero.
- **Spike-resistant peak:** the peak used to set the threshold ignores isolated spikes shorter than the sustained-threshold duration.
- **Multiple burns:** if more than one sustained burn is detected, the user chooses which burn to analyze (burn buttons in the trim tool, and "Choose burn…" beside the metrics); the trim range records the choice, and the largest burn inside the trimmed data is analysed. A spike before the first burn also opens the trim tool for confirmation, as in V1.
- **Reasoned failures:** when no burn can be analyzed, the result carries a specific reason (no burn found, only spikes found, burn too short, recording ends before burnout) rather than a bare "not enough data".

**Averaging a model (V2):** tests in a model are aligned at their own ignition (the V2 overlay toggle changes only the display). Each test is linearly interpolated onto a common time grid whose step is the coarsest test's median sample interval, so no finer detail is invented. After a test's own burnout it contributes 0 N, which makes the average the true mean thrust over all tests. The average curve, its standard deviation and the number of contributing tests are kept for uncertainty bands and outlier flagging. Tests the user excluded, or where no burn could be detected, are skipped with a notice; fewer than two usable tests means no average curve. A model's class and metrics use this average curve.

When per-test noise filtering (V3) is enabled for a given test, filtering is applied to the raw signal first, and all metrics above are then calculated from the filtered curve rather than the raw one, for that test.

---

## 6. UI/UX Specification

### Layout
- **Graphing area**: 75% of screen width. Displays selected/pinned test curves + model average.
- **Navigation panel**: 25% of screen width. Notion-style accordion tree: Class → Model → Tests.

### Selection Behavior
- Classes, models, and tests are expanded/collapsed using the accordion tree's disclosure controls (independent of clicking a test row to select it)
- Double-clicking a test → immediately shows only that test's graph in the main graphing area (preview, not persisted). On touch screens a visible Preview button on the test row does the same, because double-tap conflicts with zoom
- Clicking a test while holding a designated modifier key, or toggling a lock checkbox on the test row → pins the test permanently to the graph and assigns it one of 16 available colors

### Graph Interaction
- Long recordings are drawn thinned to at most 5,000 points per line (the first, last and highest samples are always kept); zooming in redraws the visible part with every sample. Metrics and burn detection always use every sample.
- Cursor anywhere inside the graph area → crosshair lines appear (dashed, one vertical, one horizontal), intersecting at cursor position
- Cursor hovering directly over a plotted data point → tooltip box appears: dotted border, no fill, displaying that point's exact (time, thrust) values

### Color System
- 16 fixed "slots" for individual pinned test colors, distinct from the average curve's highlight color
- Default palette provided out of the box (should be legible/distinguishable, colorblind-consideration where feasible)
- Settings panel allows remapping any of the 16 colors via an HSB/HSV saturation-value square picker

### Themes
- Light and dark mode, toggle in settings

### Diagnostics & error display (Foundation Phase)
- Every problem found while importing or analyzing a file is shown as a **Diagnostic** with one of three severities: **Error** (blocks the action; red), **Warning** (the user may continue after confirming; amber), **Notice** (information only; neutral).
- Every message states *what* happened, *where* (row, column, or time, when known), the *likely cause*, and *what to try*. Technical details sit behind a collapsible "Details" control.
- The app must never silently ignore a problem and must never show a blank page: an application-level error boundary catches unexpected failures, shows a clear message, keeps the user's other tests intact, and offers a "Copy details" control for bug reports.
- All message wording lives in one central catalogue (not scattered through the UI code), and automated tests assert on message codes rather than wording.
- Interactive controls (e.g., trim handles) must work with touch input as well as mouse, and long file names must wrap or truncate rather than overflow their panels.

---

## 7. File Formats

### Import
- **Delimited text:** `.csv`, `.tsv`, `.txt`, `.dat`, `.log` (Foundation Slice 1). Handled: UTF-8 / UTF-16 / Windows-1252 encodings with or without a byte-order mark; any line-ending style; comma, semicolon, tab, pipe or space-run delimiters (auto-detected); quoted fields; decimal commas and thousands separators; Unicode minus signs; sentinel values such as `nan`, `ovf`, `--`; comment and metadata lines above or below the table; header rows with optional units rows; both layouts where columns are variables (long) and where rows are variables (wide).
- **Excel:** `.xlsx`, `.xls`, `.xlsm` (Foundation Slice 3). Sheet selection (default: the sheet with the most numeric data), Excel date/time serial values, merged or blank header cells, sparse rows.
- **Motor files:** RASP `.eng` and RockSim `.rse` import (Foundation Slice 7, after all CSV/Excel work). These carry a thrust curve plus motor metadata and are read into the same pipeline.
- **Import mapping wizard** (Foundation Slice 2): the user maps file columns to Time / Thrust / Pressure (optional) / other fields. The wizard suggests a mapping from header names and column statistics, shows a preview of the first and last rows, and shows a sanity report (sample count, duration, sample rate, ranges, and every assumption made) before the test is added.
  - **Time:** seconds, milliseconds, microseconds, minutes; clock timestamps in common date/time layouts (including time-only, `mm:ss.fff`, and AM/PM); Unix epoch; Excel serial times; or no time column at all, with a user-supplied sample rate or time step. Always converted to seconds.
  - **Thrust:** N, kN, mN, gf, kgf, lbf, ozf; or raw voltage / ADC counts with a user-supplied calibration (factor and offset). Unit hints in column headers (e.g. `thrust_lbf`) pre-select the unit. Always converted to newtons. Options to flip sign (compression load cells) and subtract a baseline/tare offset.
  - **Pressure (optional):** bar, Pa, kPa, MPa, psi, atm; stored with the test and used from V3. An optional throat diameter (mm) can be entered with it (used for Thrust Coefficient). Pressure and throat diameter are never assumed: the tool is for every test stand, so the related cards appear only when the data exists.
  - **Large files:** text files up to 100 MB and Excel files up to 50 MB are accepted; files over 25 MB show a warning that importing takes a while. Reading and building the table run in a background worker (with a fallback to the page where workers are unavailable), with a progress bar and a Cancel button, so the page stays usable.
  - **Row handling:** time and thrust are kept paired row by row; rows with unreadable values are dropped together, with a count and reason reported. Time anomalies (duplicates, backwards time, resets, gaps) are detected and reported.
  - **Saved mappings** (Foundation Slice 6): a mapping can be saved and reused for future files with the same layout.
- **Principle:** the importer never guesses silently. When it is not confident, it asks; when it makes an assumption, it says so (Section 6, Diagnostics).

### Export
- **OpenRocket-compatible motor file**: RASP `.eng` format (simple, widely supported) as the primary target; RockSim `.rse` XML format as a secondary/stretch goal
- Export includes: thrust curve data points, motor physical dimensions (diameter, length), propellant mass, delay options if applicable
- **Batch report**: PDF export per model containing calculated metrics table + average curve graph image

---

## 8. Technical Architecture

| Layer | Choice | Rationale |
|---|---|---|
| UI framework | React + TypeScript | Widest AI-coding-assistant support, strong typing reduces calculation bugs |
| Desktop packaging | Tauri | Lightweight native wrapper around the web app; single codebase for web + desktop; smaller/faster than Electron |
| Charting | Plotly.js | Built-in hover/crosshair behavior closely matches spec requirements; handles many overlapping series well |
| Local data storage | IndexedDB (web) / native filesystem (Tauri desktop) | No server or user accounts required; all data stays on the user's machine |
| Spreadsheet reading | SheetJS 0.20.3, installed from SheetJS's own download (their maintained build) instead of npm | The npm release has published security advisories and is no longer updated there; switched in Foundation Slice 3 (Apache-2.0, credited in the README) |
| Testing | Vitest (unit tests in `tests/`, jsdom-based UI tests in `tests/ui/`), run automatically by GitHub Actions on every push (a `package-lock.json` is committed after Slice 3 and CI then uses `npm ci`) | Fixture-based tests for every supported file layout, so new formats cannot break old ones |
| Report export | PDF generation library (e.g., pdf-lib or similar, TBD at implementation time) | For batch report export |

No backend server is required for core functionality — all parsing, calculation, and storage happens client-side.

### Code organization
The top level of `src/` holds only the core files and the main screens. Small helper modules live in subfolders, and the code for each file family lives in its own folder so that supporting a new format never crowds `src/`.

```
src/
├─ main.tsx  App.tsx  index.css  types.ts  utils.ts            core
├─ FileImport.tsx  MappingWizard.tsx  TrimTool.tsx             main screens
│  ThrustChart.tsx  MetricsPanel.tsx
├─ components/   ErrorBoundary · DiagnosticsPanel · MappingPreview
├─ shared/       errors (diagnostic catalogue) · safeMath
├─ store/        (V2) IndexedDB storage · app state · models
├─ export/       (V4) .eng · .rse · PDF report
├─ analysis/     detectBurns · baseline · downsample
└─ import/
   ├─ core/      format-independent steps: table locator, orientation, number
   │             parsing, time parsing, units, column statistics, mapping
   │             suggestion, test building, saved mappings
   ├─ text/      CSV / TSV / TXT / DAT / LOG reader
   ├─ excel/     Excel reader
   ├─ eng/       RASP .eng reader                  (Slice 7)
   ├─ rse/       RockSim .rse reader               (Slice 7)
   └─ worker/    background parsing                (Slice 5)
tests/           fixtures and automated tests (outside src)
```
Each format reader produces the same intermediate table, which the shared `import/core` steps then interpret, so adding a format means adding one folder.

---

## 9. Open Questions

None at present. Resolved so far (details in `Context.md`, Developer log):
- Sensors and inputs: pressure and throat diameter are optional entries for every user; propellant mass is entered per model (blank = average of the tests) or per test.
- Burn/action-time thresholds: 5 % of peak for burn time; starting values for the detection numbers are set in Section 5 and tuned in Slice 4. Action time uses a lower tail-off level (default 2 % of peak, configurable in V4).
- Spreadsheet library: SheetJS's maintained build, with a lock file (Section 8).
- ~~License choice for open-source release~~ — **Resolved:** MIT.

New questions are added here only when they block work.

---

## 10. Project Management Notes

- Each version (Section 3) should correspond to a milestone/project board column
- Design decisions and their rationale should be logged as they're made (architecture decisions, format choices, threshold conventions) — this documentation trail is itself a project deliverable. The running log lives in **Section 11**.
- `Context.md` (repo root) is the single context file for AI coding agents: working rules, status, the plan for everything not yet built, and a **Developer log** of decisions with their reasons. A copy is kept in the Google Drive backup folder "Rocket Motor Analysis" next to the `Repo` folder, which holds a copy of the code that is refreshed after every completed slice or version.
- Repository should include: README with screenshots/demo, LICENSE, CONTRIBUTING.md, issue templates

---

## 11. Post-V1 Foundation Hardening (before V2)

After V1 was built and exercised against real-world data, several weak points showed up in the import and detection paths. Files whose time column held timestamps instead of seconds, data in milliseconds or non-newton units, semicolon- or tab-delimited text, unusual encodings and metadata headers could not be mapped. Failures produced a generic message, or in some cases a blank page. Noisy data triggered false anomaly prompts, trim handles did not respond to touch, and there were no automated tests to catch regressions. Rather than build V2 (models, classes and multi-plot) on top of these weak points, we paused feature work to make sure we had a solid and reliable foundation first. The work is split into slices, each shipped as its own commit and recorded below. Because the app now aims to support many file types, the code for each format lives in its own folder (Section 8) so that `src` stays uncluttered.

### Slice log

| Slice | Scope | Status |
|---|---|---|
| 0 | Safety net: error boundary, diagnostic catalogue and panel, crash fixes, automated tests and CI | Done (`d473de9`) |
| 1 | Text reader: encoding, delimiters, quoting, headers, metadata lines, layouts | Done (`c0e6cd0`) |
| 2 | Mapping wizard: time modes, thrust units and calibration, preview, sanity report | Done (`3c97cab`) |
| 3 | Excel handling: sheet picker, serial dates, sparse rows, library security fix, lock file | Done (`c571313`; lock file to follow) |
| 4 | Burn detection and trim: hysteresis, baseline, multi-burn picker, touch support | Done (`f2e9b99`) |
| 5 | Large files: background parsing, progress, downsampled plotting | Done (`e7834ad`) |
| 6 | Saved mapping presets | Planned |
| 7 | Motor files: RASP `.eng` and RockSim `.rse` import | Planned |

Each row's status changes to **Done** (with the commit hash) in the same commit that ships the slice.

### Decision log

| Date | Decision |
|---|---|
| 2026-11-26 | V1 feature set implemented (baseline commit `9c2666c`). Real-world test files exposed weak points in import and detection; feature work paused. |
| 2026-11-26 | Foundation Phase defined as Slices 0–7, shipped one at a time. Order: safety net, text reader, mapping wizard, then Excel, detection, scale, saved mappings. |
| 2026-11-26 | Code organization decided: core files and main screens stay at the top of `src/`; helpers go in subfolders; each file family gets its own folder under `src/import/`. |
| 2026-11-26 | `.eng` / `.rse` import placed last (Slice 7), after all CSV/Excel compatibility work, reusing the same import pipeline. |
| 2026-11-26 | `SPEC.md` brought up to date with V1 as built (multi-file import, array-based Test model, MIT license, sub-A classification bands). |
| 2026-11-28 | Slice 0 shipped (commit `d473de9`): error boundary, central diagnostic catalogue and panel, fix for the large-file crash, and automated tests with CI. `npm run build` also now passes; it failed before because `plotly.js-dist-min` ships no type definitions (added `@types/plotly.js-dist-min`). |
| 2026-11-30 | Slice 1 shipped: text reader in `src/import/` (`text/` for decoding, delimiter detection and tokenizing; `core/` for number recognition, table location and layout). Handles UTF-8/UTF-16/Windows-1252, any delimiter, quoted values, decimal commas, comment and metadata lines, header and units rows, and wide layouts. Timestamp and unit conversion is left to Slice 2, so files with a timestamp time column still need the Slice 2 wizard. |
| 2026-12-10 | Slice 2 shipped: mapping wizard. `src/import/core/` gains column profiling and mapping suggestions (`columnStats`, `suggestMapping`, `prepareColumns`), time parsing (`timeParse`: seconds, ms, µs, minutes, clock timestamps incl. midnight rollover, Excel days, Unix s/ms, or a sample rate) and unit tables (`units`), plus `buildSeries` (`buildTest`), which turns the chosen columns into time in seconds, thrust in newtons and optional pressure in pascals. Supports thrust units N, kN, mN, gf, kgf, lbf, ozf and a raw-count calibration (newtons = factor × value + offset), sign flip, optional baseline subtraction and an optional pressure column. Unreadable rows are dropped and counted, slightly out-of-order time is sorted with a notice, and reversed or constant time is refused. Every guess and correction is reported through the diagnostic catalogue (assumed units, shifted start time, gaps, suspect time unit, low sample rate, baseline offset, implausible peak). The wizard (`MappingWizard.tsx`, `MappingPreview.tsx`) shows a first/last-rows preview and a sanity report before the test is added. `Test` gains `pressure` and `source` (Section 4). Tests added for units, time parsing, `buildSeries`, `suggestMapping`/`prepareColumns` and the wizard UI (209 tests in total; type-check clean). Pressure is stored but not yet trimmed or analysed. |
| 2026-12-10 | Backup rule: a copy of `main` is kept in Google Drive (folder "Rocket Motor Analysis", code in `Repo`, plus `Context.md`), refreshed only after each slice or version. |
| 2026-12-12 | `Context.md` added as the universal context for AI agents, with a Developer log (decisions + reasons), a private/local notes layer and the current chat as context. |
| 2026-12-12 | Decided: tests stay as number lists (`time[]`, `thrust[]`); a model's class comes from the Total Impulse of its average curve; averaging aligns tests at ignition with finished tests counting as 0 N; propellant mass is entered per model (blank = average of its tests). |
| 2026-12-12 | Decided: pressure and throat diameter are optional for every user; Thrust Coefficient is shown as a curve plus a summary and **moves from V2 to V3** because it needs pressure data. |
| 2026-12-12 | Decided: burn-detection numbers are approved as starting values (tuned in Slice 4); Excel reading switches to SheetJS's maintained build; a `package-lock.json` is added after Slice 3 and CI then uses `npm ci`. |
| 2026-12-14 | Slice 3 shipped: Excel handling. A shared table builder (`import/core/tableFromRows`) now serves both text and Excel files; the Excel reader (`import/excel/readExcel`) opens `.xlsx`, `.xls` and `.xlsm`, picks the sheet with the most numbers (hidden sheets only as a last resort), offers a Worksheet menu, copies merged first-row labels across, reads error cells as blank, keeps Excel date/time cells as day numbers (recognised by value in the mapping wizard), never runs macros, and refuses files over 50 MB. `xlsx` is installed from SheetJS's maintained build (0.20.3). 234 tests in total; CI green. A `package-lock.json` is added next. |
| 2026-12-16 | Slice 4 shipped: burn detection and trim. New `src/analysis/` (baseline, burn detector, messages). Metrics, auto-trim and the anomaly check use the detector: the threshold is measured above the pre-ignition baseline, spikes cannot set the peak, a burn ends only after thrust stays below half the threshold for 50 ms (so noisy tails do not create false burns), several burns are listed with the largest selected, and every failure has a specific reason (no data, flat, only spikes, no burn, burn too short, recording starts/ends in the burn). Clean burns give the same ignition, burnout and metrics as before. Auto-trim padding is the shorter of 2 s and half the burn. The trim tool works with mouse, touch and keyboard, has a nice step size, burn buttons and a Cancel button. The detection numbers are still the approved starting values. 281 tests; CI green. |
| 2026-12-19 | Slice 5 shipped: large files. A downsampler (`analysis/downsample`) thins plotted lines to 5,000 points while keeping the ends and the peak, and zooming redraws the visible part in full detail; the chart and the trim tool use it. Importing runs in a background worker with a progress bar and Cancel; files over 100 MB are refused and files over 25 MB get a warning. Measured on a 300,000-row, 11 MB file: parsing 1.1 s (now off the page), copying the table back 0.5 s, mapping wizard 0.6 s once and 0.25 s per change. 308 tests; CI green. |
