from pydantic import BaseModel


class ObjectInfo(BaseModel):
    name: str
    object_type: str
    status: str | None = None


class ObjectDiff(BaseModel):
    object_type: str
    only_in_read: list[str]
    only_in_write: list[str]
    in_both: list[str]


class SchemaDiffResponse(BaseModel):
    read_db: str
    write_db: str
    diffs: list[ObjectDiff]
    read_object_count: int
    write_object_count: int
