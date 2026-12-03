import { apiFetch } from "./client";
let pending: Promise<Response> | undefined;

// Serialize refreshes within a tab and across tabs where Web Locks are available.
export function refreshSession(): Promise<Response> {
  if (!pending) {
    const refresh = () => apiFetch("/api/auth/refresh", { method: "POST" });
    pending = (typeof navigator !== 'undefined' && navigator.locks
      ? navigator.locks.request('uptime-refresh', refresh) as unknown as Promise<Response>
      : refresh()).finally(() => { pending = undefined; });
  }
  return pending!;
}
