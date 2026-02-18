import logging
import traceback
import concurrent.futures

from fastapi import APIRouter, HTTPException
from app.database import read_engine, write_engine
from app.schemas import TableDataListResponse, TableStructureStatus, RowDiffResponse
from app.services.schema_compare import get_tables_data_status, get_row_diff

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/data", tags=["data"])

ROW_DIFF_TIMEOUT = 10  # seconds


@router.get("/tables", response_model=TableDataListResponse)
def list_tables():
    """Return all tables with their comparison status across both databases."""
    try:
        logger.info("Listing tables with data status…")
        tables = get_tables_data_status(read_engine, write_engine)
        return TableDataListResponse(
            tables=[TableStructureStatus(**t) for t in tables]
        )
    except Exception as e:
        logger.error("list_tables failed: %s", e)
        logger.error(traceback.format_exc())
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/row-diff/{table_name}", response_model=RowDiffResponse)
def row_diff(table_name: str):
    """Compare actual rows between both databases for a table.

    Enforces a 10-second timeout — returns HTTP 408 if exceeded.
    """
    logger.info("Row diff requested for table: %s", table_name)
    try:
        with concurrent.futures.ThreadPoolExecutor(max_workers=1) as executor:
            future = executor.submit(get_row_diff, read_engine, write_engine, table_name)
            try:
                result = future.result(timeout=ROW_DIFF_TIMEOUT)
                return RowDiffResponse(**result)
            except concurrent.futures.TimeoutError:
                logger.warning("Row diff timed out for table: %s", table_name)
                raise HTTPException(
                    status_code=408,
                    detail=f"Comparison timed out after {ROW_DIFF_TIMEOUT}s — table may be too large",
                )
    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.error("Row diff failed for %s: %s", table_name, e)
        logger.error(traceback.format_exc())
        raise HTTPException(status_code=500, detail=str(e))
