import logging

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
