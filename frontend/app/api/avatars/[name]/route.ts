import { backendClient } from "../../../../lib/backend";
import { NextRequest } from "next/server";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  if (!/^[a-f0-9]{32}\.(jpeg|png|gif)$/.test(name)) return new Response(null, { status: 404 });
  try {
    const upstream = await backendClient().get(`/avatars/${name}`, { responseType: "arraybuffer", maxContentLength: 5 * 1024 * 1024 });
    if (upstream.status < 200 || upstream.status >= 300) return new Response(null, { status: upstream.status });
    return new Response(upstream.data, { headers: { "Content-Type": String(upstream.headers["content-type"] ?? "application/octet-stream"), "X-Content-Type-Options": "nosniff", "Cache-Control": "public, max-age=31536000, immutable" } });
  } catch { return new Response(null, { status: 503 }); }
}
