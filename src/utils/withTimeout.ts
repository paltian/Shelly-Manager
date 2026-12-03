/**
 * Runs `run` with an abort signal that fires after `ms`.
 *
 * The timeout has to be cleared as soon as the request settles, otherwise the
 * signal aborts a request that already completed. For `@tauri-apps/plugin-http`
 * that is not a no-op: the plugin registers `signal.onabort` and calls
 * `plugin:http|fetch_cancel` with a request id that is already released, and
 * because it fires that call without awaiting, the rejection surfaces as an
 * "Uncaught (in promise) The resource id … is invalid" in the console — a false
 * positive that hides real problems in the log.
 */
export async function withTimeout<T>(
  ms: number,
  run: (signal: AbortSignal) => Promise<T>,
  options: { signal?: AbortSignal } = {},
): Promise<T> {
  // Everything already cancelled — do not open a request just to abort it.
  if (options.signal?.aborted) {
    throw options.signal.reason ?? new DOMException('Aborted', 'AbortError');
  }

  const controller = new AbortController();
  const forwardAbort = () => controller.abort();
  options.signal?.addEventListener('abort', forwardAbort, { once: true });

  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await run(controller.signal);
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', forwardAbort);
  }
}
