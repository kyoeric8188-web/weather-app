"""Shared helper for Vercel Python Serverless Functions."""

from __future__ import annotations

import json
import sys
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from typing import Any

ROOT_DIR = str(Path(__file__).resolve().parent.parent)
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from backend import ingestor  # noqa: E402


def send_json(req_handler: BaseHTTPRequestHandler, status: int, data: Any) -> None:
    ingestor.ensure_db_ready()
    body = json.dumps(data, ensure_ascii=False).encode("utf-8")
    req_handler.send_response(status)
    req_handler.send_header("Content-Type", "application/json; charset=utf-8")
    req_handler.send_header("Content-Length", str(len(body)))
    req_handler.send_header("Access-Control-Allow-Origin", "*")
    req_handler.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
    req_handler.send_header("Access-Control-Allow-Headers", "Content-Type")
    req_handler.end_headers()
    req_handler.wfile.write(body)
