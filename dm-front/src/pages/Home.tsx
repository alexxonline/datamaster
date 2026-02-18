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
      </div>
    </div>
  )
}
