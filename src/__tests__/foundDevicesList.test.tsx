/**
 * Tests for src/components/discovery/FoundDevicesList.tsx — empty states.
 */
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import '../test/mocks/tauri';
import { FoundDevicesList } from '../components/discovery/FoundDevicesList';
import { renderWithProviders } from '../test/renderWithProviders';
import type { StoredDevice } from '../types/device';

const device = {
  id: 'B08184A6F620',
  name: 'SchlauB',
  ip: '192.168.178.22',
  port: 80,
  type: 'switch',
  model: 'S3PL-00112EU',
  app: 'PlugSG3',
  generation: 'gen3',
  components: [{ id: 0, type: 'switch' }],
} as StoredDevice;

describe('FoundDevicesList', () => {
  it('suggests another method when nothing was found', () => {
    renderWithProviders(<FoundDevicesList devices={[]} onAdd={vi.fn()} />);
    expect(screen.getByText(/No devices found/i)).toBeInTheDocument();
  });

  it('says everything is already added instead of suggesting another method', () => {
    renderWithProviders(<FoundDevicesList devices={[]} alreadyAddedCount={3} onAdd={vi.fn()} />);
    expect(screen.getByText(/All 3 devices found are already added/i)).toBeInTheDocument();
    expect(screen.queryByText(/No devices found/i)).not.toBeInTheDocument();
  });

  it('mentions hidden devices next to the remaining results', () => {
    renderWithProviders(
      <FoundDevicesList devices={[device]} alreadyAddedCount={2} onAdd={vi.fn()} />,
    );
    expect(screen.getByText(/2 devices already added are hidden/i)).toBeInTheDocument();
    expect(screen.getByText('SchlauB')).toBeInTheDocument();
  });
});
