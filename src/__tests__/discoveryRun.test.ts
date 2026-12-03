/**
 * Tests for src/services/discovery.ts — method errors are reported, not swallowed.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const invokeMock = vi.fn();

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
  Channel: class {
    onmessage: ((value: unknown) => void) | null = null;
  },
}));
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: vi.fn() }));

const { runDiscovery } = await import('../services/discovery');

beforeEach(() => {
  invokeMock.mockReset();
});

describe('runDiscovery', () => {
  it('reports the failing method instead of dropping the error', async () => {
    invokeMock.mockImplementation((command: string) =>
      command === 'discover_mdns'
        ? Promise.reject(new Error('multicast blocked'))
        : Promise.resolve([]),
    );

    const run = await runDiscovery(['mdns'], {}, () => {});

    expect(run.devices).toEqual([]);
    expect(run.errors).toEqual(['mDNS: multicast blocked']);
  });

  it('keeps results from the methods that worked', async () => {
    invokeMock.mockImplementation((command: string) => {
      if (command === 'discover_mdns') return Promise.reject(new Error('boom'));
      return Promise.resolve([]);
    });

    const run = await runDiscovery(['mdns', 'scan'], { cidr: '192.168.178.0/24' }, () => {});

    expect(run.errors).toHaveLength(1);
    expect(run.errors[0]).toContain('mDNS');
  });

  it('returns no errors when every method succeeds', async () => {
    invokeMock.mockResolvedValue([]);

    const run = await runDiscovery(['scan'], { cidr: '192.168.178.0/24' }, () => {});

    expect(run.errors).toEqual([]);
    expect(run.devices).toEqual([]);
  });
});
