import { useRef, useState } from 'react'
import DiagnosticsPanel from './components/DiagnosticsPanel'
import ProgressBar from './components/ProgressBar'
import { makeDiagnostic, toDiagnostic } from './shared/errors'
import type { Diagnostic, DiagnosticCode } from './shared/errors'
import { describeSize, LARGE_FILE_BYTES, MAX_FILE_BYTES } from './import/limits'
import { parseFile } from './import/worker/client'
import type { ParseHandle } from './import/worker/client'
import type { ImportedFile } from './types'

interface FileImportProps {
  // notices: messages that should stay visible after the import panel is replaced by
  // the mapping wizard (for example, "only one file was imported").
  onImported: (file: ImportedFile, notices?: Diagnostic[]) => void
}

// Chooses which message to show when reading or parsing a file throws.
function parseFailureCode(isExcel: boolean, err: unknown): DiagnosticCode {
  if (!isExcel) return 'FILE_PARSE_FAILED'
  const message = err instanceof Error ? err.message : String(err)
  return /password|encrypt/i.test(message) ? 'FILE_ENCRYPTED' : 'FILE_CORRUPT_WORKBOOK'
}

interface Busy {
  label: string
  fraction: number | null
}

export default function FileImport({ onImported }: FileImportProps) {
  const [isDragging, setIsDragging] = useState(false)
  const [diagnostics, setDiagnostics] = useState<Diagnostic[]>([])
  const [busy, setBusy] = useState<Busy | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const readerRef = useRef<FileReader | null>(null)
  const parseRef = useRef<ParseHandle | null>(null)

  function addDiagnostic(d: Diagnostic) {
    setDiagnostics((prev) => [...prev, d])
  }

  function cancelImport() {
    readerRef.current?.abort()
    parseRef.current?.cancel()
    readerRef.current = null
    parseRef.current = null
    setBusy(null)
  }

  // extraFileCount: how many more files were selected than the one being imported.
  function handleFile(file: File, extraFileCount = 0) {
    const notices: Diagnostic[] =
      extraFileCount > 0
        ? [makeDiagnostic('FILES_EXTRA_IGNORED', { count: extraFileCount + 1, name: file.name })]
        : []
    setDiagnostics(notices)
    const isExcel = /\.(xlsx|xls|xlsm)$/i.test(file.name)
    const isText = /\.(csv|tsv|txt|dat|log)$/i.test(file.name)

    if (!isExcel && !isText) {
      addDiagnostic(makeDiagnostic('FILE_UNSUPPORTED_TYPE', { name: file.name }))
      return
    }

    if (file.size === 0) {
      addDiagnostic(makeDiagnostic('FILE_EMPTY', { name: file.name }))
      return
    }

    if (file.size > MAX_FILE_BYTES) {
      addDiagnostic(
        makeDiagnostic('FILE_TOO_LARGE', {
          name: file.name,
          size: describeSize(file.size),
          limit: describeSize(MAX_FILE_BYTES),
        }),
      )
      return
    }
    if (file.size > LARGE_FILE_BYTES) {
      notices.push(makeDiagnostic('FILE_LARGE_SLOW', { name: file.name, size: describeSize(file.size) }))
      setDiagnostics([...notices])
    }

    const reader = new FileReader()
    readerRef.current = reader
    setBusy({ label: `Reading “${file.name}”…`, fraction: 0 })

    reader.onprogress = (event) => {
      if (event.lengthComputable) setBusy({ label: `Reading “${file.name}”…`, fraction: event.loaded / event.total })
    }

    reader.onerror = () => {
      readerRef.current = null
      setBusy(null)
      addDiagnostic(makeDiagnostic('FILE_READ_FAILED', { name: file.name }))
    }

    reader.onload = (event) => {
      readerRef.current = null
      const buffer = event.target?.result as ArrayBuffer
      // The table is built in the background so the page stays usable.
      setBusy({ label: `Interpreting “${file.name}”…`, fraction: null })
      const handle = parseFile(isExcel ? 'excel' : 'text', buffer, file.name)
      parseRef.current = handle
      handle.promise
        .then((parsed) => {
          if (parsed.cancelled) return
          parseRef.current = null
          setBusy(null)

          if (parsed.kind === 'excel') {
            const result = parsed.result
            if (!result.ok) {
              setDiagnostics((prev) => [...prev, ...result.diagnostics])
              return
            }
            onImported(
              { name: file.name, table: result.table, buffer, sheets: result.sheets, sheetIndex: result.selected },
              [...notices, ...result.diagnostics],
            )
            return
          }

          const result = parsed.result
          if (!result.ok) {
            setDiagnostics((prev) => [...prev, ...result.diagnostics])
            return
          }
          if (result.table.length === 0) {
            addDiagnostic(makeDiagnostic('FILE_EMPTY', { name: file.name }))
            return
          }
          onImported({ name: file.name, table: result.table }, [...notices, ...result.diagnostics])
        })
        .catch((err) => {
          parseRef.current = null
          setBusy(null)
          addDiagnostic(toDiagnostic(err, parseFailureCode(isExcel, err), { name: file.name }))
        })
    }

    reader.readAsArrayBuffer(file)
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setIsDragging(false)
    const files = e.dataTransfer.files
    if (files.length > 0) {
      handleFile(files[0], files.length - 1)
    }
  }

  function handleInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    if (e.target.files && e.target.files.length > 0) {
      handleFile(e.target.files[0], e.target.files.length - 1)
    }
    // reset so selecting the same file again still fires onChange
    e.target.value = ''
  }

  return (
    <div className="file-import">
      {busy ? (
        <ProgressBar label={busy.label} fraction={busy.fraction} onCancel={cancelImport} />
      ) : (
        <div
          className={`drop-zone${isDragging ? ' dragover' : ''}`}
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault()
            setIsDragging(true)
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
        >
          Drop CSV/Excel file here
          <br />
          or click to browse
          <input
            ref={inputRef}
            type="file"
            accept=".csv,.tsv,.txt,.dat,.log,.xlsx,.xls,.xlsm"
            onChange={handleInputChange}
            style={{ display: 'none' }}
          />
        </div>
      )}
      <DiagnosticsPanel
        diagnostics={diagnostics}
        onDismiss={(index) => setDiagnostics((prev) => prev.filter((_, i) => i !== index))}
      />
      <p className="hint">Supports .csv, .tsv, .txt, .dat, .log, .xlsx, .xls and .xlsm. You'll map columns to Time/Thrust next.</p>
    </div>
  )
}
