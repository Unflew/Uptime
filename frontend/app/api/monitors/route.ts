import { NextRequest, NextResponse } from "next/server";
import { authorizedBackend } from "../../../lib/backend";

async function proxy(request: NextRequest) {
  if (request.method !== "GET") {
    const origin = request.headers.get("origin");
    if (origin) {
      try {
        const url = new URL(origin);
        if (url.host !== request.headers.get("host") || url.protocol !== request.nextUrl.protocol) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
      } catch { return NextResponse.json({ error: "Invalid origin" }, { status: 403 }); }
    }
  }
  const backend = authorizedBackend(request);
  if (!backend) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const upstream = await backend.request({
      url: `/monitors${request.nextUrl.search}`,
      method: request.method,
      ...(request.method === "POST" ? { data: await request.text(), headers: { "Content-Type": "application/json" } } : {}),
    });
    return NextResponse.json(upstream.data, { status: upstream.status, headers: { "Cache-Control": "no-store" } });
  } catch { return NextResponse.json({ error: "Service unavailable" }, { status: 503 }); }
}
export const GET = proxy;
export const POST = proxy;
export const DELETE = proxy;
