(() => {
  "use strict";

  const state = {
    unit: "C", // "C" | "F"
    weatherData: null,
    airData: null,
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

    statusBanner: document.getElementById("statusBanner"),
    statusIcon: document.getElementById("statusIcon"),
    statusTitle: document.getElementById("statusTitle"),
    statusDesc: document.getElementById("statusDesc"),
    quickCities: document.getElementById("quickCities"),

    loadingState: document.getElementById("loadingState"),
    loadingMessage: document.getElementById("loadingMessage"),
    weatherContent: document.getElementById("weatherContent"),

    sourceBadge: document.getElementById("sourceBadge"),
    locationName: document.getElementById("locationName"),
    locationMeta: document.getElementById("locationMeta"),
    updatedAt: document.getElementById("updatedAt"),

    currentIcon: document.getElementById("currentIcon"),
    currentTemp: document.getElementById("currentTemp"),
    tempUnitLabel: document.getElementById("tempUnitLabel"),
    weatherDesc: document.getElementById("weatherDesc"),
    tempRange: document.getElementById("tempRange"),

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
    metricSun: document.getElementById("metricSun"),
    metricPressure: document.getElementById("metricPressure"),

    hourlyList: document.getElementById("hourlyList"),
    dailyList: document.getElementById("dailyList"),
  };

  // WMO Weather Code -> Korean label, emoji, theme key, svg key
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
      return {
        label: "흐림",
        emoji: "☁️",
        theme: "theme-cloudy",
        svgKey: "cloud",
      };
    }
    if (code === 45 || code === 48) {
      return {
        label: "안개",
        emoji: "🌫️",
        theme: "theme-cloudy",
        svgKey: "fog",
      };
    }
    if ([51, 53, 55, 56, 57].includes(code)) {
      return {
        label: "이슬비",
        emoji: "🌦️",
        theme: "theme-rain",
        svgKey: "rain",
      };
    }
    if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) {
      const heavy = [65, 82].includes(code);
      return {
        label: heavy ? "강한 비" : "비",
        emoji: "🌧️",
        theme: "theme-rain",
        svgKey: "rain",
      };
    }
    if ([71, 73, 75, 77, 85, 86].includes(code)) {
      return {
        label: "눈",
        emoji: "❄️",
        theme: "theme-snow",
        svgKey: "snow",
      };
    }
    if ([95, 96, 99].includes(code)) {
      return {
        label: "뇌우",
        emoji: "⛈️",
        theme: "theme-storm",
        svgKey: "storm",
      };
    }
    return {
      label: "날씨 정보",
      emoji: "⛅",
      theme: "theme-cloudy",
      svgKey: "cloud",
    };
  }

  function getWeatherSvg(svgKey) {
    const svgs = {
      sun: `
        <svg viewBox="0 0 64 64" fill="none">
          <circle cx="32" cy="32" r="14" fill="#FDE047"/>
          <g stroke="#FDE047" stroke-width="3.5" stroke-linecap="round">
            <line x1="32" y1="6" x2="32" y2="12"/>
            <line x1="32" y1="52" x2="32" y2="58"/>
            <line x1="6" y1="32" x2="12" y2="32"/>
            <line x1="52" y1="32" x2="58" y2="32"/>
            <line x1="13.6" y1="13.6" x2="17.9" y2="17.9"/>
            <line x1="46.1" y1="46.1" x2="50.4" y2="50.4"/>
            <line x1="50.4" y1="13.6" x2="46.1" y2="17.9"/>
            <line x1="17.9" y1="46.1" x2="13.6" y2="50.4"/>
          </g>
        </svg>`,
      moon: `
        <svg viewBox="0 0 64 64" fill="none">
          <path d="M42.5 41.5A17.5 17.5 0 0 1 22.5 13a18 18 0 1 0 28.5 22.5 17.3 17.3 0 0 1-8.5 6z" fill="#FEF08A"/>
          <circle cx="46" cy="18" r="2.2" fill="#E0F2FE"/>
          <circle cx="52" cy="26" r="1.5" fill="#E0F2FE"/>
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
            <line x1="14" y1="44" x2="50" y2="44"/>
            <line x1="18" y1="51" x2="46" y2="51"/>
          </g>
        </svg>`,
      rain: `
        <svg viewBox="0 0 64 64" fill="none">
          <path d="M18 38h28a9 9 0 0 0 1.2-17.9A12 12 0 0 0 23.8 17 10 10 0 0 0 18 38z" fill="#E2E8F0"/>
          <g stroke="#7DD3FC" stroke-width="3.2" stroke-linecap="round">
            <line x1="22" y1="44" x2="19" y2="53"/>
            <line x1="32" y1="44" x2="29" y2="55"/>
            <line x1="42" y1="44" x2="39" y2="53"/>
          </g>
        </svg>`,
      snow: `
        <svg viewBox="0 0 64 64" fill="none">
          <path d="M18 38h28a9 9 0 0 0 1.2-17.9A12 12 0 0 0 23.8 17 10 10 0 0 0 18 38z" fill="#F1F5F9"/>
          <g fill="#E0F2FE">
            <circle cx="22" cy="48" r="2.6"/>
            <circle cx="32" cy="52" r="2.6"/>
            <circle cx="42" cy="48" r="2.6"/>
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
    if (pm25 === null || pm25 === undefined) return { grade: "정보 없음", detail: "대기질 데이터 없음" };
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

  function setLoading(isLoading, message = "위치 정보와 기상 데이터를 가져오는 중입니다...") {
    els.loadingMessage.textContent = message;
    els.loadingState.classList.toggle("hidden", !isLoading);
    if (isLoading) {
      els.weatherContent.classList.add("hidden");
    }
  }

  async function reverseGeocode(lat, lon) {
    try {
      const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(
        lat
      )}&longitude=${encodeURIComponent(lon)}&localityLanguage=ko`;
      const res = await fetch(url);
      if (!res.ok) throw new Error("Reverse geocode failed");
      const data = await res.json();
      const parts = [data.city || data.locality, data.principalSubdivision, data.countryName].filter(Boolean);
      const unique = [...new Set(parts)];
      if (unique.length > 0) {
        return unique.slice(0, 2).join(" ");
      }
    } catch (_) {
      // Fallback to coordinates if reverse geocode fails
    }
    return `위도 ${lat.toFixed(2)}, 경도 ${lon.toFixed(2)}`;
  }

  async function fetchWeatherAndAir(lat, lon) {
    const weatherUrl =
      `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}` +
      `&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,cloud_cover,surface_pressure,wind_speed_10m,wind_direction_10m` +
      `&hourly=temperature_2m,weather_code,precipitation_probability,is_day` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_probability_max` +
      `&wind_speed_unit=ms&timezone=auto&forecast_days=7`;

    const airUrl =
      `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}` +
      `&current=pm10,pm2_5,european_aqi`;

    const [weatherRes, airRes] = await Promise.all([
      fetch(weatherUrl),
      fetch(airUrl).catch(() => null),
    ]);

    if (!weatherRes.ok) {
      throw new Error(`기상 데이터를 불러오지 못했습니다. (HTTP ${weatherRes.status})`);
    }

    const weatherData = await weatherRes.json();
    let airData = null;
    if (airRes && airRes.ok) {
      airData = await airRes.json();
    }
    return { weatherData, airData };
  }

  async function loadWeatherForCoords(lat, lon, customName = null, source = "gps") {
    setLoading(true, "기상 데이터를 불러오는 중입니다...");
    try {
      const [resolvedName, data] = await Promise.all([
        customName ? Promise.resolve(customName) : reverseGeocode(lat, lon),
        fetchWeatherAndAir(lat, lon),
      ]);

      state.location = { lat, lon, name: resolvedName, source };
      state.weatherData = data.weatherData;
      state.airData = data.airData;

      hideBanner();
      renderWeather();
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
    const w = state.weatherData;
    if (!w || !w.current) return;

    const cur = w.current;
    const daily = w.daily;
    const hourly = w.hourly;

    const cond = describeWeatherCode(cur.weather_code, cur.is_day);
    document.body.className = cond.theme;

    els.sourceBadge.textContent = state.location.source === "gps" ? "GPS 내 위치" : "도시 검색";
    els.sourceBadge.classList.toggle("search-mode", state.location.source !== "gps");

    els.locationName.textContent = state.location.name;
    els.locationMeta.textContent = `위도 ${state.location.lat.toFixed(4)} · 경도 ${state.location.lon.toFixed(4)} · 시간대 ${w.timezone_abbreviation || ""}`;
    els.updatedAt.textContent = `기준 시각: ${cur.time.replace("T", " ")}`;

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

    // Metrics
    els.metricHumidity.textContent = `${Math.round(cur.relative_humidity_2m)}%`;
    els.metricHumiditySub.textContent = formatHumidityHint(cur.relative_humidity_2m);

    els.metricWind.textContent = `${cur.wind_speed_10m.toFixed(1)} m/s`;
    els.metricWindDir.textContent = formatWindDirection(cur.wind_direction_10m);

    els.metricPrecip.textContent = `${cur.precipitation.toFixed(1)} mm`;
    els.metricCloud.textContent = `운량 ${Math.round(cur.cloud_cover)}%`;

    const uvToday = daily?.uv_index_max?.[0];
    els.metricUv.textContent = uvToday !== undefined ? uvToday.toFixed(1) : "--";
    els.metricUvLevel.textContent = formatUvLevel(uvToday);

    const airCur = state.airData?.current;
    const airInfo = formatAirGrade(airCur?.pm2_5, airCur?.pm10);
    els.metricAir.textContent = airInfo.grade;
    els.metricAirSub.textContent = airInfo.detail;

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

    const startIdx = Math.max(
      0,
      hourly.time.findIndex((t) => t >= currentTimeStr.slice(0, 13))
    );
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

  function requestUserLocation() {
    if (!("geolocation" in navigator)) {
      showBanner({
        icon: "🚫",
        title: "이 브라우저는 위치 정보(Geolocation)를 지원하지 않습니다",
        desc: "상단 검색창이나 빠른 선택에서 도시를 골라 날씨를 확인해 보세요.",
        showQuick: true,
      });
      return;
    }

    setLoading(true, "브라우저에서 현재 위치를 확인하고 있습니다...");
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
        let desc = "도시를 검색하거나 아래 빠른 선택 도시를 눌러 날씨를 확인해 주세요.";

        if (err.code === err.PERMISSION_DENIED) {
          title = "위치 접근 권한이 거부되었습니다";
          desc =
            window.location.protocol === "file:"
              ? "file:// 경로에서는 브라우저 보안 정책상 위치 권한이 차단될 수 있습니다. 로컬 서버(localhost)로 실행하거나 아래 도시를 선택해 보세요."
              : "브라우저 주소창의 위치 권한을 허용하거나 아래 도시를 선택해 보세요.";
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          title = "위치 정보를 사용할 수 없습니다";
        } else if (err.code === err.TIMEOUT) {
          title = "위치 확인 시간이 초과되었습니다";
        }

        showBanner({
          icon: "🧭",
          title,
          desc,
          showQuick: true,
        });
      },
      {
        enableHighAccuracy: false,
        timeout: 10000,
        maximumAge: 300000,
      }
    );
  }

  async function searchCities(query) {
    const trimmed = query.trim();
    if (!trimmed) {
      els.searchResults.classList.add("hidden");
      return;
    }

    try {
      const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
        trimmed
      )}&count=6&language=ko&format=json`;
      const res = await fetch(url);
      if (!res.ok) throw new Error("Geocoding failed");
      const data = await res.json();
      const results = data.results || [];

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

  // Event listeners
  els.locateBtn.addEventListener("click", requestUserLocation);

  els.unitToggle.addEventListener("click", () => {
    state.unit = state.unit === "C" ? "F" : "C";
    els.unitToggle.textContent = `°${state.unit}`;
    if (state.weatherData) {
      renderWeather();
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

  // Initialize on load using browser Geolocation
  requestUserLocation();
})();
