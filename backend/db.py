"""SQLite persistence layer for weather, air quality, earthquakes, and public holidays."""

from __future__ import annotations

import json
import os
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
DEFAULT_DB_PATH = (
    Path("/tmp/weather_portal.db")
    if os.environ.get("VERCEL")
    else DATA_DIR / "weather_portal.db"
)
DB_PATH = Path(os.environ.get("WEATHER_DB_PATH", str(DEFAULT_DB_PATH)))


def utc_now_iso() -> str:
    """Return current UTC timestamp in ISO-8601 format."""
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def get_connection() -> sqlite3.Connection:
    """Open a SQLite connection with row access by column name and WAL mode."""
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH), timeout=15)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    return conn


def init_db() -> None:
    """Create database tables and indexes if they do not exist."""
    with get_connection() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS locations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                country_code TEXT,
                lat REAL NOT NULL,
                lon REAL NOT NULL,
                elevation REAL,
                is_preset INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_locations_coords
                ON locations (lat, lon);

            CREATE TABLE IF NOT EXISTS weather_snapshots (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                location_id INTEGER NOT NULL,
                fetched_at TEXT NOT NULL,
                temperature_c REAL,
                apparent_c REAL,
                temp_diff_yesterday REAL,
                humidity REAL,
                wind_speed REAL,
                wind_dir REAL,
                precipitation REAL,
                cloud_cover REAL,
                pressure REAL,
                weather_code INTEGER,
                is_day INTEGER,
                pm10 REAL,
                pm25 REAL,
                ozone REAL,
                no2 REAL,
                co REAL,
                aqi_eu REAL,
                uv_max REAL,
                payload_json TEXT NOT NULL,
                FOREIGN KEY (location_id) REFERENCES locations(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_snapshots_loc_time
                ON weather_snapshots (location_id, fetched_at DESC);

            CREATE TABLE IF NOT EXISTS earthquakes (
                event_id TEXT PRIMARY KEY,
                place TEXT NOT NULL,
                magnitude REAL NOT NULL,
                depth_km REAL,
                lat REAL NOT NULL,
                lon REAL NOT NULL,
                event_time_ms INTEGER NOT NULL,
                url TEXT,
                fetched_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_earthquakes_time
                ON earthquakes (event_time_ms DESC);

            CREATE TABLE IF NOT EXISTS public_holidays (
                country_code TEXT NOT NULL,
                holiday_date TEXT NOT NULL,
                local_name TEXT NOT NULL,
                name TEXT NOT NULL,
                fetched_at TEXT NOT NULL,
                PRIMARY KEY (country_code, holiday_date, name)
            );

            CREATE TABLE IF NOT EXISTS ingestion_runs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                trigger_type TEXT NOT NULL,
                started_at TEXT NOT NULL,
                finished_at TEXT,
                records_written INTEGER NOT NULL DEFAULT 0,
                status TEXT NOT NULL,
                notes TEXT
            );
            """
        )


def find_location_near(
    conn: sqlite3.Connection, lat: float, lon: float, tolerance: float = 0.02
) -> sqlite3.Row | None:
    """Find the closest stored location within a small coordinate bounding box."""
    return conn.execute(
        """
        SELECT *,
               ((lat - ?) * (lat - ?) + (lon - ?) * (lon - ?)) AS dist_sq
        FROM locations
        WHERE ABS(lat - ?) <= ? AND ABS(lon - ?) <= ?
        ORDER BY dist_sq ASC
        LIMIT 1
        """,
        (lat, lat, lon, lon, lat, tolerance, lon, tolerance),
    ).fetchone()


def upsert_location(
    conn: sqlite3.Connection,
    name: str,
    lat: float,
    lon: float,
    country_code: str | None = None,
    elevation: float | None = None,
    is_preset: bool = False,
) -> int:
    """Insert or update a location record and return its ID."""
    now = utc_now_iso()
    existing = find_location_near(conn, lat, lon, tolerance=0.02)
    if existing:
        conn.execute(
            """
            UPDATE locations
            SET name = COALESCE(NULLIF(?, ''), name),
                country_code = COALESCE(?, country_code),
                elevation = COALESCE(?, elevation),
                is_preset = CASE WHEN ? = 1 THEN 1 ELSE is_preset END,
                updated_at = ?
            WHERE id = ?
            """,
            (name, country_code, elevation, 1 if is_preset else 0, now, existing["id"]),
        )
        return int(existing["id"])

    cur = conn.execute(
        """
        INSERT INTO locations (name, country_code, lat, lon, elevation, is_preset, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (name, country_code, lat, lon, elevation, 1 if is_preset else 0, now, now),
    )
    return int(cur.lastrowid)


def insert_weather_snapshot(
    conn: sqlite3.Connection,
    location_id: int,
    summary: dict[str, Any],
    payload: dict[str, Any],
) -> int:
    """Persist a normalized weather + air quality snapshot."""
    now = utc_now_iso()
    cur = conn.execute(
        """
        INSERT INTO weather_snapshots (
            location_id, fetched_at, temperature_c, apparent_c, temp_diff_yesterday,
            humidity, wind_speed, wind_dir, precipitation, cloud_cover, pressure,
            weather_code, is_day, pm10, pm25, ozone, no2, co, aqi_eu, uv_max, payload_json
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            location_id,
            now,
            summary.get("temperature_c"),
            summary.get("apparent_c"),
            summary.get("temp_diff_yesterday"),
            summary.get("humidity"),
            summary.get("wind_speed"),
            summary.get("wind_dir"),
            summary.get("precipitation"),
            summary.get("cloud_cover"),
            summary.get("pressure"),
            summary.get("weather_code"),
            summary.get("is_day"),
            summary.get("pm10"),
            summary.get("pm25"),
            summary.get("ozone"),
            summary.get("no2"),
            summary.get("co"),
            summary.get("aqi_eu"),
            summary.get("uv_max"),
            json.dumps(payload, ensure_ascii=False),
        ),
    )
    return int(cur.lastrowid)


def get_latest_snapshot_for_location(
    conn: sqlite3.Connection, location_id: int
) -> sqlite3.Row | None:
    """Return the most recent weather snapshot for a location."""
    return conn.execute(
        """
        SELECT * FROM weather_snapshots
        WHERE location_id = ?
        ORDER BY fetched_at DESC, id DESC
        LIMIT 1
        """,
        (location_id,),
    ).fetchone()


def get_location_history(
    conn: sqlite3.Connection, location_id: int, limit: int = 12
) -> list[dict[str, Any]]:
    """Return recent stored snapshot summaries for a location."""
    rows = conn.execute(
        """
        SELECT id, fetched_at, temperature_c, apparent_c, humidity, wind_speed,
               precipitation, weather_code, pm10, pm25, aqi_eu
        FROM weather_snapshots
        WHERE location_id = ?
        ORDER BY fetched_at DESC, id DESC
        LIMIT ?
        """,
        (location_id, limit),
    ).fetchall()
    return [dict(r) for r in rows]


def upsert_earthquakes(conn: sqlite3.Connection, events: list[dict[str, Any]]) -> int:
    """Store or update USGS earthquake records."""
    now = utc_now_iso()
    count = 0
    for ev in events:
        conn.execute(
            """
            INSERT INTO earthquakes (event_id, place, magnitude, depth_km, lat, lon, event_time_ms, url, fetched_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(event_id) DO UPDATE SET
                place = excluded.place,
                magnitude = excluded.magnitude,
                depth_km = excluded.depth_km,
                url = excluded.url,
                fetched_at = excluded.fetched_at
            """,
            (
                ev["event_id"],
                ev["place"],
                ev["magnitude"],
                ev.get("depth_km"),
                ev["lat"],
                ev["lon"],
                ev["event_time_ms"],
                ev.get("url"),
                now,
            ),
        )
        count += 1
    return count


def replace_country_holidays(
    conn: sqlite3.Connection, country_code: str, holidays: list[dict[str, Any]]
) -> int:
    """Store upcoming public holidays for a country."""
    now = utc_now_iso()
    code = country_code.upper()
    conn.execute("DELETE FROM public_holidays WHERE country_code = ?", (code,))
    count = 0
    for h in holidays:
        conn.execute(
            """
            INSERT OR REPLACE INTO public_holidays (country_code, holiday_date, local_name, name, fetched_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (code, h["date"], h["local_name"], h["name"], now),
        )
        count += 1
    return count


def record_ingestion_run(
    conn: sqlite3.Connection,
    trigger_type: str,
    started_at: str,
    finished_at: str,
    records_written: int,
    status: str,
    notes: str = "",
) -> int:
    """Append an ingestion audit log entry."""
    cur = conn.execute(
        """
        INSERT INTO ingestion_runs (trigger_type, started_at, finished_at, records_written, status, notes)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (trigger_type, started_at, finished_at, records_written, status, notes),
    )
    return int(cur.lastrowid)


def get_overview_data(conn: sqlite3.Connection) -> dict[str, Any]:
    """Aggregate tracked cities, earthquakes, holidays, and ingestion logs from SQLite."""
    cities = conn.execute(
        """
        SELECT l.id, l.name, l.country_code, l.lat, l.lon, l.elevation, l.is_preset,
               s.id AS snapshot_id, s.fetched_at, s.temperature_c, s.apparent_c,
               s.temp_diff_yesterday, s.humidity, s.wind_speed, s.precipitation,
               s.weather_code, s.is_day, s.pm10, s.pm25, s.ozone, s.no2, s.aqi_eu, s.uv_max
        FROM locations l
        JOIN weather_snapshots s
          ON s.id = (
            SELECT s2.id FROM weather_snapshots s2
            WHERE s2.location_id = l.id
            ORDER BY s2.fetched_at DESC, s2.id DESC
            LIMIT 1
          )
        ORDER BY l.is_preset DESC, s.fetched_at DESC
        LIMIT 24
        """
    ).fetchall()

    earthquakes = conn.execute(
        """
        SELECT event_id, place, magnitude, depth_km, lat, lon, event_time_ms, url, fetched_at
        FROM earthquakes
        ORDER BY event_time_ms DESC
        LIMIT 10
        """
    ).fetchall()

    holidays = conn.execute(
        """
        SELECT country_code, holiday_date, local_name, name, fetched_at
        FROM public_holidays
        ORDER BY country_code ASC, holiday_date ASC
        LIMIT 20
        """
    ).fetchall()

    runs = conn.execute(
        """
        SELECT id, trigger_type, started_at, finished_at, records_written, status, notes
        FROM ingestion_runs
        ORDER BY id DESC
        LIMIT 8
        """
    ).fetchall()

    stats_row = conn.execute(
        """
        SELECT
            (SELECT COUNT(*) FROM locations) AS location_count,
            (SELECT COUNT(*) FROM weather_snapshots) AS snapshot_count,
            (SELECT COUNT(*) FROM earthquakes) AS earthquake_count,
            (SELECT COUNT(*) FROM public_holidays) AS holiday_count
        """
    ).fetchone()

    return {
        "stats": dict(stats_row) if stats_row else {},
        "cities": [dict(r) for r in cities],
        "earthquakes": [dict(r) for r in earthquakes],
        "holidays": [dict(r) for r in holidays],
        "ingestion_runs": [dict(r) for r in runs],
    }

