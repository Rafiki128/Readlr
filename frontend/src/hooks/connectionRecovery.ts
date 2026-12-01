export class RequestStatusError extends Error {
  constructor(readonly status: number) {
    super(`Readlr request failed (${status})`);
  }
}

export async function readAccountProfile(path: string, token: string, signal: AbortSignal): Promise<unknown> {
  const api = import.meta.env.VITE_API_URL || 'http://localhost:3000/api';
  const response = await fetch(`${api}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
  });
  if (!response.ok) throw new RequestStatusError(response.status);
  return response.json();
}

export function recoveryDelay(failures: number, random = Math.random()) {
  return Math.round(Math.min(30_000, 2_000 * 2 ** Math.min(4, Math.max(0, failures - 1))) * (0.9 + random * 0.2));
}

export function recoverConnection(attempt: (signal: AbortSignal) => Promise<void>, onFailure: () => void) {
  const controller = new AbortController();
  let running = false, finished = false, failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const retry = async () => {
    if (running || finished || controller.signal.aborted) return;
    clearTimeout(timer);
    running = true;
    try {
      if (navigator.onLine === false) throw new Error('Offline');
      await attempt(controller.signal);
      finished = true;
    } catch {
      if (controller.signal.aborted) return;
      onFailure();
      if (!document.hidden) timer = setTimeout(retry, recoveryDelay(++failures));
    } finally {
      running = false;
    }
  };
  const visible = () => { if (!document.hidden) void retry(); };
  window.addEventListener('online', visible);
  document.addEventListener('visibilitychange', visible);
  void retry();
  return {
    retry: () => void retry(),
    stop: () => {
      controller.abort();
      clearTimeout(timer);
      window.removeEventListener('online', visible);
      document.removeEventListener('visibilitychange', visible);
    },
  };
}
