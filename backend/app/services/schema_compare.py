import logging
import re

from sqlalchemy import text, bindparam
from sqlalchemy.engine import Engine

logger = logging.getLogger(__name__)

OBJECT_TYPES = ("TABLE", "VIEW", "TRIGGER", "PROCEDURE", "SEQUENCE")

_QUERY = text("""
    SELECT object_name, object_type, status
    FROM user_objects
    WHERE object_type IN :types
    ORDER BY object_type, object_name
""").bindparams(bindparam("types", expanding=True))


def get_objects(engine: Engine) -> dict[str, set[str]]:
    """Return a dict mapping object_type -> set of object names."""
    result: dict[str, set[str]] = {t: set() for t in OBJECT_TYPES}
    logger.info("Querying objects from %s", engine.url)
    with engine.connect() as conn:
        logger.debug("Executing query: %s", _QUERY.text.strip())
        rows = conn.execute(_QUERY, {"types": list(OBJECT_TYPES)})
        for row in rows:
            obj_type: str = row[1]
            obj_name: str = row[0]
            if obj_type in result:
                result[obj_type].add(obj_name)
    for t, names in result.items():
        logger.debug("  %s: %d objects", t, len(names))
    return result


def compare_schemas(
    read_engine: Engine, write_engine: Engine
) -> list[dict]:
    read_objects = get_objects(read_engine)
    write_objects = get_objects(write_engine)

    diffs: list[dict] = []
    for obj_type in OBJECT_TYPES:
        r = read_objects.get(obj_type, set())
        w = write_objects.get(obj_type, set())
        diffs.append(
            {
                "object_type": obj_type,
                "only_in_read": sorted(r - w),
                "only_in_write": sorted(w - r),
                "in_both": sorted(r & w),
            }
        )
    return diffs


_COLUMNS_QUERY = text("""
    SELECT column_name, data_type, data_length, data_precision, data_scale, nullable, column_id
    FROM user_tab_columns
    WHERE table_name = :table_name
    ORDER BY column_id
""")


def get_table_columns(engine: Engine, table_name: str) -> dict[str, dict]:
    """Return a dict mapping column_name -> column_info for a given table."""
    with engine.connect() as conn:
        rows = conn.execute(_COLUMNS_QUERY, {"table_name": table_name.upper()})
        return {
            row[0]: {
                "column_name": row[0],
                "data_type": row[1],
                "data_length": row[2],
                "data_precision": row[3],
                "data_scale": row[4],
                "nullable": row[5],
                "column_id": row[6],
            }
            for row in rows
        }


def compare_table_columns(
    read_engine: Engine, write_engine: Engine, table_name: str
) -> list[dict]:
    """Compare columns of a table between two databases."""
    read_cols = get_table_columns(read_engine, table_name)
    write_cols = get_table_columns(write_engine, table_name)

    all_columns = sorted(set(read_cols.keys()) | set(write_cols.keys()))
    diffs: list[dict] = []
    for col_name in all_columns:
        r = read_cols.get(col_name)
        w = write_cols.get(col_name)
        if r and not w:
            status = "only_in_read"
        elif w and not r:
            status = "only_in_write"
        elif r == w:
            status = "match"
        else:
            status = "diff"
        diffs.append(
            {
                "column_name": col_name,
                "status": status,
                "read_col": r,
                "write_col": w,
            }
        )
    return diffs


# ---------------------------------------------------------------------------
# Data diff helpers
# ---------------------------------------------------------------------------

_SAFE_IDENTIFIER_RE = re.compile(r'^[A-Z0-9_$#]{1,128}$')

# Column types that Oracle MINUS cannot handle
_MINUS_UNSUPPORTED_TYPES = {
    "BLOB", "CLOB", "NCLOB", "XMLTYPE", "RAW", "LONG RAW", "LONG",
}

ROW_DIFF_LIMIT = 200  # max rows returned per side


def _validate_identifier(name: str) -> str:
    """Raise ValueError if name is not a safe Oracle identifier; return upper-cased name."""
    upper = name.upper()
    if not _SAFE_IDENTIFIER_RE.match(upper):
        raise ValueError(f"Unsafe identifier: {name!r}")
    return upper


def _columns_are_identical(read_cols: dict, write_cols: dict) -> bool:
    if set(read_cols.keys()) != set(write_cols.keys()):
        return False
    return all(read_cols[k] == write_cols[k] for k in read_cols)


def get_tables_data_status(
    read_engine: Engine, write_engine: Engine
) -> list[dict]:
    """Return all tables across both DBs with their comparison status."""
    read_objects = get_objects(read_engine)
    write_objects = get_objects(write_engine)

    read_tables = read_objects.get("TABLE", set())
    write_tables = write_objects.get("TABLE", set())

    result: list[dict] = []

    for name in sorted(read_tables - write_tables):
        result.append({"table_name": name, "status": "only_read"})

    for name in sorted(write_tables - read_tables):
        result.append({"table_name": name, "status": "only_write"})

    for name in sorted(read_tables & write_tables):
        read_cols = get_table_columns(read_engine, name)
        write_cols = get_table_columns(write_engine, name)
        if _columns_are_identical(read_cols, write_cols):
            result.append({"table_name": name, "status": "same_structure"})
        else:
            result.append({"table_name": name, "status": "diff_structure"})

    return result


def get_row_diff(
    read_engine: Engine, write_engine: Engine, table_name: str
) -> dict:
    """Fetch rows from both DBs and return the symmetric difference.

    Fetches up to ROW_DIFF_LIMIT rows per side after Python-side comparison.
    Skips MINUS-incompatible column types.
    """
    upper = _validate_identifier(table_name)

    read_cols = get_table_columns(read_engine, upper)
    write_cols = get_table_columns(write_engine, upper)

    if not _columns_are_identical(read_cols, write_cols):
        raise ValueError(f"Table {upper} does not have identical structure in both databases")

    # Build comparable column list (ordered by column_id), skipping unsupported types
    ordered_cols = sorted(read_cols.values(), key=lambda c: c["column_id"] or 0)
    comparable_cols = [
        c["column_name"] for c in ordered_cols
        if c["data_type"] not in _MINUS_UNSUPPORTED_TYPES
    ]
    skipped_cols = [
        c["column_name"] for c in ordered_cols
        if c["data_type"] in _MINUS_UNSUPPORTED_TYPES
    ]

    if not comparable_cols:
        return {
            "table_name": upper,
            "columns": [],
            "only_in_read": [],
            "only_in_write": [],
            "only_in_read_count": 0,
            "only_in_write_count": 0,
            "truncated": False,
            "identical": True,
            "skipped_columns": skipped_cols,
        }

    col_list = ", ".join(f'"{c}"' for c in comparable_cols)
    order_by = col_list  # order consistently for deterministic comparison
    # Fetch a reasonable cap to avoid runaway queries; timeout handles the rest
    fetch_cap = 5000
    sql = text(
        f'SELECT {col_list} FROM "{upper}" ORDER BY {order_by} '  # noqa: S608
        f'FETCH FIRST {fetch_cap} ROWS ONLY'
    )

    def _fetch_set(engine: Engine) -> tuple[dict[tuple, dict], bool]:
        with engine.connect() as conn:
            rows = conn.execute(sql)
            all_rows = [row for row in rows]
        row_map: dict[tuple, dict] = {}
        for raw in all_rows:
            values = tuple(raw)
            row_map[values] = dict(zip(comparable_cols, raw))
        over_cap = len(all_rows) >= fetch_cap
        return row_map, over_cap

    read_map, read_over = _fetch_set(read_engine)
    write_map, write_over = _fetch_set(write_engine)

    read_keys = set(read_map.keys())
    write_keys = set(write_map.keys())

    only_in_read = [read_map[k] for k in (read_keys - write_keys)]
    only_in_write = [write_map[k] for k in (write_keys - read_keys)]

    truncated_read = len(only_in_read) > ROW_DIFF_LIMIT
    truncated_write = len(only_in_write) > ROW_DIFF_LIMIT
    truncated = truncated_read or truncated_write or read_over or write_over

    only_in_read = only_in_read[:ROW_DIFF_LIMIT]
    only_in_write = only_in_write[:ROW_DIFF_LIMIT]

    return {
        "table_name": upper,
        "columns": comparable_cols,
        "only_in_read": only_in_read,
        "only_in_write": only_in_write,
        "only_in_read_count": len(only_in_read),
        "only_in_write_count": len(only_in_write),
        "truncated": truncated,
        "identical": len(only_in_read) == 0 and len(only_in_write) == 0 and not truncated,
        "skipped_columns": skipped_cols,
    }
