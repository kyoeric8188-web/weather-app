"""Vercel Serverless Function: GET /api/search."""

from __future__ import annotations

import sys
import urllib.parse
from http.server import BaseHTTPRequestHandler
from pathlib import Path

ROOT_DIR = str(Path(__file__).resolve().parent.parent)
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from api._utils import send_json  # noqa: E402
from backend import ingestor  # noqa: E402


class handler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        params = urllib.parse.parse_qs(parsed.query)
        q = (params.get("q", [""])[0] or "").strip()
        if not q:
            send_json(self, 200, {"results": []})
            return
        try:
            results = ingestor.search_cities_remote(q)
            send_json(self, 200, {"results": results})
        except Exception as exc:
            send_json(self, 502, {"error": f"Geocoding search failed: {exc}"})
