import axios from "axios";

const client = axios.create({ validateStatus: () => true, timeout: 10000 });

// Keep the existing Response-based UI contract while using one Axios instance.
export async function apiFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const result = await client.request({
    url,
    method: init.method ?? "GET",
    headers: init.headers as Record<string, string> | undefined,
    data: init.body,
    signal: init.signal ?? undefined,
    responseType: "text",
    transformResponse: [(data) => data],
  });
  const noBody = result.status === 204 || result.status === 205 || result.status === 304;
  return new Response(noBody ? null : result.data, { status: result.status, headers: { "Content-Type": String(result.headers["content-type"] ?? "application/json") } });
}
