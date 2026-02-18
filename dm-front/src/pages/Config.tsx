import { useEffect, useState } from 'preact/hooks'

interface DbInfo {
  host: string
  port: number
  username: string
}

interface ConfigData {
  read_db: DbInfo
  write_db: DbInfo
}

export function Config() {
  const [data, setData] = useState<ConfigData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetch('/api/config')
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.json()
      })
      .then((d: ConfigData) => setData(d))
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false))
  }, [])

  return (
    <div class="page-container">
      <h1>Configuration</h1>
      {loading && <p>Loading…</p>}
      {error && <p class="error">Error: {error}</p>}
      {data && (
        <div class="config-cards">
          <DbCard label="Read DB" info={data.read_db} />
          <DbCard label="Write DB" info={data.write_db} />
        </div>
      )}
    </div>
  )
}

function DbCard({ label, info }: { label: string; info: DbInfo }) {
  return (
    <div class="config-card">
      <h2>{label}</h2>
      <table class="config-table">
        <tbody>
          <tr>
            <th>Host</th>
            <td>{info.host}</td>
          </tr>
          <tr>
            <th>Port</th>
            <td>{info.port}</td>
          </tr>
          <tr>
            <th>Username</th>
            <td>{info.username}</td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}
