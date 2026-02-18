import { useState, useEffect } from 'preact/hooks'

// ---- Schema diff types ----

interface ObjectDiff {
  object_type: string
  only_in_read: string[]
  only_in_write: string[]
  in_both: string[]
}

interface SchemaDiffResponse {
  read_db: string
  write_db: string
  diffs: ObjectDiff[]
  read_object_count: number
  write_object_count: number
}

// ---- Column diff types ----

interface ColumnInfo {
  column_name: string
  data_type: string
  data_length: number | null
  data_precision: number | null
  data_scale: number | null
  nullable: string | null
  column_id: number | null
}

interface ColumnDiff {
  column_name: string
  status: 'match' | 'diff' | 'only_in_read' | 'only_in_write'
  read_col: ColumnInfo | null
  write_col: ColumnInfo | null
}

interface TableColumnDiffResponse {
  table_name: string
  columns: ColumnDiff[]
}

// ---- Helpers ----

function formatType(col: ColumnInfo | null): string {
  if (!col) return '—'
  const base = col.data_type
  if (col.data_precision != null && col.data_scale != null)
    return `${base}(${col.data_precision},${col.data_scale})`
  if (col.data_precision != null)
    return `${base}(${col.data_precision})`
  if (col.data_length != null && ['VARCHAR2', 'CHAR', 'NVARCHAR2', 'NCHAR'].includes(base))
    return `${base}(${col.data_length})`
  return base
}

// ---- TableColumnView component ----

interface TableColumnViewProps {
  tableName: string
}

function TableColumnView({ tableName }: TableColumnViewProps) {
  const [data, setData] = useState<TableColumnDiffResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setLoading(true)
    setError(null)
    fetch(`/api/schema/table-columns/${encodeURIComponent(tableName)}`)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.json()
      })
      .then((d: TableColumnDiffResponse) => {
        setData(d)
        setLoading(false)
      })
      .catch((e) => {
        setError(e.message)
        setLoading(false)
      })
  }, [tableName])

  if (loading) return <p class="col-loading">Loading columns…</p>
  if (error) return <p class="error col-error">Column diff error: {error}</p>
  if (!data) return null

  const hasDiff = data.columns.some((c) => c.status === 'diff' || c.status === 'only_in_read' || c.status === 'only_in_write')
  const matchCount = data.columns.filter((c) => c.status === 'match').length
  const diffCount = data.columns.filter((c) => c.status === 'diff').length
  const onlyReadCount = data.columns.filter((c) => c.status === 'only_in_read').length
  const onlyWriteCount = data.columns.filter((c) => c.status === 'only_in_write').length

  return (
    <div class="col-diff-panel">
      <div class="col-diff-chips">
        <span class="chip total">{data.columns.length} columns</span>
        {matchCount > 0 && <span class="chip both">{matchCount} match</span>}
        {diffCount > 0 && <span class="chip col-diff-chip">{diffCount} differ</span>}
        {onlyReadCount > 0 && <span class="chip only-read">{onlyReadCount} only in Read</span>}
        {onlyWriteCount > 0 && <span class="chip only-write">{onlyWriteCount} only in Write</span>}
        {!hasDiff && <span class="chip col-identical">✓ Identical</span>}
      </div>
      <table class="col-table">
        <thead>
          <tr>
            <th>#</th>
            <th>Column</th>
            <th>Read DB type</th>
            <th>Write DB type</th>
            <th>Nullable</th>
          </tr>
        </thead>
        <tbody>
          {data.columns.map((col) => (
            <tr key={col.column_name} class={`col-row col-${col.status}`}>
              <td class="col-id">
                {col.read_col?.column_id ?? col.write_col?.column_id ?? ''}
              </td>
              <td class="col-name">{col.column_name}</td>
              <td class={col.status === 'diff' ? 'col-type-diff' : ''}>{formatType(col.read_col)}</td>
              <td class={col.status === 'diff' ? 'col-type-diff' : ''}>{formatType(col.write_col)}</td>
              <td>
                {col.read_col?.nullable !== col.write_col?.nullable
                  ? <><span class="null-diff">{col.read_col?.nullable ?? '—'}</span> / <span class="null-diff">{col.write_col?.nullable ?? '—'}</span></>
                  : col.read_col?.nullable ?? col.write_col?.nullable ?? '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ---- Main SchemaDiff page ----

export function SchemaDiff() {
  const [data, setData] = useState<SchemaDiffResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [expandedTypes, setExpandedTypes] = useState<Set<string>>(new Set())
  const [expandedTables, setExpandedTables] = useState<Set<string>>(new Set())

  useEffect(() => {
    fetch('/api/schema/diff')
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.json()
      })
      .then((d: SchemaDiffResponse) => {
        setData(d)
        setLoading(false)
      })
      .catch((e) => {
        setError(e.message)
        setLoading(false)
      })
  }, [])

  const toggleType = (t: string) => {
    setExpandedTypes((prev) => {
      const next = new Set(prev)
      if (next.has(t)) next.delete(t)
      else next.add(t)
      return next
    })
  }

  const toggleTable = (name: string) => {
    setExpandedTables((prev) => {
      const next = new Set(prev)
      if (next.has(name)) next.delete(name)
      else next.add(name)
      return next
    })
  }

  if (loading) return <div class="page"><p>Loading schema comparison...</p></div>
  if (error) return <div class="page"><p class="error">Error: {error}</p></div>
  if (!data) return null

  return (
    <div class="page">
      <h1>Schema Diff</h1>
      <div class="db-info">
        <span class="badge badge-read">Read DB — {data.read_object_count} objects</span>
        <span class="badge badge-write">Write DB — {data.write_object_count} objects</span>
      </div>

      {data.diffs.map((diff) => {
        const hasDiff = diff.only_in_read.length > 0 || diff.only_in_write.length > 0
        const expanded = expandedTypes.has(diff.object_type)
        const total = diff.only_in_read.length + diff.only_in_write.length + diff.in_both.length
        const isTable = diff.object_type === 'TABLE'
        return (
          <div class={`diff-card ${hasDiff ? 'has-diff' : 'no-diff'}`} key={diff.object_type}>
            <div class="diff-header" onClick={() => toggleType(diff.object_type)}>
              <span class="diff-toggle">{expanded ? '▼' : '▶'}</span>
              <h2>{diff.object_type}S</h2>
              <div class="diff-summary">
                <span class="chip total">{total} total</span>
                {diff.only_in_read.length > 0 && (
                  <span class="chip only-read">+{diff.only_in_read.length} only in Read</span>
                )}
                {diff.only_in_write.length > 0 && (
                  <span class="chip only-write">+{diff.only_in_write.length} only in Write</span>
                )}
                {diff.in_both.length > 0 && (
                  <span class="chip both">{diff.in_both.length} in both</span>
                )}
              </div>
            </div>
            {expanded && (
              <div class="diff-body">
                <div class="diff-columns">
                  <div class="diff-col">
                    <h4>Only in Read DB ({diff.only_in_read.length})</h4>
                    {diff.only_in_read.length === 0 ? (
                      <p class="empty">—</p>
                    ) : (
                      <ul>{diff.only_in_read.map((n) => <li key={n} class="item-read">{n}</li>)}</ul>
                    )}
                  </div>
                  <div class="diff-col">
                    <h4>In Both ({diff.in_both.length}){isTable && <span class="hint"> — click to compare columns</span>}</h4>
                    {diff.in_both.length === 0 ? (
                      <p class="empty">—</p>
                    ) : (
                      <ul>
                        {diff.in_both.map((n) => (
                          <li key={n} class={isTable ? 'item-table' : ''}>
                            {isTable ? (
                              <>
                                <span
                                  class="table-name-btn"
                                  onClick={() => toggleTable(n)}
                                  title="Click to compare columns"
                                >
                                  {expandedTables.has(n) ? '▼' : '▶'} {n}
                                </span>
                                {expandedTables.has(n) && <TableColumnView tableName={n} />}
                              </>
                            ) : n}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div class="diff-col">
                    <h4>Only in Write DB ({diff.only_in_write.length})</h4>
                    {diff.only_in_write.length === 0 ? (
                      <p class="empty">—</p>
                    ) : (
                      <ul>{diff.only_in_write.map((n) => <li key={n} class="item-write">{n}</li>)}</ul>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
