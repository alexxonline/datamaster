import Router, { Route } from 'preact-router'
import { Home } from './pages/Home'
import { SchemaDiff } from './pages/SchemaDiff'
import { DataDiff } from './pages/DataDiff'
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
      </Router>
    </div>
  )
}
