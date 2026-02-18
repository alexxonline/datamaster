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

## Running the App
```bash
# Backend (from project root in WSL)
source .venv/bin/activate
cd backend && uvicorn app.main:app --reload

# Frontend (from project root in WSL)
cd dm-front && npm run dev
```