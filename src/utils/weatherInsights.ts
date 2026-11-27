import type { WeatherDay, WeatherSample } from '../types/weather';

export interface RadiationPeak {
  ts: number;
  radiation: number;
}

export interface GustPeak {
  ts: number;
  gust: number;
}

function startOfLocalDay(ts: number): number {
  const date = new Date(ts);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

/** Earliest sunrise that is still ahead of `now`. */
export function nextSunrise(days: WeatherDay[], now: number): number | null {
  return nextSunEvent(days, now, (day) => day.sunrise);
}

/** Earliest sunset that is still ahead of `now`. */
export function nextSunset(days: WeatherDay[], now: number): number | null {
  return nextSunEvent(days, now, (day) => day.sunset);
}

function nextSunEvent(
  days: WeatherDay[],
  now: number,
  pick: (day: WeatherDay) => number | null,
): number | null {
  let best: number | null = null;
  for (const day of days) {
    const ts = pick(day);
    if (ts === null || ts <= now) continue;
    if (best === null || ts < best) best = ts;
  }
  return best;
}

/**
 * Highest radiation of the next day whose peak is still ahead.
 *
 * Derived from the 15 minute series rather than from sunrise/sunset: the peak
 * is a property of the forecast (clouds included), so an overcast day yields
 * the peak it actually has. Days without any radiation (polar night) are
 * skipped, which keeps yesterday's or today's past peak from being reported.
 */
export function nextRadiationPeak(samples: WeatherSample[], now: number): RadiationPeak | null {
  const perDay = new Map<number, RadiationPeak>();

  for (const sample of samples) {
    if (sample.radiation === null || sample.radiation <= 0) continue;
    const day = startOfLocalDay(sample.ts);
    const current = perDay.get(day);
    if (!current || sample.radiation > current.radiation) {
      perDay.set(day, { ts: sample.ts, radiation: sample.radiation });
    }
  }

  for (const peak of [...perDay.values()].sort((a, b) => a.ts - b.ts)) {
    if (peak.ts > now) return peak;
  }
  return null;
}

/**
 * Strongest gust in the whole loaded series — yesterday 00:00 through the end of
 * the forecast, so past and upcoming days compete on the same scale.
 */
export function maxGust(samples: WeatherSample[]): GustPeak | null {
  let best: GustPeak | null = null;
  for (const sample of samples) {
    if (sample.windGust === null) continue;
    if (!best || sample.windGust > best.gust) best = { ts: sample.ts, gust: sample.windGust };
  }
  return best;
}
