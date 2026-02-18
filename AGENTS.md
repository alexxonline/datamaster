## Instructions
- Always use virtual environment in .venv in the backend
- use fastapi with python for backend 
- the frontend is in the dm-front folder
- the frontend uses preact
- Always test frontend changes compiling typescript before making task as done.
- Check if server is running before spawning new instance.

## Project Structure
- Backend: `backend/` — FastAPI app, run with `uvicorn app.main:app --reload` from the `backend/` directory with `.venv` active
- Frontend: `dm-front/` — Preact + Vite, run with `npm run dev`
- Vite proxies `/api` requests to `http://localhost:8000`

## Environment
- `.env` is at the project root (not inside `backend/`) — `config.py` resolves it with `Path(__file__).resolve().parent.parent.parent / ".env"`
- Oracle DB runs on Windows host; backend runs inside WSL2

## WSL2 / Oracle Connectivity
- The Windows host DNS IP (`/etc/resolv.conf` nameserver, e.g. `10.255.255.254`) may NOT be reachable for TCP even if ICMP works
- Use the WSL2 **gateway IP** instead: run `ip route show default` inside WSL and use that gateway address (e.g. `172.21.80.1`)
- Test connectivity with: `nc -zv <host> 1521 -w 5`
- This IP can change on reboot — check it if the connection breaks after a restart

## SQLAlchemy / oracledb Gotchas
- oracledb does NOT support binding a Python `tuple` or `list` directly to `IN :param`
- Use SQLAlchemy's `expandable` bind param: `bindparam("types", expanding=True)` and pass a list: `{"types": list(OBJECT_TYPES)}`
- Example:
  ```python
  from sqlalchemy import text, bindparam
  query = text("SELECT ... WHERE col IN :vals").bindparams(bindparam("vals", expanding=True))
  conn.execute(query, {"vals": ["A", "B", "C"]})
  ```

## Oracle Schema Queries
- Object listing: `user_objects` — columns `object_name`, `object_type`, `status`
- Column listing: `user_tab_columns` — columns `column_name`, `data_type`, `data_length`, `data_precision`, `data_scale`, `nullable`, `column_id`; filter by `table_name = :table_name` (always UPPERCASE)
- Always pass table names as `.upper()` when querying Oracle — identifiers are stored uppercase

## Feature: Table Column Diff
- Endpoint: `GET /api/schema/table-columns/{table_name}`
- Service: `compare_table_columns(read_engine, write_engine, table_name)` in `backend/app/services/schema_compare.py`
- Column status values: `"match"` | `"diff"` | `"only_in_read"` | `"only_in_write"`
- Type formatting helper `formatType(col)` in frontend handles `VARCHAR2(n)`, `NUMBER(p,s)`, bare types, etc.
- Frontend loads column data lazily (on first click per table) using a `Set<string>` of expanded table names

## Feature: Data Diff (row-level comparison)
- Frontend route: `/data-diff` → `dm-front/src/pages/DataDiff.tsx`
- Backend router: `backend/app/routers/data_diff.py`, prefix `/api/data`
- Endpoints:
  - `GET /api/data/tables` — lists all tables with status: `same_structure` | `diff_structure` | `only_read` | `only_write`
  - `GET /api/data/row-diff/{table_name}` — row-level diff, 10s timeout (HTTP 408 on timeout)
- Service functions in `backend/app/services/schema_compare.py`: `get_tables_data_status()`, `get_row_diff()`
- Row comparison is done **in Python** (not SQL MINUS): fetch ordered rows from each DB, build key-tuple sets, compute symmetric difference
  - Oracle MINUS requires a database link between the two schemas — do NOT use it
- Column types that cannot be compared (skip them): `BLOB`, `CLOB`, `NCLOB`, `XMLTYPE`, `RAW`, `LONG RAW`, `LONG`
  - These are tracked in `skipped_columns` and surfaced in the UI
- Fetch cap: 5000 rows per table per DB; return at most 200 differing rows per side — set `truncated: True` if exceeded
- Timeout pattern for slow queries: `concurrent.futures.ThreadPoolExecutor(max_workers=1)` + `future.result(timeout=N)`
- Always validate dynamic table/column identifiers against `^[A-Z0-9_$#]{1,128}$` before interpolating into SQL

## Agent Tool Gotchas
- `replace_string_in_file`: when the `oldString` matches ONLY the very first line of a file, the tool prepends the `newString` instead of replacing — the old content remains appended, causing duplicate declarations. Always include several lines of context after the target to uniquely anchor the match.
- After any file replacement that touches the top of a TSX file, immediately verify with `tsc -b` and check line count to detect duplication early.

## Feature: SQL Scripts (DDL + INSERT generation)
- Frontend route: `/sql-scripts` → `dm-front/src/pages/SqlScripts.tsx`
- Backend router: `backend/app/routers/sql_scripts.py`, prefix `/api/sql`
- Endpoints:
  - `GET /api/sql/objects` — lists all objects (TABLE, VIEW, TRIGGER, PROCEDURE, SEQUENCE) from READ DB
  - `GET /api/sql/ddl/{object_type}/{object_name}` — returns DDL via `DBMS_METADATA.GET_DDL`
  - `GET /api/sql/inserts/{table_name}` — generates INSERT statements for up to 5000 rows
- **Oracle DDL retrieval**: use `DBMS_METADATA.GET_DDL(:otype, :oname)` called via `SELECT ... FROM DUAL`
- **LOB handling**: oracledb may return a LOB object instead of a string — always check `hasattr(result, "read")` and call `.read()` if so:
  ```python
  ddl = row[0]
  if hasattr(ddl, "read"):
      ddl = ddl.read()
  return str(ddl).strip()
  ```
- **INSERT generation**: map Oracle types to SQL literals in Python — treat `NUMBER`/`INTEGER`/`FLOAT` as bare numbers, `DATE`/`TIMESTAMP` with `TO_DATE`/`TO_TIMESTAMP`, everything else as single-quoted strings with `'` escaped as `''`
- Skip columns with types: `BLOB`, `CLOB`, `NCLOB`, `XMLTYPE`, `RAW`, `LONG RAW`, `LONG` (same set as data diff)
- Always validate object names with `^[A-Z0-9_$#]{1,128}$` before interpolating into SQL; raise HTTP 400 on failure
- INSERT fetch cap: 5000 rows; return `truncated: True` flag in response if exceeded

## CSS / Styling Gotchas
- **Always pin explicit `background` colors on UI panels** — never rely on color inheritance or the browser default. On Windows with a light OS theme, the CSS `color-scheme: light dark` declaration in `index.css` can cause unstyled panels to render with a white background while inherited text colors remain light (e.g. `#ccc`, `#ddd`), making text invisible.
- Pattern: every `.ss-left`, `.ss-right`, and list container gets `background: #1a1a2a` (or equivalent dark color) explicitly in CSS.
- The project uses a fully dark theme — set `color-scheme: dark` in `:root` of `index.css` if you want to enforce it globally, or add explicit backgrounds to every panel.

## Running the App
```bash
# Backend (from project root in WSL)
source .venv/bin/activate
cd backend && uvicorn app.main:app --reload

# Frontend (from project root in WSL)
cd dm-front && npm run dev
```