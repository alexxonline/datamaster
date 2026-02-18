import { useState, useEffect, useCallback } from 'preact/hooks'

const OBJ_TYPES = ['TABLE', 'VIEW', 'TRIGGER', 'SEQUENCE', 'PROCEDURE'] as const
type ObjType = typeof OBJ_TYPES[number]

interface ObjectMap {
  TABLE: string[]
  VIEW: string[]
  TRIGGER: string[]
  SEQUENCE: string[]
  PROCEDURE: string[]
}

export function SqlScripts() {
  const [objects, setObjects] = useState<ObjectMap | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Selection
  const [selectedType, setSelectedType] = useState<ObjType>('TABLE')
  const [selectedName, setSelectedName] = useState<string | null>(null)
  const [search, setSearch] = useState('')

  // Script output
  const [script, setScript] = useState<string | null>(null)
  const [scriptLoading, setScriptLoading] = useState(false)
  const [scriptError, setScriptError] = useState<string | null>(null)
  const [scriptKind, setScriptKind] = useState<'ddl' | 'inserts'>('ddl')
  const [insertMeta, setInsertMeta] = useState<{ row_count: number; truncated: boolean } | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    fetch('/api/sql/objects')
      .then(r => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.json()
      })
      .then((d: ObjectMap) => { setObjects(d); setLoading(false) })
      .catch(e => { setError(e.message); setLoading(false) })
  }, [])

  const filteredNames = objects
    ? (objects[selectedType] || []).filter(n => n.toLowerCase().includes(search.toLowerCase()))
    : []

  const fetchDDL = useCallback((type: ObjType, name: string) => {
    setScriptLoading(true)
    setScriptError(null)
    setScript(null)
    setInsertMeta(null)
    setScriptKind('ddl')
    setCopied(false)
    fetch(`/api/sql/ddl/${encodeURIComponent(type)}/${encodeURIComponent(name)}`)
      .then(r => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.json()
      })
      .then(d => { setScript(d.ddl); setScriptLoading(false) })
      .catch(e => { setScriptError(e.message); setScriptLoading(false) })
  }, [])

  const fetchInserts = useCallback((name: string) => {
    setScriptLoading(true)
    setScriptError(null)
    setScript(null)
    setInsertMeta(null)
    setScriptKind('inserts')
    setCopied(false)
    fetch(`/api/sql/inserts/${encodeURIComponent(name)}`)
      .then(r => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.json()
      })
      .then(d => {
        setScript(d.sql)
        setInsertMeta({ row_count: d.row_count, truncated: d.truncated })
        setScriptLoading(false)
      })
      .catch(e => { setScriptError(e.message); setScriptLoading(false) })
  }, [])

  const handleSelect = (name: string) => {
    setSelectedName(name)
    fetchDDL(selectedType, name)
  }

  const handleCopy = () => {
    if (!script) return
    navigator.clipboard.writeText(script).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    })
  }

  if (loading) return <div class="page"><p>Loading objects from READ database…</p></div>
  if (error) return <div class="page"><p class="error">Error: {error}</p></div>
  if (!objects) return null

  return (
    <div class="page">
      <h1>SQL Scripts</h1>
      <p style={{ opacity: 0.6, marginBottom: '1rem', fontSize: '0.88rem' }}>
        Generate DDL definitions and INSERT scripts from the <strong>READ</strong> database.
      </p>

      {/* Object type tabs */}
      <div class="ss-tabs">
        {OBJ_TYPES.map(t => (
          <button
            key={t}
            class={`ss-tab ${selectedType === t ? 'ss-tab-active' : ''}`}
            onClick={() => { setSelectedType(t); setSelectedName(null); setScript(null); setScriptError(null); setSearch('') }}
          >
            {t}S
            <span class="ss-tab-count">{objects[t]?.length ?? 0}</span>
          </button>
        ))}
      </div>

      <div class="ss-layout">
        {/* Left panel: object list */}
        <div class="ss-left">
          <input
            class="ss-search"
            type="text"
            placeholder={`Search ${selectedType.toLowerCase()}s…`}
            value={search}
            onInput={e => setSearch((e.target as HTMLInputElement).value)}
          />
          <div class="ss-obj-list">
            {filteredNames.length === 0 && <p class="empty">No {selectedType.toLowerCase()}s found.</p>}
            {filteredNames.map(name => (
              <div
                key={name}
                class={`ss-obj-item ${selectedName === name ? 'ss-obj-selected' : ''}`}
                onClick={() => handleSelect(name)}
              >
                {name}
              </div>
            ))}
          </div>
        </div>

        {/* Right panel: script display */}
        <div class="ss-right">
          {!selectedName && !scriptLoading && (
            <p class="ss-placeholder">Select an object to generate its SQL script.</p>
          )}

          {selectedName && (
            <div class="ss-toolbar">
              <span class="ss-obj-label">{selectedType}: {selectedName}</span>
              <div class="ss-btn-group">
                <button
                  class={`ss-btn ${scriptKind === 'ddl' && !scriptLoading ? 'ss-btn-active' : ''}`}
                  onClick={() => fetchDDL(selectedType, selectedName)}
                  disabled={scriptLoading}
                >
                  DDL
                </button>
                {selectedType === 'TABLE' && (
                  <button
                    class={`ss-btn ${scriptKind === 'inserts' && !scriptLoading ? 'ss-btn-active' : ''}`}
                    onClick={() => fetchInserts(selectedName)}
                    disabled={scriptLoading}
                  >
                    INSERT Data
                  </button>
                )}
              </div>
              {script && (
                <button class="ss-copy-btn" onClick={handleCopy}>
                  {copied ? '✓ Copied' : 'Copy'}
                </button>
              )}
            </div>
          )}

          {scriptLoading && <p class="ss-loading">Generating script…</p>}
          {scriptError && <p class="error">Error: {scriptError}</p>}

          {insertMeta && (
            <div class="ss-insert-meta">
              <span class="chip total">{insertMeta.row_count} rows</span>
              {insertMeta.truncated && <span class="chip col-diff-chip">Truncated (max 5000)</span>}
            </div>
          )}

          {script && (
            <pre class="ss-code">{script}</pre>
          )}
        </div>
      </div>
    </div>
  )
}
