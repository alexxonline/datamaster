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


class ColumnInfo(BaseModel):
    column_name: str
    data_type: str
    data_length: int | None = None
    data_precision: int | None = None
    data_scale: int | None = None
    nullable: str | None = None
    column_id: int | None = None


class ColumnDiff(BaseModel):
    column_name: str
    status: str  # "only_in_read" | "only_in_write" | "match" | "diff"
    read_col: ColumnInfo | None = None
    write_col: ColumnInfo | None = None


class TableColumnDiffResponse(BaseModel):
    table_name: str
    columns: list[ColumnDiff]
