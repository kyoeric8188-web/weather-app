"""Backend HTTP server with SQLite cache, official data APIs, and static frontend serving."""

from __future__ import annotations

import json
import mimetypes
import os
import threading
import time
import urllib.parse
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

from backend import db, ingestor

PORT = int(os.environ.get("PORT", "8080"))
CACHE_TTL_SECONDS = 15 * 60
BACKGROUND_INTERVAL_SECONDS = 30 * 60
INGEST_LOCK = threading.Lock()


def parse_iso_utc(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(value)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except ValueError:
        return None


def is_fresh(fetched_at: str | None, ttl_seconds: int = CACHE_TTL_SECONDS) -> bool:
    dt = parse_iso_utc(fetched_at)
    if not dt:
        return False
    return datetime.now(timezone.utc) - dt < timedelta(seconds=ttl_seconds)


def get_or_ingest_weather(
    lat: float,
    lon: float,
    name: str | None = None,
    force: bool = False,
) -> dict[str, Any]:
    """Serve weather from SQLite cache if fresh, otherwise ingest and persist new snapshot."""
    if not force:
        with db.get_connection() as conn:
            loc = db.find_location_near(conn, lat, lon, tolerance=0.02)
            if loc:
                snap = db.get_latest_snapshot_for_location(conn, int(loc["id"]))
                if snap and is_fresh(snap["fetched_at"]):
                    payload = json.loads(snap["payload_json"])
                    history = db.get_location_history(conn, int(loc["id"]), limit=12)
                    return {
                        "location": {
                            "id": loc["id"],
                            "name": name or loc["name"],
                            "country_code": loc["country_code"],
                            "lat": loc["lat"],
                            "lon": loc["lon"],
                            "elevation": loc["elevation"],
                        },
                        "snapshot_id": snap["id"],
                        "fetched_at": snap["fetched_at"],
                        "cache_hit": True,
                        "temp_diff_yesterday": payload.get("temp_diff_yesterday"),
                        "weather": payload.get("weather"),
                        "air": payload.get("air"),
                        "history": history,
                    }

    result = ingestor.ingest_single_location(lat=lat, lon=lon, name=name)
    try:
        ingestor.export_static_snapshot()
    except Exception:
        pass
    return result


def background_ingest_loop() -> None:
    """Periodically refresh preset cities, earthquakes, and holidays in SQLite."""
    while True:
        try:
            with db.get_connection() as conn:
                latest_run = conn.execute(
                    "SELECT finished_at FROM ingestion_runs ORDER BY id DESC LIMIT 1"
                ).fetchone()
                should_run = not latest_run or not is_fresh(
                    latest_run["finished_at"], ttl_seconds=BACKGROUND_INTERVAL_SECONDS
                )
            if should_run and INGEST_LOCK.acquire(blocking=False):
                try:
                    ingestor.run_full_ingestion(trigger_type="scheduled")
                finally:
                    INGEST_LOCK.release()
        except Exception as exc:
            print(f"[background-ingest] error: {exc}", flush=True)
        time.sleep(60)


class WeatherRequestHandler(BaseHTTPRequestHandler):
    """Serve REST API endpoints and static frontend assets."""

    server_version = "WeatherPortalBackend/1.0"

    def log_message(self, format: str, *args: Any) -> None:
        print(f"[http] {self.address_string()} - {format % args}", flush=True)

    def send_json(self, status: int, data: Any) -> None:
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_GET(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        params = urllib.parse.parse_qs(parsed.query)

        if path == "/api/health":
            self.handle_health()
            return
        if path == "/api/weather":
            self.handle_weather(params)
            return
        if path == "/api/overview":
            self.handle_overview()
            return
        if path == "/api/search":
            self.handle_search(params)
            return
        if path.startswith("/api/"):
            self.send_json(404, {"error": "Unknown API endpoint"})
            return

        self.serve_static(path)

    def do_POST(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/ingest":
            self.handle_manual_ingest()
            return
        self.send_json(404, {"error": "Unknown API endpoint"})

    def handle_health(self) -> None:
        with db.get_connection() as conn:
            overview = db.get_overview_data(conn)
        db_size = db.DB_PATH.stat().st_size if db.DB_PATH.exists() else 0
        self.send_json(
            200,
            {
                "status": "ok",
                "mode": "backend-sqlite",
                "db_file": db.DB_PATH.name,
                "db_size_bytes": db_size,
                "stats": overview["stats"],
                "latest_run": overview["ingestion_runs"][0] if overview["ingestion_runs"] else None,
            },
        )

    def handle_weather(self, params: dict[str, list[str]]) -> None:
        try:
            lat = float(params.get("lat", [""])[0])
            lon = float(params.get("lon", [""])[0])
        except ValueError:
            self.send_json(400, {"error": "Valid lat and lon query parameters are required."})
            return

        if not (-90 <= lat <= 90 and -180 <= lon <= 180):
            self.send_json(400, {"error": "Coordinates out of range."})
            return

        name = params.get("name", [None])[0]
        force = params.get("force", ["0"])[0] in ("1", "true", "yes")
        try:
            payload = get_or_ingest_weather(lat=lat, lon=lon, name=name, force=force)
            self.send_json(200, payload)
        except Exception as exc:
            self.send_json(502, {"error": f"Upstream data fetch failed: {exc}"})

    def handle_overview(self) -> None:
        with db.get_connection() as conn:
            overview = db.get_overview_data(conn)
        self.send_json(200, overview)

    def handle_search(self, params: dict[str, list[str]]) -> None:
        q = (params.get("q", [""])[0] or "").strip()
        if not q:
            self.send_json(200, {"results": []})
            return
        try:
            results = ingestor.search_cities_remote(q)
            self.send_json(200, {"results": results})
        except Exception as exc:
            self.send_json(502, {"error": f"Geocoding search failed: {exc}"})

    def handle_manual_ingest(self) -> None:
        if not INGEST_LOCK.acquire(blocking=False):
            self.send_json(409, {"error": "Ingestion is already running."})
            return
        try:
            summary = ingestor.run_full_ingestion(trigger_type="manual")
            with db.get_connection() as conn:
                overview = db.get_overview_data(conn)
            self.send_json(200, {"summary": summary, "overview": overview})
        except Exception as exc:
            self.send_json(500, {"error": str(exc)})
        finally:
            INGEST_LOCK.release()

    def serve_static(self, req_path: str) -> None:
        rel = req_path.lstrip("/") or "index.html"
        # Block access to backend source, git metadata, or raw sqlite files
        blocked_prefixes = ("api/", "backend/", ".git", ".github/", "data/weather_portal.db")
        if any(rel.startswith(p) for p in blocked_prefixes) or rel.endswith((".py", ".db", ".db-wal", ".db-shm")):
            self.send_json(403, {"error": "Forbidden"})
            return

        target = (db.BASE_DIR / rel).resolve()
        try:
            target.relative_to(db.BASE_DIR.resolve())
        except ValueError:
            self.send_json(403, {"error": "Forbidden"})
            return

        if not target.is_file():
            self.send_json(404, {"error": "Not found"})
            return

        mime, _ = mimetypes.guess_type(str(target))
        if target.suffix == ".js":
            mime = "application/javascript; charset=utf-8"
        elif target.suffix == ".css":
            mime = "text/css; charset=utf-8"
        elif target.suffix == ".html":
            mime = "text/html; charset=utf-8"
        elif target.suffix == ".json":
            mime = "application/json; charset=utf-8"
        elif not mime:
            mime = "application/octet-stream"

        data = target.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


def main() -> None:
    db.init_db()
    # Trigger immediate ingestion if DB has no snapshots yet
    with db.get_connection() as conn:
        cnt = conn.execute("SELECT COUNT(*) FROM weather_snapshots").fetchone()[0]
    if cnt == 0:
        print("[startup] Empty DB detected — running initial official data ingestion...", flush=True)
        ingestor.run_full_ingestion(trigger_type="startup")

    worker = threading.Thread(target=background_ingest_loop, daemon=True)
    worker.start()

    server = ThreadingHTTPServer(("0.0.0.0", PORT), WeatherRequestHandler)
    print(f"[server] Listening on http://localhost:{PORT} (DB: {db.DB_PATH})", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()

