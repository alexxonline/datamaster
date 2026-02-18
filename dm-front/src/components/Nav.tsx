import { route } from 'preact-router'

export function Nav() {
  return (
    <nav class="nav">
      <div class="nav-brand" onClick={() => route('/')}>
        DataMaster
      </div>
      <div class="nav-links">
        <a href="/" onClick={(e) => { e.preventDefault(); route('/') }}>Home</a>
        <a href="/schema-diff" onClick={(e) => { e.preventDefault(); route('/schema-diff') }}>Schema Diff</a>
        <a href="/data-diff" onClick={(e) => { e.preventDefault(); route('/data-diff') }}>Data Diff</a>
        <a href="/sql-scripts" onClick={(e) => { e.preventDefault(); route('/sql-scripts') }}>SQL Scripts</a>
        <a href="/config" onClick={(e) => { e.preventDefault(); route('/config') }}>Config</a>
      </div>
    </nav>
  )
}
