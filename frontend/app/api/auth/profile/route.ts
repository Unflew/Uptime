import { NextRequest, NextResponse } from "next/server";
import { authorizedBackend } from "../../../../lib/backend";

async function proxy(request: NextRequest, method: "GET" | "PATCH") {
  if (method === "PATCH") {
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
      url: "/auth/me", method,
      ...(method === "PATCH" ? { data: await request.text(), headers: { "Content-Type": "application/json" } } : {}),
    });
    if (upstream.status < 200 || upstream.status >= 300) return NextResponse.json({ error: "Unable to load profile" }, { status: upstream.status });
    return NextResponse.json(upstream.data, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  }
}

export async function GET(request: NextRequest) { return proxy(request, "GET"); }
export async function PATCH(request: NextRequest) { return proxy(request, "PATCH"); }
