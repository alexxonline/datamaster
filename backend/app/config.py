import os
from dotenv import load_dotenv
from pathlib import Path

env_path = Path(__file__).resolve().parent.parent.parent / ".env"
load_dotenv(dotenv_path=env_path)

READ_DB_URL: str = os.environ["READ_DB"]
WRITE_DB_URL: str = os.environ["WRITE_DB"]
