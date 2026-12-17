(() => {
  "use strict";

  const state = {
    unit: "C", // "C" | "F"
    backendMode: "detecting", // "backend-sqlite" | "static-snapshot"
    currentBundle: null,
    overview: null,
    staticSnapshot: null,
    location: {
      lat: null,
      lon: null,
      name: "",
      source: "gps", // "gps" | "search"
    },
  };

  const els = {
    cityInput: document.getElementById("cityInput"),
    searchBtn: document.getElementById("searchBtn"),
    searchResults: document.getElementById("searchResults"),
    locateBtn: document.getElementById("locateBtn"),
    unitToggle: document.getElementById("unitToggle"),

    backendModeBadge: document.getElementById("backendModeBadge"),
    dbStatsText: document.getElementById("dbStatsText"),
    lastIngestText: document.getElementById("lastIngestText"),
    ingestNowBtn: document.getElementById("ingestNowBtn"),

    statusBanner: document.getElementById("statusBanner"),
    statusIcon: document.getElementById("statusIcon"),
    statusTitle: document.getElementById("statusTitle"),
    statusDesc: document.getElementById("statusDesc"),
    quickCities: document.getElementById("quickCities"),

    loadingState: document.getElementById("loadingState"),
    loadingMessage: document.getElementById("loadingMessage"),
    weatherContent: document.getElementById("weatherContent"),

    sourceBadge: document.getElementById("sourceBadge"),
    cacheBadge: document.getElementById("cacheBadge"),
    locationName: document.getElementById("locationName"),
    locationMeta: document.getElementById("locationMeta"),
    updatedAt: document.getElementById("updatedAt"),

    currentIcon: document.getElementById("currentIcon"),
    currentTemp: document.getElementById("currentTemp"),
    tempUnitLabel: document.getElementById("tempUnitLabel"),
    weatherDesc: document.getElementById("weatherDesc"),
    tempRange: document.getElementById("tempRange"),
    yesterdayDiff: document.getElementById("yesterdayDiff"),

    metricHumidity: document.getElementById("metricHumidity"),
    metricHumiditySub: document.getElementById("metricHumiditySub"),
    metricWind: document.getElementById("metricWind"),
    metricWindDir: document.getElementById("metricWindDir"),
    metricPrecip: document.getElementById("metricPrecip"),
    metricCloud: document.getElementById("metricCloud"),
    metricUv: document.getElementById("metricUv"),
    metricUvLevel: document.getElementById("metricUvLevel"),
    metricAir: document.getElementById("metricAir"),
    metricAirSub: document.getElementById("metricAirSub"),
    metricAirExtra: document.getElementById("metricAirExtra"),
    metricSun: document.getElementById("metricSun"),
    metricPressure: document.getElementById("metricPressure"),

    hourlyList: document.getElementById("hourlyList"),
    dailyList: document.getElementById("dailyList"),

    trackedCitiesGrid: document.getElementById("trackedCitiesGrid"),
    earthquakeList: document.getElementById("earthquakeList"),
    holidayList: document.getElementById("holidayList"),
    locationHistoryList: document.getElementById("locationHistoryList"),
    ingestionLogList: document.getElementById("ingestionLogList"),
  };

  function describeWeatherCode(code, isDay = 1) {
    if (code === 0) {
      return {
        label: isDay ? "맑음" : "맑은 밤",
        emoji: isDay ? "☀️" : "🌙",
        theme: isDay ? "theme-clear-day" : "theme-clear-night",
        svgKey: isDay ? "sun" : "moon",
      };
    }
    if (code === 1 || code === 2) {
      return {
        label: code === 1 ? "대체로 맑음" : "구름 조금",
        emoji: isDay ? "🌤️" : "☁️",
        theme: isDay ? "theme-clear-day" : "theme-clear-night",
        svgKey: "partly",
      };
    }
    if (code === 3) {
      return { label: "흐림", emoji: "☁️", theme: "theme-cloudy", svgKey: "cloud" };
    }
    if (code === 45 || code === 48) {
      return { label: "안개", emoji: "🌫️", theme: "theme-cloudy", svgKey: "fog" };
    }
    if ([51, 53, 55, 56, 57].includes(code)) {
      return { label: "이슬비", emoji: "🌦️", theme: "theme-rain", svgKey: "rain" };
    }
    if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) {
      const heavy = [65, 82].includes(code);
      return { label: heavy ? "강한 비" : "비", emoji: "🌧️", theme: "theme-rain", svgKey: "rain" };
    }
    if ([71, 73, 75, 77, 85, 86].includes(code)) {
      return { label: "눈", emoji: "❄️", theme: "theme-snow", svgKey: "snow" };
    }
    if ([95, 96, 99].includes(code)) {
      return { label: "뇌우", emoji: "⛈️", theme: "theme-storm", svgKey: "storm" };
    }
    return { label: "날씨 정보", emoji: "⛅", theme: "theme-cloudy", svgKey: "cloud" };
  }

  function getWeatherSvg(svgKey) {
    const svgs = {
      sun: `
        <svg viewBox="0 0 64 64" fill="none">
          <circle cx="32" cy="32" r="14" fill="#FDE047"/>
          <g stroke="#FDE047" stroke-width="3.5" stroke-linecap="round">
            <line x1="32" y1="6" x2="32" y2="12"/><line x1="32" y1="52" x2="32" y2="58"/>
            <line x1="6" y1="32" x2="12" y2="32"/><line x1="52" y1="32" x2="58" y2="32"/>
            <line x1="13.6" y1="13.6" x2="17.9" y2="17.9"/><line x1="46.1" y1="46.1" x2="50.4" y2="50.4"/>
            <line x1="50.4" y1="13.6" x2="46.1" y2="17.9"/><line x1="17.9" y1="46.1" x2="13.6" y2="50.4"/>
          </g>
        </svg>`,
      moon: `
        <svg viewBox="0 0 64 64" fill="none">
          <path d="M42.5 41.5A17.5 17.5 0 0 1 22.5 13a18 18 0 1 0 28.5 22.5 17.3 17.3 0 0 1-8.5 6z" fill="#FEF08A"/>
          <circle cx="46" cy="18" r="2.2" fill="#E0F2FE"/><circle cx="52" cy="26" r="1.5" fill="#E0F2FE"/>
        </svg>`,
      partly: `
        <svg viewBox="0 0 64 64" fill="none">
          <circle cx="24" cy="24" r="10" fill="#FDE047"/>
          <path d="M22 48h24a10 10 0 0 0 1.4-19.9A13 13 0 0 0 22.3 25 11 11 0 0 0 22 48z" fill="#F8FAFC"/>
        </svg>`,
      cloud: `
        <svg viewBox="0 0 64 64" fill="none">
          <path d="M18 46h28a10 10 0 0 0 1.4-19.9A13 13 0 0 0 22.3 23 11 11 0 0 0 18 46z" fill="#E2E8F0"/>
        </svg>`,
      fog: `
        <svg viewBox="0 0 64 64" fill="none">
          <path d="M18 36h28a9 9 0 0 0 1.2-17.9A12 12 0 0 0 23.8 15 10 10 0 0 0 18 36z" fill="#CBD5E1"/>
          <g stroke="#E2E8F0" stroke-width="3.2" stroke-linecap="round">
            <line x1="14" y1="44" x2="50" y2="44"/><line x1="18" y1="51" x2="46" y2="51"/>
          </g>
        </svg>`,
      rain: `
        <svg viewBox="0 0 64 64" fill="none">
          <path d="M18 38h28a9 9 0 0 0 1.2-17.9A12 12 0 0 0 23.8 17 10 10 0 0 0 18 38z" fill="#E2E8F0"/>
          <g stroke="#7DD3FC" stroke-width="3.2" stroke-linecap="round">
            <line x1="22" y1="44" x2="19" y2="53"/><line x1="32" y1="44" x2="29" y2="55"/>
            <line x1="42" y1="44" x2="39" y2="53"/>
          </g>
        </svg>`,
      snow: `
        <svg viewBox="0 0 64 64" fill="none">
          <path d="M18 38h28a9 9 0 0 0 1.2-17.9A12 12 0 0 0 23.8 17 10 10 0 0 0 18 38z" fill="#F1F5F9"/>
          <g fill="#E0F2FE">
            <circle cx="22" cy="48" r="2.6"/><circle cx="32" cy="52" r="2.6"/><circle cx="42" cy="48" r="2.6"/>
          </g>
        </svg>`,
      storm: `
        <svg viewBox="0 0 64 64" fill="none">
          <path d="M18 37h28a9 9 0 0 0 1.2-17.9A12 12 0 0 0 23.8 16 10 10 0 0 0 18 37z" fill="#CBD5E1"/>
          <polygon points="33,38 25,50 31,50 28,59 40,45 34,45" fill="#FACC15"/>
        </svg>`,
    };
    return svgs[svgKey] || svgs.cloud;
  }

  function convertTemp(celsius) {
    if (celsius === null || celsius === undefined || Number.isNaN(celsius)) return null;
    return state.unit === "F" ? (celsius * 9) / 5 + 32 : celsius;
  }

  function formatTemp(celsius, withUnit = false) {
    const val = convertTemp(celsius);
    if (val === null) return "--";
    const rounded = Math.round(val);
    return withUnit ? `${rounded}°${state.unit}` : `${rounded}`;
  }

  function formatLocalTime(isoStr) {
    if (!isoStr) return "—";
    try {
      const dt = new Date(isoStr);
      if (Number.isNaN(dt.getTime())) return isoStr;
      return dt.toLocaleString("ko-KR", {
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch (_) {
      return isoStr;
    }
  }

  function formatWindDirection(deg) {
    if (deg === null || deg === undefined) return "풍향 정보 없음";
    const dirs = ["북풍", "북동풍", "동풍", "남동풍", "남풍", "남서풍", "서풍", "북서풍"];
    const idx = Math.round(((deg % 360) / 45)) % 8;
    return `${dirs[idx]} (${Math.round(deg)}°)`;
  }

  function formatHumidityHint(h) {
    if (h < 35) return "건조함";
    if (h <= 65) return "쾌적함";
    return "습함";
  }

  function formatUvLevel(uv) {
    if (uv === null || uv === undefined) return "정보 없음";
    if (uv < 3) return "낮음";
    if (uv < 6) return "보통";
    if (uv < 8) return "높음";
    if (uv < 11) return "매우 높음";
    return "위험";
  }

  function formatAirGrade(pm25, pm10) {
    if (pm25 === null || pm25 === undefined) {
      return { grade: "정보 없음", detail: "대기질 데이터 없음" };
    }
    let grade = "좋음";
    if (pm25 > 75 || (pm10 && pm10 > 150)) grade = "매우 나쁨";
    else if (pm25 > 35 || (pm10 && pm10 > 80)) grade = "나쁨";
    else if (pm25 > 15 || (pm10 && pm10 > 30)) grade = "보통";
    return {
      grade,
      detail: `PM10 ${Math.round(pm10 ?? 0)} · PM2.5 ${Math.round(pm25)} ㎍/㎥`,
    };
  }

  function showBanner({ icon, title, desc, showQuick = false }) {
    els.statusIcon.textContent = icon;
    els.statusTitle.textContent = title;
    els.statusDesc.textContent = desc;
    els.quickCities.classList.toggle("hidden", !showQuick);
    els.statusBanner.classList.remove("hidden");
  }

  function hideBanner() {
    els.statusBanner.classList.add("hidden");
  }

  function setLoading(isLoading, message = "데이터를 불러오는 중입니다...") {
    els.loadingMessage.textContent = message;
    els.loadingState.classList.toggle("hidden", !isLoading);
    if (isLoading) {
      els.weatherContent.classList.add("hidden");
    }
  }

  async function detectBackendAndLoadOverview() {
    try {
      const healthRes = await fetch("/api/health", { cache: "no-store" });
      if (healthRes.ok) {
        const health = await healthRes.json();
        if (health && health.status === "ok") {
          state.backendMode = "backend-sqlite";
          els.backendModeBadge.textContent =
            health.mode === "vercel-python-sqlite"
              ? "Vercel Python API + SQLite 연결됨"
              : "Backend API + SQLite 연결됨";
          els.backendModeBadge.classList.remove("snapshot-mode");
          els.ingestNowBtn.classList.remove("hidden");
          await refreshOverviewFromBackend();
          return;
        }
      }
    } catch (_) {
      // Static hosting fallback
    }

    state.backendMode = "static-snapshot";
    els.backendModeBadge.textContent = "GitHub 정적 스냅샷 + 오픈 API 모드";
    els.backendModeBadge.classList.add("snapshot-mode");
    els.ingestNowBtn.textContent = "스냅샷 새로고침";
    await loadStaticSnapshot();
  }

  async function refreshOverviewFromBackend() {
    try {
      const res = await fetch("/api/overview", { cache: "no-store" });
      if (!res.ok) return;
      state.overview = await res.json();
      renderOverview();
    } catch (_) {}
  }

  async function loadStaticSnapshot() {
    try {
      const res = await fetch("data/snapshot.json", { cache: "no-store" });
      if (!res.ok) return;
      const doc = await res.json();
      state.staticSnapshot = doc;
      state.overview = doc.overview || null;
      renderOverview(doc.generated_at);
    } catch (_) {
      els.dbStatsText.textContent = "스냅샷 파일 없음";
    }
  }

  async function fetchWeatherViaStaticFallback(lat, lon, customName) {
    // Check if matches a pre-ingested snapshot city first
    if (state.staticSnapshot?.city_payloads && customName) {
      const hit = state.staticSnapshot.city_payloads[customName];
      if (hit) {
        return { ...hit, cache_hit: true };
      }
    }

    const weatherUrl =
      `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}` +
      `&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,cloud_cover,surface_pressure,wind_speed_10m,wind_direction_10m` +
      `&hourly=temperature_2m,weather_code,precipitation_probability,is_day` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_probability_max` +
      `&wind_speed_unit=ms&timezone=auto&forecast_days=7`;
    const airUrl =
      `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}` +
      `&current=pm10,pm2_5,ozone,nitrogen_dioxide,european_aqi`;

    const [wRes, aRes] = await Promise.all([fetch(weatherUrl), fetch(airUrl).catch(() => null)]);
    if (!wRes.ok) throw new Error(`HTTP ${wRes.status}`);
    const weather = await wRes.json();
    const air = aRes && aRes.ok ? await aRes.json() : null;

    let resolvedName = customName;
    if (!resolvedName) {
      try {
        const gRes = await fetch(
          `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=ko`
        );
        if (gRes.ok) {
          const g = await gRes.json();
          const parts = [...new Set([g.city || g.locality, g.principalSubdivision, g.countryName].filter(Boolean))];
          resolvedName = parts.slice(0, 2).join(" ");
        }
      } catch (_) {}
    }

    return {
      location: {
        name: resolvedName || `위도 ${lat.toFixed(2)}, 경도 ${lon.toFixed(2)}`,
        lat,
        lon,
        elevation: weather.elevation,
      },
      fetched_at: new Date().toISOString(),
      cache_hit: false,
      temp_diff_yesterday: null,
      weather,
      air,
      history: [],
    };
  }

  async function loadWeatherForCoords(lat, lon, customName = null, source = "gps", force = false) {
    setLoading(true, "백엔드 저장소 및 기상 데이터를 조회하는 중입니다...");
    try {
      let bundle;
      if (state.backendMode === "backend-sqlite") {
        const qs = new URLSearchParams({
          lat: String(lat),
          lon: String(lon),
          force: force ? "1" : "0",
        });
        if (customName) qs.set("name", customName);
        const res = await fetch(`/api/weather?${qs.toString()}`);
        if (!res.ok) throw new Error(`백엔드 API 오류 (HTTP ${res.status})`);
        bundle = await res.json();
        refreshOverviewFromBackend();
      } else {
        bundle = await fetchWeatherViaStaticFallback(lat, lon, customName);
      }

      state.currentBundle = bundle;
      state.location = {
        lat: bundle.location?.lat ?? lat,
        lon: bundle.location?.lon ?? lon,
        name: bundle.location?.name || customName || `위도 ${lat.toFixed(2)}, 경도 ${lon.toFixed(2)}`,
        source,
      };

      hideBanner();
      renderWeather();
      renderLocationHistory();
      renderTrackedCities();
    } catch (err) {
      setLoading(false);
      showBanner({
        icon: "⚠️",
        title: "날씨 데이터를 가져올 수 없습니다",
        desc: err.message || "네트워크 상태를 확인한 후 다시 시도해 주세요.",
        showQuick: true,
      });
    }
  }

  function renderWeather() {
    const bundle = state.currentBundle;
    const w = bundle?.weather;
    if (!w || !w.current) return;

    const cur = w.current;
    const daily = w.daily;
    const hourly = w.hourly;
    const loc = bundle.location || state.location;

    const cond = describeWeatherCode(cur.weather_code, cur.is_day);
    document.body.className = cond.theme;

    els.sourceBadge.textContent = state.location.source === "gps" ? "GPS 내 위치" : "선택 도시";
    els.sourceBadge.classList.toggle("search-mode", state.location.source !== "gps");

    if (state.backendMode === "backend-sqlite") {
      els.cacheBadge.textContent = bundle.cache_hit ? "SQLite 캐시 조회" : "신규 수집 · DB 적재됨";
    } else {
      els.cacheBadge.textContent = bundle.cache_hit ? "백엔드 스냅샷" : "실시간 오픈 API";
    }

    els.locationName.textContent = state.location.name;
    const elevText = loc.elevation !== null && loc.elevation !== undefined ? ` · 해발 ${Math.round(loc.elevation)}m` : "";
    els.locationMeta.textContent = `위도 ${Number(state.location.lat).toFixed(4)} · 경도 ${Number(state.location.lon).toFixed(
      4
    )}${elevText} · ${w.timezone_abbreviation || ""}`;
    els.updatedAt.textContent = `관측 시각: ${cur.time.replace("T", " ")} · 저장 시각: ${formatLocalTime(bundle.fetched_at)}`;

    els.currentIcon.innerHTML = getWeatherSvg(cond.svgKey);
    els.currentTemp.textContent = formatTemp(cur.temperature_2m);
    els.tempUnitLabel.textContent = `°${state.unit}`;
    els.weatherDesc.textContent = cond.label;

    const todayMax = daily?.temperature_2m_max?.[0];
    const todayMin = daily?.temperature_2m_min?.[0];
    els.tempRange.textContent = `체감 ${formatTemp(cur.apparent_temperature, true)} · 최고 ${formatTemp(
      todayMax,
      true
    )} / 최저 ${formatTemp(todayMin, true)}`;

    const diff = bundle.temp_diff_yesterday;
    if (diff !== null && diff !== undefined) {
      const scaledDiff = state.unit === "F" ? (diff * 9) / 5 : diff;
      const sign = scaledDiff > 0 ? "+" : "";
      const trend = scaledDiff > 0 ? "더 따뜻함" : scaledDiff < 0 ? "더 서늘함" : "어제와 같음";
      els.yesterdayDiff.textContent = `어제 동시간대 대비 ${sign}${scaledDiff.toFixed(1)}°${state.unit} (${trend})`;
      els.yesterdayDiff.classList.remove("hidden");
    } else {
      els.yesterdayDiff.classList.add("hidden");
    }

    els.metricHumidity.textContent = `${Math.round(cur.relative_humidity_2m)}%`;
    els.metricHumiditySub.textContent = formatHumidityHint(cur.relative_humidity_2m);

    els.metricWind.textContent = `${cur.wind_speed_10m.toFixed(1)} m/s`;
    els.metricWindDir.textContent = formatWindDirection(cur.wind_direction_10m);

    els.metricPrecip.textContent = `${cur.precipitation.toFixed(1)} mm`;
    els.metricCloud.textContent = `운량 ${Math.round(cur.cloud_cover)}%`;

    const uvToday = daily?.uv_index_max?.[0];
    els.metricUv.textContent = uvToday !== undefined && uvToday !== null ? uvToday.toFixed(1) : "--";
    els.metricUvLevel.textContent = formatUvLevel(uvToday);

    const airCur = bundle.air?.current;
    const airInfo = formatAirGrade(airCur?.pm2_5, airCur?.pm10);
    els.metricAir.textContent = airInfo.grade;
    els.metricAirSub.textContent = airInfo.detail;
    if (airCur) {
      const o3 = airCur.ozone !== undefined && airCur.ozone !== null ? Math.round(airCur.ozone) : "—";
      const no2 = airCur.nitrogen_dioxide !== undefined && airCur.nitrogen_dioxide !== null ? Math.round(airCur.nitrogen_dioxide) : "—";
      const aqi = airCur.european_aqi !== undefined && airCur.european_aqi !== null ? Math.round(airCur.european_aqi) : "—";
      els.metricAirExtra.textContent = `O₃ ${o3} · NO₂ ${no2} · EU AQI ${aqi}`;
    } else {
      els.metricAirExtra.textContent = "세부 가스 지표 없음";
    }

    const sunrise = daily?.sunrise?.[0]?.split("T")[1] || "--:--";
    const sunset = daily?.sunset?.[0]?.split("T")[1] || "--:--";
    els.metricSun.textContent = `${sunrise} / ${sunset}`;
    els.metricPressure.textContent = `기압 ${Math.round(cur.surface_pressure)} hPa`;

    renderHourly(hourly, cur.time);
    renderDaily(daily);

    setLoading(false);
    els.weatherContent.classList.remove("hidden");
  }

  function renderHourly(hourly, currentTimeStr) {
    els.hourlyList.innerHTML = "";
    if (!hourly || !hourly.time) return;

    let startIdx = hourly.time.findIndex((t) => t >= currentTimeStr.slice(0, 13));
    if (startIdx < 0) startIdx = 0;
    const sliceEnd = Math.min(hourly.time.length, startIdx + 24);

    for (let i = startIdx; i < sliceEnd; i++) {
      const timeStr = hourly.time[i];
      const hourLabel = i === startIdx ? "지금" : `${timeStr.slice(11, 13)}시`;
      const cond = describeWeatherCode(hourly.weather_code[i], hourly.is_day[i]);
      const pop = hourly.precipitation_probability?.[i] ?? 0;

      const card = document.createElement("div");
      card.className = `hourly-item${i === startIdx ? " now" : ""}`;

      const tEl = document.createElement("span");
      tEl.className = "hourly-time";
      tEl.textContent = hourLabel;

      const iconEl = document.createElement("span");
      iconEl.className = "hourly-icon";
      iconEl.textContent = cond.emoji;

      const tempEl = document.createElement("strong");
      tempEl.className = "hourly-temp";
      tempEl.textContent = formatTemp(hourly.temperature_2m[i], true);

      const popEl = document.createElement("span");
      popEl.className = "hourly-pop";
      popEl.textContent = pop > 0 ? `💧 ${pop}%` : "";

      card.append(tEl, iconEl, tempEl, popEl);
      els.hourlyList.appendChild(card);
    }
  }

  function renderDaily(daily) {
    els.dailyList.innerHTML = "";
    if (!daily || !daily.time) return;

    const weekMin = Math.min(...daily.temperature_2m_min);
    const weekMax = Math.max(...daily.temperature_2m_max);
    const span = Math.max(1, weekMax - weekMin);
    const dayNames = ["일", "월", "화", "수", "목", "금", "토"];

    for (let i = 0; i < daily.time.length; i++) {
      const dateStr = daily.time[i];
      const dateObj = new Date(`${dateStr}T00:00:00`);
      const dayLabel = i === 0 ? "오늘" : `${dateStr.slice(5).replace("-", "/")} (${dayNames[dateObj.getDay()]})`;

      const cond = describeWeatherCode(daily.weather_code[i], 1);
      const pop = daily.precipitation_probability_max?.[i] ?? 0;
      const minC = daily.temperature_2m_min[i];
      const maxC = daily.temperature_2m_max[i];

      const row = document.createElement("div");
      row.className = "daily-row";

      const dayEl = document.createElement("span");
      dayEl.className = "daily-day";
      dayEl.textContent = dayLabel;

      const condEl = document.createElement("div");
      condEl.className = "daily-cond";
      const emojiSpan = document.createElement("span");
      emojiSpan.textContent = cond.emoji;
      const descSpan = document.createElement("span");
      descSpan.textContent = cond.label;
      condEl.append(emojiSpan, descSpan);

      const popEl = document.createElement("span");
      popEl.className = "daily-pop";
      popEl.textContent = pop > 0 ? `💧 ${pop}%` : "—";

      const barWrap = document.createElement("div");
      barWrap.className = "temp-bar-wrap";

      const minEl = document.createElement("span");
      minEl.className = "temp-min";
      minEl.textContent = formatTemp(minC, true);

      const track = document.createElement("div");
      track.className = "temp-bar-track";

      const fill = document.createElement("div");
      fill.className = "temp-bar-fill";
      const leftPct = ((minC - weekMin) / span) * 100;
      const widthPct = Math.max(8, ((maxC - minC) / span) * 100);
      fill.style.left = `${leftPct}%`;
      fill.style.width = `${widthPct}%`;
      track.appendChild(fill);

      const maxEl = document.createElement("span");
      maxEl.className = "temp-max";
      maxEl.textContent = formatTemp(maxC, true);

      barWrap.append(minEl, track, maxEl);
      row.append(dayEl, condEl, popEl, barWrap);
      els.dailyList.appendChild(row);
    }
  }

  function renderOverview(snapshotGeneratedAt = null) {
    const ov = state.overview;
    if (!ov) return;

    const st = ov.stats || {};
    els.dbStatsText.textContent = `적재 지역 ${st.location_count ?? 0}곳 · 누적 스냅샷 ${st.snapshot_count ?? 0}건 · 지진 ${
      st.earthquake_count ?? 0
    }건 · 공휴일 ${st.holiday_count ?? 0}건`;

    const latestRun = ov.ingestion_runs?.[0];
    const latestTime = latestRun?.finished_at || snapshotGeneratedAt;
    els.lastIngestText.textContent = `최근 적재: ${formatLocalTime(latestTime)}`;

    renderTrackedCities();
    renderEarthquakes();
    renderHolidays();
    renderIngestionLogs();
  }

  function renderTrackedCities() {
    const cities = state.overview?.cities || [];
    els.trackedCitiesGrid.innerHTML = "";
    if (cities.length === 0) {
      els.trackedCitiesGrid.innerHTML = `<p class="muted small">아직 적재된 도시가 없습니다. '데이터 수집·적재 실행'을 눌러주세요.</p>`;
      return;
    }

    cities.forEach((c) => {
      const cond = describeWeatherCode(c.weather_code, c.is_day ?? 1);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "city-mini-card";
      if (state.location.name === c.name) {
        btn.classList.add("active");
      }

      const top = document.createElement("div");
      top.className = "city-mini-top";
      const nameEl = document.createElement("span");
      nameEl.className = "city-mini-name";
      nameEl.textContent = `${cond.emoji} ${c.name}`;
      const tempEl = document.createElement("span");
      tempEl.className = "city-mini-temp";
      tempEl.textContent = formatTemp(c.temperature_c, true);
      top.append(nameEl, tempEl);

      const sub1 = document.createElement("div");
      sub1.className = "city-mini-sub";
      const pm25Text = c.pm25 !== null && c.pm25 !== undefined ? `PM2.5 ${Math.round(c.pm25)}` : "PM2.5 —";
      sub1.textContent = `${cond.label} · 습도 ${Math.round(c.humidity ?? 0)}% · ${pm25Text}`;

      const sub2 = document.createElement("div");
      sub2.className = "city-mini-sub";
      sub2.textContent = `적재: ${formatLocalTime(c.fetched_at)}`;

      btn.append(top, sub1, sub2);
      btn.addEventListener("click", () => {
        loadWeatherForCoords(c.lat, c.lon, c.name, "search");
      });
      els.trackedCitiesGrid.appendChild(btn);
    });
  }

  function renderEarthquakes() {
    const events = state.overview?.earthquakes || [];
    els.earthquakeList.innerHTML = "";
    if (events.length === 0) {
      els.earthquakeList.innerHTML = `<p class="muted small">적재된 지진 정보가 없습니다.</p>`;
      return;
    }

    events.forEach((ev) => {
      const row = document.createElement("div");
      row.className = "data-row";

      const main = document.createElement("div");
      main.className = "data-row-main";

      const title = document.createElement("span");
      title.className = "data-row-title";
      title.textContent = ev.place;

      const sub = document.createElement("span");
      sub.className = "data-row-sub";
      const timeStr = ev.event_time_ms ? formatLocalTime(new Date(ev.event_time_ms).toISOString()) : "—";
      const depth = ev.depth_km !== null && ev.depth_km !== undefined ? `깊이 ${ev.depth_km.toFixed(1)}km` : "";
      sub.textContent = `${timeStr} · ${depth}`;

      if (ev.url) {
        const link = document.createElement("a");
        link.className = "data-link";
        link.href = ev.url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = "USGS 상세 보기 →";
        main.append(title, sub, link);
      } else {
        main.append(title, sub);
      }

      const mag = document.createElement("span");
      mag.className = `mag-badge${ev.magnitude < 5.2 ? " moderate" : ""}`;
      mag.textContent = `M ${Number(ev.magnitude).toFixed(1)}`;

      row.append(main, mag);
      els.earthquakeList.appendChild(row);
    });
  }

  function renderHolidays() {
    const holidays = state.overview?.holidays || [];
    els.holidayList.innerHTML = "";
    if (holidays.length === 0) {
      els.holidayList.innerHTML = `<p class="muted small">적재된 공휴일 정보가 없습니다.</p>`;
      return;
    }

    holidays.forEach((h) => {
      const row = document.createElement("div");
      row.className = "data-row";

      const main = document.createElement("div");
      main.className = "data-row-main";

      const title = document.createElement("span");
      title.className = "data-row-title";
      title.textContent = `${h.local_name}${h.name && h.name !== h.local_name ? ` (${h.name})` : ""}`;

      const sub = document.createElement("span");
      sub.className = "data-row-sub";
      sub.textContent = h.holiday_date;

      main.append(title, sub);

      const tag = document.createElement("span");
      tag.className = "tag-badge";
      tag.textContent = h.country_code;

      row.append(main, tag);
      els.holidayList.appendChild(row);
    });
  }

  function renderLocationHistory() {
    const hist = state.currentBundle?.history || [];
    els.locationHistoryList.innerHTML = "";
    if (hist.length === 0) {
      els.locationHistoryList.innerHTML = `<p class="muted small">현재 위치의 누적 SQLite 히스토리가 없습니다.</p>`;
      return;
    }

    hist.forEach((h) => {
      const cond = describeWeatherCode(h.weather_code, 1);
      const row = document.createElement("div");
      row.className = "data-row";

      const main = document.createElement("div");
      main.className = "data-row-main";

      const title = document.createElement("span");
      title.className = "data-row-title";
      title.textContent = `${cond.emoji} ${formatTemp(h.temperature_c, true)} (${cond.label})`;

      const sub = document.createElement("span");
      sub.className = "data-row-sub";
      const pm25 = h.pm25 !== null && h.pm25 !== undefined ? ` · PM2.5 ${Math.round(h.pm25)}` : "";
      sub.textContent = `${formatLocalTime(h.fetched_at)} · 습도 ${Math.round(h.humidity ?? 0)}%${pm25}`;

      main.append(title, sub);

      const tag = document.createElement("span");
      tag.className = "tag-badge";
      tag.textContent = `#${h.id}`;

      row.append(main, tag);
      els.locationHistoryList.appendChild(row);
    });
  }

  function renderIngestionLogs() {
    const runs = state.overview?.ingestion_runs || [];
    els.ingestionLogList.innerHTML = "";
    if (runs.length === 0) {
      els.ingestionLogList.innerHTML = `<p class="muted small">수집 실행 이력이 없습니다.</p>`;
      return;
    }

    runs.forEach((r) => {
      const row = document.createElement("div");
      row.className = "data-row";

      const main = document.createElement("div");
      main.className = "data-row-main";

      const title = document.createElement("span");
      title.className = "data-row-title";
      title.textContent = `[${r.trigger_type}] ${r.records_written}건 적재 (${r.status})`;

      const sub = document.createElement("span");
      sub.className = "data-row-sub";
      sub.textContent = `${formatLocalTime(r.finished_at)} · ${r.notes || ""}`;

      main.append(title, sub);

      const tag = document.createElement("span");
      tag.className = "tag-badge";
      tag.textContent = `#${r.id}`;

      row.append(main, tag);
      els.ingestionLogList.appendChild(row);
    });
  }

  function requestUserLocation() {
    if (!("geolocation" in navigator)) {
      showBanner({
        icon: "🚫",
        title: "이 브라우저는 위치 정보(Geolocation)를 지원하지 않습니다",
        desc: "상단 검색창이나 아래 적재된 도시 카드를 선택해 주세요.",
        showQuick: true,
      });
      return;
    }

    setLoading(true, "브라우저에서 현재 위치를 확인하고 백엔드와 통신 중입니다...");
    showBanner({
      icon: "📍",
      title: "위치 권한 요청 중",
      desc: "브라우저 상단의 위치 정보 허용 팝업에서 '허용'을 눌러주세요.",
      showQuick: true,
    });

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        loadWeatherForCoords(latitude, longitude, null, "gps");
      },
      (err) => {
        setLoading(false);
        let title = "현재 위치를 가져오지 못했습니다";
        let desc = "도시를 검색하거나 아래 적재된 도시를 선택해 날씨를 확인해 주세요.";

        if (err.code === err.PERMISSION_DENIED) {
          title = "위치 접근 권한이 거부되었습니다";
          desc = "브라우저 주소창의 위치 권한을 허용하거나 아래 도시를 선택해 보세요.";
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          title = "위치 정보를 사용할 수 없습니다";
        } else if (err.code === err.TIMEOUT) {
          title = "위치 확인 시간이 초과되었습니다";
        }

        showBanner({ icon: "🧭", title, desc, showQuick: true });

        // Auto-show Seoul from backend DB so dashboard is immediately useful
        const firstCity = state.overview?.cities?.[0];
        if (firstCity) {
          loadWeatherForCoords(firstCity.lat, firstCity.lon, firstCity.name, "search");
        }
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
    );
  }

  async function searchCities(query) {
    const trimmed = query.trim();
    if (!trimmed) {
      els.searchResults.classList.add("hidden");
      return;
    }

    try {
      let results = [];
      if (state.backendMode === "backend-sqlite") {
        const res = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}`);
        if (res.ok) {
          const data = await res.json();
          results = data.results || [];
        }
      } else {
        const res = await fetch(
          `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(trimmed)}&count=6&language=ko&format=json`
        );
        if (res.ok) {
          const data = await res.json();
          results = data.results || [];
        }
      }

      els.searchResults.innerHTML = "";
      if (results.length === 0) {
        const emptyLi = document.createElement("li");
        emptyLi.textContent = "검색 결과가 없습니다.";
        els.searchResults.appendChild(emptyLi);
        els.searchResults.classList.remove("hidden");
        return;
      }

      results.forEach((city) => {
        const li = document.createElement("li");
        const titleSpan = document.createElement("span");
        titleSpan.textContent = city.name;

        const subSpan = document.createElement("span");
        subSpan.className = "sub";
        subSpan.textContent = [city.admin1, city.country].filter(Boolean).join(", ");

        li.append(titleSpan, subSpan);
        li.addEventListener("click", () => {
          const fullName = [city.name, city.country].filter(Boolean).join(", ");
          els.cityInput.value = city.name;
          els.searchResults.classList.add("hidden");
          loadWeatherForCoords(city.latitude, city.longitude, fullName, "search");
        });
        els.searchResults.appendChild(li);
      });

      els.searchResults.classList.remove("hidden");
    } catch (_) {
      els.searchResults.classList.add("hidden");
    }
  }

  els.locateBtn.addEventListener("click", requestUserLocation);

  els.unitToggle.addEventListener("click", () => {
    state.unit = state.unit === "C" ? "F" : "C";
    els.unitToggle.textContent = `°${state.unit}`;
    if (state.currentBundle) renderWeather();
    if (state.overview) renderTrackedCities();
    renderLocationHistory();
  });

  els.ingestNowBtn.addEventListener("click", async () => {
    if (state.backendMode !== "backend-sqlite") {
      await loadStaticSnapshot();
      return;
    }
    els.ingestNowBtn.disabled = true;
    els.ingestNowBtn.textContent = "수집·적재 중...";
    try {
      const res = await fetch("/api/ingest", { method: "POST" });
      if (res.ok) {
        const data = await res.json();
        state.overview = data.overview;
        renderOverview();
        if (state.location.lat !== null && state.location.lon !== null) {
          await loadWeatherForCoords(state.location.lat, state.location.lon, state.location.name, state.location.source, true);
        }
      }
    } finally {
      els.ingestNowBtn.disabled = false;
      els.ingestNowBtn.textContent = "데이터 수집·적재 실행";
    }
  });

  els.searchBtn.addEventListener("click", () => searchCities(els.cityInput.value));
  els.cityInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      searchCities(els.cityInput.value);
    }
  });

  let searchTimer = null;
  els.cityInput.addEventListener("input", () => {
    clearTimeout(searchTimer);
    const val = els.cityInput.value.trim();
    if (val.length < 2) {
      els.searchResults.classList.add("hidden");
      return;
    }
    searchTimer = setTimeout(() => searchCities(val), 320);
  });

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".search-box")) {
      els.searchResults.classList.add("hidden");
    }
  });

  document.querySelectorAll(".quick-cities .chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const lat = Number(chip.dataset.lat);
      const lon = Number(chip.dataset.lon);
      const name = chip.dataset.name;
      loadWeatherForCoords(lat, lon, name, "search");
    });
  });

  async function init() {
    await detectBackendAndLoadOverview();
    requestUserLocation();
  }

  init();
})();
