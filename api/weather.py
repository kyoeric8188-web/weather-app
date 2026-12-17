"""Vercel Serverless Function: GET /api/weather."""

from __future__ import annotations

import sys
import urllib.parse
from http.server import BaseHTTPRequestHandler
from pathlib import Path

ROOT_DIR = str(Path(__file__).resolve().parent.parent)
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from api._utils import send_json  # noqa: E402
from backend import ingestor, server  # noqa: E402


class handler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        ingestor.ensure_db_ready()
        parsed = urllib.parse.urlparse(self.path)
        params = urllib.parse.parse_qs(parsed.query)
        try:
            lat = float(params.get("lat", [""])[0])
            lon = float(params.get("lon", [""])[0])
        except ValueError:
            send_json(self, 400, {"error": "Valid lat and lon query parameters are required."})
            return

        if not (-90 <= lat <= 90 and -180 <= lon <= 180):
            send_json(self, 400, {"error": "Coordinates out of range."})
            return

        name = params.get("name", [None])[0]
        force = params.get("force", ["0"])[0] in ("1", "true", "yes")
        try:
            payload = server.get_or_ingest_weather(lat=lat, lon=lon, name=name, force=force)
            send_json(self, 200, payload)
        except Exception as exc:
            send_json(self, 502, {"error": f"Upstream data fetch failed: {exc}"})
