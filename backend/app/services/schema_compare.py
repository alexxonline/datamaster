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
