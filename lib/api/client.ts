// Thin fetch wrapper used by every lib/repositories/*.ts file — centralizes
// the server base URL, attaches the stored bearer token, and turns a
// non-2xx response into a plain Error carrying `.status`, which
// lib/errors.ts's `toAppError` already knows how to turn into the right
// AppErrorCode (UNAUTHORIZED, SERVER_ERROR, ...) — same contract every
// screen already uses for its other error handling.

import { clearSession, getSession } from "@/lib/auth/session";

const BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:3001";

class HttpError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.status = status;
  }
}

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
    // Matches lib/errors.ts's NETWORK_PATTERN so toAppError codes this as
    // NETWORK_OFFLINE (retryable) rather than a generic/unretryable error.
    throw new HttpError("Network request failed — check your connection and try again.");
  }

  if (res.status === 401) {
    await clearSession();
    throw new HttpError("Your session expired. Log in again.", 401);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const data = await res.json().catch(() => null);

  if (!res.ok) {
    throw new HttpError((data && data.error) || "Something went wrong. Try again.", res.status);
  }

  return data as T;
}

export const apiClient = {
  get: <T>(path: string) => request<T>("GET", path),
  post: <T>(path: string, body?: unknown) => request<T>("POST", path, body),
  patch: <T>(path: string, body?: unknown) => request<T>("PATCH", path, body),
  delete: <T>(path: string) => request<T>("DELETE", path),
};
