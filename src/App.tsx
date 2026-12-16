import { useState } from 'react'
import FileImport from './FileImport'
import MappingWizard from './MappingWizard'
import SheetPicker from './components/SheetPicker'
import { readExcel } from './import/excel/readExcel'
import TrimTool from './TrimTool'
import ThrustChart from './ThrustChart'
import MetricsPanel from './MetricsPanel'
import ErrorBoundary from './components/ErrorBoundary'
import DiagnosticsPanel from './components/DiagnosticsPanel'
import { makeDiagnostic, toDiagnostic } from './shared/errors'
import type { Diagnostic } from './shared/errors'
import type { ImportedFile, Test, TrimRange } from './types'
import { detectBurns } from './analysis/detectBurns'
import { detectionDiagnostics } from './analysis/detectionMessages'
import { autoTrimRange } from './utils'

function App() {
  const [pendingFile, setPendingFile] = useState<ImportedFile | null>(null)
  const [pendingTest, setPendingTest] = useState<Test | null>(null)
  const [pendingIsNew, setPendingIsNew] = useState(false)
  const [tests, setTests] = useState<Test[]>([])
  const [activeTestId, setActiveTestId] = useState<string | null>(null)
  const [diagnostics, setDiagnostics] = useState<Diagnostic[]>([])

  const activeTest = tests.find((t) => t.id === activeTestId) ?? null

  function addDiagnostic(d: Diagnostic) {
    setDiagnostics((prev) => [...prev, d])
  }

  function handleImported(file: ImportedFile, notices: Diagnostic[] = []) {
    setDiagnostics(notices)
    setPendingFile(file)
  }

  // Excel files: switch to another worksheet of the same workbook.
  function handleSheetChange(index: number) {
    if (!pendingFile?.buffer) return
    const result = readExcel(pendingFile.buffer, pendingFile.name, index)
    if (!result.ok) {
      // Stay on the current sheet and say why the chosen one cannot be used.
      setDiagnostics(result.diagnostics)
      return
    }
    setDiagnostics(result.diagnostics.filter((d) => d.code !== 'EXCEL_SHEET_AUTOSELECTED'))
    setPendingFile({ ...pendingFile, table: result.table, sheetIndex: index })
  }

  function handleMappingConfirm(test: Test, notices: Diagnostic[] = []) {
    setDiagnostics(notices)
    try {
      const detection = detectBurns(test.time, test.thrust)
      if (detection.burns.length > 1 || detection.notes.includes('PRE_IGNITION_SPIKE')) {
        // Several burns or a spike before ignition — force the trim tool before adding the test
        setPendingTest(test)
        setPendingIsNew(true)
      } else {
        // Clean test — silently auto-trim around the burn
        const auto = autoTrimRange(test.time, test.thrust)
        // Say why when no burn was found, or when the recording starts or ends in the burn.
        for (const d of detectionDiagnostics(detection, test.name)) addDiagnostic(d)
        addTest({ ...test, trimRange: auto })
      }
      // Close the mapping wizard only once the test was handled successfully, so a
      // failure leaves it open and the user can retry or cancel.
      setPendingFile(null)
    } catch (err) {
      addDiagnostic(toDiagnostic(err))
    }
  }

  function handleMappingCancel() {
    setPendingFile(null)
  }

  // Closes the trim tool. A test that was waiting to be added is dropped; the user can import it again.
  function handleTrimCancel() {
    setPendingTest(null)
  }

  function handleTrimConfirm(trimRange: TrimRange) {
    if (!pendingTest) return
    if (pendingIsNew) {
      addTest({ ...pendingTest, trimRange })
    } else {
      setTests((prev) =>
        prev.map((t) => (t.id === pendingTest.id ? { ...t, trimRange } : t))
      )
    }
    setPendingTest(null)
  }

  function openManualTrim(test: Test) {
    setPendingTest(test)
    setPendingIsNew(false)
  }

  function addTest(test: Test) {
    if (tests.some((t) => t.name === test.name)) {
      addDiagnostic(makeDiagnostic('FILE_DUPLICATE_NAME', { name: test.name }))
    }
    setTests((prev) => [...prev, test])
    setActiveTestId(test.id)
  }

  function handleDelete(id: string) {
    setTests((prev) => prev.filter((t) => t.id !== id))
    if (activeTestId === id) {
      setActiveTestId(null)
    }
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <h1>Rocket Motor Thrust Curve Plotter</h1>
        <span className="version-tag">V1</span>
      </header>
      <main className="app-layout">
        <section className="graph-area">
          {pendingTest ? (
            <ErrorBoundary
              key={pendingTest.id}
              compact
              title="The trim tool stopped working"
              onReset={() => setPendingTest(null)}
            >
              <TrimTool
                test={pendingTest}
                initialRange={pendingTest.trimRange}
                isNew={pendingIsNew}
                onConfirm={handleTrimConfirm}
                onCancel={handleTrimCancel}
              />
            </ErrorBoundary>
          ) : activeTest ? (
            <div className="chart-container">
              <div className="chart-toolbar">
                <button className="secondary trim-btn" onClick={() => openManualTrim(activeTest)}>
                  Trim…
                </button>
              </div>
              <div className="chart-plot-area">
                <ErrorBoundary key={activeTest.id} compact title="The chart stopped working">
                  <ThrustChart test={activeTest} />
                </ErrorBoundary>
              </div>
              <ErrorBoundary
                key={`metrics-${activeTest.id}`}
                compact
                title="The metrics panel stopped working"
              >
                <MetricsPanel test={activeTest} onChooseBurn={() => openManualTrim(activeTest)} />
              </ErrorBoundary>
            </div>
          ) : (
            <p className="placeholder">Import and map a test to see it here →</p>
          )}
        </section>
        <aside className="side-panel">
          <h2 className="panel-heading">Import Test Data</h2>

          <DiagnosticsPanel
            diagnostics={diagnostics}
            onDismiss={(index) =>
              setDiagnostics((prev) => prev.filter((_, i) => i !== index))
            }
          />

          {pendingFile ? (
            <>
              {pendingFile.sheets && pendingFile.sheets.filter((s) => s.rows > 0).length > 1 && (
                <SheetPicker
                  sheets={pendingFile.sheets}
                  value={pendingFile.sheetIndex ?? 0}
                  onChange={handleSheetChange}
                />
              )}
              <MappingWizard
                key={pendingFile.sheetIndex ?? 0}
                file={pendingFile}
                onConfirm={handleMappingConfirm}
                onCancel={handleMappingCancel}
              />
            </>
          ) : (
            <FileImport onImported={handleImported} />
          )}

          {tests.length > 0 && (
            <div className="file-list">
              {tests.map((test) => (
                <div
                  key={test.id}
                  className={`file-item${test.id === activeTestId ? ' active' : ''}`}
                  onClick={() => setActiveTestId(test.id)}
                >
                  <span>
                    {test.name}
                    {test.trimRange ? ' (trimmed)' : ''}
                  </span>
                  <button
                    className="delete-btn"
                    onClick={(e) => {
                      e.stopPropagation()
                      handleDelete(test.id)
                    }}
                    aria-label={`Delete ${test.name}`}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
        </aside>
      </main>
    </div>
  )
}

export default App
