// script.js
const searchBtn = document.getElementById('searchBtn');
const locBtn = document.getElementById('locBtn');
const input = document.getElementById('locationInput');
const resultPane = document.getElementById('result');
const message = document.getElementById('message');

// UI Elements
const placeNameEl = document.getElementById('placeName');
const updatedEl = document.getElementById('updated');
const weatherEmojiEl = document.getElementById('weatherEmoji');
const temperatureEl = document.getElementById('temperature');
const descEl = document.getElementById('desc');
const windEl = document.getElementById('wind');
const precipEl = document.getElementById('precip');
const pressureEl = document.getElementById('pressure');
const humidityEl = document.getElementById('humidity');
const uvIndexEl = document.getElementById('uvIndex');
const uvDescEl = document.getElementById('uvDesc');
const aqiValueEl = document.getElementById('aqiValue');
const aqiDescEl = document.getElementById('aqiDesc');
const aqiCard = document.getElementById('aqiCard');

let refreshTimer = null;
const REFRESH_INTERVAL = 60 * 1000; // 60 seconds
let lastCoords = null;
let lastPlace = null;

const LS_KEY = 'weather_last';

// Weather Codes Mapping
function weatherCodeToInfo(code) {
  const map = {
    0: ['Clear sky', '☀️'], 1: ['Mainly clear', '🌤️'], 2: ['Partly cloudy', '⛅'], 3: ['Overcast', '☁️'],
    45: ['Fog', '🌫️'], 48: ['Depositing rime fog', '🌫️'],
    51: ['Light drizzle', '🌦️'], 53: ['Moderate drizzle', '🌦️'], 55: ['Dense drizzle', '🌧️'],
    56: ['Light freezing drizzle', '🌧️'], 57: ['Dense freezing drizzle', '🌧️'],
    61: ['Slight rain', '🌦️'], 63: ['Moderate rain', '🌧️'], 65: ['Heavy rain', '🌧️'],
    66: ['Light freezing rain', '🌧️'], 67: ['Heavy freezing rain', '🌧️'],
    71: ['Slight snow', '❄️'], 73: ['Moderate snow', '❄️'], 75: ['Heavy snow', '❄️'],
    77: ['Snow grains', '❄️'],
    80: ['Slight rain showers', '🌦️'], 81: ['Moderate rain showers', '🌧️'], 82: ['Violent rain showers', '⛈️'],
    85: ['Slight snow showers', '❄️'], 86: ['Heavy snow showers', '❄️'],
    95: ['Thunderstorm', '⛈️'], 96: ['Thunderstorm with hail', '⛈️'], 99: ['Severe thunderstorm', '⛈️']
  };
  return map[code] || ['Unknown', '❔'];
}

// AQI Mapping
function getAQIInfo(aqi) {
  if (aqi <= 50) return { text: 'Good', class: 'aqi-good' };
  if (aqi <= 100) return { text: 'Moderate', class: 'aqi-fair' };
  if (aqi <= 150) return { text: 'Unhealthy for Sensitive Groups', class: 'aqi-fair' };
  if (aqi <= 200) return { text: 'Unhealthy', class: 'aqi-poor' };
  if (aqi <= 300) return { text: 'Very Unhealthy', class: 'aqi-poor' };
  return { text: 'Hazardous', class: 'aqi-poor' };
}

function formatTime(date) {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function showMessage(text, isError = false, timeout = 3500) {
  message.textContent = text;
  message.className = isError ? 'message error' : 'message';
  if (timeout) setTimeout(() => {
    if (message.textContent === text) message.textContent = '';
  }, timeout);
}

function persistLast(placeObj) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(placeObj));
  } catch (e) {
    console.warn('Could not persist last place', e);
  }
}

function loadLast() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function stopAutoRefresh() {
  if (refreshTimer) { clearInterval(refreshTimer); refreshTimer = null; }
}

function startAutoRefresh() {
  stopAutoRefresh();
  refreshTimer = setInterval(() => {
    if (lastCoords) fetchWeatherForCoords(lastCoords.lat, lastCoords.lon, lastPlace);
  }, REFRESH_INTERVAL);
}

// Event Listeners
searchBtn.addEventListener('click', handleSearch);
document.getElementById('searchIconBtn').addEventListener('click', handleSearch);
input.addEventListener('keydown', (e) => { if (e.key === 'Enter') handleSearch(); });

async function handleSearch() {
  const q = input.value.trim();
  if (!q) { showMessage('Please enter a location', true); return; }
  await searchAndShow(q);
}

locBtn.addEventListener('click', () => {
  if (!navigator.geolocation) { showMessage('Geolocation not supported', true); return; }
  showMessage('Getting your location…');
  navigator.geolocation.getCurrentPosition(async pos => {
    const lat = pos.coords.latitude;
    const lon = pos.coords.longitude;
    lastCoords = { lat, lon };
    lastPlace = 'Your location';
    persistLast({ type: 'coords', lat, lon, label: lastPlace });
    await fetchWeatherForCoords(lat, lon, lastPlace);
    startAutoRefresh();
  }, err => showMessage('Unable to get location: ' + err.message, true), { timeout: 10000 });
});

async function searchAndShow(query) {
  try {
    showMessage('Searching location…');
    const geocodeUrl = new URL('https://geocoding-api.open-meteo.com/v1/search');
    geocodeUrl.search = new URLSearchParams({ name: query, count: 1, language: 'en', format: 'json' });

    const r = await fetch(geocodeUrl.toString());
    if (!r.ok) throw new Error('Geocoding failed');
    const data = await r.json();

    if (!data.results || data.results.length === 0) {
      showMessage('No matching location found', true);
      return;
    }

    const pick = data.results[0];
    lastCoords = { lat: pick.latitude, lon: pick.longitude };
    lastPlace = `${pick.name}, ${pick.country || ''}`;

    persistLast({ type: 'place', query, lat: pick.latitude, lon: pick.longitude, label: lastPlace });
    input.value = query; // Keep user input or formatted name? Let's keep input for now or update to name
    // input.value = pick.name; 

    await fetchWeatherForCoords(pick.latitude, pick.longitude, lastPlace);
    startAutoRefresh();
  } catch (err) {
    console.error(err);
    showMessage('Search error: ' + err.message, true);
  }
}

async function fetchWeatherForCoords(lat, lon, placeLabel = '') {
  try {
    // 1. Fetch Weather
    const weatherParams = new URLSearchParams({
      latitude: lat,
      longitude: lon,
      current: 'temperature_2m,relative_humidity_2m,precipitation,surface_pressure,wind_speed_10m,weather_code',
      daily: 'uv_index_max',
      timezone: 'auto',
      forecast_days: 1
    });

    // 2. Fetch AQI
    const aqiParams = new URLSearchParams({
      latitude: lat,
      longitude: lon,
      current: 'us_aqi',
      timezone: 'auto'
    });

    const [weatherRes, aqiRes] = await Promise.all([
      fetch(`https://api.open-meteo.com/v1/forecast?${weatherParams}`),
      fetch(`https://air-quality-api.open-meteo.com/v1/air-quality?${aqiParams}`)
    ]);

    if (!weatherRes.ok) throw new Error('Weather data unavailable');

    const weatherData = await weatherRes.json();
    const aqiData = aqiRes.ok ? await aqiRes.json() : null;

    updateUI(weatherData, aqiData, placeLabel || `${lat.toFixed(2)}, ${lon.toFixed(2)}`);
    showMessage('Weather updated', false, 1500);
  } catch (err) {
    console.error(err);
    showMessage('Failed to fetch data: ' + err.message, true);
  }
}

function updateUI(weatherData, aqiData, placeName) {
  const current = weatherData.current;
  const daily = weatherData.daily;

  resultPane.classList.remove('hidden');
  placeNameEl.textContent = placeName;
  updatedEl.textContent = 'Updated ' + formatTime(new Date());

  // Main Weather
  const [desc, emoji] = weatherCodeToInfo(current.weather_code);
  weatherEmojiEl.textContent = emoji;
  temperatureEl.textContent = Math.round(current.temperature_2m);
  descEl.textContent = desc;

  // Stats
  windEl.textContent = current.wind_speed_10m;
  precipEl.textContent = current.precipitation;
  pressureEl.textContent = current.surface_pressure;
  humidityEl.textContent = current.relative_humidity_2m;

  // UV Index
  if (daily && daily.uv_index_max && daily.uv_index_max.length > 0) {
    const uv = daily.uv_index_max[0];
    uvIndexEl.textContent = uv;
    uvDescEl.textContent = getUVDesc(uv);
  } else {
    uvIndexEl.textContent = '--';
    uvDescEl.textContent = '';
  }

  // AQI
  if (aqiData && aqiData.current) {
    const aqi = aqiData.current.us_aqi;
    const info = getAQIInfo(aqi);
    aqiValueEl.textContent = aqi;
    aqiDescEl.textContent = info.text;

    // Reset classes
    aqiCard.classList.remove('aqi-good', 'aqi-fair', 'aqi-poor');
    // We can style the text color instead of the card border for now, or add a class to a specific element
    // Let's color the value
    aqiValueEl.className = `stat-value ${info.class}`;
  } else {
    aqiValueEl.textContent = '--';
    aqiDescEl.textContent = 'N/A';
  }
}

function getUVDesc(uv) {
  if (uv <= 2) return 'Low';
  if (uv <= 5) return 'Moderate';
  if (uv <= 7) return 'High';
  if (uv <= 10) return 'Very High';
  return 'Extreme';
}

// Init
(async function init() {
  const last = loadLast();
  if (last && last.lat != null && last.lon != null) {
    lastCoords = { lat: last.lat, lon: last.lon };
    lastPlace = last.label || last.query || 'Your location';
    input.value = last.query || '';
    await fetchWeatherForCoords(last.lat, last.lon, lastPlace);
    startAutoRefresh();
  } else {
    // Default to London instead of Delhi for variety, or just wait for user
    // Let's do nothing and wait for user, or maybe prompt?
    // The original app defaulted to Delhi. Let's default to a neutral "Search or use location" state
    // But to show off the UI, let's load a default
    const defaultPlace = 'New York';
    input.value = defaultPlace;
    await searchAndShow(defaultPlace);
  }
})();
