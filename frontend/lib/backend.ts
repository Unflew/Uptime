import axios from "axios";
import { NextRequest } from "next/server";
import { ACCESS_COOKIE } from "./auth";

// A fresh instance per incoming request prevents credentials leaking between users.
export function backendClient(request?: NextRequest) {
  const client = axios.create({
    baseURL: process.env.BACKEND_URL ?? "http://127.0.0.1:8080",
    timeout: 10000,
    maxRedirects: 0,
    validateStatus: () => true,
  });
  client.interceptors.request.use((config) => {
    const token = request?.cookies.get(ACCESS_COOKIE)?.value;
    if (token) config.headers.set("Authorization", `Bearer ${token}`);
    return config;
  });
  return client;
}

export function authorizedBackend(request: NextRequest) {
  return request.cookies.has(ACCESS_COOKIE) ? backendClient(request) : null;
}
