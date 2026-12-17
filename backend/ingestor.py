"""Official keyless data ingestor for weather, air quality, earthquakes, and public holidays."""

from __future__ import annotations

import concurrent.futures
import json
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

from backend import db

SNAPSHOT_JSON_PATH = db.DATA_DIR / "snapshot.json"

PRESET_CITIES: list[dict[str, Any]] = [
    {"name": "서울특별시", "lat": 37.5665, "lon": 126.9780, "country_code": "KR"},
    {"name": "부산광역시", "lat": 35.1796, "lon": 129.0756, "country_code": "KR"},
    {"name": "제주시", "lat": 33.4996, "lon": 126.5312, "country_code": "KR"},
    {"name": "인천광역시", "lat": 37.4563, "lon": 126.7052, "country_code": "KR"},
    {"name": "대구광역시", "lat": 35.8714, "lon": 128.6014, "country_code": "KR"},
    {"name": "대전광역시", "lat": 36.3504, "lon": 127.3845, "country_code": "KR"},
    {"name": "광주광역시", "lat": 35.1595, "lon": 126.8526, "country_code": "KR"},
    {"name": "도쿄", "lat": 35.6762, "lon": 139.6503, "country_code": "JP"},
    {"name": "뉴욕", "lat": 40.7128, "lon": -74.0060, "country_code": "US"},
]


def fetch_json(url: str, timeout: int = 12) -> Any:
    """Perform an HTTP GET request and decode UTF-8 JSON."""
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "LocationWeatherPortal/1.0 (keyless-open-data)"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def reverse_geocode(lat: float, lon: float) -> tuple[str, str | None]:
    """Resolve coordinates into a Korean display name and ISO country code."""
    try:
        url = (
            "https://api.bigdatacloud.net/data/reverse-geocode-client"
            f"?latitude={lat}&longitude={lon}&localityLanguage=ko"
        )
        data = fetch_json(url, timeout=8)
        parts = [
            data.get("city") or data.get("locality"),
            data.get("principalSubdivision"),
            data.get("countryName"),
        ]
        unique = []
        for p in parts:
            if p and p not in unique:
                unique.append(p)
        name = " ".join(unique[:2]) if unique else f"위도 {lat:.2f}, 경도 {lon:.2f}"
        return name, data.get("countryCode")
    except Exception:
        return f"위도 {lat:.2f}, 경도 {lon:.2f}", None


def compute_temp_diff_yesterday(weather_json: dict[str, Any]) -> float | None:
    """Compare current temperature with yesterday's temperature at the same hour."""
    hourly = weather_json.get("hourly") or {}
    times = hourly.get("time") or []
    temps = hourly.get("temperature_2m") or []
    current = weather_json.get("current") or {}
    cur_time = current.get("time")
    cur_temp = current.get("temperature_2m")
    if not cur_time or cur_temp is None or not times:
        return None

    cur_hour_prefix = cur_time[:13]
    try:
        idx = next(i for i, t in enumerate(times) if t.startswith(cur_hour_prefix))
        yesterday_idx = idx - 24
        if 0 <= yesterday_idx < len(temps) and temps[yesterday_idx] is not None:
            return round(float(cur_temp) - float(temps[yesterday_idx]), 1)
    except StopIteration:
        pass
    return None


def trim_future_hourly_and_daily(weather_json: dict[str, Any]) -> dict[str, Any]:
    """Keep past_days=1 metadata for comparison, while aligning daily forecast from today."""
    daily = weather_json.get("daily")
    current_time = (weather_json.get("current") or {}).get("time", "")
    today_str = current_time[:10]
    if daily and daily.get("time") and today_str:
        times = daily["time"]
        start_idx = 0
        for i, d in enumerate(times):
            if d >= today_str:
                start_idx = i
                break
        if start_idx > 0:
            for key, val in list(daily.items()):
                if isinstance(val, list):
                    daily[key] = val[start_idx:]
    return weather_json


def fetch_location_bundle(lat: float, lon: float) -> dict[str, Any]:
    """Fetch weather, elevation, yesterday comparison, and air quality from Open-Meteo."""
    weather_url = (
        f"https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}"
        "&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,"
        "precipitation,weather_code,cloud_cover,surface_pressure,wind_speed_10m,wind_direction_10m"
        "&hourly=temperature_2m,weather_code,precipitation_probability,is_day"
        "&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_probability_max"
        "&wind_speed_unit=ms&timezone=auto&past_days=1&forecast_days=7"
    )
    air_url = (
        f"https://air-quality-api.open-meteo.com/v1/air-quality?latitude={lat}&longitude={lon}"
        "&current=pm10,pm2_5,ozone,nitrogen_dioxide,carbon_monoxide,european_aqi"
    )

    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        f_weather = pool.submit(fetch_json, weather_url, 12)
        f_air = pool.submit(fetch_json, air_url, 10)
        weather_raw = f_weather.result()
        try:
            air_raw = f_air.result()
        except Exception:
            air_raw = None

    temp_diff = compute_temp_diff_yesterday(weather_raw)
    weather_clean = trim_future_hourly_and_daily(weather_raw)
    return {
        "weather": weather_clean,
        "air": air_raw,
        "temp_diff_yesterday": temp_diff,
        "elevation": weather_clean.get("elevation"),
    }


def ingest_single_location(
    lat: float,
    lon: float,
    name: str | None = None,
    country_code: str | None = None,
    is_preset: bool = False,
) -> dict[str, Any]:
    """Fetch official data for coordinates and persist into SQLite."""
    resolved_name = name
    resolved_cc = country_code
    if not resolved_name or not resolved_cc:
        geo_name, geo_cc = reverse_geocode(lat, lon)
        if not resolved_name:
            resolved_name = geo_name
        if not resolved_cc:
            resolved_cc = geo_cc

    bundle = fetch_location_bundle(lat, lon)
    weather = bundle["weather"]
    air = bundle["air"] or {}
    cur = weather.get("current") or {}
    daily = weather.get("daily") or {}
    air_cur = air.get("current") or {}

    uv_list = daily.get("uv_index_max") or []
    summary = {
        "temperature_c": cur.get("temperature_2m"),
        "apparent_c": cur.get("apparent_temperature"),
        "temp_diff_yesterday": bundle["temp_diff_yesterday"],
        "humidity": cur.get("relative_humidity_2m"),
        "wind_speed": cur.get("wind_speed_10m"),
        "wind_dir": cur.get("wind_direction_10m"),
        "precipitation": cur.get("precipitation"),
        "cloud_cover": cur.get("cloud_cover"),
        "pressure": cur.get("surface_pressure"),
        "weather_code": cur.get("weather_code"),
        "is_day": cur.get("is_day"),
        "pm10": air_cur.get("pm10"),
        "pm25": air_cur.get("pm2_5"),
        "ozone": air_cur.get("ozone"),
        "no2": air_cur.get("nitrogen_dioxide"),
        "co": air_cur.get("carbon_monoxide"),
        "aqi_eu": air_cur.get("european_aqi"),
        "uv_max": uv_list[0] if uv_list else None,
    }

    payload = {
        "weather": weather,
        "air": air if air else None,
        "temp_diff_yesterday": bundle["temp_diff_yesterday"],
        "elevation": bundle["elevation"],
    }

    with db.get_connection() as conn:
        loc_id = db.upsert_location(
            conn,
            name=resolved_name or f"{lat:.2f}, {lon:.2f}",
            lat=lat,
            lon=lon,
            country_code=resolved_cc,
            elevation=bundle["elevation"],
            is_preset=is_preset,
        )
        snapshot_id = db.insert_weather_snapshot(conn, loc_id, summary, payload)
        if resolved_cc:
            ensure_country_holidays(conn, resolved_cc)
        history = db.get_location_history(conn, loc_id, limit=12)

    return {
        "location": {
            "id": loc_id,
            "name": resolved_name,
            "country_code": resolved_cc,
            "lat": lat,
            "lon": lon,
            "elevation": bundle["elevation"],
        },
        "snapshot_id": snapshot_id,
        "fetched_at": db.utc_now_iso(),
        "cache_hit": False,
        "temp_diff_yesterday": bundle["temp_diff_yesterday"],
        "weather": weather,
        "air": air if air else None,
        "history": history,
    }


def ingest_earthquakes() -> int:
    """Fetch recent M4.5+ global earthquakes from USGS and store in SQLite."""
    url = "https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&minmagnitude=4.5&limit=10&orderby=time"
    data = fetch_json(url, timeout=12)
    features = data.get("features") or []
    events: list[dict[str, Any]] = []
    for f in features:
        props = f.get("properties") or {}
        coords = (f.get("geometry") or {}).get("coordinates") or [None, None, None]
        if coords[0] is None or coords[1] is None or props.get("mag") is None:
            continue
        events.append(
            {
                "event_id": f.get("id"),
                "place": props.get("place") or "Unknown location",
                "magnitude": float(props["mag"]),
                "depth_km": float(coords[2]) if coords[2] is not None else None,
                "lat": float(coords[1]),
                "lon": float(coords[0]),
                "event_time_ms": int(props.get("time") or 0),
                "url": props.get("url"),
            }
        )
    with db.get_connection() as conn:
        return db.upsert_earthquakes(conn, events)


def ensure_country_holidays(conn: Any, country_code: str) -> int:
    """Fetch upcoming public holidays from Nager.Date if not stored today."""
    code = country_code.upper()
    today_prefix = db.utc_now_iso()[:10]
    existing = conn.execute(
        "SELECT COUNT(*) AS cnt FROM public_holidays WHERE country_code = ? AND fetched_at LIKE ?",
        (code, f"{today_prefix}%"),
    ).fetchone()
    if existing and existing["cnt"] > 0:
        return 0

    try:
        url = f"https://date.nager.at/api/v3/NextPublicHolidays/{urllib.parse.quote(code)}"
        items = fetch_json(url, timeout=8)
        if not isinstance(items, list):
            return 0
        holidays = [
            {
                "date": item.get("date", ""),
                "local_name": item.get("localName") or item.get("name", ""),
                "name": item.get("name", ""),
            }
            for item in items[:5]
            if item.get("date")
        ]
        return db.replace_country_holidays(conn, code, holidays)
    except Exception:
        return 0


def export_static_snapshot() -> Path:
    """Export stored DB overview and preset payloads to data/snapshot.json for static hosting."""
    db.DATA_DIR.mkdir(parents=True, exist_ok=True)
    with db.get_connection() as conn:
        overview = db.get_overview_data(conn)
        preset_payloads: dict[str, Any] = {}
        for city in overview["cities"]:
            row = conn.execute(
                "SELECT payload_json, fetched_at FROM weather_snapshots WHERE id = ?",
                (city["snapshot_id"],),
            ).fetchone()
            if row:
                parsed = json.loads(row["payload_json"])
                parsed["location"] = {
                    "id": city["id"],
                    "name": city["name"],
                    "country_code": city["country_code"],
                    "lat": city["lat"],
                    "lon": city["lon"],
                    "elevation": city["elevation"],
                }
                parsed["snapshot_id"] = city["snapshot_id"]
                parsed["fetched_at"] = row["fetched_at"]
                parsed["history"] = db.get_location_history(conn, city["id"], limit=8)
                preset_payloads[city["name"]] = parsed

    snapshot_doc = {
        "generated_at": db.utc_now_iso(),
        "overview": overview,
        "city_payloads": preset_payloads,
    }
    try:
        SNAPSHOT_JSON_PATH.write_text(
            json.dumps(snapshot_doc, ensure_ascii=False),
            encoding="utf-8",
        )
    except OSError:
        pass
    return SNAPSHOT_JSON_PATH


def ensure_db_ready() -> None:
    """Initialize SQLite and quickly seed from data/snapshot.json if empty (fast cold start)."""
    db.init_db()
    with db.get_connection() as conn:
        cnt = conn.execute("SELECT COUNT(*) FROM weather_snapshots").fetchone()[0]
        if cnt > 0:
            return
        if not SNAPSHOT_JSON_PATH.is_file():
            return
        try:
            doc = json.loads(SNAPSHOT_JSON_PATH.read_text(encoding="utf-8"))
        except Exception:
            return

        overview = doc.get("overview") or {}
        city_payloads = doc.get("city_payloads") or {}
        for c in overview.get("cities") or []:
            name = c.get("name")
            if not name:
                continue
            loc_id = db.upsert_location(
                conn,
                name=name,
                lat=float(c["lat"]),
                lon=float(c["lon"]),
                country_code=c.get("country_code"),
                elevation=c.get("elevation"),
                is_preset=bool(c.get("is_preset")),
            )
            payload_doc = city_payloads.get(name) or {}
            payload = {
                "weather": payload_doc.get("weather"),
                "air": payload_doc.get("air"),
                "temp_diff_yesterday": payload_doc.get("temp_diff_yesterday"),
                "elevation": c.get("elevation"),
            }
            if payload["weather"]:
                db.insert_weather_snapshot(
                    conn,
                    loc_id,
                    {
                        "temperature_c": c.get("temperature_c"),
                        "apparent_c": c.get("apparent_c"),
                        "temp_diff_yesterday": c.get("temp_diff_yesterday"),
                        "humidity": c.get("humidity"),
                        "wind_speed": c.get("wind_speed"),
                        "precipitation": c.get("precipitation"),
                        "weather_code": c.get("weather_code"),
                        "is_day": c.get("is_day"),
                        "pm10": c.get("pm10"),
                        "pm25": c.get("pm25"),
                        "ozone": c.get("ozone"),
                        "no2": c.get("no2"),
                        "aqi_eu": c.get("aqi_eu"),
                        "uv_max": c.get("uv_max"),
                    },
                    payload,
                )
        eqs = overview.get("earthquakes") or []
        if eqs:
            db.upsert_earthquakes(conn, eqs)
        by_cc: dict[str, list[dict[str, Any]]] = {}
        for h in overview.get("holidays") or []:
            cc = h.get("country_code")
            if cc:
                by_cc.setdefault(cc, []).append(
                    {
                        "date": h.get("holiday_date", ""),
                        "local_name": h.get("local_name", ""),
                        "name": h.get("name", ""),
                    }
                )
        for cc, items in by_cc.items():
            db.replace_country_holidays(conn, cc, items)
        db.record_ingestion_run(
            conn,
            trigger_type="snapshot-seed",
            started_at=doc.get("generated_at") or db.utc_now_iso(),
            finished_at=db.utc_now_iso(),
            records_written=len(overview.get("cities") or []) + len(eqs),
            status="success",
            notes="Seeded SQLite from bundled data/snapshot.json",
        )


def run_full_ingestion(trigger_type: str = "manual") -> dict[str, Any]:
    """Ingest all preset cities, global earthquakes, and holidays, then export JSON snapshot."""
    db.init_db()
    started_at = db.utc_now_iso()
    records_written = 0
    errors: list[str] = []

    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        future_map = {
            pool.submit(
                ingest_single_location,
                c["lat"],
                c["lon"],
                c["name"],
                c["country_code"],
                True,
            ): c["name"]
            for c in PRESET_CITIES
        }
        for fut in concurrent.futures.as_completed(future_map):
            city_name = future_map[fut]
            try:
                fut.result()
                records_written += 1
            except Exception as exc:
                errors.append(f"{city_name}: {exc}")

    try:
        eq_count = ingest_earthquakes()
        records_written += eq_count
    except Exception as exc:
        errors.append(f"USGS earthquakes: {exc}")

    finished_at = db.utc_now_iso()
    status = "partial" if errors and records_written > 0 else ("failed" if errors else "success")
    notes = "; ".join(errors) if errors else f"Ingested {len(PRESET_CITIES)} cities + USGS earthquakes"

    with db.get_connection() as conn:
        run_id = db.record_ingestion_run(
            conn,
            trigger_type=trigger_type,
            started_at=started_at,
            finished_at=finished_at,
            records_written=records_written,
            status=status,
            notes=notes,
        )

    export_path = export_static_snapshot()
    return {
        "run_id": run_id,
        "status": status,
        "records_written": records_written,
        "started_at": started_at,
        "finished_at": finished_at,
        "notes": notes,
        "snapshot_file": str(export_path),
    }


def search_cities_remote(query: str) -> list[dict[str, Any]]:
    """Proxy Open-Meteo Geocoding API without API keys."""
    url = (
        "https://geocoding-api.open-meteo.com/v1/search"
        f"?name={urllib.parse.quote(query)}&count=6&language=ko&format=json"
    )
    data = fetch_json(url, timeout=8)
    return data.get("results") or []


if __name__ == "__main__":
    result = run_full_ingestion(trigger_type="cli")
    print(json.dumps(result, ensure_ascii=False, indent=2))

