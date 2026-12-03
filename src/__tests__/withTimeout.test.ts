/**
 * Tests for src/utils/withTimeout.ts.
 */
import { describe, expect, it, vi } from 'vitest';
import { withTimeout } from '../utils/withTimeout';

describe('withTimeout', () => {
  it('passes the result through and does not abort after completion', async () => {
    const seen: AbortSignal[] = [];
    const result = await withTimeout(50, async (signal) => {
      seen.push(signal);
      return 'ok';
    });

    expect(result).toBe('ok');
    // Wait past the timeout: the signal must stay untouched, otherwise the
    // http plugin tries to cancel an already finished request.
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(seen[0].aborted).toBe(false);
  });

  it('aborts when the work exceeds the timeout', async () => {
    let aborted = false;
    await expect(
      withTimeout(20, (signal) => {
        signal.addEventListener('abort', () => {
          aborted = true;
        });
        return new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new Error('aborted')));
        });
      }),
    ).rejects.toThrow('aborted');
    expect(aborted).toBe(true);
  });

  it('forwards an external abort signal', async () => {
    const external = new AbortController();
    const promise = withTimeout(1000, (signal) => {
      return new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(new Error('external')));
      });
    });
    external.abort();
    await expect(promise).rejects.toThrow('external');
  });

  it('does not run the request when the external signal is already aborted', async () => {
    const external = new AbortController();
    external.abort();
    const run = vi.fn(async () => 'never');

    await expect(withTimeout(1000, run, { signal: external.signal })).rejects.toBeDefined();
    expect(run).not.toHaveBeenCalled();
  });
});
