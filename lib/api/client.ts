// Thin fetch wrapper used by every lib/repositories/*.ts file — centralizes
// the server base URL, attaches the stored bearer token, and turns a
// non-2xx response into the same AppError contract repositories already
// threw locally, so screens' existing catch blocks don't need to change.

import { AppError } from "@/lib/errors";
import { clearSession, getSession } from "@/lib/auth/session";

const BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:3001";

async function request<T>(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  path: string,
  body?: unknown
): Promise<T> {
  const token = await getSession();

  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new AppError("Can't reach the server. Check your connection and try again.");
  }

  if (res.status === 401) {
    await clearSession();
    throw new AppError("Your session expired. Log in again.");
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const data = await res.json().catch(() => null);

  if (!res.ok) {
    throw new AppError((data && data.error) || "Something went wrong. Try again.");
  }

  return data as T;
}

export const apiClient = {
  get: <T>(path: string) => request<T>("GET", path),
  post: <T>(path: string, body?: unknown) => request<T>("POST", path, body),
  patch: <T>(path: string, body?: unknown) => request<T>("PATCH", path, body),
  delete: <T>(path: string) => request<T>("DELETE", path),
};
