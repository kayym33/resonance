// The weather from Open-Meteo (no API key), as the desktop gets it
// (resonance/weather.py): the same icons and the same reading of the codes.
const GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";

const CLOUD = ["     .--.    ", "  .-(    ).  ", " (___.__)__) "];
export const ICONS = {
  clear: ["   \\   /   ", "    .-.    ", " - (   ) - ", "    `-'    ", "   /   \\   "],
  moon: ["    .--.     ", "   /  .-'    ", "  |  (       ", "   \\  '-.    ", "    '--'     "],
  partly: ["  \\  /      ", "_ /\"\".-.    ", "  \\_(   ).  ", "  /(___(__) ", "            "],
  cloudy: ["             ", ...CLOUD, "             "],
  fog: ["             ", " _ - _ - _ - ", "  _ - _ - _  ", " _ - _ - _ - ", "             "],
  rain: [...CLOUD, "   ' ' ' '   ", "  ' ' ' '    "],
  snow: [...CLOUD, "   *  *  *   ", "  *  *  *    "],
  thunder: [...CLOUD, "    /_  /_   ", "     /   /   "],
};

// A WMO weather code as [description, icon name].
export function describe(code, isDay = true) {
  if (code === 0) return ["clear", isDay ? "clear" : "moon"];
  if (code === 1 || code === 2) return ["partly cloudy", isDay ? "partly" : "cloudy"];
  if (code === 3) return ["overcast", "cloudy"];
  if (code === 45 || code === 48) return ["fog", "fog"];
  if (code >= 51 && code <= 57) return ["drizzle", "rain"];
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return ["rain", "rain"];
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return ["snow", "snow"];
  if (code >= 95) return ["thunderstorm", "thunder"];
  return ["unknown", "cloudy"];
}

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`weather server error ${response.status}`);
  return response.json();
}

// {name, latitude, longitude}, the shape the desktop syncs, or null.
export async function searchCity(name) {
  const query = new URLSearchParams({ name, count: "1" });
  const data = await fetchJson(`${GEOCODING_URL}?${query}`);
  const place = data.results?.[0];
  return place ? { name: place.name, latitude: place.latitude, longitude: place.longitude } : null;
}

// Hours of the hourly forecast and days of the daily one to keep.
const HOURS = 12;
// A chance of rain (%) high enough to mention.
const RAIN_LIKELY = 50;
const DAYS = 6;

export async function getWeather(location) {
  const query = new URLSearchParams({
    latitude: String(location.latitude),
    longitude: String(location.longitude),
    current: "temperature_2m,apparent_temperature,weather_code,is_day",
    hourly: "temperature_2m,weather_code,is_day,precipitation_probability",
    daily: "temperature_2m_max,temperature_2m_min,sunrise,sunset,weather_code,precipitation_probability_max",
    forecast_days: String(DAYS),
    timezone: "auto",
  });
  const data = await fetchJson(`${FORECAST_URL}?${query}`);
  const current = data.current;
  const [description, icon] = describe(Number(current.weather_code), Boolean(current.is_day ?? 1));
  const daily = data.daily;
  const hourly = data.hourly ?? { time: [] };
  // The hours from this one on (times are local to the place).
  const thisHour = String(current.time).slice(0, 13);
  const first = Math.max(0, hourly.time.findIndex((time) => time.slice(0, 13) >= thisHour));
  const hours = hourly.time.slice(first + 1, first + 1 + HOURS).map((time, offset) => {
    const index = first + 1 + offset;
    return {
      time: time.slice(11, 16),
      temperature: Math.round(hourly.temperature_2m[index]),
      description: describe(Number(hourly.weather_code[index]), Boolean(hourly.is_day[index]))[0],
      rain: hourly.precipitation_probability?.[index] ?? null,
    };
  });
  // The rest of today, this hour included: when rain is likely (see rainText).
  const today = String(current.time).slice(0, 10);
  const rainToday = hourly.time
    .map((time, index) => ({ time: time.slice(11, 16), day: time.slice(0, 10), index }))
    .filter(({ day, index }) => day === today && index >= first)
    .map(({ time, index }) => ({ time, likely: (hourly.precipitation_probability?.[index] ?? 0) >= RAIN_LIKELY }));
  const days = daily.time.slice(1).map((day, offset) => {
    const index = offset + 1;
    return {
      day,
      high: Math.round(daily.temperature_2m_max[index]),
      low: Math.round(daily.temperature_2m_min[index]),
      description: describe(Number(daily.weather_code[index]))[0],
      rain: daily.precipitation_probability_max?.[index] ?? null,
    };
  });
  return {
    location: location.name,
    temperature: Math.round(current.temperature_2m),
    feelsLike: Math.round(current.apparent_temperature),
    high: Math.round(daily.temperature_2m_max[0]),
    low: Math.round(daily.temperature_2m_min[0]),
    description,
    icon: ICONS[icon],
    // Local times at the place, like "2026-10-14T07:45".
    sunrise: daily.sunrise[0],
    sunset: daily.sunset[0],
    hours,
    days,
    rainToday,
  };
}

// "rain from 16:00", "rain until 15:00", "rain all day", or null when the
// rest of today looks dry.
export function rainText(weather) {
  const hours = weather?.rainToday ?? [];
  if (!hours.length) return null;
  if (hours[0].likely) {
    const stop = hours.find((hour) => !hour.likely);
    return stop ? `rain until ${stop.time}` : "rain all day";
  }
  const start = hours.find((hour) => hour.likely);
  return start ? `rain from ${start.time}` : null;
}
