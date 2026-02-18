import { useState, useEffect } from 'preact/hooks'

// ---- Types ----

type TableStatus = 'same_structure' | 'diff_structure' | 'only_read' | 'only_write'

interface TableEntry {
  table_name: string
  status: TableStatus
}

interface TableDataListResponse {
  tables: TableEntry[]
}

interface RowDiffResult {
  table_name: string
  columns: string[]
  only_in_read: Record<string, unknown>[]
  only_in_write: Record<string, unknown>[]
  only_in_read_count: number
  only_in_write_count: number
  truncated: boolean
  identical: boolean
  skipped_columns: string[]
}

// ---- RowDiffView — lazy-loaded row comparison ----

function RowDiffView({ tableName }: { tableName: string }) {
  const [data, setData] = useState<RowDiffResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setLoading(true)
    setError(null)
    fetch(`/api/data/row-diff/${encodeURIComponent(tableName)}`)
      .then((r) => {
        if (!r.ok)
          return r.json().then((e: { detail?: string }) =>
            Promise.reject(new Error(e.detail ?? `HTTP ${r.status}`))
          )
        return r.json()
      })
      .then((d: RowDiffResult) => { setData(d); setLoading(false) })
      .catch((e: Error) => { setError(e.message); setLoading(false) })
  }, [tableName])

  if (loading)
    return (
      <div class="rd-loading">
        <span class="rd-spinner">⏳</span> Fetching and comparing rows… (timeout 10s)
      </div>
    )
  if (error)
    return <div class="rd-error">Error: {error}</div>
  if (!data) return null

  const hasOnlyRead = data.only_in_read_count > 0
  const hasOnlyWrite = data.only_in_write_count > 0

  return (
    <div class="rd-panel">
      {/* Summary bar */}
      <div class="rd-summary">
        {data.identical
          ? <span class="rd-badge rd-badge-identical">✓ Data identical</span>
          : <>
              {hasOnlyRead && (
                <span class="rd-badge rd-badge-read">
                  +{data.only_in_read_count} only in Read
                </span>
              )}
              {hasOnlyWrite && (
                <span class="rd-badge rd-badge-write">
                  +{data.only_in_write_count} only in Write
                </span>
              )}
            </>
        }
        {data.truncated && (
          <span class="rd-badge rd-badge-warn">⚠ Results truncated (first 200 shown)</span>
        )}
        {data.skipped_columns.length > 0 && (
          <span class="rd-badge rd-badge-info" title={data.skipped_columns.join(', ')}>
            ⚠ {data.skipped_columns.length} column(s) skipped (BLOB/CLOB)
          </span>
        )}
      </div>

      {/* Rows only in Read DB */}
      {hasOnlyRead && (
        <div class="rd-section">
          <h5 class="rd-section-title rd-section-read">
            Rows only in Read DB ({data.only_in_read_count})
          </h5>
          <RowTable rows={data.only_in_read} columns={data.columns} variant="read" />
        </div>
      )}

      {/* Rows only in Write DB */}
      {hasOnlyWrite && (
        <div class="rd-section">
          <h5 class="rd-section-title rd-section-write">
            Rows only in Write DB ({data.only_in_write_count})
          </h5>
          <RowTable rows={data.only_in_write} columns={data.columns} variant="write" />
        </div>
      )}

      {data.identical && (
        <p class="rd-identical-msg">No differences found — tables contain the same data.</p>
      )}
    </div>
  )
}

// ---- RowTable — renders a set of rows with column headers ----

interface RowTableProps {
  rows: Record<string, unknown>[]
  columns: string[]
  variant: 'read' | 'write'
}

function RowTable({ rows, columns, variant }: RowTableProps) {
  const [expanded, setExpanded] = useState(true)
  if (rows.length === 0) return null
  return (
    <div class="rd-table-wrap">
      <button class="rd-toggle-btn" onClick={() => setExpanded((v) => !v)}>
        {expanded ? '▼ Hide rows' : '▶ Show rows'}
      </button>
      {expanded && (
        <div class="rd-table-scroll">
          <table class={`rd-table rd-table-${variant}`}>
            <thead>
              <tr>
                <th class="rd-row-num">#</th>
                {columns.map((c) => <th key={c}>{c}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={i}>
                  <td class="rd-row-num">{i + 1}</td>
                  {columns.map((c) => (
                    <td key={c} class="rd-cell" title={String(row[c] ?? '')}>
                      {row[c] == null ? <span class="rd-null">NULL</span> : String(row[c])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

// ---- Status label helpers ----

const STATUS_LABELS: Record<TableStatus, string> = {
  same_structure: '≡',
  diff_structure: '≠',
  only_read: 'R',
  only_write: 'W',
}

const STATUS_HINTS: Record<TableStatus, string> = {
  same_structure: 'Same structure — click to compare data',
  diff_structure: 'Structure differs — cannot compare data',
  only_read: 'Only in Read DB',
  only_write: 'Only in Write DB',
}

// ---- Main DataDiff page ----

export function DataDiff() {
  const [tables, setTables] = useState<TableEntry[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [expandedTables, setExpandedTables] = useState<Set<string>>(new Set())
  const [filter, setFilter] = useState<'all' | TableStatus>('all')
  const [search, setSearch] = useState('')

  useEffect(() => {
    fetch('/api/data/tables')
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.json()
      })
      .then((d: TableDataListResponse) => { setTables(d.tables); setLoading(false) })
      .catch((e: Error) => { setError(e.message); setLoading(false) })
  }, [])

  const toggleTable = (name: string, status: TableStatus) => {
    if (status !== 'same_structure') return  // only expand clickable tables
    setExpandedTables((prev) => {
      const next = new Set(prev)
      if (next.has(name)) next.delete(name)
      else next.add(name)
      return next
    })
  }

  if (loading) return <div class="page"><p>Loading table list…</p></div>
  if (error) return <div class="page"><p class="error">Error: {error}</p></div>
  if (!tables) return null

  const counts: Record<string, number> = { all: tables.length }
  for (const t of tables) counts[t.status] = (counts[t.status] ?? 0) + 1

  const filtered = tables.filter((t) => {
    if (filter !== 'all' && t.status !== filter) return false
    if (search && !t.table_name.toLowerCase().includes(search.toLowerCase())) return false
    return true
  })

  return (
    <div class="page">
      <h1>Data Diff</h1>

      {/* Counters */}
      <div class="dd-chips">
        {(['all', 'same_structure', 'diff_structure', 'only_read', 'only_write'] as const).map((s) => (
          counts[s] > 0 && (
            <button
              key={s}
              class={`dd-chip dd-chip-${s} ${filter === s ? 'dd-chip-active' : ''}`}
              onClick={() => setFilter(s)}
            >
              {s === 'all' ? 'All' : s === 'same_structure' ? 'Same structure' : s === 'diff_structure' ? 'Struct differs' : s === 'only_read' ? 'Only in Read' : 'Only in Write'}
              {' '}<span class="dd-chip-count">{counts[s]}</span>
            </button>
          )
        ))}
      </div>

      {/* Search */}
      <input
        class="dd-search"
        type="text"
        placeholder="Filter by table name…"
        value={search}
        onInput={(e) => setSearch((e.target as HTMLInputElement).value)}
      />

      {/* Table list */}
      <div class="dd-list">
        {filtered.length === 0 && <p class="empty">No tables match.</p>}
        {filtered.map((t) => {
          const clickable = t.status === 'same_structure'
          const expanded = expandedTables.has(t.table_name)
          return (
            <div key={t.table_name} class={`dd-row dd-row-${t.status}`}>
              <div
                class={`dd-row-header ${clickable ? 'dd-row-clickable' : ''}`}
                onClick={() => toggleTable(t.table_name, t.status)}
                title={STATUS_HINTS[t.status]}
              >
                <span class="dd-expand-icon">
                  {clickable ? (expanded ? '▼' : '▶') : ' '}
                </span>
                <span class="dd-table-name">{t.table_name}</span>
                <span class={`dd-status-badge dd-status-${t.status}`}>
                  {STATUS_LABELS[t.status]}
                </span>
                <span class="dd-hint">{STATUS_HINTS[t.status]}</span>
              </div>
              {expanded && <RowDiffView tableName={t.table_name} />}
            </div>
          )
        })}
      </div>
    </div>
  )
}
