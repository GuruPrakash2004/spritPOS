"""Where direct mode keeps what the desktop database has no table for (login settings, roles and rights).

The shop's owner chose the database: dbo.Web_AppSetting, Section 'direct', one JSON value per name. It is the one table
the app makes in direct mode, created when missing. An earlier file in backend/data is copied into it once. A login
that may not create tables keeps using the file, and the log says so.
"""
import logging
from pathlib import Path

from . import db

logger = logging.getLogger("vlqms.kept")
_in_db = False
_cache: dict[str, str] = {}   # name -> what the table holds, so an ordinary save asks the database nothing

CREATE = """IF OBJECT_ID('dbo.Web_AppSetting', 'U') IS NULL
CREATE TABLE dbo.Web_AppSetting (
    Section   VARCHAR(50)   NOT NULL,
    [Key]     NVARCHAR(200) NOT NULL,
    Value     NVARCHAR(MAX) NULL,
    ChangedAt DATETIME2     NOT NULL CONSTRAINT DF_Web_AppSetting_ChangedAt DEFAULT SYSUTCDATETIME(),
    ChangedBy VARCHAR(50)   NULL,
    CONSTRAINT PK_Web_AppSetting PRIMARY KEY (Section, [Key])
)"""


def prepare() -> None:
    """At start-up and after a reload: make the table when it is missing."""
    global _in_db
    _cache.clear()
    try:
        with db.transaction() as cur:
            cur.execute_raw(CREATE)
        _in_db = True
    except Exception:   # noqa: BLE001 - no right to create: the files go on working
        logger.exception("dbo.Web_AppSetting could not be created; settings stay in files in backend/data")
        _in_db = False


def read(name: str, path: Path) -> str | None:
    """The saved text, or None when nothing is saved yet."""
    if _in_db:
        if name in _cache:
            return _cache[name]
        row = db.fetchone("SELECT Value FROM dbo.Web_AppSetting WHERE Section = 'direct' AND [Key] = ?", (name,))
        if row and row.get("Value") is not None:
            _cache[name] = row["Value"]
            return row["Value"]
    if not path.exists():
        return None
    text = path.read_text(encoding="utf-8")
    if _in_db:
        write(name, path, text)   # the earlier file moves into the table
    return text


def write(name: str, path: Path, text: str) -> None:
    """Save the text. Raises when it can't, so the request says "not saved"."""
    if _in_db:
        with db.transaction() as cur:
            changed = cur.execute("UPDATE dbo.Web_AppSetting SET Value = ?, ChangedAt = SYSUTCDATETIME() WHERE Section = 'direct' AND [Key] = ?", (text, name))
            if not changed:
                cur.execute("INSERT INTO dbo.Web_AppSetting (Section, [Key], Value) VALUES ('direct', ?, ?)", (name, text))
        _cache[name] = text
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(text, encoding="utf-8")
    tmp.replace(path)   # atomic: never half a file
