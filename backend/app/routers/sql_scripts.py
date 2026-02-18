import logging
import re
import traceback

from fastapi import APIRouter, HTTPException, Query
from sqlalchemy import text, bindparam
from app.database import read_engine
from app.services.schema_compare import OBJECT_TYPES, _SAFE_IDENTIFIER_RE

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/sql", tags=["sql-scripts"])

# ---- Object listing (READ DB only) ----

_LIST_QUERY = text("""
    SELECT object_name, object_type, status
    FROM user_objects
    WHERE object_type IN :types
    ORDER BY object_type, object_name
""").bindparams(bindparam("types", expanding=True))


@router.get("/objects")
def list_objects():
    """List all objects in the READ database."""
    try:
        result: dict[str, list[str]] = {t: [] for t in OBJECT_TYPES}
        with read_engine.connect() as conn:
            rows = conn.execute(_LIST_QUERY, {"types": list(OBJECT_TYPES)})
            for row in rows:
                obj_type, obj_name = row[1], row[0]
                if obj_type in result:
                    result[obj_type].append(obj_name)
        # Sort each list
        for t in result:
            result[t].sort()
        return result
    except Exception as e:
        logger.error("list_objects failed: %s", e)
        logger.error(traceback.format_exc())
        raise HTTPException(status_code=500, detail=str(e))


# ---- DDL generation ----

def _validate(name: str) -> str:
    upper = name.upper()
    if not _SAFE_IDENTIFIER_RE.match(upper):
        raise HTTPException(status_code=400, detail=f"Invalid identifier: {name}")
    return upper


def _get_ddl(conn, object_type: str, object_name: str) -> str:
    """Use DBMS_METADATA.GET_DDL to retrieve a DDL statement."""
    row = conn.execute(
        text("SELECT DBMS_METADATA.GET_DDL(:otype, :oname) FROM DUAL"),
        {"otype": object_type, "oname": object_name},
    ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail=f"{object_type} {object_name} not found")
    ddl = row[0]
    # oracledb may return a LOB object; read it if so
    if hasattr(ddl, "read"):
        ddl = ddl.read()
    return str(ddl).strip()


@router.get("/ddl/{object_type}/{object_name}")
def get_ddl(object_type: str, object_name: str):
    """Return the DDL for a single object."""
    otype = _validate(object_type)
    oname = _validate(object_name)
    try:
        with read_engine.connect() as conn:
            ddl = _get_ddl(conn, otype, oname)
        return {"object_type": otype, "object_name": oname, "ddl": ddl}
    except HTTPException:
        raise
    except Exception as e:
        logger.error("get_ddl failed for %s %s: %s", otype, oname, e)
        logger.error(traceback.format_exc())
        raise HTTPException(status_code=500, detail=str(e))


# ---- INSERT script generation ----

# Types we cannot convert to literal SQL values
_SKIP_TYPES = {"BLOB", "CLOB", "NCLOB", "XMLTYPE", "RAW", "LONG RAW", "LONG"}

_COLUMNS_QUERY = text("""
    SELECT column_name, data_type, data_length, data_precision, data_scale, nullable, column_id
    FROM user_tab_columns
    WHERE table_name = :table_name
    ORDER BY column_id
""")

MAX_INSERT_ROWS = 5000


def _sql_literal(value, data_type: str) -> str:
    """Convert a Python value to a SQL literal string."""
    if value is None:
        return "NULL"
    if data_type in ("NUMBER", "INTEGER", "FLOAT", "BINARY_FLOAT", "BINARY_DOUBLE"):
        return str(value)
    if "DATE" in data_type or "TIMESTAMP" in data_type:
        s = str(value)
        if "TIMESTAMP" in data_type:
            return f"TO_TIMESTAMP('{s}', 'YYYY-MM-DD HH24:MI:SS.FF')"
        return f"TO_DATE('{s}', 'YYYY-MM-DD HH24:MI:SS')"
    # Default: string literal
    escaped = str(value).replace("'", "''")
    return f"'{escaped}'"


@router.get("/inserts/{table_name}")
def generate_inserts(table_name: str):
    """Generate INSERT statements for all rows of a table in the READ database."""
    tname = _validate(table_name)
    try:
        with read_engine.connect() as conn:
            # Get column metadata
            col_rows = conn.execute(_COLUMNS_QUERY, {"table_name": tname}).fetchall()
            if not col_rows:
                raise HTTPException(status_code=404, detail=f"Table {tname} not found or has no columns")

            columns = []
            col_types = {}
            for r in col_rows:
                cname, dtype = r[0], r[1]
                if dtype not in _SKIP_TYPES:
                    columns.append(cname)
                    col_types[cname] = dtype

            if not columns:
                return {
                    "table_name": tname,
                    "sql": f"-- All columns in {tname} have unsupported types for INSERT generation",
                    "row_count": 0,
                    "truncated": False,
                }

            col_list = ", ".join(columns)
            select_sql = f'SELECT {col_list} FROM "{tname}" ORDER BY 1'

            rows = conn.execute(text(select_sql)).fetchmany(MAX_INSERT_ROWS + 1)
            truncated = len(rows) > MAX_INSERT_ROWS
            if truncated:
                rows = rows[:MAX_INSERT_ROWS]

            lines: list[str] = []
            for row in rows:
                vals = ", ".join(
                    _sql_literal(row[i], col_types[columns[i]])
                    for i in range(len(columns))
                )
                lines.append(f'INSERT INTO "{tname}" ({col_list}) VALUES ({vals});')

            sql = "\n".join(lines)
            return {
                "table_name": tname,
                "sql": sql,
                "row_count": len(rows),
                "truncated": truncated,
            }
    except HTTPException:
        raise
    except Exception as e:
        logger.error("generate_inserts failed for %s: %s", tname, e)
        logger.error(traceback.format_exc())
        raise HTTPException(status_code=500, detail=str(e))
