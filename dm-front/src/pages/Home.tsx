export function Home() {
  return (
    <div class="page">
      <h1>DataMaster</h1>
      <p>Oracle database analysis & comparison tool.</p>
      <div class="home-cards">
        <a href="/schema-diff" class="home-card">
          <h3>Schema Diff</h3>
          <p>Compare objects (tables, views, triggers, procedures, sequences) between two databases.</p>
        </a>
        <a href="/data-diff" class="home-card">
          <h3>Data Diff</h3>
          <p>Compare actual row data between tables that exist in both databases with identical structure.</p>
        </a>
        <a href="/sql-scripts" class="home-card">
          <h3>SQL Scripts</h3>
          <p>Generate DDL definitions and INSERT scripts from the READ database.</p>
        </a>
      </div>
    </div>
  )
}
