import { useCallback, useState } from 'react';
import { cancelScan, runDiscovery } from '../services/discovery';
import type { StoredDevice } from '../types/device';
import type {
  DiscoveredHost,
  DiscoveryMethod,
  DiscoveryOptions,
  ScanProgress,
} from '../types/discovery';

export type DiscoveryStatus = 'idle' | 'running' | 'done' | 'error';

export function useDiscovery() {
  const [status, setStatus] = useState<DiscoveryStatus>('idle');
  const [found, setFound] = useState<StoredDevice[]>([]);
  const [progress, setProgress] = useState<DiscoveredHost[]>([]);
  const [scanProgress, setScanProgress] = useState<ScanProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Method-level failures that did not abort the whole run. */
  const [errors, setErrors] = useState<string[]>([]);

  const start = useCallback(async (methods: DiscoveryMethod[], opts: DiscoveryOptions) => {
    setStatus('running');
    setFound([]);
    setProgress([]);
    setScanProgress(null);
    setError(null);
    setErrors([]);

    try {
      const run = await runDiscovery(
        methods,
        {
          ...opts,
          onScanProgress: (p: ScanProgress) => setScanProgress(p),
        },
        (host: DiscoveredHost) => {
          setProgress((prev) => [...prev, host]);
        },
      );
      setFound(run.devices);
      setErrors(run.errors);
      setStatus('done');
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setError(message);
      setStatus('error');
    }
  }, []);

  const cancel = useCallback(async () => {
    await cancelScan();
  }, []);

  const reset = useCallback(() => {
    setStatus('idle');
    setFound([]);
    setProgress([]);
    setScanProgress(null);
    setError(null);
    setErrors([]);
  }, []);

  return { status, found, progress, scanProgress, error, errors, start, cancel, reset };
}
