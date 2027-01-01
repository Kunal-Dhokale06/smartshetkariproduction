import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useState, useEffect } from 'react';
import { Platform } from 'react-native';
import { WeatherInfo } from '../types';
import { MAHARASHTRA_DISTRICTS } from '../data/maharashtraLocations';

const WEATHER_CACHE_KEY = '@smartshetkari_live_weather_v1';
const USER_COORDS_CACHE_KEY = '@smartshetkari_user_coords_v1';
const OPENWEATHER_API_KEY = process.env.EXPO_PUBLIC_OPENWEATHER_API_KEY || '';

export interface SavedUserCoords {
  lat: number;
  lon: number;
  city?: string;
  district?: string;
  state?: string;
  label?: string;
}

let savedUserCoords: SavedUserCoords | null = null;
let latestWeatherRequestId = 0;

export interface LiveWeatherData extends WeatherInfo {
  isLoading: boolean;
  isLiveGps: boolean;
  windSpeed?: number;
  feelsLike?: number;
  lastUpdated?: string;
  conditionKey?: string;
  fallbackKey?: string;
  error?: string | null;
}

// District coordinates map for high-accuracy localized weather
const MAHARASHTRA_DISTRICT_COORDS: Record<string, { lat: number; lon: number }> = {
  pune: { lat: 18.5204, lon: 73.8567 },
  mumbai: { lat: 19.076, lon: 72.8777 },
  nashik: { lat: 19.9975, lon: 73.7898 },
  ahmednagar: { lat: 19.0948, lon: 74.748 },
  ahilyanagar: { lat: 19.0948, lon: 74.748 },
  kolhapur: { lat: 16.705, lon: 74.2433 },
  solapur: { lat: 17.6599, lon: 75.9064 },
  satara: { lat: 17.6805, lon: 74.0183 },
  sangli: { lat: 16.8524, lon: 74.5815 },
  aurangabad: { lat: 19.8762, lon: 75.3433 },
  sambhajinagar: { lat: 19.8762, lon: 75.3433 },
  jalgaon: { lat: 21.0077, lon: 75.5626 },
  dhule: { lat: 20.9042, lon: 74.7749 },
  nandurbar: { lat: 21.3739, lon: 74.2403 },
  jalna: { lat: 19.8347, lon: 75.8816 },
  beed: { lat: 18.9891, lon: 75.7601 },
  latur: { lat: 18.4088, lon: 76.5604 },
  osmanabad: { lat: 18.1856, lon: 76.0419 },
  dharashiv: { lat: 18.1856, lon: 76.0419 },
  nanded: { lat: 19.1383, lon: 77.321 },
  parbhani: { lat: 19.2611, lon: 76.7767 },
  hingoli: { lat: 19.7196, lon: 77.1477 },
  nagpur: { lat: 21.1458, lon: 79.0882 },
  amravati: { lat: 20.9374, lon: 77.7796 },
  akola: { lat: 20.7002, lon: 77.0082 },
  buldhana: { lat: 20.5312, lon: 76.1847 },
  yavatmal: { lat: 20.3888, lon: 78.1204 },
  wardha: { lat: 20.7453, lon: 78.6022 },
  chandrapur: { lat: 19.9615, lon: 79.2961 },
  gadchiroli: { lat: 20.1849, lon: 80.003 },
  bhandara: { lat: 21.1687, lon: 79.6548 },
  gondia: { lat: 21.4554, lon: 80.1961 },
  thane: { lat: 19.2183, lon: 72.9781 },
  palghar: { lat: 19.6936, lon: 72.7655 },
  raigad: { lat: 18.6414, lon: 72.8722 },
  alibag: { lat: 18.6414, lon: 72.8722 },
  ratnagiri: { lat: 16.9902, lon: 73.312 },
  sindhudurg: { lat: 16.1154, lon: 73.698 },
  baramati: { lat: 18.1517, lon: 74.5771 },
};

function getCoordsFromLocationString(locStr?: string): { lat: number; lon: number; name: string } {
  if (!locStr) return { lat: 18.5204, lon: 73.8567, name: 'Pune, Maharashtra' };
  const lower = locStr.toLowerCase();
  for (const [key, coords] of Object.entries(MAHARASHTRA_DISTRICT_COORDS)) {
    if (lower.includes(key)) {
      const capitalized = key.charAt(0).toUpperCase() + key.slice(1);
      return { lat: coords.lat, lon: coords.lon, name: `${capitalized}, Maharashtra` };
    }
  }
  return { lat: 18.5204, lon: 73.8567, name: locStr };
}

const DEFAULT_WEATHER: LiveWeatherData = {
  location: 'Maharashtra, India',
  temperature: 28,
  condition: 'Sunny',
  conditionKey: 'sunny',
  humidity: 62,
  rainChance: 15,
  isLoading: false,
  isLiveGps: false,
  windSpeed: 12,
  feelsLike: 29,
  error: null,
};

let globalWeatherData: LiveWeatherData = { ...DEFAULT_WEATHER };
const weatherListeners = new Set<() => void>();

function notifyWeatherListeners() {
  weatherListeners.forEach((fn) => fn());
}

// Immediately hydrate saved coords and cached weather (without overwriting newer live fetches)
const storageHydrationPromise: Promise<void> = (async () => {
  try {
    const [cachedCoords, cachedWeather] = await Promise.all([
      AsyncStorage.getItem(USER_COORDS_CACHE_KEY).catch(() => null),
      AsyncStorage.getItem(WEATHER_CACHE_KEY).catch(() => null),
    ]);

    if (cachedCoords) {
      try {
        savedUserCoords = JSON.parse(cachedCoords);
      } catch {
        /* ignore */
      }
    }

    if (cachedWeather && latestWeatherRequestId === 0) {
      try {
        const parsed = JSON.parse(cachedWeather);
        globalWeatherData = { ...parsed, isLoading: false };
        notifyWeatherListeners();
      } catch {
        /* ignore */
      }
    }
  } catch {
    /* ignore */
  }
})();

/**
 * Fetch weather from OpenWeatherMap API using coordinates
 */
async function fetchFromOpenWeather(lat: number, lon: number): Promise<Partial<LiveWeatherData> | null> {
  try {
    const url = `https://api.openweathermap.org/data/2.5/weather?lat=${lat}&lon=${lon}&units=metric&appid=${OPENWEATHER_API_KEY}`;
    const res = await fetch(url);
    const data: any = await res.json();

    if (res.ok && data?.main) {
      const rawCondition = data.weather?.[0]?.main || 'Clear';
      let condition = 'Sunny';
      let conditionKey = 'sunny';

      if (rawCondition === 'Clear') {
        condition = 'Clear Sky';
        conditionKey = 'clearSky';
      } else if (rawCondition === 'Clouds') {
        const desc = (data.weather?.[0]?.description || '').toLowerCase();
        if (desc.includes('scattered') || desc.includes('few') || desc.includes('partly')) {
          condition = 'Partly Cloudy';
          conditionKey = 'partlyCloudy';
        } else {
          condition = 'Cloudy';
          conditionKey = 'cloudy';
        }
      } else if (rawCondition === 'Rain') {
        condition = 'Rainy';
        conditionKey = 'rainy';
      } else if (rawCondition === 'Drizzle') {
        condition = 'Light Rain';
        conditionKey = 'lightRain';
      } else if (rawCondition === 'Thunderstorm') {
        condition = 'Thunderstorm';
        conditionKey = 'thunderstorm';
      } else if (rawCondition === 'Fog' || rawCondition === 'Mist') {
        condition = 'Foggy';
        conditionKey = 'foggy';
      } else if (rawCondition === 'Haze') {
        condition = 'Hazy';
        conditionKey = 'hazy';
      }

      const rainChance = data.rain
        ? 85
        : data.clouds?.all
        ? Math.min(90, Math.round(data.clouds.all * 0.7))
        : 10;

      return {
        temperature: Math.round(data.main.temp),
        feelsLike: Math.round(data.main.feels_like),
        humidity: Math.round(data.main.humidity),
        condition,
        conditionKey,
        rainChance,
        windSpeed: Math.round((data.wind?.speed || 0) * 3.6), // m/s to km/h
        location: data.name ? `${data.name}, Maharashtra` : undefined,
      };
    }
  } catch (err) {
    console.warn('[WeatherService] OpenWeatherMap direct fetch error:', err);
  }
  return null;
}

/**
 * High-accuracy live weather fallback using Open-Meteo
 */
async function fetchFromOpenMeteo(lat: number, lon: number): Promise<Partial<LiveWeatherData> | null> {
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m&hourly=precipitation_probability&forecast_days=2&timezone=auto`;
    const res = await fetch(url);
    const data: any = await res.json();

    if (res.ok && data?.current) {
      const code = data.current.weather_code;
      let condition = 'Sunny';
      let conditionKey = 'sunny';

      if (code === 0) {
        condition = 'Clear Sky';
        conditionKey = 'clearSky';
      } else if (code === 1 || code === 2) {
        condition = 'Partly Cloudy';
        conditionKey = 'partlyCloudy';
      } else if (code === 3) {
        condition = 'Cloudy';
        conditionKey = 'cloudy';
      } else if (code >= 45 && code <= 48) {
        condition = 'Foggy';
        conditionKey = 'foggy';
      } else if (code >= 51 && code <= 57) {
        condition = 'Light Rain';
        conditionKey = 'lightRain';
      } else if (code >= 61 && code <= 67) {
        condition = 'Rainy';
        conditionKey = 'rainy';
      } else if (code >= 80 && code <= 82) {
        condition = 'Heavy Rain';
        conditionKey = 'heavyRain';
      } else if (code >= 95) {
        condition = 'Thunderstorm';
        conditionKey = 'thunderstorm';
      }

      const hourlyTimes: string[] | undefined = data.hourly?.time;
      const hourlyProb: number[] | undefined = data.hourly?.precipitation_probability;
      let startIdx = 0;
      if (Array.isArray(hourlyTimes) && data.current.time) {
        const currentHourPrefix = String(data.current.time).slice(0, 13);
        const foundIdx = hourlyTimes.findIndex((t) => String(t).startsWith(currentHourPrefix));
        if (foundIdx >= 0) startIdx = foundIdx;
      }

      const rainChance =
        Array.isArray(hourlyProb) && hourlyProb.length > 0
          ? Math.max(...hourlyProb.slice(startIdx, startIdx + 12))
          : data.current.precipitation > 0
          ? 80
          : 15;

      return {
        temperature: Math.round(data.current.temperature_2m),
        feelsLike: Math.round(data.current.apparent_temperature),
        humidity: Math.round(data.current.relative_humidity_2m),
        condition,
        conditionKey,
        rainChance: Math.round(rainChance),
        windSpeed: Math.round(data.current.wind_speed_10m),
      };
    }
  } catch (err) {
    console.warn('[WeatherService] Open-Meteo fallback fetch error:', err);
  }
  return null;
}

async function hasGrantedLocationPermission(): Promise<boolean> {
  try {
    const res = await Location.getForegroundPermissionsAsync();
    if (res?.status === 'granted') return true;
  } catch {
    /* ignore */
  }
  if (typeof navigator !== 'undefined' && (navigator as any).permissions?.query) {
    try {
      const perm = await (navigator as any).permissions.query({ name: 'geolocation' });
      return perm?.state === 'granted';
    } catch {
      /* ignore */
    }
  }
  return false;
}

async function getDeviceCoords(promptForPermission = true): Promise<{ lat: number; lon: number } | null> {
  if (Platform.OS !== 'web') {
    try {
      const res = promptForPermission
        ? await Location.requestForegroundPermissionsAsync()
        : await Location.getForegroundPermissionsAsync();

      if (res?.status === 'granted') {
        // 1. Instant cached OS position if available within last 5 minutes
        try {
          const lastKnown = await Location.getLastKnownPositionAsync({
            maxAge: 5 * 60 * 1000,
            requiredAccuracy: 2000,
          });
          if (lastKnown?.coords) {
            return { lat: lastKnown.coords.latitude, lon: lastKnown.coords.longitude };
          }
        } catch {
          /* fall through to fresh fix */
        }

        // 2. Fast network/cell/Wi-Fi location fix capped at 4s so GPS never hangs
        const pos = await Promise.race([
          Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Low,
          }),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
        ]);
        if (pos?.coords) {
          return { lat: pos.coords.latitude, lon: pos.coords.longitude };
        }
      }
    } catch (err) {
      console.warn('[WeatherService] Expo Location warning:', err);
    }
    return null;
  }

  // On Web: call browser geolocation once (avoid duplicate sequential calls via expo-location + navigator)
  if (typeof navigator !== 'undefined' && navigator.geolocation) {
    if (!promptForPermission) {
      const granted = await hasGrantedLocationPermission();
      if (!granted) return null;
    }
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: false,
          timeout: 3500,
          maximumAge: 300000,
        });
      });
      if (pos?.coords) {
        return { lat: pos.coords.latitude, lon: pos.coords.longitude };
      }
    } catch (geoErr) {
      console.warn('[WeatherService] Browser geolocation warning:', geoErr);
    }
  }

  return null;
}

async function reverseGeocodeCoords(lat: number, lon: number): Promise<{
  city?: string;
  district?: string;
  state?: string;
  label?: string;
}> {
  if (Platform.OS !== 'web') {
    try {
      const geocoded = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lon });
      if (geocoded && geocoded.length > 0) {
        const place = geocoded[0];
        const city = place.city || place.name || undefined;
        const district = place.subregion || place.district || city;
        const state = place.region || 'Maharashtra';
        const label = [city || district, state].filter(Boolean).join(', ');
        return { city, district, state, label };
      }
    } catch {
      /* fallback below */
    }
  }

  try {
    const res = await fetch(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`
    );
    if (res.ok) {
      const data: any = await res.json();
      const city = data.city || data.locality || undefined;
      const district = data.localityInfo?.administrative?.[2]?.name || data.city || undefined;
      const state = data.principalSubdivision || 'Maharashtra';
      const label = [city || district, state].filter(Boolean).join(', ');
      if (label) {
        return { city, district, state, label };
      }
    }
  } catch {
    /* ignore */
  }

  return {};
}

async function getIpApproxCoords(): Promise<SavedUserCoords | null> {
  try {
    const res = await fetch('https://get.geojs.io/v1/ip/geo.json');
    if (res.ok) {
      const data: any = await res.json();
      const lat = parseFloat(data.latitude);
      const lon = parseFloat(data.longitude);
      if (!isNaN(lat) && !isNaN(lon)) {
        const label = [data.city, data.region].filter(Boolean).join(', ') || 'India';
        return {
          lat,
          lon,
          city: data.city || undefined,
          district: data.city || undefined,
          state: data.region || undefined,
          label,
        };
      }
    }
  } catch {
    /* try secondary IP provider */
  }

  try {
    const res = await fetch('https://ipwho.is/');
    if (res.ok) {
      const data: any = await res.json();
      if (data.success !== false && typeof data.latitude === 'number' && typeof data.longitude === 'number') {
        const label = [data.city, data.region].filter(Boolean).join(', ') || 'India';
        return {
          lat: data.latitude,
          lon: data.longitude,
          city: data.city || undefined,
          district: data.city || undefined,
          state: data.region || undefined,
          label,
        };
      }
    }
  } catch {
    /* ignore */
  }

  return null;
}

function translateMaharashtraLocationToEnglish(token: string): string {
  const trimmed = token.trim();
  const lower = trimmed.toLowerCase();
  for (const dist of MAHARASHTRA_DISTRICTS) {
    if (
      dist.en.toLowerCase() === lower ||
      dist.mr.toLowerCase() === lower ||
      dist.hi.toLowerCase() === lower
    ) {
      return dist.en;
    }
    for (const tal of dist.talukas) {
      if (
        tal.en.toLowerCase() === lower ||
        tal.mr.toLowerCase() === lower ||
        tal.hi.toLowerCase() === lower
      ) {
        return tal.en;
      }
      for (const vil of tal.villages) {
        if (
          vil.en.toLowerCase() === lower ||
          vil.mr.toLowerCase() === lower ||
          vil.hi.toLowerCase() === lower
        ) {
          return vil.en;
        }
      }
    }
  }
  return trimmed;
}

function expandSearchVariants(token: string): string[] {
  const translated = translateMaharashtraLocationToEnglish(token);
  const rawVariants = [translated, token];
  const out: string[] = [];
  for (const item of rawVariants) {
    const clean = item.trim();
    if (!clean) continue;
    // Handle bilingual parenthetical names like "Ahilyanagar (Ahmednagar)"
    const parenMatches = clean.match(/\(([^)]+)\)/);
    const outside = clean.replace(/\([^)]*\)/g, '').trim();
    if (outside && !out.includes(outside)) out.push(outside);
    if (parenMatches?.[1]) {
      const inside = parenMatches[1].trim();
      if (inside && !out.includes(inside)) out.push(inside);
    }
    if (!out.includes(clean)) out.push(clean);
  }
  return out;
}

async function geocodeLocationString(locStr?: string): Promise<{ lat: number; lon: number; name: string }> {
  const staticFallback = getCoordsFromLocationString(locStr);
  if (!locStr || locStr === 'Maharashtra, India') {
    const ipCoords = await getIpApproxCoords();
    if (ipCoords) {
      return { lat: ipCoords.lat, lon: ipCoords.lon, name: ipCoords.label || staticFallback.name };
    }
    return staticFallback;
  }

  const parts = locStr
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length >= 2 && s.toLowerCase() !== 'maharashtra' && s.toLowerCase() !== 'india');

  const translatedParts = parts.map((p) => expandSearchVariants(p));
  const districtHintWords = translatedParts.length > 1
    ? translatedParts[translatedParts.length - 1].map((w) => w.toLowerCase())
    : [];

  // 1. Try Open-Meteo Geocoding from most specific (village) to broader (taluka/district), scoped to India & preferring Maharashtra
  for (let i = 0; i < translatedParts.length; i++) {
    for (const query of translatedParts[i]) {
      try {
        const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=10&language=en&format=json&countryCode=IN`;
        const res = await fetch(url);
        if (res.ok) {
          const data: any = await res.json();
          const results: any[] = Array.isArray(data?.results) ? data.results : [];
          if (results.length > 0) {
            const mhResults = results.filter((r) =>
              String(r?.admin1 || '').toLowerCase().includes('maharashtra')
            );
            const pool = mhResults.length > 0 ? mhResults : results;
            const districtMatched =
              districtHintWords.length > 0
                ? pool.find((r) => {
                    const admin2 = String(r?.admin2 || '').toLowerCase();
                    const admin3 = String(r?.admin3 || '').toLowerCase();
                    return districtHintWords.some((h) => admin2.includes(h) || admin3.includes(h));
                  })
                : undefined;
            const hit = districtMatched || (mhResults.length > 0 ? mhResults[0] : (i === translatedParts.length - 1 ? results[0] : undefined));
            if (hit && typeof hit.latitude === 'number' && typeof hit.longitude === 'number') {
              return { lat: hit.latitude, lon: hit.longitude, name: locStr };
            }
          }
        }
      } catch {
        /* try next variant */
      }
    }
  }

  // 2. Fallback to Maharashtra district/taluka dictionary (after specific Open-Meteo lookups)
  for (const variants of translatedParts) {
    for (const v of variants) {
      const lower = v.toLowerCase();
      for (const [key, coords] of Object.entries(MAHARASHTRA_DISTRICT_COORDS)) {
        if (lower.includes(key)) {
          return { lat: coords.lat, lon: coords.lon, name: locStr };
        }
      }
    }
  }

  return { lat: staticFallback.lat, lon: staticFallback.lon, name: locStr };
}

export async function clearSavedLocationCoords(): Promise<void> {
  savedUserCoords = null;
  lastFallbackLocationKey = '';
  lastWeatherFetchTime = 0;
  await AsyncStorage.multiRemove([USER_COORDS_CACHE_KEY, WEATHER_CACHE_KEY]).catch(() => {});
}

export async function detectAndSaveLiveLocation(fallbackLocation?: string): Promise<{
  coords: SavedUserCoords;
  weather: LiveWeatherData;
} | null> {
  let nextCoords: SavedUserCoords | null = null;

  // 1. Prefer high-accuracy device GPS
  const pos = await getDeviceCoords(true);
  if (pos) {
    const geo = await reverseGeocodeCoords(pos.lat, pos.lon);
    nextCoords = {
      lat: pos.lat,
      lon: pos.lon,
      city: geo.city,
      district: geo.district,
      state: geo.state,
      label: geo.label || `${pos.lat.toFixed(2)}, ${pos.lon.toFixed(2)}`,
    };
  } else if (!fallbackLocation || fallbackLocation === 'Maharashtra, India') {
    // 2. Use IP geolocation only when GPS is unavailable and user has no registered address
    nextCoords = await getIpApproxCoords();
  }

  if (!nextCoords) {
    // GPS blocked/unavailable and user has a registered farmer address -> refresh immediately using profile location without re-running GPS wait
    if (fallbackLocation && fallbackLocation !== 'Maharashtra, India') {
      savedUserCoords = null;
      await AsyncStorage.removeItem(USER_COORDS_CACHE_KEY).catch(() => {});
      const weather = await refreshLiveWeather(fallbackLocation, true, null, true).catch(
        () => globalWeatherData
      );
      return {
        coords: { lat: 0, lon: 0, label: weather.location || fallbackLocation },
        weather,
      };
    }
    return null;
  }

  savedUserCoords = nextCoords;
  await AsyncStorage.setItem(USER_COORDS_CACHE_KEY, JSON.stringify(nextCoords)).catch(() => {});

  const weather = await refreshLiveWeather(nextCoords.label, true, nextCoords);
  return { coords: nextCoords, weather };
}

let lastWeatherFetchTime = 0;
let lastFallbackLocationKey = '';
const WEATHER_THROTTLE_MS = 15 * 60 * 1000; // 15 minutes

/**
 * Fetch and update live weather by detecting device location or user profile location
 */
export async function refreshLiveWeather(
  fallbackLocation?: string,
  force = false,
  explicitCoords?: SavedUserCoords | null,
  skipGps = false
): Promise<LiveWeatherData> {
  const now = Date.now();
  const locChanged = Boolean(fallbackLocation && fallbackLocation !== lastFallbackLocationKey);
  if (
    !force &&
    !locChanged &&
    lastWeatherFetchTime > 0 &&
    now - lastWeatherFetchTime < WEATHER_THROTTLE_MS &&
    !globalWeatherData.error &&
    globalWeatherData.lastUpdated
  ) {
    return globalWeatherData;
  }

  const requestId = ++latestWeatherRequestId;

  try {
    await storageHydrationPromise;
    if (requestId !== latestWeatherRequestId) {
      return globalWeatherData;
    }

    lastWeatherFetchTime = now;
    if (fallbackLocation) lastFallbackLocationKey = fallbackLocation;
    globalWeatherData = {
      ...globalWeatherData,
      ...(locChanged && !savedUserCoords && !explicitCoords && fallbackLocation
        ? { location: fallbackLocation }
        : {}),
      isLoading: true,
      error: null,
    };
    notifyWeatherListeners();

    let lat: number;
    let lon: number;
    let detectedLocationName: string;
    let isLiveGps = Boolean(explicitCoords || savedUserCoords);

    if (explicitCoords) {
      lat = explicitCoords.lat;
      lon = explicitCoords.lon;
      detectedLocationName = explicitCoords.label || fallbackLocation || 'Maharashtra, India';
      isLiveGps = true;
    } else if (skipGps) {
      const geocodedProfile = await geocodeLocationString(fallbackLocation);
      if (requestId !== latestWeatherRequestId) {
        return globalWeatherData;
      }
      lat = geocodedProfile.lat;
      lon = geocodedProfile.lon;
      detectedLocationName = geocodedProfile.name;
      isLiveGps = false;
    } else {
      // If GPS permission is already granted (or user forced refresh), fetch fresh current GPS coords first
      const livePos = await getDeviceCoords(force);
      if (requestId !== latestWeatherRequestId) {
        return globalWeatherData;
      }

      if (livePos) {
        lat = livePos.lat;
        lon = livePos.lon;
        isLiveGps = true;
        const geo = await reverseGeocodeCoords(lat, lon);
        if (requestId !== latestWeatherRequestId) {
          return globalWeatherData;
        }
        detectedLocationName = geo.label || fallbackLocation || `${lat.toFixed(2)}, ${lon.toFixed(2)}`;
        savedUserCoords = {
          lat,
          lon,
          city: geo.city,
          district: geo.district,
          state: geo.state,
          label: detectedLocationName,
        };
        AsyncStorage.setItem(USER_COORDS_CACHE_KEY, JSON.stringify(savedUserCoords)).catch(() => {});
      } else if (savedUserCoords) {
        lat = savedUserCoords.lat;
        lon = savedUserCoords.lon;
        detectedLocationName = savedUserCoords.label || fallbackLocation || 'Maharashtra, India';
        isLiveGps = true;
      } else {
        const geocodedProfile = await geocodeLocationString(fallbackLocation);
        if (requestId !== latestWeatherRequestId) {
          return globalWeatherData;
        }
        lat = geocodedProfile.lat;
        lon = geocodedProfile.lon;
        detectedLocationName = geocodedProfile.name;
        isLiveGps = false;
      }
    }

    // 3. Try fetching from OpenWeatherMap API (if configured), else Open-Meteo
    let weatherResult = OPENWEATHER_API_KEY ? await fetchFromOpenWeather(lat, lon) : null;

    // 4. Fallback to Open-Meteo
    if (!weatherResult) {
      weatherResult = await fetchFromOpenMeteo(lat, lon);
    }

    if (requestId !== latestWeatherRequestId) {
      return globalWeatherData;
    }

    if (weatherResult) {
      globalWeatherData = {
        location: isLiveGps ? detectedLocationName : (weatherResult.location || detectedLocationName),
        temperature: weatherResult.temperature ?? 28,
        feelsLike: weatherResult.feelsLike ?? weatherResult.temperature ?? 28,
        condition: weatherResult.condition || 'Sunny',
        conditionKey: weatherResult.conditionKey || 'sunny',
        humidity: weatherResult.humidity ?? 60,
        rainChance: weatherResult.rainChance ?? 15,
        windSpeed: weatherResult.windSpeed ?? 10,
        isLoading: false,
        isLiveGps,
        fallbackKey: fallbackLocation || lastFallbackLocationKey || undefined,
        lastUpdated: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        error: null,
      };

      // Cache weather for instant display on next app open
      AsyncStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(globalWeatherData)).catch(() => {});
    } else {
      globalWeatherData = {
        ...globalWeatherData,
        location: detectedLocationName,
        isLoading: false,
        isLiveGps,
      };
    }
  } catch (error: any) {
    if (requestId !== latestWeatherRequestId) {
      return globalWeatherData;
    }
    console.error('[WeatherService] Failed to update live weather:', error);
    globalWeatherData = {
      ...globalWeatherData,
      isLoading: false,
      error: error?.message || 'Could not fetch weather',
    };
  } finally {
    if (requestId === latestWeatherRequestId) {
      notifyWeatherListeners();
    }
  }

  return globalWeatherData;
}

/**
 * Initialize weather from cache and trigger live background refresh
 */
export function initLiveWeather() {
  AsyncStorage.getItem(WEATHER_CACHE_KEY)
    .then((cached) => {
      if (cached) {
        try {
          const parsed = JSON.parse(cached);
          globalWeatherData = { ...parsed, isLoading: true };
          notifyWeatherListeners();
        } catch {
          /* ignore */
        }
      }
      refreshLiveWeather();
    })
    .catch(() => {
      refreshLiveWeather();
    });
}

/**
 * React Hook for consuming live GPS weather in components
 */
export function useLiveWeather(fallbackLocation?: string, enabled = true) {
  const [weather, setWeather] = useState<LiveWeatherData>(globalWeatherData);

  useEffect(() => {
    const listener = () => setWeather({ ...globalWeatherData });
    weatherListeners.add(listener);

    if (enabled) {
      // Initial non-blocking load once auth/location context is ready (or when fallbackLocation changes)
      if (
        !globalWeatherData.lastUpdated ||
        (fallbackLocation && fallbackLocation !== lastFallbackLocationKey) ||
        (fallbackLocation && globalWeatherData.fallbackKey && globalWeatherData.fallbackKey !== fallbackLocation)
      ) {
        refreshLiveWeather(fallbackLocation).catch(() => {});
      }
    }

    return () => {
      weatherListeners.delete(listener);
    };
  }, [fallbackLocation, enabled]);

  return {
    weather,
    refresh: (force = true) => refreshLiveWeather(fallbackLocation, force),
  };
}
