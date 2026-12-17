"""Vercel Serverless Function: GET /api/health."""

from __future__ import annotations

import sys
from http.server import BaseHTTPRequestHandler
from pathlib import Path

ROOT_DIR = str(Path(__file__).resolve().parent.parent)
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from api._utils import send_json  # noqa: E402
from backend import db, ingestor  # noqa: E402


class handler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        ingestor.ensure_db_ready()
        with db.get_connection() as conn:
            overview = db.get_overview_data(conn)
        db_size = db.DB_PATH.stat().st_size if db.DB_PATH.exists() else 0
        send_json(
            self,
            200,
            {
                "status": "ok",
                "mode": "vercel-python-sqlite",
                "db_file": db.DB_PATH.name,
                "db_size_bytes": db_size,
                "stats": overview["stats"],
                "latest_run": overview["ingestion_runs"][0] if overview["ingestion_runs"] else None,
            },
        )
