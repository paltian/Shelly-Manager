/**
 * Tests for src/components/charts/ZoomableAreaChart.tsx — zero-sized containers.
 *
 * Recharts logs "The width(0) and height(0) of chart should be greater than 0"
 * when it renders into a collapsed accordion. The chart has to wait until the
 * container has a size instead of rendering into nothing.
 */
import { cleanup, screen } from '@testing-library/react';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ZoomableAreaChart } from '../components/charts/ZoomableAreaChart';
import { renderWithProviders } from '../test/renderWithProviders';

type ObserverCallback = (
  entries: Array<{ contentRect: { width: number; height: number } }>,
) => void;
let observerCallback: ObserverCallback | null = null;

class FakeResizeObserver {
  constructor(callback: ObserverCallback) {
    // Recharts brings its own ResizeObserver once the chart mounts. The first
    // registration belongs to the component under test, so keep it and ignore
    // the later ones instead of overwriting the probe.
    if (!observerCallback) observerCallback = callback;
  }
  observe() {}
  unobserve() {}
  disconnect() {}
}

const data = [
  { ts: 1_700_000_000_000, value: 10 },
  { ts: 1_700_003_600_000, value: 20 },
];

function renderChart() {
  return renderWithProviders(
    <ZoomableAreaChart
      data={data}
      dataKey="ts"
      series={[{ name: 'value', color: 'blue.6', label: 'W' }]}
      valueFormatter={(value) => `${value} W`}
      formatTick={(value) => String(value)}
      title="Verlauf"
    />,
  );
}

afterEach(() => {
  cleanup();
});

beforeEach(() => {
  observerCallback = null;
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
});

describe('ZoomableAreaChart sizing', () => {
  it('waits for the first measurement before rendering the chart', () => {
    renderChart();
    // Rendering now would draw into a zero-sized box and make recharts warn.
    expect(document.querySelector('.mantine-AreaChart-root')).toBeNull();
    expect(screen.getByText('Verlauf')).toBeInTheDocument();

    act(() => observerCallback?.([{ contentRect: { width: 600, height: 160 } }]));
    expect(document.querySelector('.mantine-AreaChart-root')).not.toBeNull();
  });

  it('drops the chart while the container is collapsed', () => {
    renderChart();
    act(() => observerCallback?.([{ contentRect: { width: 600, height: 160 } }]));
    expect(document.querySelector('.mantine-AreaChart-root')).not.toBeNull();

    act(() => observerCallback?.([{ contentRect: { width: 0, height: 0 } }]));
    expect(document.querySelector('.mantine-AreaChart-root')).toBeNull();
    // The title stays, so the surrounding layout does not collapse.
    expect(screen.getByText('Verlauf')).toBeInTheDocument();

    act(() => observerCallback?.([{ contentRect: { width: 600, height: 160 } }]));
    expect(document.querySelector('.mantine-AreaChart-root')).not.toBeNull();
  });

  it('renders without a ResizeObserver instead of staying blank', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    renderChart();
    expect(document.querySelector('.mantine-AreaChart-root')).not.toBeNull();
  });
});
