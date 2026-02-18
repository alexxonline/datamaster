from fastapi import APIRouter
from app.database import read_engine, write_engine

router = APIRouter(prefix="/api/config", tags=["config"])


def _db_info(engine) -> dict:
    url = engine.url
    return {
        "host": url.host,
        "port": url.port,
        "username": url.username,
    }


@router.get("")
def get_config():
    return {
        "read_db": _db_info(read_engine),
        "write_db": _db_info(write_engine),
    }
