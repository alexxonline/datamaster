import { useState, useEffect } from 'preact/hooks'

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

export function SchemaDiff() {
  const [data, setData] = useState<SchemaDiffResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [expandedTypes, setExpandedTypes] = useState<Set<string>>(new Set())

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
                    <h4>In Both ({diff.in_both.length})</h4>
                    {diff.in_both.length === 0 ? (
                      <p class="empty">—</p>
                    ) : (
                      <ul>{diff.in_both.map((n) => <li key={n}>{n}</li>)}</ul>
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
