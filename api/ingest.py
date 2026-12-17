"""Vercel Serverless Function: POST /api/ingest."""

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
    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_POST(self) -> None:
        ingestor.ensure_db_ready()
        try:
            summary = ingestor.run_full_ingestion(trigger_type="vercel-manual")
            with db.get_connection() as conn:
                overview = db.get_overview_data(conn)
            send_json(self, 200, {"summary": summary, "overview": overview})
        except Exception as exc:
            send_json(self, 500, {"error": str(exc)})
