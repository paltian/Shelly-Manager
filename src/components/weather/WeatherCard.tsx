import { Badge, Card, Group, Skeleton, Stack, Text } from '@mantine/core';
import { useNavigate } from '@tanstack/react-router';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useWeather } from '../../hooks/useWeather';
import { conditionFromCode } from '../../services/weather';
import { useAppStore } from '../../store/appStore';
import type { WeatherLocation } from '../../types/weather';
import { formatTemperature } from '../../utils/formatters';
import { maxGust, nextRadiationPeak, nextSunrise, nextSunset } from '../../utils/weatherInsights';
import { WeatherIcon } from './WeatherIcon';

/** One compact label/value line below the current values. */
function Insight({ label, value }: { label: string; value: string }) {
  return (
    <Group justify="space-between" wrap="nowrap" gap="xs">
      <Text size="xs" c="dimmed" lineClamp={1}>
        {label}
      </Text>
      <Text size="xs" fw={500} style={{ whiteSpace: 'nowrap' }}>
        {value}
      </Text>
    </Group>
  );
}

interface Props {
  location: WeatherLocation;
}

/**
 * Dashboard tile for the configured weather location. Mirrors DeviceCard so it
 * blends into the device grid and opens a detail page on click.
 */
export function WeatherCard({ location }: Props) {
  const { t, i18n } = useTranslation('weather');
  const navigate = useNavigate();
  const temperatureUnit = useAppStore((s) => s.preferences.temperatureUnit);
  const { data, isLoading, isError } = useWeather(location);

  const condition = conditionFromCode(data?.current.weatherCode);

  const now = Date.now();
  const formats = useMemo(
    () => ({
      time: new Intl.DateTimeFormat(i18n.language, { hour: '2-digit', minute: '2-digit' }),
      weekday: new Intl.DateTimeFormat(i18n.language, { weekday: 'short' }),
    }),
    [i18n.language],
  );

  // Compact tile, so the weekday is appended only when the event is not today —
  // otherwise "07:38" would look like it happened this morning.
  const dayStart = new Date(now).setHours(0, 0, 0, 0);
  const formatTime = (ts: number | null | undefined) => {
    if (ts == null) return '—';
    const time = formats.time.format(ts);
    if (ts >= dayStart && ts < dayStart + 86_400_000) return time;
    return `${time} · ${formats.weekday.format(ts)}`;
  };

  // All four values are derived from the loaded forecast, so they stay in sync
  // with the charts instead of needing a separate request.
  const sunrise = data ? nextSunrise(data.days ?? [], now) : null;
  const sunset = data ? nextSunset(data.days ?? [], now) : null;
  const peak = data ? nextRadiationPeak(data.samples, now) : null;
  const gust = data ? maxGust(data.samples) : null;

  return (
    <Card
      withBorder
      radius="md"
      p="md"
      h="100%"
      style={{ cursor: 'pointer' }}
      onClick={() => void navigate({ to: '/weather' })}
    >
      <Stack gap="xs">
        <Group justify="space-between" align="flex-start" wrap="nowrap">
          <Group gap="xs" align="center" style={{ minWidth: 0 }}>
            <WeatherIcon condition={condition} size={22} />
            <Stack gap={0} style={{ minWidth: 0 }}>
              <Text fw={600} size="sm" lineClamp={1}>
                {t('title')}
              </Text>
              <Text size="xs" c="dimmed" lineClamp={1}>
                {location.name}
                {location.postcode ? ` · ${location.postcode}` : ''}
              </Text>
            </Stack>
          </Group>
          <Badge size="sm" variant="light" color={isError ? 'red' : 'teal'}>
            {isError ? t('status.unavailable') : t('status.live')}
          </Badge>
        </Group>

        {isLoading && !data ? (
          <Skeleton height={20} width={140} />
        ) : (
          <Group gap="md" align="center">
            <Text size="sm" fw={500}>
              {formatTemperature(data?.current.temperature ?? 0, i18n.language, temperatureUnit)}
            </Text>
            <Text size="sm" c="dimmed">
              {t('metric.radiation')}: {Math.round(data?.current.radiation ?? 0)} W/m²
            </Text>
          </Group>
        )}

        <Stack gap={2}>
          <Insight label={t('card.sunrise')} value={formatTime(sunrise)} />
          <Insight label={t('card.sunset')} value={formatTime(sunset)} />
          <Insight
            label={t('card.radiationPeak')}
            value={peak ? `${formatTime(peak.ts)} · ${Math.round(peak.radiation)} W/m²` : '—'}
          />
          <Insight
            label={t('card.maxGust')}
            value={gust ? `${Math.round(gust.gust)} km/h · ${formatTime(gust.ts)}` : '—'}
          />
        </Stack>
      </Stack>
    </Card>
  );
}
