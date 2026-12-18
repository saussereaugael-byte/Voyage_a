export interface DayForecast {
  date: string;
  tMax: number;
  tMin: number;
  precipProb: number;
  weatherCode: number;
}

export function weatherEmoji(code: number): string {
  if (code === 0) return '☀️';
  if (code <= 3) return '⛅';
  if (code <= 48) return '🌫️';
  if (code <= 67) return '🌧️';
  if (code <= 77) return '🌨️';
  if (code <= 82) return '🌧️';
  if (code <= 86) return '🌨️';
  return '⛈️';
}

async function geocode(city: string): Promise<{ latitude: number; longitude: number } | null> {
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=fr`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const json = await res.json();
  if (!json.results?.length) return null;
  return { latitude: json.results[0].latitude, longitude: json.results[0].longitude };
}

function toDateStr(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export async function fetchForecast(
  city: string,
  startIso: string | null,
  endIso: string | null
): Promise<DayForecast[] | null> {
  try {
    const geo = await geocode(city);
    if (!geo) return null;
    const start = startIso ? toDateStr(new Date(startIso)) : toDateStr(new Date());
    const end = endIso ? toDateStr(new Date(endIso)) : start;
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${geo.latitude}&longitude=${geo.longitude}` +
      `&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weathercode` +
      `&start_date=${start}&end_date=${end}&timezone=auto`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const json = await res.json();
    const d = json.daily;
    if (!d) return null;
    return d.time.map((date: string, i: number) => ({
      date,
      tMax: Math.round(d.temperature_2m_max[i]),
      tMin: Math.round(d.temperature_2m_min[i]),
      precipProb: d.precipitation_probability_max[i] ?? 0,
      weatherCode: d.weathercode[i],
    }));
  } catch {
    return null;
  }
}
