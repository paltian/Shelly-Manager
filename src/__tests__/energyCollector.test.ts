/**
 * Tests for src/hooks/useEnergyCollector.ts — which devices get a history point.
 */
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { useEnergyCollector } from '../hooks/useEnergyCollector';
import { useDeviceStore } from '../store/deviceStore';
import { useEnergyHistoryStore } from '../store/energyHistoryStore';
import { useWsStatusStore } from '../store/wsStatusStore';
import type { StoredDevice } from '../types/device';

function makeDevice(id: string, ip: string): StoredDevice {
  return {
    id,
    name: id,
    ip,
    port: 80,
    type: 'switch',
    model: 'S3PL-00112EU',
    app: 'PlugSG3',
    generation: 'gen3',
    components: [{ id: 0, type: 'switch' }],
    addedAt: 0,
    lastSeenAt: 0,
  } as StoredDevice;
}

const plug = makeDevice('plug', '192.168.178.22');
const heater = makeDevice('heater', '192.168.178.50');

function readingsFor(deviceId: string) {
  return useEnergyHistoryStore.getState().history[deviceId]?.['switch:0'] ?? [];
}

beforeEach(() => {
  useWsStatusStore.setState({ statuses: {}, connected: {}, httpConnected: {} });
  useEnergyHistoryStore.setState({ history: {}, isHydrated: false });
  useDeviceStore.setState({ devices: { plug, heater } });
});

describe('useEnergyCollector', () => {
  it('records a reading for the device that pushed', () => {
    renderHook(() => useEnergyCollector());

    useWsStatusStore.getState().setStatus('plug', { 'switch:0': { apower: 42 } });

    expect(readingsFor('plug')).toHaveLength(1);
    expect(readingsFor('plug')[0].apower).toBe(42);
  });

  it('does not write readings for devices that did not change', () => {
    renderHook(() => useEnergyCollector());

    // The heater reports once (HTTP poll), then the plug pushes three times.
    useWsStatusStore.getState().setStatus('heater', { 'switch:0': { apower: 7 } });
    useWsStatusStore.getState().setStatus('plug', { 'switch:0': { apower: 42 } });
    useWsStatusStore.getState().updateStatus('plug', { 'switch:0': { apower: 43 } });
    useWsStatusStore.getState().updateStatus('plug', { 'switch:0': { apower: 44 } });

    expect(readingsFor('plug')).toHaveLength(3);
    // Without the identity check the heater would collect a point on each of
    // those four store emissions instead of just its own.
    expect(readingsFor('heater')).toHaveLength(1);
  });

  it('records both devices independently when each pushes', () => {
    renderHook(() => useEnergyCollector());

    useWsStatusStore.getState().setStatus('plug', { 'switch:0': { apower: 42 } });
    useWsStatusStore.getState().setStatus('heater', { 'switch:0': { apower: 7 } });
    useWsStatusStore.getState().updateStatus('plug', { 'switch:0': { apower: 45 } });

    expect(readingsFor('plug').map((r) => r.apower)).toEqual([42, 45]);
    expect(readingsFor('heater').map((r) => r.apower)).toEqual([7]);
  });
});
