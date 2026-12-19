// Thin fetch wrapper used by every lib/repositories/*.ts file — centralizes
// the server base URL, attaches the stored bearer token, and turns failed
// requests into structured AppError instances so screens get both accurate
// error codes/retryability and user-safe server error messages.

import { clearSession, getSession } from "@/lib/auth/session";
import { AppError, DEFAULT_ERROR_MESSAGES, type AppErrorCode } from "@/lib/errors";

const BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:3001";

function codeFromStatus(status: number): AppErrorCode {
  if (status === 401) return "UNAUTHORIZED";
  if (status === 403) return "FORBIDDEN";
  if (status === 404) return "NOT_FOUND";
  if (status === 408) return "TIMEOUT";
  if (status === 409) return "CONFLICT";
  if (status === 400 || status === 422) return "VALIDATION";
  if (status === 429 || status >= 500) return "SERVER_ERROR";
  return "UNKNOWN";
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
  } catch (err) {
    throw new AppError(DEFAULT_ERROR_MESSAGES.NETWORK_OFFLINE, {
      code: "NETWORK_OFFLINE",
      cause: err,
    });
  }

  if (res.status === 401) {
    await clearSession();
    throw new AppError("Your session expired. Log in again.", {
      code: "UNAUTHORIZED",
      status: 401,
    });
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const data = await res.json().catch(() => null);

  if (!res.ok) {
    const code = codeFromStatus(res.status);
    const serverMessage =
      res.status < 500 && data && typeof data.error === "string" && data.error.trim()
        ? data.error.trim()
        : DEFAULT_ERROR_MESSAGES[code];
    throw new AppError(serverMessage, { code, status: res.status });
  }

  return data as T;
}

export const apiClient = {
  get: <T>(path: string) => request<T>("GET", path),
  post: <T>(path: string, body?: unknown) => request<T>("POST", path, body),
  patch: <T>(path: string, body?: unknown) => request<T>("PATCH", path, body),
  delete: <T>(path: string) => request<T>("DELETE", path),
};
