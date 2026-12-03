import { AreaChart } from '@mantine/charts';
import { Group, SegmentedControl, Stack, Text } from '@mantine/core';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { AreaProps, MouseHandlerDataParam } from 'recharts';

export interface ZoomWindow {
  /** Timestamp of the first visible point. */
  from: number;
  /** Number of visible points — constant while panning. */
  count: number;
}

type Domain = [number | 'auto', number | 'auto'];

/** How long a tapped value stays on screen before the curve is readable again. */
export const TOOLTIP_HIDE_DELAY_MS = 2000;

/**
 * Chrome fires a synthetic mousemove ~150 ms after a touch tap. Treating it as
 * real movement would cancel every tap-triggered action (and re-open a tooltip
 * the tap just closed).
 */
function isSyntheticFromTouch(event: React.MouseEvent): boolean {
  const caps = (
    event.nativeEvent as MouseEvent & { sourceCapabilities?: { firesTouchEvents?: boolean } }
  ).sourceCapabilities;
  return caps?.firesTouchEvents === true;
}

/** Per-series overrides handed to the underlying recharts `Area`. */
type AreaStyleProps = Partial<Omit<AreaProps<Record<string, unknown>, string>, 'ref'>>;

interface Props<Point> {
  data: Point[];
  /** Field holding the timestamp in milliseconds. */
  dataKey: keyof Point & string;
  /**
   * One entry per curve. `strokeDasharray` draws just the outline, which is how
   * a second metric (e.g. wind gusts next to wind speed) stays readable.
   */
  series: Array<{
    name: string;
    color: string;
    label: string;
    strokeDasharray?: string | number;
  }>;
  /** Timestamp field of the series values used for the y axis defaults. */
  height?: number;
  title?: React.ReactNode;
  emptyLabel?: React.ReactNode;
  valueFormatter: (value: number) => string;
  /**
   * Tick formatter. Receives the visible window span in ms so callers can
   * switch from hour to second precision for very short windows.
   */
  formatTick: (value: unknown, windowMs: number) => string;
  formatTooltipLabel?: (value: unknown) => string;
  yDomain?: Domain;
  zoomedYDomain?: Domain;
  withLegend?: boolean;
  tooltipAnimationDuration?: number;
  /** Y axis width in px — widen it when tick labels carry a unit. */
  yAxisWidth?: number;
  /** Vertical markers, e.g. "now" on a past/forecast series. */
  markers?: Array<{ at: number | string; label?: string }>;
  /**
   * Time range buttons above the chart, e.g. "1 h" / "6 h" / "Alles".
   * `windowMs: null` selects the whole series. A range that was dragged open by
   * hand highlights none of them; the exact window stays visible next to the
   * title.
   */
  rangePresets?: Array<{ label: string; windowMs: number | null }>;
  /**
   * Per-series recharts `Area` props, either static or derived from the series.
   * Used to drop the fill of a dashed companion curve (`fillOpacity: 0`).
   */
  areaProps?: ((series: { name?: string }) => AreaStyleProps) | AreaStyleProps;
}

/**
 * Mantine area chart with drag-to-zoom and pan.
 *
 * Interaction model:
 * - drag on the full view: select a time range, zoom into it on release
 * - drag while zoomed: pan the window 1:1 with the cursor (no deeper zoom)
 * - press without moving while zoomed: reset to the full view
 *
 * The window is anchored by start timestamp plus point count: the timestamp
 * keeps the view from drifting as new points arrive, while the fixed point
 * count keeps the category axis scale constant while panning across unevenly
 * sampled data or gaps.
 */
export function ZoomableAreaChart<Point extends Record<string, unknown>>({
  data,
  dataKey,
  series,
  height = 160,
  title,
  emptyLabel,
  valueFormatter,
  formatTick,
  formatTooltipLabel,
  yDomain = [0, 'auto'],
  zoomedYDomain = ['auto', 'auto'],
  withLegend = true,
  tooltipAnimationDuration = 200,
  yAxisWidth,
  markers,
  areaProps,
  rangePresets,
}: Props<Point>) {
  const selectionGradientId = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const selectionRef = useRef<SVGGElement>(null);
  const dragRef = useRef<{ from: number; to: number; fromX: number } | null>(null);
  const panRef = useRef<{
    startX: number;
    rawDx: number;
    start: number;
    count: number;
    pointsPerPx: number;
  } | null>(null);
  const [zoom, setZoom] = useState<ZoomWindow | null>(null);
  const [panning, setPanning] = useState(false);
  /** Index of the preset that produced the current window, null for drag-zoom. */
  const [activePreset, setActivePreset] = useState<number | null>(null);
  // Recharts keeps its tooltip on screen after a touch tap — there is no
  // pointerleave on a phone. A tap schedules a hide so the curve becomes visible
  // again by itself; any movement brings the tooltip straight back.
  const [tooltipHidden, setTooltipHidden] = useState(false);
  const tooltipTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Chrome emits a synthetic mousemove right after a touch tap. Without a
  // distance threshold that re-opens the tooltip and the tap-to-hide never wins.
  const lastMoveRef = useRef<{ x: number; y: number } | null>(null);
  /** Timestamp of the last tap, used to swallow the follow-up mouse event. */
  const lastTapRef = useRef(0);

  const clearTooltipTimer = useCallback(() => {
    if (tooltipTimerRef.current) {
      clearTimeout(tooltipTimerRef.current);
      tooltipTimerRef.current = null;
    }
  }, []);

  const scheduleTooltipHide = useCallback(() => {
    clearTooltipTimer();
    tooltipTimerRef.current = setTimeout(() => setTooltipHidden(true), TOOLTIP_HIDE_DELAY_MS);
  }, [clearTooltipTimer]);

  /** A tap shows the value at that point and schedules its own removal. */
  const handleTap = useCallback(() => {
    lastTapRef.current = Date.now();
    setTooltipHidden(false);
    scheduleTooltipHide();
  }, [scheduleTooltipHide]);

  const showTooltip = useCallback(() => {
    clearTooltipTimer();
    setTooltipHidden(false);
  }, [clearTooltipTimer]);

  useEffect(() => clearTooltipTimer, [clearTooltipTimer]);
  // Recharts warns whenever it renders into a zero-sized box, and the first
  // commit always is one: the container has not been measured yet. Rendering
  // only after the observer reported a size keeps that warning out of the log
  // instead of tolerating it as noise.
  const [measured, setMeasured] = useState({ ready: false, empty: false });

  const timestamps = useMemo(() => data.map((point) => Number(point[dataKey])), [data, dataKey]);

  const rawStart = zoom ? timestamps.findIndex((ts) => ts >= zoom.from) : -1;
  const zoomed = zoom !== null && rawStart !== -1 && data.length > zoom.count;
  const start = zoomed ? Math.min(rawStart, data.length - zoom.count) : 0;
  const visible = zoomed ? data.slice(start, start + zoom.count) : data;

  const windowMs =
    visible.length > 1 ? timestamps[start + visible.length - 1] - timestamps[start] : 0;

  const tickFormatter = useCallback(
    (value: unknown) => formatTick(value, windowMs),
    [formatTick, windowMs],
  );

  const drawSelection = useCallback((toX: number, y1?: string, y2?: string) => {
    const drag = dragRef.current;
    const selection = selectionRef.current;
    if (!drag || !selection) return;
    const area = selection.querySelector('rect');
    const [startLine, endLine] = selection.querySelectorAll('line');
    if (!area || !startLine || !endLine) return;
    if (y1 && y2) {
      area.setAttribute('y', y1);
      area.setAttribute('height', `${Math.max(0, Number(y2) - Number(y1))}`);
      startLine.setAttribute('y1', y1);
      startLine.setAttribute('y2', y2);
      endLine.setAttribute('y1', y1);
      endLine.setAttribute('y2', y2);
    }
    area.setAttribute('x', `${Math.min(drag.fromX, toX)}`);
    area.setAttribute('width', `${Math.abs(toX - drag.fromX)}`);
    startLine.setAttribute('x1', `${drag.fromX}`);
    startLine.setAttribute('x2', `${drag.fromX}`);
    endLine.setAttribute('x1', `${toX}`);
    endLine.setAttribute('x2', `${toX}`);
    selection.style.display = '';
  }, []);

  const finishDrag = useCallback(() => {
    const pan = panRef.current;
    const drag = dragRef.current;
    panRef.current = null;
    dragRef.current = null;
    if (selectionRef.current) selectionRef.current.style.display = 'none';

    // Only a gesture that started on the chart replaces a preset. A click on the
    // preset button itself must not clear the highlight it just produced.
    if (!pan && !drag) return;
    setActivePreset(null);

    if (pan) {
      if (boxRef.current) boxRef.current.style.cursor = 'grab';
      setPanning(false);
      // A tap keeps the current window: on a phone it is the only way to poke at
      // a value, and resetting the zoom under the finger made that unusable.
      // Back to the full range goes through the "all" range button.
      if (Math.abs(pan.rawDx) < 3) handleTap();
      return;
    }

    if (!drag) return;
    const from = Math.min(drag.from, drag.to);
    const to = Math.max(drag.from, drag.to);
    const count = to - from + 1;
    const first = visible[from];
    // a click without dragging zooms back out to the full window
    if (count < 3 || count >= data.length || !first) {
      setZoom(null);
      handleTap();
      return;
    }
    setZoom({ from: Number(first[dataKey]), count });
  }, [data, dataKey, handleTap, visible]);

  useEffect(() => {
    const onMouseUp = () => finishDrag();
    window.addEventListener('mouseup', onMouseUp);
    return () => window.removeEventListener('mouseup', onMouseUp);
  }, [finishDrag]);

  // Plot geometry: the curve's bounding box spans exactly the first to the last
  // reading, which is all that is needed and does not depend on recharts.
  useEffect(() => {
    const element = boxRef.current;
    if (!element) return;
    // Environments without ResizeObserver (jsdom, old webviews) cannot measure,
    // so they render unconditionally instead of staying blank forever.
    if (typeof ResizeObserver === 'undefined') {
      setMeasured({ ready: true, empty: false });
      return;
    }

    const observer = new ResizeObserver(([entry]) => {
      const rect = entry?.contentRect;
      if (!rect) return;
      setMeasured({ ready: true, empty: rect.width === 0 || rect.height === 0 });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const plotBox = useCallback(() => {
    const svg = boxRef.current?.querySelector('svg.recharts-surface');
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    // A chart may draw several curves; the widest one spans the full data range
    // even when a companion series starts later or has gaps.
    let box: DOMRect | null = null;
    for (const curve of svg.querySelectorAll<SVGPathElement>('.recharts-area-curve')) {
      const candidate = curve.getBBox();
      if (candidate.width > (box?.width ?? 0)) box = candidate;
    }
    if (rect.width <= 0 || !box || !(box.width > 0)) return null;
    const gridLine = svg.querySelector<SVGLineElement>('.recharts-cartesian-grid line');
    const y1 = gridLine?.getAttribute('y1') ?? `${box.y}`;
    const y2 = gridLine?.getAttribute('y2') ?? `${box.y + box.height}`;
    const scale = (Number(svg.getAttribute('width')) || rect.width) / rect.width;
    return { left: rect.left, scale, x: box.x, width: box.width, y1, y2 };
  }, []);

  const pointFromEvent = useCallback(
    (event: React.MouseEvent) => {
      const plot = plotBox();
      if (!plot) return null;
      const rawX = (event.clientX - plot.left) * plot.scale;
      const clampedX = Math.max(plot.x, Math.min(plot.x + plot.width, rawX));
      const index = Math.round(((clampedX - plot.x) / plot.width) * (visible.length - 1));
      const x = plot.x + (index / (visible.length - 1)) * plot.width;
      return { index, x, y1: plot.y1, y2: plot.y2 };
    },
    [plotBox, visible.length],
  );

  // Recharts already throttles mouse events to one handler call per frame, so
  // this needs no throttle of its own. Skipping identical values avoids
  // pointless renders while the window is pinned at a data edge.
  const applyZoom = useCallback((next: ZoomWindow) => {
    setZoom((current) =>
      current && current.from === next.from && current.count === next.count ? current : next,
    );
  }, []);

  /** Window ending at the newest point, covering `windowMs` (null = everything). */
  const applyPreset = useCallback(
    (index: number) => {
      const preset = rangePresets?.[index];
      if (!preset) return;
      clearTooltipTimer();
      setTooltipHidden(true);

      if (preset.windowMs === null || timestamps.length < 2) {
        setZoom(null);
        setActivePreset(null);
        return;
      }

      const cutoff = timestamps[timestamps.length - 1] - preset.windowMs;
      const firstVisible = timestamps.findIndex((ts) => ts >= cutoff);
      const startIndex = firstVisible < 0 ? 0 : firstVisible;
      const count = timestamps.length - startIndex;
      if (count < 2) {
        setZoom(null);
        setActivePreset(null);
        return;
      }

      setZoom({ from: timestamps[startIndex], count });
      setActivePreset(index);
    },
    [clearTooltipTimer, rangePresets, timestamps],
  );

  // A preset means "the last hour", so it has to follow new readings instead of
  // freezing the window at the moment the button was pressed.
  useEffect(() => {
    if (activePreset === null) return;
    applyPreset(activePreset);
  }, [activePreset, applyPreset]);

  const handleMouseDown = useCallback(
    (_state: MouseHandlerDataParam, event: React.MouseEvent<SVGGraphicsElement>) => {
      if (!boxRef.current) return;

      if (zoomed && zoom) {
        const plot = plotBox();
        if (!plot) return;
        panRef.current = {
          startX: event.clientX,
          rawDx: 0,
          start,
          count: zoom.count,
          pointsPerPx: (zoom.count - 1) / (plot.width / plot.scale),
        };
        boxRef.current.style.cursor = 'grabbing';
        setPanning(true);
        return;
      }

      const point = pointFromEvent(event);
      if (!point) return;
      dragRef.current = { from: point.index, to: point.index, fromX: point.x };
      drawSelection(point.x, point.y1, point.y2);
    },
    [drawSelection, plotBox, pointFromEvent, start, zoom, zoomed],
  );

  const handleMouseMove = useCallback(
    (_state: MouseHandlerDataParam, event: React.MouseEvent<SVGGraphicsElement>) => {
      if (!boxRef.current) return;
      const last = lastMoveRef.current;
      lastMoveRef.current = { x: event.clientX, y: event.clientY };
      const moved =
        last === null ||
        Math.abs(event.clientX - last.x) > 2 ||
        Math.abs(event.clientY - last.y) > 2;
      const recentlyTapped = Date.now() - lastTapRef.current < 400;
      if (moved && !recentlyTapped && !isSyntheticFromTouch(event)) showTooltip();
      const pan = panRef.current;

      if (pan) {
        // the curve follows the pointer, and simply stops at the data edges
        pan.rawDx = event.clientX - pan.startX;
        const nextStart = Math.max(
          0,
          Math.min(data.length - pan.count, Math.round(pan.start - pan.rawDx * pan.pointsPerPx)),
        );
        const ts = timestamps[nextStart];
        if (ts !== undefined) applyZoom({ from: ts, count: pan.count });
        return;
      }

      const drag = dragRef.current;
      if (!drag) return;
      const point = pointFromEvent(event);
      if (!point) return;
      drag.to = point.index;
      drawSelection(point.x);
    },
    [applyZoom, data.length, drawSelection, pointFromEvent, showTooltip, timestamps],
  );

  if (data.length === 0) {
    return typeof emptyLabel === 'string' ? (
      <Text size="xs" c="dimmed" ta="center" py="sm">
        {emptyLabel}
      </Text>
    ) : (
      (emptyLabel ?? null)
    );
  }

  // The full view *is* the "all" preset, so highlight it instead of showing no
  // selection at all. A hand-dragged window matches no preset and stays bare.
  const fullRangeIndex = rangePresets?.findIndex((preset) => preset.windowMs === null) ?? -1;
  const presetValue = zoomed
    ? activePreset === null
      ? ''
      : String(activePreset)
    : fullRangeIndex >= 0
      ? String(fullRangeIndex)
      : '';

  const rangeLabel =
    zoomed && visible.length > 0
      ? `${formatTick(timestamps[start], windowMs)} – ${formatTick(
          timestamps[start + visible.length - 1],
          windowMs,
        )}`
      : null;

  return (
    <Stack gap="xs">
      {(title != null || rangeLabel != null) && (
        <Group justify="space-between" gap="xs" wrap="nowrap">
          {title != null ? (
            typeof title === 'string' ? (
              <Text size="xs" fw={600}>
                {title}
              </Text>
            ) : (
              title
            )
          ) : (
            <span />
          )}
          {rangeLabel != null && (
            <Text size="xs" c="dimmed">
              {rangeLabel}
            </Text>
          )}
        </Group>
      )}
      {rangePresets && rangePresets.length > 0 && (
        <SegmentedControl
          size="xs"
          value={presetValue}
          onChange={(value) => applyPreset(Number(value))}
          data={rangePresets.map((preset, index) => ({
            label: preset.label,
            value: String(index),
          }))}
          aria-label={typeof title === 'string' ? title : undefined}
        />
      )}
      <div
        ref={boxRef}
        className={tooltipHidden ? 'chart-tooltip-hidden' : undefined}
        style={{ cursor: zoomed ? 'grab' : 'crosshair', height }}
      >
        {measured.ready && !measured.empty ? (
          <AreaChart
            h={height}
            w="100%"
            data={visible as Array<Record<string, unknown>>}
            dataKey={dataKey}
            series={series}
            areaProps={areaProps as never}
            curveType="monotone"
            withLegend={withLegend}
            withDots={false}
            withTooltip={!panning}
            tooltipAnimationDuration={tooltipAnimationDuration}
            gridAxis="y"
            tickLine="y"
            xAxisProps={{ tickFormatter: tickFormatter }}
            {...(formatTooltipLabel
              ? { tooltipProps: { labelFormatter: formatTooltipLabel } }
              : {})}
            yAxisProps={{
              domain: zoomed ? zoomedYDomain : yDomain,
              ...(yAxisWidth != null ? { width: yAxisWidth } : {}),
            }}
            areaChartProps={{ onMouseDown: handleMouseDown, onMouseMove: handleMouseMove }}
            valueFormatter={(value) => valueFormatter(Number(value))}
            {...(markers && markers.length > 0
              ? {
                  referenceLines: markers.map((marker) => ({
                    x: marker.at,
                    label: marker.label,
                    labelPosition: 'insideTopRight' as const,
                    color: 'gray.6' as const,
                    strokeDasharray: '4 4',
                  })),
                }
              : {})}
          >
            <g
              ref={selectionRef}
              style={{ display: 'none', pointerEvents: 'none' }}
              stroke="var(--mantine-color-dimmed)"
              strokeWidth={1}
              strokeDasharray="5 5"
            >
              <defs>
                <linearGradient id={selectionGradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--mantine-color-dimmed)" stopOpacity={0.2} />
                  <stop offset="100%" stopColor="var(--mantine-color-dimmed)" stopOpacity={0.01} />
                </linearGradient>
              </defs>
              <rect fill={`url(#${selectionGradientId})`} stroke="none" />
              <line />
              <line />
            </g>
          </AreaChart>
        ) : null}
      </div>
    </Stack>
  );
}
