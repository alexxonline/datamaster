import Router, { Route } from 'preact-router'
import { Home } from './pages/Home'
import { SchemaDiff } from './pages/SchemaDiff'
import { DataDiff } from './pages/DataDiff'
import { Config } from './pages/Config'
import { SqlScripts } from './pages/SqlScripts'
import { Nav } from './components/Nav'
import './app.css'

export function App() {
  return (
    <div id="app">
      <Nav />
      <Router>
        <Route path="/" component={Home} />
        <Route path="/schema-diff" component={SchemaDiff} />
        <Route path="/data-diff" component={DataDiff} />
        <Route path="/sql-scripts" component={SqlScripts} />
        <Route path="/config" component={Config} />
      </Router>
    </div>
  )
}
