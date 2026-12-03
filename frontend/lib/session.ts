import { apiFetch } from "./client";

let pending: Promise<Response> | undefined;
let queue: Promise<unknown> = Promise.resolve();
let loggingOut = false;

function withSessionLock<T>(work: () => Promise<T>): Promise<T> {
  const run = () => typeof navigator !== "undefined" && navigator.locks
    ? navigator.locks.request("uptime-refresh", work) as unknown as Promise<T>
    : work();
  const result = queue.then(run, run);
  queue = result.then(() => undefined, () => undefined);
  return result;
}

export function refreshSession(): Promise<Response> {
  if (loggingOut) return Promise.resolve(new Response(null, { status: 401 }));
  if (!pending) {
    pending = withSessionLock(() => loggingOut
      ? Promise.resolve(new Response(null, { status: 401 }))
      : apiFetch("/api/auth/refresh", { method: "POST" }))
      .finally(() => { pending = undefined; });
  }
  return pending;
}

export function logoutSession(): Promise<Response> {
  loggingOut = true;
  return withSessionLock(() => apiFetch("/api/auth/logout", { method: "POST" }))
    .then((response) => { if (!response.ok) loggingOut = false; return response; },
      (error) => { loggingOut = false; throw error; });
}

export function resetSessionState() { loggingOut = false; }
