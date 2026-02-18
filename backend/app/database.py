from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from app.config import READ_DB_URL, WRITE_DB_URL

read_engine = create_engine(READ_DB_URL, pool_pre_ping=True)
write_engine = create_engine(WRITE_DB_URL, pool_pre_ping=True)

ReadSession = sessionmaker(bind=read_engine)
WriteSession = sessionmaker(bind=write_engine)
