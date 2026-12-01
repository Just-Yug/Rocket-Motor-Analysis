import { useRef, useState } from 'react'
import * as XLSX from 'xlsx'
import DiagnosticsPanel from './components/DiagnosticsPanel'
import { makeDiagnostic, toDiagnostic } from './shared/errors'
import type { Diagnostic, DiagnosticCode } from './shared/errors'
import { readText } from './import/text/readText'
import type { ImportedFile, RawTable } from './types'

interface FileImportProps {
  // notices: messages that should stay visible after the import panel is replaced by
  // the mapping wizard (for example, "only one file was imported").
  onImported: (file: ImportedFile, notices?: Diagnostic[]) => void
}

function parseExcelBuffer(buffer: ArrayBuffer): RawTable {
  const workbook = XLSX.read(buffer, { type: 'array' })
  const firstSheetName = workbook.SheetNames[0]
  const sheet = workbook.Sheets[firstSheetName]
  const rows = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1 })
  // Normalize every cell to a string so downstream parsing (Issue 3) is consistent
  return rows.map((row) => row.map((cell) => String(cell ?? '')))
}

// Chooses which message to show when reading or parsing a file throws.
function parseFailureCode(isExcel: boolean, err: unknown): DiagnosticCode {
  if (!isExcel) return 'FILE_PARSE_FAILED'
  const message = err instanceof Error ? err.message : String(err)
  return /password|encrypt/i.test(message) ? 'FILE_ENCRYPTED' : 'FILE_CORRUPT_WORKBOOK'
}

export default function FileImport({ onImported }: FileImportProps) {
  const [isDragging, setIsDragging] = useState(false)
  const [diagnostics, setDiagnostics] = useState<Diagnostic[]>([])
  const inputRef = useRef<HTMLInputElement>(null)

  function addDiagnostic(d: Diagnostic) {
    setDiagnostics((prev) => [...prev, d])
  }

  // extraFileCount: how many more files were selected than the one being imported.
  function handleFile(file: File, extraFileCount = 0) {
    const notices: Diagnostic[] =
      extraFileCount > 0
        ? [makeDiagnostic('FILES_EXTRA_IGNORED', { count: extraFileCount + 1, name: file.name })]
        : []
    setDiagnostics(notices)
    const isExcel = /\.(xlsx|xls)$/i.test(file.name)
    const isText = /\.(csv|tsv|txt|dat|log)$/i.test(file.name)

    if (!isExcel && !isText) {
      addDiagnostic(makeDiagnostic('FILE_UNSUPPORTED_TYPE', { name: file.name }))
      return
    }

    if (file.size === 0) {
      addDiagnostic(makeDiagnostic('FILE_EMPTY', { name: file.name }))
      return
    }

    const reader = new FileReader()

    reader.onerror = () => {
      addDiagnostic(makeDiagnostic('FILE_READ_FAILED', { name: file.name }))
    }

    reader.onload = (event) => {
      try {
        const buffer = event.target?.result as ArrayBuffer
        let table: RawTable
        let importNotices: Diagnostic[] = notices

        if (isExcel) {
          table = parseExcelBuffer(buffer)
        } else {
          const result = readText(new Uint8Array(buffer), file.name)
          if (!result.ok) {
            setDiagnostics((prev) => [...prev, ...result.diagnostics])
            return
          }
          table = result.table
          importNotices = [...notices, ...result.diagnostics]
        }

        if (table.length === 0) {
          addDiagnostic(makeDiagnostic('FILE_EMPTY', { name: file.name }))
          return
        }

        onImported({ name: file.name, table }, importNotices)
      } catch (err) {
        addDiagnostic(toDiagnostic(err, parseFailureCode(isExcel, err), { name: file.name }))
      }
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
          accept=".csv,.tsv,.txt,.dat,.log,.xlsx,.xls"
          onChange={handleInputChange}
          style={{ display: 'none' }}
        />
      </div>
      <DiagnosticsPanel
        diagnostics={diagnostics}
        onDismiss={(index) => setDiagnostics((prev) => prev.filter((_, i) => i !== index))}
      />
      <p className="hint">Supports .csv, .tsv, .txt, .dat, .log, .xlsx and .xls. You'll map columns to Time/Thrust next.</p>
    </div>
  )
}
