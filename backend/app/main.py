import logging
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from app.routers import schema_diff
from app.routers import data_diff
from app.routers import config
from app.routers import sql_scripts

logging.basicConfig(level=logging.DEBUG)
logger = logging.getLogger(__name__)

app = FastAPI(title="DataMaster API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(schema_diff.router)
app.include_router(data_diff.router)
app.include_router(config.router)
app.include_router(sql_scripts.router)


@app.get("/api/health")
def health():
    return {"status": "ok"}


# Serve Preact SPA — must be mounted LAST so API routes take precedence
_DIST = Path(__file__).resolve().parent.parent.parent / "dm-front" / "dist"
if _DIST.is_dir():
    app.mount("/", StaticFiles(directory=_DIST, html=True), name="frontend")
