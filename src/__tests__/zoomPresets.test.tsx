/**
 * Tests for the range buttons in src/components/charts/ZoomableAreaChart.tsx.
 */
import { cleanup, fireEvent, screen } from '@testing-library/react';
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
    if (!observerCallback) observerCallback = callback;
  }
  observe() {}
  unobserve() {}
  disconnect() {}
}

const MINUTE = 60_000;
const start = 1_700_000_000_000;
// 24 hourly points: the newest one is 23 h after the start.
const data = Array.from({ length: 24 }, (_, i) => ({ ts: start + i * 60 * MINUTE, value: i }));

function labels() {
  return screen.queryAllByText(/–/).map((node) => node.textContent ?? '');
}

async function renderChart() {
  renderWithProviders(
    <ZoomableAreaChart
      data={data}
      dataKey="ts"
      series={[{ name: 'value', color: 'blue.6', label: 'W' }]}
      valueFormatter={(value) => `${value} W`}
      formatTick={(value) => String(Number(value) - start)}
      title="Verlauf"
      rangePresets={[
        { label: '3 h', windowMs: 3 * 60 * MINUTE },
        { label: 'Alles', windowMs: null },
      ]}
    />,
  );
  act(() => observerCallback?.([{ contentRect: { width: 600, height: 160 } }]));
}

beforeEach(() => {
  observerCallback = null;
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
});

afterEach(() => {
  cleanup();
});

describe('ZoomableAreaChart range presets', () => {
  it('starts on the full range with "Alles" highlighted', async () => {
    await renderChart();
    expect(labels()).toHaveLength(0);
    expect(screen.getByRole('radio', { name: 'Alles' })).toBeChecked();
  });

  it('shows the window of the pressed preset', async () => {
    await renderChart();

    fireEvent.click(screen.getByRole('radio', { name: '3 h' }));
    // Three hours back from the newest point (23 h after start) = 20 h … 23 h.
    expect(labels()[0]).toBe('72000000 – 82800000');
    expect(screen.getByRole('radio', { name: '3 h' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Alles' })).not.toBeChecked();
  });

  it('returns to the full range with "Alles"', async () => {
    await renderChart();
    fireEvent.click(screen.getByRole('radio', { name: '3 h' }));
    expect(labels()).toHaveLength(1);

    fireEvent.click(screen.getByRole('radio', { name: 'Alles' }));
    expect(labels()).toHaveLength(0);
    expect(screen.getByRole('radio', { name: 'Alles' })).toBeChecked();
  });
});
