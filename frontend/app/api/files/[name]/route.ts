import { authorizedBackend } from "../../../../lib/backend";
import { NextRequest } from "next/server";

export async function GET(request: NextRequest, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  if (!/^[a-f0-9]{32}$/.test(name)) return new Response(null, { status: 404 });
  const backend = authorizedBackend(request);
  if (!backend) return new Response(null, { status: 401 });
  try {
    const upstream = await backend.get(`/files/${name}`, { responseType: "arraybuffer", maxContentLength: 5 * 1024 * 1024 });
    if (upstream.status < 200 || upstream.status >= 300) return new Response(null, { status: upstream.status });
    return new Response(upstream.data, { headers: { "Content-Type": "application/octet-stream", "Content-Disposition": "attachment", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store" } });
  } catch { return new Response(null, { status: 503 }); }
}
