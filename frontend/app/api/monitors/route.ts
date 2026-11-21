import { NextRequest, NextResponse } from "next/server";
import { ACCESS_COOKIE } from "../../../lib/auth";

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
  const token = request.cookies.get(ACCESS_COOKIE)?.value;
  if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const upstream = await fetch(`${process.env.BACKEND_URL ?? "http://127.0.0.1:8080"}/monitors${request.nextUrl.search}`, {
      method: request.method,
      headers: { Authorization: `Bearer ${token}`, ...(request.method === "POST" ? { "Content-Type": "application/json" } : {}) },
      ...(request.method === "POST" ? { body: await request.text() } : {}),
      cache: "no-store", signal: AbortSignal.timeout(10000),
    });
    return NextResponse.json(await upstream.json(), { status: upstream.status, headers: { "Cache-Control": "no-store" } });
  } catch { return NextResponse.json({ error: "Service unavailable" }, { status: 503 }); }
}
export const GET = proxy;
export const POST = proxy;
export const DELETE = proxy;
