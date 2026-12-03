"""Run a module command with the database login the main app already uses (backend/.env), without writing it anywhere.

Run with the BACKEND's python (it can unseal DB_PASSWORD_ENC):
    ..\.venv\Scripts\python tools\with_app_db.py check-db      # SELECT-only test of every dataset, nothing sent to Google
    ..\.venv\Scripts\python tools\with_app_db.py serve         # start the module (same as start.ps1)
The URL is built in memory and handed to the module as MD_DATABASE_URL for that one process. The module only runs SELECTs.
"""
import os
import subprocess
import sys
from pathlib import Path
from urllib.parse import quote_plus

HERE = Path(__file__).resolve().parent.parent
BACKEND = HERE.parent   # this module lives in backend/analytics
sys.path.insert(0, str(BACKEND))
os.chdir(BACKEND)
from app import db  # noqa: E402  (loads backend/.env)


def url() -> str:
    """Url."""
    pwd = db._password()
    server = f"{db.DB_HOST},{db.DB_PORT}" if db.DB_PORT else db.DB_HOST
    return (f"mssql+pyodbc://{quote_plus(db.DB_USER)}:{quote_plus(pwd)}@{db.DB_HOST}{':' + str(db.DB_PORT) if db.DB_PORT else ''}/{db.DB_NAME}"
            f"?driver=ODBC+Driver+17+for+SQL+Server&TrustServerCertificate=yes")


if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "serve"
    env = dict(os.environ, MD_DATABASE_URL=url())
    py = [str(HERE / ".venv" / "Scripts" / "python.exe")]
    if mode == "check-db":
        code = (
            "from app.config import load_settings, load_datasets; from app import source\n"
            "s = load_settings(); ds = load_datasets(s.datasets_file)\n"
            "eng = source.make_engine(s.database_url)\n"
            "with eng.connect() as c:\n"
            "    for sp in ds:\n"
            "        try:\n"
            "            sql = source.expand_sql(c, sp.sql); source.read_table(c, f'SELECT * FROM ({sql}) q WHERE 1 = 0')\n"
            "            print('OK  ', sp.tab, source.count(c, sp.expect_rows))\n"
            "        except Exception as e:\n"
            "            c.rollback(); print('FAIL', sp.tab, str(e).splitlines()[0][:300])\n")
        sys.exit(subprocess.call(py + ["-c", code], cwd=HERE, env=env))
    sys.exit(subprocess.call(py + ["-m", "app"], cwd=HERE, env=env))
