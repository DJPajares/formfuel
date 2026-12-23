const TIMEOUT_MS = 20_000;

/**
 * `fetch` that gives up after a while. React Native sets no limit, so a request on a dead
 * connection would never settle and would hold up every sync after it.
 */
export const fetchWithTimeout: typeof fetch = (input, init) => {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (init?.signal?.aborted) abort();
  init?.signal?.addEventListener("abort", abort);
  // Not cleared when the headers arrive: it also covers reading the body, and does nothing after.
  setTimeout(abort, TIMEOUT_MS);
  return fetch(input, { ...init, signal: controller.signal });
};
