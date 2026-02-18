import logging
import traceback

from fastapi import APIRouter, HTTPException
from app.database import read_engine, write_engine
from app.schemas import SchemaDiffResponse, TableColumnDiffResponse
from app.services.schema_compare import compare_schemas, compare_table_columns

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/schema", tags=["schema"])


@router.get("/diff", response_model=SchemaDiffResponse)
def schema_diff():
    try:
        logger.info("Starting schema diff...")
        logger.debug("Read engine URL: %s", read_engine.url)
        logger.debug("Write engine URL: %s", write_engine.url)

        diffs = compare_schemas(read_engine, write_engine)

        read_count = sum(len(d["only_in_read"]) + len(d["in_both"]) for d in diffs)
        write_count = sum(len(d["only_in_write"]) + len(d["in_both"]) for d in diffs)

        logger.info("Schema diff complete: read=%d, write=%d objects", read_count, write_count)

        return SchemaDiffResponse(
            read_db=str(read_engine.url),
            write_db=str(write_engine.url),
            diffs=diffs,
            read_object_count=read_count,
            write_object_count=write_count,
        )
    except Exception as e:
        logger.error("Schema diff failed: %s", e)
        logger.error(traceback.format_exc())
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/table-columns/{table_name}", response_model=TableColumnDiffResponse)
def table_column_diff(table_name: str):
    try:
        logger.info("Comparing columns for table: %s", table_name)
        columns = compare_table_columns(read_engine, write_engine, table_name)
        return TableColumnDiffResponse(table_name=table_name.upper(), columns=columns)
    except Exception as e:
        logger.error("Table column diff failed for %s: %s", table_name, e)
        logger.error(traceback.format_exc())
        raise HTTPException(status_code=500, detail=str(e))
