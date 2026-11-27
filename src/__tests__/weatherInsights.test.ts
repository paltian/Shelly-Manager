import { describe, expect, it } from 'vitest';
import type { WeatherDay, WeatherSample } from '../types/weather';
import { maxGust, nextRadiationPeak, nextSunrise, nextSunset } from '../utils/weatherInsights';

/** 08:00 local time on the given day offset from a fixed reference. */
function at(day: number, hour: number, minute = 0): number {
  const date = new Date(2026, 10, 26 + day, hour, minute, 0, 0);
  return date.getTime();
}

const days: WeatherDay[] = [
  { date: at(-1, 0), sunrise: at(-1, 7), sunset: at(-1, 16) },
  { date: at(0, 0), sunrise: at(0, 7), sunset: at(0, 16) },
  { date: at(1, 0), sunrise: at(1, 7), sunset: at(1, 16) },
];

function sample(ts: number, radiation: number | null, gust: number | null = null): WeatherSample {
  return {
    ts,
    radiation,
    windGust: gust,
    temperature: null,
    cloudCover: null,
    precipitation: null,
    windSpeed: null,
    weatherCode: null,
  };
}

const samples: WeatherSample[] = [
  sample(at(-1, 12), 180, 20),
  sample(at(0, 11), 240, 30),
  sample(at(0, 12), 260, 44),
  sample(at(0, 13), 150, 12),
  sample(at(1, 12), 90, 62),
];

describe('nextSunrise / nextSunset', () => {
  it('returns the same day when the event is still ahead', () => {
    expect(nextSunrise(days, at(0, 5))).toBe(at(0, 7));
    expect(nextSunset(days, at(0, 5))).toBe(at(0, 16));
  });

  it('rolls over to the next day once the event has passed', () => {
    expect(nextSunrise(days, at(0, 8))).toBe(at(1, 7));
    expect(nextSunset(days, at(0, 17))).toBe(at(1, 16));
  });

  it('returns null when the forecast has no later event', () => {
    expect(nextSunrise(days, at(2, 0))).toBeNull();
    expect(nextSunset(days, at(2, 0))).toBeNull();
  });
});

describe('nextRadiationPeak', () => {
  it('picks the highest value of today while the peak is still ahead', () => {
    expect(nextRadiationPeak(samples, at(0, 10))).toEqual({ ts: at(0, 12), radiation: 260 });
  });

  it('moves to tomorrow once today is over', () => {
    expect(nextRadiationPeak(samples, at(0, 18))).toEqual({ ts: at(1, 12), radiation: 90 });
  });

  it('ignores past days and zero radiation', () => {
    expect(nextRadiationPeak(samples, at(1, 18))).toBeNull();
    expect(nextRadiationPeak([sample(at(0, 12), 0)], at(0, 10))).toBeNull();
  });
});

describe('maxGust', () => {
  it('covers the whole series, past days included', () => {
    expect(maxGust(samples)).toEqual({ ts: at(1, 12), gust: 62 });
  });

  it('picks a past peak when it is the strongest', () => {
    const withPastPeak = [...samples, sample(at(-1, 15), 40, 88)];
    expect(maxGust(withPastPeak)).toEqual({ ts: at(-1, 15), gust: 88 });
  });

  it('ignores samples without a gust value', () => {
    expect(maxGust([sample(at(0, 12), 200, null)])).toBeNull();
    expect(maxGust([])).toBeNull();
  });
});
